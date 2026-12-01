import type { Shell } from './shell';
import { ViewControls } from './view-controls';
import { InkControls } from './ink-controls';
import { installFileDrop, pickPdfFiles, type PickResult } from './open-files';
import { showToast } from './toast';
import { PdfDocument, type DocumentSource } from '../pdf/document';
import { RenderScheduler } from '../pdf/render-scheduler';
import { ThumbnailStrip } from '../pdf/thumbnails';
import { DocumentViewer } from '../pdf/viewer';
import { nextZoomStep } from '../pdf/zoom';
import { TabBar } from '../tabs/tab-bar';
import { TabList } from '../tabs/tab-list';
import { InkDocument } from '../ink/ink-document';
import { InkOverlay } from '../ink/ink-overlay';
import { PenInput } from '../ink/pen-input';
import { ToolState } from '../ink/tool-state';
import { Presenter } from '../present/presenter';
import { PresentControls } from './present-controls';
import { DocumentPersistence } from '../save/persistence';
import { RecoveryList } from './recovery-list';
import { PageMenu } from './page-menu';
import { documentPages, type PageSet } from '../pdf/pages';
import type { BlankBackground } from '../pdf/page-source';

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
  persistence: DocumentPersistence;
}

/** Verbindet Tabs, Seitenansichten, Miniaturen und Werkzeugleiste. */
export class Workspace {
  private readonly tabs = new TabList<OpenTab>();
  private readonly tabBar: TabBar;
  private readonly controls: ViewControls;
  private readonly tools = new ToolState();
  private readonly inkControls: InkControls;
  private readonly presenter: Presenter;
  private readonly recoveryList: RecoveryList;
  private readonly pageMenu: PageMenu;
  private sidebarOpen = window.matchMedia('(min-width: 900px)').matches;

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
    });
    shell.inkbarHost.append(this.inkControls.element);

    this.pageMenu = new PageMenu(
      {
        duplicate: (index) => this.withTab((tab) => tab.ink.duplicatePage(index)),
        insertBlank: (index, background) => this.insertBlank(index, background),
        moveBy: (index, delta) => this.withTab((tab) => tab.ink.movePage(index, index + delta)),
        remove: (index) => this.removePage(index),
      },
      () => {
        const tab = this.tabs.active;
        return tab ? { index: tab.viewer.state.page, count: tab.ink.pageCount } : null;
      },
    );
    shell.saveButton.after(this.pageMenu.button);

    this.presenter = new Presenter({
      notify: (message, kind) => showToast(message, kind, 8000),
      key: (key) => {
        const viewer = this.tabs.active?.viewer;
        if (viewer) this.navigate(viewer, key);
      },
    });
    shell.presentHost.append(new PresentControls(this.presenter, shell.workspace).element);

    for (const button of shell.openButtons) button.addEventListener('click', () => void this.pickAndOpen());
    shell.saveButton.addEventListener('click', () => void this.saveActive());
    this.recoveryList = new RecoveryList(shell.recoveryHost, (source) => void this.open(source));
    installFileDrop(shell.dropOverlay, (result) => void this.openResult(result));
    window.addEventListener('keydown', (event) => this.handleKey(event));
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
    const existing = await this.findOpen(source);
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
    const ink = new InkDocument(doc.pageCount);
    const pages = documentPages(doc, ink);
    const viewer = new DocumentViewer(doc, pages, scheduler);
    const thumbs = new ThumbnailStrip(doc, pages, ink, scheduler, {
      select: (index) => {
        viewer.goToPage(index);
        viewer.focus();
      },
      move: (from, to) => ink.movePage(from, to),
      menu: (index, anchor) => this.pageMenu.open({ index, count: ink.pageCount }, anchor),
    });
    // Rechtsklick (Maus) auf eine Seite: Seitenmenü. Stift-Langdrücken zeichnet hier, die
    // Seitentaste radiert – dafür gibt es den Knopf „Seite“ und die Miniaturen.
    viewer.element.addEventListener('contextmenu', (event) => {
      if ((event as PointerEvent).pointerType !== 'mouse') return;
      const slot = (event.target as Element | null)?.closest<HTMLElement>('.page');
      const index = slot ? Number(slot.dataset.page) - 1 : -1;
      if (index < 0) return;
      event.preventDefault();
      this.pageMenu.open({ index, count: ink.pageCount }, new DOMRect(event.clientX, event.clientY, 0, 0));
    });
    const overlay = new InkOverlay(viewer, ink);
    // Seitenfolge geändert (auch durch Rückgängig): Ebenen, Seitenansicht und Miniaturen anpassen
    ink.onStructureChanged(({ focus }) => {
      overlay.reset();
      viewer.pagesChanged(focus);
      thumbs.pagesChanged();
      if (this.tabs.active === tab) thumbs.setCurrent(viewer.state.page, true);
    });
    viewer.onPagesShown((first, last) => overlay.sync(first, last));
    const pen = new PenInput(viewer, overlay, ink, this.tools);
    const persistence = new DocumentPersistence(doc, ink, (message, kind, action) => showToast(message, kind, 6000, action));
    const tab: OpenTab = { id: doc.id, doc, scheduler, viewer, thumbs, ink, pages, overlay, pen, persistence };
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
    viewer.onChange((state) => {
      if (this.tabs.active !== tab) return;
      thumbs.setCurrent(state.page);
      this.controls.update(state, this.sidebarOpen);
    });

    viewer.element.hidden = true;
    thumbs.element.hidden = true;
    this.shell.viewerHost.append(viewer.element);
    this.shell.sidebar.append(thumbs.element);

    this.deactivateCurrent();
    this.tabs.add(tab);
    this.showActive();
  }

  activate(id: string): void {
    if (this.tabs.active?.id === id) return;
    this.deactivateCurrent();
    this.tabs.activate(id);
    this.showActive();
  }

  async close(id: string): Promise<void> {
    const target = this.tabs.all.find((t) => t.id === id);
    if (
      target &&
      target.ink.dirty &&
      !window.confirm(`„${target.doc.name}“ enthält ungespeicherte Änderungen (Zeichnungen oder Seiten). Ohne Speichern schließen?`)
    ) {
      return;
    }
    if (target) {
      if (target.persistence.isSaving) {
        showToast('Bitte warten, bis das Speichern abgeschlossen ist.');
        return;
      }
      target.persistence.discard();
      target.persistence.destroy();
    }
    const wasActive = this.tabs.active?.id === id;
    if (wasActive) this.deactivateCurrent();
    const tab = this.tabs.remove(id);
    if (!tab) return;
    tab.pen.destroy();
    tab.overlay.destroy();
    tab.viewer.destroy();
    tab.thumbs.destroy();
    tab.scheduler.destroy();
    this.showActive();
    this.presenter.forgetDocument(tab.id);
    await tab.doc.destroy();
  }

  /** Dieselbe Datei nicht doppelt öffnen, sondern ihren Tab zeigen. */
  private async findOpen(source: DocumentSource): Promise<OpenTab | undefined> {
    if (!source.handle) return undefined;
    for (const tab of this.tabs.all) {
      const handle = tab.doc.source.handle;
      if (handle && (await handle.isSameEntry(source.handle).catch(() => false))) return tab;
    }
    return undefined;
  }

  private deactivateCurrent(): void {
    const tab = this.tabs.active;
    if (!tab) return;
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
    }
    this.refresh();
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
      const outcome = await tab.persistence.save();
      if (outcome.status === 'saved') showToast(`Gespeichert als „${outcome.fileName}“.`);
      else if (outcome.status === 'failed') showToast(outcome.message, 'error', 8000);
    } finally {
      button.classList.remove('saving');
    }
  }

  private refresh(): void {
    const tab = this.tabs.active;
    this.renderTabs();
    this.shell.saveButton.disabled = tab === null;
    this.pageMenu.setEnabled(tab !== null);
    if (tab === null) void this.recoveryList.refresh();
    this.shell.emptyState.hidden = tab !== null;
    this.shell.viewerHost.hidden = tab === null;
    this.shell.sidebar.hidden = tab === null || !this.sidebarOpen;
    this.controls.update(tab?.viewer.state ?? null, this.sidebarOpen);
    this.inkControls.updateInk(tab?.ink.state ?? null);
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
    const ctrl = event.ctrlKey || event.metaKey;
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

    if (!viewer || ctrl || event.altKey || inField) return;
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
