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

interface OpenTab {
  id: string;
  doc: PdfDocument;
  scheduler: RenderScheduler;
  viewer: DocumentViewer;
  thumbs: ThumbnailStrip;
  ink: InkDocument;
  overlay: InkOverlay;
  pen: PenInput;
}

/** Verbindet Tabs, Seitenansichten, Miniaturen und Werkzeugleiste. */
export class Workspace {
  private readonly tabs = new TabList<OpenTab>();
  private readonly tabBar: TabBar;
  private readonly controls: ViewControls;
  private readonly tools = new ToolState();
  private readonly inkControls: InkControls;
  private readonly presenter: Presenter;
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

    this.presenter = new Presenter({
      notify: (message, kind) => showToast(message, kind, 8000),
      key: (key) => {
        const viewer = this.tabs.active?.viewer;
        if (viewer) this.navigate(viewer, key);
      },
    });
    shell.presentHost.append(new PresentControls(this.presenter, shell.workspace).element);

    for (const button of shell.openButtons) button.addEventListener('click', () => void this.pickAndOpen());
    installFileDrop(shell.dropOverlay, (result) => void this.openResult(result));
    window.addEventListener('keydown', (event) => this.handleKey(event));
    // Browser-Zoom der ganzen App verhindern; die Seitenansicht zoomt selbst
    window.addEventListener('wheel', (event) => event.ctrlKey && event.preventDefault(), { passive: false });
    // Zeichnungen werden erst ab Etappe 4 gespeichert: vor dem Schließen des Fensters warnen
    window.addEventListener('beforeunload', (event) => {
      if (this.tabs.all.some((t) => !t.ink.isEmpty)) event.preventDefault();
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
    const viewer = new DocumentViewer(doc, scheduler);
    const thumbs = new ThumbnailStrip(doc, scheduler, (index) => {
      viewer.goToPage(index);
      viewer.focus();
    });
    const ink = new InkDocument();
    const overlay = new InkOverlay(viewer, ink);
    viewer.onPagesShown((first, last) => overlay.sync(first, last));
    const pen = new PenInput(viewer, overlay, ink, this.tools);
    const tab: OpenTab = { id: doc.id, doc, scheduler, viewer, thumbs, ink, overlay, pen };
    ink.onStateChanged((state) => {
      if (this.tabs.active === tab) this.inkControls.updateInk(state);
    });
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
      !target.ink.isEmpty &&
      !window.confirm(`„${target.doc.name}“ enthält Zeichnungen, die noch nicht gespeichert werden können. Trotzdem schließen?`)
    ) {
      return;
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

  private refresh(): void {
    const tab = this.tabs.active;
    this.tabBar.render(
      this.tabs.all.map((t) => ({ id: t.id, name: t.doc.name })),
      tab?.id ?? null,
    );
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
