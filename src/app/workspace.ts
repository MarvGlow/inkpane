import type { Shell } from './shell';
import { ViewControls } from './view-controls';
import { InkControls } from './ink-controls';
import { installFileDrop, installLaunchHandler, pickImageFiles, pickPdfFiles, type ImageDrop, type PickResult } from './open-files';
import { showToast } from './toast';
import { PdfDocument, type DocumentSource } from '../pdf/document';
import { RenderScheduler } from '../pdf/render-scheduler';
import { ThumbnailStrip } from '../pdf/thumbnails';
import { DocumentViewer } from '../pdf/viewer';
import { nextZoomStep } from '../pdf/zoom';
import { TabBar } from '../tabs/tab-bar';
import { TabList } from '../tabs/tab-list';
import { InkDocument, type PageClip } from '../ink/ink-document';
import { InkOverlay } from '../ink/ink-overlay';
import { PenInput } from '../ink/pen-input';
import { ToolState } from '../ink/tool-state';
import { RulerState } from '../ink/ruler-state';
import { RulerOverlay } from '../ink/ruler-overlay';
import { compassSnapPoints, snapGridForSource } from '../ink/compass';
import { Presenter } from '../present/presenter';
import { PresentControls } from './present-controls';
import { DocumentPersistence } from '../save/persistence';
import { RecoveryList } from './recovery-list';
import { PageMenu } from './page-menu';
import { documentPages, type PageSet } from '../pdf/pages';
import type { BlankBackground } from '../pdf/page-source';
import { AppSettingsStore } from './app-settings';
import { applyTheme, resolveTheme } from './theme';
import { h } from './dom';
import { RecentList } from './recent-list';
import { PresentPreview } from './present-preview';
import { rememberRecent } from '../save/recent';
import { copyState, findCopy, forgetCopy, type CopyEntry } from '../save/copies';
import type { InkbarPosition } from './app-settings';
import { presentKeyAction } from '../present/protocol';
import type { PageMenuContext } from './page-menu';
import { SettingsDialog } from './settings-dialog';
import { askUnsaved } from './dialog';
import { LaserLayer } from '../ink/laser';
import type { Tool } from '../ink/tools';
import { clipboardImage, imageStore, prepareImage, readClipboardContents, type StoredImage } from '../ink/images';
import { createImageObject, isImageObject, placeImageRect, type InkElement, type PageObject } from '../ink/objects';
import { imageAt, pasteElements } from '../ink/selection';
import {
  CLIP_CUSTOM_FORMAT,
  choosePaste,
  clipTokenFromHtml,
  newClipToken,
  sameImagePixels,
  writeClipImage,
  writeClipMarker,
  type ElementClip,
} from '../ink/element-clipboard';
import { ImageMenu } from './image-menu';
import { askNewDocument } from './new-document-dialog';
import { newDocumentFile, newDocumentPlan, nextUntitledNumber, untitledName } from '../pdf/new-document';
import { listRecovery } from '../save/recovery';

/** Einbuchstabige Tastenkürzel für die Werkzeuge (deutsch: Stift, Textmarker, Radierer, Laser, Hand) */
const TOOL_KEYS: Record<string, Tool> = { s: 'pen', t: 'highlighter', g: 'shape', o: 'object', e: 'lasso', r: 'eraser', l: 'laser', h: 'hand' };

interface OpenTab {
  id: string;
  doc: PdfDocument;
  scheduler: RenderScheduler;
  viewer: DocumentViewer;
  thumbs: ThumbnailStrip;
  ink: InkDocument;
  pages: PageSet;
  overlay: InkOverlay;
  pen: PenInput;
  /** Lineal bzw. Geodreieck dieses Tabs */
  ruler: RulerOverlay;
  persistence: DocumentPersistence;
  /** Kopierte Seiten („Seite kopieren“) – gelten nur in diesem Dokument */
  clip: PageClip | null;
}

/** Verbindet Tabs, Seitenansichten, Miniaturen und Werkzeugleiste. */
export class Workspace {
  private readonly tabs = new TabList<OpenTab>();
  private readonly tabBar: TabBar;
  private readonly controls: ViewControls;
  private readonly tools = new ToolState();
  /** Lineal bzw. Geodreieck: ein/aus und welches – für alle Tabs gemeinsam */
  private readonly ruler = new RulerState();
  private readonly inkControls: InkControls;
  private readonly presenter: Presenter;
  private readonly recoveryList: RecoveryList;
  private readonly pageMenu: PageMenu;
  private readonly app = new AppSettingsStore();
  private readonly settingsDialog: SettingsDialog;
  /** Laserpointer in der Bedienansicht (über der Seitenansicht) und Seite, auf der er ist */
  private readonly laser: LaserLayer;
  private laserPage = -1;
  private sidebarOpen = window.matchMedia('(min-width: 900px)').matches;
  private readonly recentList: RecentList;
  /** Kurz eingeblendete Seitenzahl „12 / 320“ beim Blättern und Scrollen */
  private readonly pageFlash: HTMLDivElement;
  private pageFlashTimer = 0;
  /** Seiten dunkel darstellen (Einstellung „Seiten“, ggf. nach dem Design) */
  private pagesDark = false;
  private readonly lightScheme = window.matchMedia('(prefers-color-scheme: light)');
  /** Zuletzt kopierte Lasso-Auswahl – für alle Tabs dieses Fensters (Etappe 17) */
  private clip: ElementClip | null = null;
  /** Menü „Bild kopieren“ (Rechtsklick bzw. langes Drücken auf ein Bild) */
  private readonly imageMenu = new ImageMenu();

  constructor(private readonly shell: Shell) {
    this.tabBar = new TabBar({
      onSelect: (id) => this.activate(id),
      onClose: (id) => void this.close(id),
    });
    shell.tabbarHost.append(this.tabBar.element);

    const viewer = (): DocumentViewer | undefined => this.tabs.active?.viewer;
    this.controls = new ViewControls({
      toggleSidebar: () => this.toggleSidebar(),
      previousPage: () => viewer()?.previousPage(),
      nextPage: () => viewer()?.nextPage(),
      goToPage: (index) => viewer()?.goToPage(index),
      zoomOut: () => this.zoomStep(-1),
      zoomIn: () => this.zoomStep(1),
      zoomReset: () => viewer()?.setZoom(1),
      fitWidth: () => viewer()?.setMode('fit-width'),
      fitPage: () => viewer()?.setMode('fit-page'),
    });
    shell.controlsHost.append(this.controls.element);

    this.inkControls = new InkControls(this.tools, {
      undo: () => this.tabs.active?.ink.undo(),
      redo: () => this.tabs.active?.ink.redo(),
      copy: () => this.copySelection(false),
      paste: () => void this.pasteFromClipboard(),
      imageFromFile: () => void this.imageFromFile(),
    }, this.ruler);
    this.ruler.onChange(() => this.sendRuler());
    shell.inkbarHost.append(this.inkControls.element);

    this.pageMenu = new PageMenu(
      {
        duplicate: (index) => this.withTab((tab) => tab.ink.duplicatePage(index)),
        insertBlank: (index, background) => this.insertBlank(index, background),
        moveBy: (index, delta) => this.withTab((tab) => tab.ink.movePage(index, index + delta)),
        rotate: (index, direction) => this.withTab((tab) => tab.ink.rotatePage(index, direction, tab.pages.size(index))),
        remove: (index) => this.removePage(index),
        copy: (from, to) => this.copyPages(from, to),
        paste: (index, where) => this.pastePages(index, where),
      },
      () => {
        const tab = this.tabs.active;
        return tab ? this.menuContext(tab, tab.viewer.state.page) : null;
      },
    );
    // Seitenmenü direkt neben der Seitenzahl
    this.controls.addToPageGroup(this.pageMenu.button);

    this.presenter = new Presenter({
      notify: (message, kind) => showToast(message, kind, 8000),
      key: (key) => {
        if (this.presentKey(key)) return;
        const viewer = this.tabs.active?.viewer;
        if (viewer) this.navigate(viewer, key);
      },
    });
    shell.presentHost.append(new PresentControls(this.presenter, shell.workspace).element);
    new PresentPreview(this.presenter, shell.workspace, this.app);

    this.settingsDialog = new SettingsDialog(this.app);
    this.laser = new LaserLayer((x, y) => this.laserToScreen(x, y), 'laser-canvas');
    this.laser.setColor(this.app.settings.laserColor);
    shell.viewerHost.append(this.laser.canvas);
    this.pageFlash = h('div', { class: 'page-flash', hidden: true, 'aria-hidden': 'true' });
    shell.viewerHost.append(this.pageFlash);
    applyTheme(this.app.settings.theme);
    this.applyInkbarPosition(this.app.settings.inkbarPosition);
    this.applyPageTheme();
    this.lightScheme.addEventListener('change', () => this.applyPageTheme());
    this.app.onChange((settings) => {
      applyTheme(settings.theme);
      for (const tab of this.tabs.all) tab.ink.setHistoryLimit(settings.historyLimit);
      this.laser.setColor(settings.laserColor);
      this.applyInkbarPosition(settings.inkbarPosition);
      this.applyPageTheme();
    });

    for (const button of shell.openButtons) button.addEventListener('click', () => void this.pickAndOpen());
    for (const button of shell.newButtons) button.addEventListener('click', () => void this.newDocument());
    shell.saveButton.addEventListener('click', () => void this.saveActive());
    shell.closeButton.addEventListener('click', () => {
      const tab = this.tabs.active;
      if (tab) void this.close(tab.id);
    });
    shell.settingsButton.addEventListener('click', () => this.settingsDialog.open());
    shell.quitButton.addEventListener('click', () => void this.quit());
    this.recoveryList = new RecoveryList(shell.recoveryHost, (source) => void this.open(source));
    this.recentList = new RecentList(shell.recentHost, (source) => void this.open(source));
    installFileDrop(shell.dropOverlay, (result) => void this.openResult(result), (drop) => void this.dropImages(drop));
    // „Öffnen mit → Inkpane“ im Explorer (nur in der installierten App)
    installLaunchHandler((result) => void this.openResult(result));
    window.addEventListener('keydown', (event) => this.handleKey(event));
    // Strg+V: kopierte Auswahl bzw. Bild aus der Zwischenablage (das Einfügen-Ereignis braucht keine Erlaubnis)
    document.addEventListener('paste', (event) => this.handlePaste(event));
    // Browser-Zoom der ganzen App verhindern; die Seitenansicht zoomt selbst
    window.addEventListener('wheel', (event) => event.ctrlKey && event.preventDefault(), { passive: false });
    // Vor dem Schließen des Fensters: Zwischenspeicher sofort schreiben und bei ungespeicherten
    // Zeichnungen nachfragen
    window.addEventListener('beforeunload', (event) => {
      for (const tab of this.tabs.all) tab.persistence.flush();
      if (this.tabs.all.some((t) => t.ink.dirty)) event.preventDefault();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') for (const tab of this.tabs.all) tab.persistence.flush();
    });

    this.refresh();
  }

  async pickAndOpen(): Promise<void> {
    await this.openResult(pickPdfFiles());
  }

  /**
   * Neues Dokument ohne PDF (Etappe 16): Format und Vorlage wählen, dann als Tab „Unbenannt N“
   * öffnen. Die Nummer ist die kleinste, die weder ein offener Tab noch ein Eintrag im
   * Zwischenspeicher trägt.
   */
  async newDocument(): Promise<void> {
    const choice = await askNewDocument();
    if (!choice) return;
    const names = this.tabs.all.map((t) => t.doc.name);
    try {
      for (const entry of await listRecovery()) names.push(entry.name);
    } catch {
      // ohne Zwischenspeicher: nur die offenen Tabs zählen
    }
    const name = untitledName(nextUntitledNumber(names));
    const plan = newDocumentPlan(choice);
    await this.open({ name, file: newDocumentFile(name, plan), created: { plan } });
  }

  async openResult(result: Promise<PickResult>): Promise<void> {
    let picked: PickResult;
    try {
      picked = await result;
    } catch (error) {
      console.error(error);
      showToast('Dateien konnten nicht gelesen werden.', 'error');
      return;
    }
    if (picked.rejected.length > 0) {
      showToast(`Keine PDF-Datei: ${picked.rejected.join(', ')}`, 'error');
    }
    for (const source of picked.sources) await this.open(source);
  }

  async open(source: DocumentSource): Promise<void> {
    const existing = await this.findOpen(source.handle);
    if (existing) {
      this.activate(existing.id);
      return;
    }

    let doc: PdfDocument;
    try {
      doc = await PdfDocument.open(source);
    } catch (error) {
      console.error(error);
      const passwordProtected = error instanceof Error && error.name === 'PdfPasswordError';
      showToast(
        passwordProtected
          ? `„${source.name}“ ist passwortgeschützt – das wird noch nicht unterstützt.`
          : `„${source.name}“ konnte nicht geöffnet werden.`,
        'error',
      );
      return;
    }

    const scheduler = new RenderScheduler((error) => console.error('Rendern fehlgeschlagen', error));
    const ink = new InkDocument(doc.pageCount, this.app.settings.historyLimit);
    const pages = documentPages(doc, ink);
    const viewer = new DocumentViewer(doc, pages, scheduler);
    const thumbs = new ThumbnailStrip(doc, pages, ink, scheduler, {
      select: (index) => {
        viewer.goToPage(index);
        viewer.focus();
      },
      move: (from, to) => ink.movePage(from, to),
      menu: (index, anchor) => this.pageMenu.open(this.menuContext(tab, index), anchor),
    });
    // Rechtsklick (Maus) auf eine Seite: Seitenmenü, auf ein Bild: Bildmenü. Stift-Langdrücken
    // zeichnet hier (auf einem Bild: Bildmenü, siehe PenInput), die Seitentaste radiert – für das
    // Seitenmenü gibt es den Knopf „Seite“ und die Miniaturen. Langes Drücken mit dem Finger
    // (ohne „Mit Finger zeichnen“) meldet Edge ebenfalls als Kontextmenü: auf einem Bild das Bildmenü.
    viewer.element.addEventListener('contextmenu', (event) => {
      const pointerType = (event as PointerEvent).pointerType;
      if (pointerType !== 'mouse' && pointerType !== 'touch') return;
      const slot = (event.target as Element | null)?.closest<HTMLElement>('.page');
      const index = slot ? Number(slot.dataset.page) - 1 : -1;
      if (!slot || index < 0) return;
      const rect = slot.getBoundingClientRect();
      const size = tab.pages.size(index);
      const image =
        rect.width > 0 && rect.height > 0
          ? imageAt(tab.ink.elements(index), ((event.clientX - rect.left) / rect.width) * size.width, ((event.clientY - rect.top) / rect.height) * size.height)
          : null;
      if (image) {
        event.preventDefault();
        this.openImageMenu(tab, index, image, event.clientX, event.clientY);
        return;
      }
      if (pointerType !== 'mouse') return;
      event.preventDefault();
      this.pageMenu.open(this.menuContext(tab, index), new DOMRect(event.clientX, event.clientY, 0, 0));
    });
    const overlay = new InkOverlay(viewer, ink);
    overlay.setDark(this.pagesDark);
    // Seitenfolge geändert (auch durch Rückgängig): Ebenen, Seitenansicht und Miniaturen anpassen
    ink.onStructureChanged(({ focus }) => {
      overlay.reset();
      viewer.pagesChanged(focus);
      ruler.refresh();
      thumbs.pagesChanged();
      if (this.tabs.active === tab) thumbs.setCurrent(viewer.state.page, true);
    });
    viewer.onPagesShown((first, last) => {
      overlay.sync(first, last);
      ruler.refresh();
    });
    const pen = new PenInput(viewer, overlay, ink, this.tools, this.app, {
      move: (page, points) => {
        if (this.tabs.active !== tab) return;
        if (page !== this.laserPage) this.laser.clear();
        this.laserPage = page;
        this.laser.move(points);
        this.presenter.laser(page, points, this.app.settings.laserColor);
      },
      hide: () => {
        this.laser.hide();
        if (this.laserPage >= 0) this.presenter.laser(this.laserPage, null, this.app.settings.laserColor);
      },
    });
    // Kopieren/Ausschneiden in der Leiste der Auswahl; langes Drücken auf ein Bild: Bildmenü
    pen.selection.setClipboard({ copy: () => this.copySelection(false), cut: () => this.copySelection(true) });
    pen.selection.onChange((hasSelection) => {
      if (this.tabs.active === tab) this.inkControls.setCanCopy(hasSelection);
    });
    pen.setImageMenu((page, image, at) => this.openImageMenu(tab, page, image, at.clientX, at.clientY));
    // Lineal bzw. Geodreieck: Stift und Textmarker zeichnen an seinen Kanten entlang; am Zirkel
    // Bögen (seine Spitze rastet auf Strichenden, Ecken und Gitterpunkten der Vorlage ein)
    const ruler = new RulerOverlay(viewer, this.ruler);
    ruler.setSnapTargets((page) => ({ points: compassSnapPoints(ink.strokes(page)), grid: snapGridForSource(ink.pageSource(page)) }));
    // Finger bzw. Maus am Griff oder seitlich an der Mine: Bogen zeichnen wie mit dem Stift
    ruler.setArcStarter((page, guide, start) => pen.startArc(page, guide, start));
    pen.setGuides(ruler);
    viewer.onChange(() => ruler.refresh());
    ruler.onChange(() => {
      if (this.tabs.active === tab) this.sendRuler();
    });
    // Laserspur wandert beim Scrollen mit
    viewer.element.addEventListener('scroll', () => this.laser.refresh(), { passive: true });
    const persistence = new DocumentPersistence(doc, ink, (message, kind, action) => showToast(message, kind, 6000, action));
    const tab: OpenTab = { id: doc.id, doc, scheduler, viewer, thumbs, ink, pages, overlay, pen, ruler, persistence, clip: null };
    let wasDirty = false;
    ink.onStateChanged((state) => {
      if (this.tabs.active === tab) this.inkControls.updateInk(state);
      if (state.dirty !== wasDirty) {
        wasDirty = state.dirty;
        this.renderTabs();
      }
    });
    // Eingebettete Strichdaten (Kopie) bzw. ungespeicherte Zeichnungen laden
    await persistence.restore();
    let lastPage = -1;
    viewer.onChange((state) => {
      if (this.tabs.active !== tab) return;
      thumbs.setCurrent(state.page);
      this.controls.update(state, this.sidebarOpen);
      if (lastPage >= 0 && state.page !== lastPage) this.flashPage(state.page, state.pageCount);
      lastPage = state.page;
    });

    viewer.element.hidden = true;
    thumbs.element.hidden = true;
    this.shell.viewerHost.append(viewer.element);
    this.shell.sidebar.append(thumbs.element);

    this.deactivateCurrent();
    this.tabs.add(tab);
    this.showActive();

    // „Zuletzt geöffnet“ (nur mit Datei-Handle) und Hinweis auf eine gespeicherte Kopie
    if (source.handle) void rememberRecent(doc.name, source.handle, doc.isInkpaneCopy).catch((error: unknown) => console.warn('Zuletzt geöffnet', error));
    void this.offerCopy(tab);
  }

  activate(id: string): void {
    if (this.tabs.active?.id === id) return;
    this.deactivateCurrent();
    this.tabs.activate(id);
    this.showActive();
  }

  /**
   * Schließt ein Dokument. Bei ungespeicherten Änderungen fragt ein Dialog: Speichern (Kopie),
   * Nicht speichern oder Abbrechen. Gibt zurück, ob geschlossen wurde.
   */
  async close(id: string, ask = true): Promise<boolean> {
    const target = this.tabs.all.find((t) => t.id === id);
    if (target?.persistence.isSaving) {
      showToast('Bitte warten, bis das Speichern abgeschlossen ist.');
      return false;
    }
    if (target && ask && target.ink.dirty) {
      this.activate(target.id);
      const choice = await askUnsaved([target.doc.name], 'document');
      if (choice === 'cancel') return false;
      if (choice === 'save' && !(await this.saveTab(target))) return false;
    }
    if (target) {
      // Erst löschen, dann die leere Ansicht zeigen (sonst stünde der Eintrag noch in der Liste)
      await target.persistence.discard();
      target.persistence.destroy();
    }
    const wasActive = this.tabs.active?.id === id;
    if (wasActive) this.deactivateCurrent();
    const tab = this.tabs.remove(id);
    if (!tab) return false;
    if (wasActive) this.laser.clear();
    tab.pen.destroy();
    tab.ruler.destroy();
    tab.overlay.destroy();
    tab.viewer.destroy();
    tab.thumbs.destroy();
    tab.scheduler.destroy();
    this.showActive();
    this.presenter.forgetDocument(tab.id);
    await tab.doc.destroy();
    return true;
  }

  /**
   * Alle Fenster schließen (Inkpane beenden): Bei ungespeicherten Änderungen fragt ein Dialog (alle speichern, nicht
   * speichern, abbrechen). Danach werden Präsentation und Fenster geschlossen.
   */
  async quit(): Promise<void> {
    if (this.tabs.all.some((t) => t.persistence.isSaving)) {
      showToast('Bitte warten, bis das Speichern abgeschlossen ist.');
      return;
    }
    const dirty = this.tabs.all.filter((t) => t.ink.dirty);
    if (dirty.length > 0) {
      const choice = await askUnsaved(
        dirty.map((t) => t.doc.name),
        'app',
      );
      if (choice === 'cancel') return;
      if (choice === 'save') {
        for (const tab of dirty) {
          this.activate(tab.id);
          if (!(await this.saveTab(tab))) return; // Abgebrochen oder Fehler: Inkpane bleibt offen
        }
      }
    }
    for (const tab of [...this.tabs.all]) await this.close(tab.id, false);
    this.presenter.stop();
    window.close();
    // Ein Browser-Tab, den nicht Inkpane geöffnet hat, darf sich nicht selbst schließen
    window.setTimeout(() => {
      if (!window.closed) showToast('Alle Dokumente sind geschlossen. Das Fenster kann jetzt geschlossen werden.', 'info', 8000);
    }, 300);
  }

  /** Speichert ein Dokument; gibt zurück, ob es danach gespeichert ist. */
  private async saveTab(tab: OpenTab): Promise<boolean> {
    const outcome = await tab.persistence.save();
    if (outcome.status === 'saved') showToast(`Gespeichert als „${outcome.fileName}“.`);
    // Ein neues Dokument heißt nach dem ersten Speichern wie seine Datei
    if (outcome.status === 'saved' && tab.doc.isNew) {
      this.renderTabs();
      if (this.tabs.active === tab) document.title = `${tab.doc.name} – Inkpane`;
    }
    else if (outcome.status === 'failed') showToast(outcome.message, 'error', 8000);
    return outcome.status === 'saved' && !tab.ink.dirty;
  }

  /** Laserpointer: PDF-Punkte der Seite → CSS-Pixel relativ zum Laser-Canvas. */
  private laserToScreen(x: number, y: number): { x: number; y: number } | null {
    const viewer = this.tabs.active?.viewer;
    const slot = viewer?.pageElement(this.laserPage);
    if (!viewer || !slot) return null;
    const rect = slot.getBoundingClientRect();
    const host = this.laser.canvas.getBoundingClientRect();
    const widthPt = viewer.pageCssSize(this.laserPage).width / viewer.cssPerPoint(this.laserPage);
    const k = widthPt > 0 ? rect.width / widthPt : 1;
    return { x: rect.left - host.left + x * k, y: rect.top - host.top + y * k };
  }

  /** Tasten der Präsentation (auch aus dem Präsentationsfenster); gibt zurück, ob verwendet. */
  private presentKey(key: string): boolean {
    // F friert ein; B und „.“ (Presenter-Fernbedienung „Bild schwarz“) schalten das Schwarzbild
    // (einstellbar: einfrieren); W schaltet das Weißbild
    const action = presentKeyAction(key, this.app.settings.blackKey);
    if (action) {
      if (this.presenter.state.status !== 'on') return false;
      if (action === 'freeze') this.presenter.toggleFreeze();
      else this.presenter.toggleBlank(action);
      return true;
    }
    if (key === 'a' || key === 'A') {
      this.presenter.cycleFit();
      const labels = { page: 'Ganze Seite', width: 'Breite', view: 'Ausschnitt (folgt Zoom und Scrollen)' } as const;
      showToast(`Präsentation: ${labels[this.presenter.state.settings.fit]}`, 'info', 2500);
      return true;
    }
    return false;
  }

  /** Dieselbe Datei nicht doppelt öffnen, sondern ihren Tab zeigen. */
  private async findOpen(handle: FileSystemFileHandle | undefined): Promise<OpenTab | undefined> {
    if (!handle) return undefined;
    for (const tab of this.tabs.all) {
      // Neues Dokument: die Datei, in die es gespeichert wurde
      const own = tab.doc.source.handle ?? (tab.doc.isNew ? tab.persistence.targetHandle : null);
      if (own && (await own.isSameEntry(handle).catch(() => false))) return tab;
    }
    return undefined;
  }

  /**
   * Wurde zu diesem Original schon einmal eine Kopie gespeichert (mit dieser Inkpane-Installation),
   * fragt ein Hinweis, ob die Kopie geöffnet werden soll. Es wird nicht auf dem Rechner gesucht.
   */
  private async offerCopy(tab: OpenTab): Promise<void> {
    if (tab.doc.isInkpaneCopy || tab.doc.isNew) return;
    let entry: CopyEntry | undefined;
    try {
      entry = await findCopy(tab.doc.recoveryKey);
    } catch (error) {
      console.warn('Kopien', error);
      return;
    }
    if (!entry || !this.tabs.all.includes(tab)) return;
    const state = await copyState(entry.copy);
    if (state === 'missing') {
      void forgetCopy(entry.key).catch(() => undefined);
      return;
    }
    if (await this.findOpen(entry.copy)) return; // Kopie ist schon offen
    const found = entry;
    const date = new Date(found.saved).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    showToast(`Es gibt eine Kopie mit Zeichnungen vom ${date}: „${found.copy.name}“.`, 'info', 15_000, [
      { label: 'Kopie öffnen', run: () => void this.openCopy(found) },
      { label: 'Original zeigen', run: () => undefined },
    ]);
  }

  private async openCopy(entry: CopyEntry): Promise<void> {
    const handle = entry.copy;
    try {
      const descriptor = { mode: 'read' } as const;
      if (handle.queryPermission && (await handle.queryPermission(descriptor)) !== 'granted') {
        if (!handle.requestPermission || (await handle.requestPermission(descriptor)) !== 'granted') return;
      }
      const file = await handle.getFile();
      await this.open({ name: file.name, file, handle });
    } catch (error) {
      console.error(error);
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        void forgetCopy(entry.key).catch(() => undefined);
        showToast(`Die Kopie „${handle.name}“ gibt es nicht mehr (verschoben oder gelöscht).`, 'error', 8000);
      } else {
        showToast(`Die Kopie „${handle.name}“ konnte nicht geöffnet werden.`, 'error');
      }
    }
  }

  /** Was das Seitenmenü für Seite `index` braucht (inklusive Zwischenablage des Dokuments). */
  private menuContext(tab: OpenTab, index: number): PageMenuContext {
    return { index, count: tab.ink.pageCount, clip: tab.clip?.pages.length ?? 0 };
  }

  /** Seiten in die Zwischenablage des aktiven Dokuments kopieren. */
  private copyPages(from: number, to: number): void {
    this.withTab((tab) => {
      const clip = tab.ink.copyPages(from, to);
      if (!clip) return;
      tab.clip = clip;
      const what = from === to ? `Seite ${from + 1} kopiert` : `Seiten ${from + 1}–${to + 1} kopiert`;
      showToast(`${what}. Zum Einfügen das Seitenmenü einer anderen Seite öffnen („Davor“ bzw. „Dahinter“).`, 'info', 6000);
    });
  }

  /** Kopierte Seiten vor bzw. hinter Seite `index` einfügen (ein Schritt für Rückgängig). */
  private pastePages(index: number, where: 'before' | 'after'): void {
    this.withTab((tab) => {
      if (!tab.clip) return;
      const at = where === 'before' ? index : index + 1;
      if (!tab.ink.insertPages(at, tab.clip)) return;
      const n = tab.clip.pages.length;
      showToast(n === 1 ? `Seite als Seite ${at + 1} eingefügt.` : `${n} Seiten ab Seite ${at + 1} eingefügt.`, 'info', 3000);
    });
  }

  /**
   * Kopiert die Lasso-Auswahl des aktiven Tabs (Strg+C, Knopf „Kopieren“) bzw. schneidet sie aus
   * (Strg+X, „Ausschneiden“: kopieren und löschen, ein Schritt). Die Auswahl kommt in den
   * Speicher dieses Fensters, die Kennung in die Windows-Zwischenablage; ist genau ein Bild
   * gewählt, auch das Bild selbst (siehe `ink/element-clipboard.ts`).
   */
  private copySelection(cut: boolean): boolean {
    const selection = this.tabs.active?.pen.selection;
    const elements = selection?.selectedElements() ?? [];
    if (!selection || elements.length === 0) return false;
    this.copyElements(elements);
    if (cut) selection.deleteSelected();
    const single = elements.length === 1 && isImageObject(elements[0]!);
    const what = single ? 'Bild' : 'Auswahl';
    showToast(
      `${what} ${cut ? 'ausgeschnitten' : 'kopiert'}. Einfügen mit Strg+V auf einer anderen Seite oder in einem anderen Tab${single ? ' – auch in Word oder PowerPoint' : ''}.`,
      'info',
      4000,
    );
    return true;
  }

  /** Legt Elemente als „zuletzt kopiert“ ab und schreibt die Kennung in die Zwischenablage. */
  private copyElements(elements: readonly InkElement[]): void {
    const single = elements.length === 1 && isImageObject(elements[0]!) ? elements[0] : null;
    const image = single && isImageObject(single) ? (imageStore.get(single.image) ?? null) : null;
    const token = newClipToken();
    // Direkt in der Bedienhandlung schreiben (sonst lehnt Edge ab): erst die Kennung, bei einem
    // einzelnen Bild danach das Bild selbst (mit der Kennung im eigenen Format)
    const clip: ElementClip = { token, elements: structuredClone([...elements]), image, marked: writeClipMarker(token) };
    this.clip = clip;
    if (image) {
      void writeClipImage(token, image).then((ok) => {
        if (ok) clip.marked = true;
      });
    }
  }

  /** Bildmenü für ein Bild auf Seite `page` öffnen; „Bild kopieren“ kopiert nur das Bild. */
  private openImageMenu(tab: OpenTab, page: number, image: PageObject, clientX: number, clientY: number): void {
    const pageId = tab.ink.pageId(page);
    this.imageMenu.open(clientX, clientY, () => {
      // Das Bild, wie es jetzt ist (es könnte inzwischen verschoben sein)
      let index = -1;
      for (let i = 0; i < tab.ink.pageCount; i++) if (tab.ink.pageId(i) === pageId) index = i;
      const current = index >= 0 ? tab.ink.elementsById(index, [image.id])[0] : undefined;
      if (!current) return;
      this.copyElements([current]);
      showToast('Bild kopiert. Einfügen mit Strg+V auf einer anderen Seite, in einem anderen Tab oder in Word bzw. PowerPoint.', 'info', 4000);
    });
  }

  /** Strg+V: kopierte Auswahl bzw. Bild aus der Zwischenablage auf der aktuellen Seite einfügen. */
  private handlePaste(event: ClipboardEvent): void {
    if (document.querySelector('dialog[open]')) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    const tab = this.tabs.active;
    if (!tab) return;
    event.preventDefault();
    const data = event.clipboardData;
    const blob = clipboardImage(data);
    const html = data?.getData('text/html') || null;
    void this.paste(tab, { image: blob, html, custom: null });
  }

  /** Knopf „Einfügen“: Zwischenablage lesen (Edge fragt beim ersten Mal nach der Erlaubnis). */
  private async pasteFromClipboard(): Promise<void> {
    const tab = this.tabs.active;
    if (!tab) return;
    let contents: { image: Blob | null; html: string | null; custom: string | null };
    try {
      contents = await readClipboardContents(CLIP_CUSTOM_FORMAT);
    } catch (error) {
      console.warn('Zwischenablage nicht lesbar', error);
      // Ohne Zugriff: wenigstens die zuletzt kopierte Auswahl
      if (this.clip) {
        this.pasteClip(tab, this.clip);
        return;
      }
      showToast('Kein Zugriff auf die Zwischenablage. Bitte den Zugriff erlauben oder Strg+V drücken.', 'error', 6000);
      return;
    }
    await this.paste(tab, contents);
  }

  /** Einfügen: zuletzt Kopiertes – Inkpane-Auswahl oder Bild aus der Zwischenablage. */
  private async paste(tab: OpenTab, contents: { image: Blob | null; html: string | null; custom: string | null }): Promise<void> {
    const clip = this.clip;
    const choice = await choosePaste(clip, {
      token: contents.custom?.trim() || clipTokenFromHtml(contents.html),
      hasImage: !!contents.image,
      sameImage: () => (clip?.image && contents.image ? sameImagePixels(contents.image, clip.image.blob) : Promise.resolve(false)),
    });
    if (choice === 'clip' && clip) this.pasteClip(tab, clip);
    else if (choice === 'image' && contents.image) await this.insertImage(tab, contents.image);
    else showToast('Die Zwischenablage enthält kein Bild und keine kopierte Auswahl.', 'info', 3000);
  }

  /**
   * Fügt die kopierte Auswahl mittig in den sichtbaren Teil der aktuellen Seite ein (ein Schritt,
   * Größe wie das Original) und wählt sie mit dem Lasso aus.
   */
  private pasteClip(tab: OpenTab, clip: ElementClip): void {
    if (!this.tabs.all.includes(tab)) return;
    const page = tab.viewer.state.page;
    const size = tab.pages.size(page);
    const copies = pasteElements(clip.elements, this.visibleCenter(tab, page, size), size);
    if (copies.length === 0) return;
    tab.ink.replaceStep(page, [], copies);
    if (tab === this.tabs.active) {
      this.tools.update({ tool: 'lasso' });
      tab.pen.selection.selectElements(page, copies.map((c) => c.id));
    }
  }

  /** Knopf „Bild aus Datei“: Dateidialog, dann mittig in den sichtbaren Teil der aktuellen Seite. */
  private async imageFromFile(): Promise<void> {
    const tab = this.tabs.active;
    if (!tab) return;
    let files: File[];
    try {
      files = await pickImageFiles();
    } catch (error) {
      console.error(error);
      showToast('Die Datei konnte nicht gelesen werden.', 'error');
      return;
    }
    for (const file of files) await this.insertImage(tab, file);
  }

  /** Bilddateien aus dem Explorer: an der Stelle des Loslassens (neben der Seite: aktuelle Seite). */
  private async dropImages(drop: ImageDrop): Promise<void> {
    const tab = this.tabs.active;
    if (!tab) {
      showToast('Zum Einfügen eines Bilds zuerst ein Dokument öffnen.', 'info', 4000);
      return;
    }
    const slot = drop.target?.closest<HTMLElement>('.page');
    const index = slot && tab.viewer.element.contains(slot) ? Number(slot.dataset.page) - 1 : -1;
    let at: { page: number; x: number; y: number } | undefined;
    if (slot && index >= 0) {
      const rect = slot.getBoundingClientRect();
      const size = tab.pages.size(index);
      if (rect.width > 0 && rect.height > 0) {
        at = { page: index, x: ((drop.clientX - rect.left) / rect.width) * size.width, y: ((drop.clientY - rect.top) / rect.height) * size.height };
      }
    }
    // Mehrere Bilder leicht versetzt übereinander
    for (const [i, file] of drop.files.entries()) {
      await this.insertImage(tab, file, at ? { ...at, x: at.x + i * 12, y: at.y + i * 12 } : undefined);
    }
  }

  /**
   * Fügt ein Bild ein (ein Schritt) und wählt es mit dem Lasso aus – so lässt es sich gleich
   * verschieben und skalieren. Ohne `at` mittig in den sichtbaren Teil der aktuellen Seite, sonst
   * mittig um die Stelle `at` (PDF-Punkte) der Seite `at.page`.
   */
  private async insertImage(tab: OpenTab, blob: Blob, at?: { page: number; x: number; y: number }): Promise<void> {
    const pageId = tab.ink.pageId(at?.page ?? tab.viewer.state.page);
    let image: StoredImage;
    try {
      image = await prepareImage(blob);
      await imageStore.add(image);
    } catch (error) {
      console.error(error);
      showToast('Das Bild konnte nicht gelesen werden.', 'error');
      return;
    }
    if (!imageStore.bitmap(image.id)) {
      showToast('Das Bild konnte nicht gelesen werden.', 'error');
      return;
    }
    // Inzwischen geschlossen oder die Seite verschoben/gelöscht?
    if (!this.tabs.all.includes(tab)) return;
    let page = -1;
    for (let i = 0; i < tab.ink.pageCount; i++) if (tab.ink.pageId(i) === pageId) page = i;
    if (page < 0) return;
    const size = tab.pages.size(page);
    const center = at ? { x: at.x, y: at.y } : this.visibleCenter(tab, page, size);
    const obj = createImageObject(image.id, placeImageRect(image.width, image.height, center, size));
    tab.ink.addStroke(page, obj);
    if (tab === this.tabs.active) {
      this.tools.update({ tool: 'lasso' });
      tab.pen.selection.selectElements(page, [obj.id]);
    }
  }

  /** Mitte des sichtbaren Teils der Seite `page` (PDF-Punkte); sonst die Seitenmitte. */
  private visibleCenter(tab: OpenTab, page: number, size: { width: number; height: number }): { x: number; y: number } {
    const fallback = { x: size.width / 2, y: size.height / 2 };
    const slot = tab.viewer.pageElement(page);
    if (!slot) return fallback;
    const p = slot.getBoundingClientRect();
    const v = tab.viewer.element.getBoundingClientRect();
    const left = Math.max(p.left, v.left);
    const right = Math.min(p.right, v.right);
    const top = Math.max(p.top, v.top);
    const bottom = Math.min(p.bottom, v.bottom);
    if (right <= left || bottom <= top || p.width <= 0 || p.height <= 0) return fallback;
    return { x: (((left + right) / 2 - p.left) / p.width) * size.width, y: (((top + bottom) / 2 - p.top) / p.height) * size.height };
  }

  /** Seitenzahl kurz über der Seitenansicht einblenden (beim Blättern und Scrollen). */
  private flashPage(page: number, count: number): void {
    const el = this.pageFlash;
    el.textContent = `${page + 1} / ${count}`;
    el.hidden = false;
    el.classList.add('visible');
    clearTimeout(this.pageFlashTimer);
    this.pageFlashTimer = window.setTimeout(() => el.classList.remove('visible'), 1100);
  }

  /** Zeichenleiste oben, unten, links oder rechts. */
  private applyInkbarPosition(position: InkbarPosition): void {
    const { inkbarHost, tabbarHost, workspace } = this.shell;
    const root = workspace.parentElement;
    if (root) root.dataset.inkbar = position;
    if (position === 'top') tabbarHost.before(inkbarHost);
    else if (position === 'bottom') workspace.after(inkbarHost);
    else if (position === 'left') workspace.prepend(inkbarHost);
    else workspace.append(inkbarHost);
    this.inkControls.setPosition(position);
  }

  /** Seitendarstellung: Hell, Dunkel oder wie das Design der Oberfläche. Gespeichert wird immer normal. */
  private applyPageTheme(): void {
    const { pageTheme, theme } = this.app.settings;
    const dark = pageTheme === 'dark' || (pageTheme === 'theme' && resolveTheme(theme, this.lightScheme.matches) === 'dark');
    if (dark === this.pagesDark) return;
    this.pagesDark = dark;
    this.shell.workspace.classList.toggle('pages-dark', dark);
    for (const tab of this.tabs.all) tab.overlay.setDark(dark);
  }

  private deactivateCurrent(): void {
    const tab = this.tabs.active;
    if (!tab) return;
    this.laser.clear();
    tab.viewer.setActive(false);
    tab.thumbs.setActive(false);
    tab.viewer.element.hidden = true;
    tab.thumbs.element.hidden = true;
  }

  private showActive(): void {
    const tab = this.tabs.active;
    if (tab) {
      tab.viewer.element.hidden = false;
      tab.thumbs.element.hidden = false;
      tab.viewer.setActive(true);
      tab.thumbs.setActive(true);
      tab.thumbs.setCurrent(tab.viewer.state.page);
      tab.viewer.focus();
      tab.ruler.refresh();
    }
    this.refresh();
    this.sendRuler();
  }

  /** Lineal bzw. Geodreieck des aktiven Tabs ans Präsentationsfenster (wenn es dort erscheinen soll) */
  private sendRuler(): void {
    const tab = this.tabs.active;
    const placed = tab?.ruler.current;
    if (!tab || !placed || !this.ruler.settings.present) {
      this.presenter.ruler(null);
      return;
    }
    this.presenter.ruler({ docId: tab.doc.id, pageId: tab.ink.pageId(placed.page), pose: placed.pose });
  }

  private withTab(action: (tab: OpenTab) => void): void {
    const tab = this.tabs.active;
    if (tab) action(tab);
  }

  /** Leere Seite im Format der Seite `index` direkt dahinter einfügen. */
  private insertBlank(index: number, background: BlankBackground): void {
    this.withTab((tab) => {
      const size = tab.pages.size(index);
      tab.ink.insertPage(index + 1, { kind: 'blank', width: size.width, height: size.height, background });
    });
  }

  /** Seite löschen – mit Hinweis und Knopf „Rückgängig“. */
  private removePage(index: number): void {
    this.withTab((tab) => {
      if (!tab.ink.deletePage(index)) return;
      const revision = tab.ink.currentRevision;
      showToast(`Seite ${index + 1} gelöscht.`, 'info', 6000, {
        label: 'Rückgängig',
        // Nur, wenn seitdem nichts anderes passiert ist (sonst ginge ein anderer Schritt verloren)
        run: () => {
          if (tab.ink.currentRevision === revision) tab.ink.undo();
        },
      });
    });
  }

  private renderTabs(): void {
    this.tabBar.render(
      this.tabs.all.map((t) => ({ id: t.id, name: t.doc.name, dirty: t.ink.dirty })),
      this.tabs.active?.id ?? null,
    );
  }

  /** Speichert die Kopie des aktiven Dokuments und meldet das Ergebnis. */
  async saveActive(): Promise<void> {
    const tab = this.tabs.active;
    if (!tab) return;
    const button = this.shell.saveButton;
    button.classList.add('saving');
    try {
      await this.saveTab(tab);
    } finally {
      button.classList.remove('saving');
    }
  }

  private refresh(): void {
    const tab = this.tabs.active;
    this.renderTabs();
    this.shell.saveButton.disabled = tab === null;
    this.shell.closeButton.disabled = tab === null;
    this.pageMenu.setEnabled(tab !== null);
    if (tab === null) {
      void this.recentList.refresh();
      void this.recoveryList.refresh();
    }
    this.shell.emptyState.hidden = tab !== null;
    this.shell.viewerHost.hidden = tab === null;
    this.shell.sidebar.hidden = tab === null || !this.sidebarOpen;
    this.controls.update(tab?.viewer.state ?? null, this.sidebarOpen);
    this.inkControls.updateInk(tab?.ink.state ?? null);
    this.inkControls.setCanCopy(!!tab?.pen.selection.hasSelection);
    document.title = tab ? `${tab.doc.name} – Inkpane` : 'Inkpane';
    this.presenter.setTab(tab);
  }

  private toggleSidebar(): void {
    this.sidebarOpen = !this.sidebarOpen;
    this.refresh();
    this.tabs.active?.thumbs.setActive(true);
  }

  private zoomStep(direction: 1 | -1): void {
    const viewer = this.tabs.active?.viewer;
    if (viewer) viewer.setZoom(nextZoomStep(viewer.state.zoom, direction));
  }

  private handleKey(event: KeyboardEvent): void {
    // Ein offener Dialog (Einstellungen, Speichern-Frage) bekommt die Tasten für sich
    if (document.querySelector('dialog[open]')) return;
    const ctrl = event.ctrlKey || event.metaKey;
    if (event.key === 'F1') {
      event.preventDefault();
      this.settingsDialog.open('shortcuts');
      return;
    }
    if (event.key === 'F5' && !ctrl) {
      event.preventDefault(); // nicht neu laden
      if (this.presenter.state.status === 'off') void this.presenter.start();
      return;
    }
    if (ctrl && event.key.toLowerCase() === 'g') {
      event.preventDefault(); // nicht „Weitersuchen“ des Browsers
      this.controls.focusPageInput();
      return;
    }
    if (ctrl && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      void this.pickAndOpen();
      return;
    }
    if (ctrl && event.key.toLowerCase() === 's') {
      event.preventDefault(); // nie „Seite speichern unter“ des Browsers
      void this.saveActive();
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    const inField = !!target?.closest('input, textarea, select, [contenteditable]');
    const ink = this.tabs.active?.ink;
    if (ctrl && !inField && ink && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      const redo = event.key.toLowerCase() === 'y' || event.shiftKey;
      if (redo) ink.redo();
      else ink.undo();
      return;
    }

    // Strg+C / Strg+X: Lasso-Auswahl kopieren bzw. ausschneiden (ohne Auswahl: wie im Browser)
    if (ctrl && !inField && !event.altKey && ['c', 'x'].includes(event.key.toLowerCase())) {
      if (this.copySelection(event.key.toLowerCase() === 'x')) {
        event.preventDefault();
        return;
      }
    }

    const viewer = this.tabs.active?.viewer;
    if (ctrl && ['+', '=', '-', '0'].includes(event.key)) {
      event.preventDefault(); // statt Browser-Zoom
      if (event.key === '-') this.zoomStep(-1);
      else if (event.key === '0') viewer?.setMode('fit-width');
      else this.zoomStep(1);
      return;
    }
    if (ctrl && (event.key === 'PageDown' || event.key === 'PageUp')) {
      event.preventDefault();
      if (this.tabs.all.length < 2) return;
      this.deactivateCurrent();
      this.tabs.cycle(event.key === 'PageDown' ? 1 : -1);
      this.showActive();
      return;
    }

    if (ctrl || event.altKey || inField) return;
    // Lasso-Auswahl: Entf/Rücktaste löscht sie, Esc hebt sie auf
    const selection = this.tabs.active?.pen.selection;
    if (selection?.hasSelection) {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        selection.deleteSelected();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        selection.clear();
        return;
      }
    }
    if (this.presentKey(event.key)) {
      event.preventDefault();
      return;
    }
    const tool = event.shiftKey ? undefined : TOOL_KEYS[event.key.toLowerCase()];
    if (tool && this.tabs.active) {
      event.preventDefault();
      this.tools.update({ tool });
      return;
    }
    if (!viewer) return;
    if (this.navigate(viewer, event.key)) event.preventDefault();
  }

  /**
   * Bild auf/ab und Pfeiltasten links/rechts blättern seitenweise (auch Presenter-Fernbedienungen,
   * ggf. aus dem Präsentationsfenster weitergereicht). Gibt zurück, ob die Taste verwendet wurde.
   */
  private navigate(viewer: DocumentViewer, key: string): boolean {
    switch (key) {
      case 'PageDown':
      case 'ArrowRight':
        viewer.nextPage();
        break;
      case 'PageUp':
      case 'ArrowLeft':
        viewer.previousPage();
        break;
      case 'Home':
        viewer.goToPage(0);
        break;
      case 'End':
        viewer.goToPage(viewer.state.pageCount - 1);
        break;
      default:
        return false;
    }
    return true;
  }
}
