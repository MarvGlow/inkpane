import type { PdfDocument } from '../pdf/document';
import type { DocumentViewer } from '../pdf/viewer';
import type { InkDocument } from '../ink/ink-document';
import type { InkOverlay } from '../ink/ink-overlay';
import { isImageObject, type InkElement } from '../ink/objects';
import { imageStore } from '../ink/images';
import { sourceKey } from '../pdf/page-source';
import {
  channelName,
  loadSettings,
  presentationUrl,
  saveSettings,
  scrollFocus,
  visibleRegion,
  FIT_MODES,
  type BlankMode,
  type FromPresentation,
  type PresentSettings,
  type Region,
  type PresentRuler,
  type ShownView,
  type ToPresentation,
} from './protocol';
import { findPresentationScreen, windowFeatures, type ScreenResult } from './screens';

/** Was die Präsentation vom aktiven Tab braucht. */
export interface PresentableTab {
  id: string;
  doc: PdfDocument;
  viewer: DocumentViewer;
  ink: InkDocument;
  overlay: InkOverlay;
}

export type PresentStatus = 'off' | 'starting' | 'on';

export interface PresenterState {
  status: PresentStatus;
  frozen: boolean;
  /** Was das eingefrorene Präsentationsfenster zeigt, z. B. „Skript.pdf · Seite 3“ */
  frozenLabel: string | null;
  fullscreen: boolean;
  settings: PresentSettings;
  /** Schwarz- bzw. Weißbild aktiv? */
  blank: BlankMode;
}

/** Vorschaubild der Präsentation (`null`: keins, z. B. Präsentation beendet) */
export type PreviewListener = (preview: { url: string; width: number; height: number } | null) => void;

export interface PresenterEvents {
  /** Hinweis für die Bedienansicht */
  notify(message: string, kind: 'info' | 'error'): void;
  /** Taste, die im Präsentationsfenster gedrückt wurde (z. B. Presenter-Fernbedienung) */
  key(key: string): void;
}

/** So lange darf das Präsentationsfenster schweigen, bevor es als geschlossen gilt */
const SILENCE_MS = 7000;
/** So lange wird nach dem Öffnen auf das Präsentationsfenster gewartet */
const START_TIMEOUT_MS = 10000;

interface Snapshot {
  doc: { id: string; name: string; file: File } | null;
  view: ShownView | null;
  strokes: InkElement[];
}

/**
 * Steuert das Präsentationsfenster von der Bedienansicht aus: öffnen (auf dem externen
 * Bildschirm), aktuellen Stand übertragen (Seite, Scrollstand, Striche, entstehender Strich),
 * einfrieren und freigeben. Übertragen wird höchstens einmal pro Frame.
 */
export class Presenter {
  private channel: BroadcastChannel | null = null;
  private status: PresentStatus = 'off';
  private frozen = false;
  private snapshot: Snapshot | null = null;
  private fullscreen = false;
  private settings = loadSettings();
  private tab: PresentableTab | null = null;
  private tabCleanup: (() => void)[] = [];
  private readonly sentDocs = new Set<string>();
  /** Bilder, deren Daten das Präsentationsfenster schon hat */
  private readonly sentImages = new Set<string>();
  /** Zuletzt übertragene Ansicht; `undefined` = noch nichts übertragen */
  private lastView: ShownView | null | undefined = undefined;
  private inkDirty = true;
  private liveDirty = false;
  private frame = 0;
  private frameTimer = 0;
  private lastHeard = 0;
  private watchdog = 0;
  private startTimer = 0;
  private laserOn = false;
  private pendingLaser: Extract<ToPresentation, { type: 'laser' }> | null = null;
  private laserFrame = 0;
  private laserTimer = 0;
  /** Lineal bzw. Geodreieck, wie es das Präsentationsfenster zeigen soll (`null`: nicht) */
  private rulerShown: PresentRuler | null = null;
  private rulerFrame = 0;
  private rulerTimer = 0;
  private readonly listeners = new Set<(state: PresenterState) => void>();
  private blank: BlankMode = 'none';
  private previewOn = false;
  private previewUrl: string | null = null;
  private readonly previewListeners = new Set<PreviewListener>();

  constructor(private readonly events: PresenterEvents) {
    // Schließt die Bedienansicht, schließt sich auch das Präsentationsfenster
    window.addEventListener('pagehide', () => this.stop());
  }

  get state(): PresenterState {
    let frozenLabel: string | null = null;
    if (this.frozen) {
      const snap = this.snapshot;
      frozenLabel = snap?.doc && snap.view ? `${snap.doc.name} · Seite ${snap.view.page + 1}` : 'leere Ansicht';
    }
    return {
      status: this.status,
      frozen: this.frozen,
      frozenLabel,
      fullscreen: this.fullscreen,
      settings: { ...this.settings },
      blank: this.blank,
    };
  }

  onChange(listener: (state: PresenterState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Öffnet das Präsentationsfenster. Muss direkt aus einem Klick heraus aufgerufen werden. */
  async start(): Promise<void> {
    if (this.status !== 'off') return;
    const session = crypto.randomUUID();
    const channel = new BroadcastChannel(channelName(session));
    channel.onmessage = (event: MessageEvent<FromPresentation>) => this.handle(event.data);
    this.channel = channel;
    this.setStatus('starting');

    const screen: ScreenResult = await findPresentationScreen();
    if (this.channel !== channel) return; // inzwischen abgebrochen
    // Mit `noopener` liefert window.open immer null; ob es geklappt hat, zeigt erst „hello“
    window.open(presentationUrl(session), '_blank', windowFeatures(screen));
    if (screen.kind === 'unknown' && screen.reason === 'denied') {
      this.events.notify(
        'Ohne die Berechtigung „Fensterverwaltung“ kann Inkpane den externen Bildschirm nicht wählen. Das Fenster bitte selbst hinüberziehen.',
        'info',
      );
    } else if (screen.kind === 'single') {
      this.events.notify('Kein zweiter Bildschirm erkannt – die Präsentation öffnet sich als normales Fenster.', 'info');
    }
    this.startTimer = window.setTimeout(() => {
      if (this.status !== 'starting') return;
      this.finish();
      this.events.notify('Das Präsentationsfenster hat sich nicht geöffnet. Bitte noch einmal auf „Präsentieren“ tippen.', 'error');
    }, START_TIMEOUT_MS);
  }

  /** Beendet die Präsentation und schließt das Präsentationsfenster. */
  stop(): void {
    if (this.status === 'off') return;
    this.post({ type: 'close' });
    this.finish();
  }

  /** Einfrieren: Das Präsentationsfenster behält die aktuelle Seite samt Zeichnungen. */
  toggleFreeze(): void {
    if (this.status !== 'on') return;
    if (this.frozen) {
      this.frozen = false;
      this.snapshot = null;
      this.lastView = undefined;
      this.inkDirty = this.liveDirty = true;
      this.flush();
      this.post({ type: 'ruler', ruler: this.rulerShown });
    } else {
      this.flush(); // zuerst den neuesten Stand zeigen
      this.snapshot = this.takeSnapshot();
      this.frozen = true;
      // Ein angefangener Strich soll nicht als halber Strich stehen bleiben
      const view = this.lastView;
      if (view) this.post({ type: 'live', docId: view.docId, pageId: view.pageId, stroke: null });
    }
    this.emit();
  }

  /**
   * Schwarz- bzw. Weißbild ein; erneutes Tippen (gleicher Modus) schaltet es wieder aus. Das
   * Präsentationsfenster behält dahinter seinen Stand und zeigt ihn danach sofort wieder.
   */
  toggleBlank(mode: Exclude<BlankMode, 'none'>): void {
    if (this.status !== 'on') return;
    this.blank = this.blank === mode ? 'none' : mode;
    this.post({ type: 'blank', mode: this.blank });
    this.emit();
  }

  /** Vorschaubild ein/aus (Einstellung „Vorschau der Präsentation“). */
  setPreview(on: boolean): void {
    if (on === this.previewOn) return;
    this.previewOn = on;
    this.post({ type: 'preview', on });
    if (!on) this.dropPreview();
  }

  onPreview(listener: PreviewListener): () => void {
    this.previewListeners.add(listener);
    return () => this.previewListeners.delete(listener);
  }

  /** Nächster Einpassmodus (Ganze Seite → Breite → Ausschnitt → …), für das Tastenkürzel. */
  cycleFit(): void {
    const next = FIT_MODES[(FIT_MODES.indexOf(this.settings.fit) + 1) % FIT_MODES.length]!;
    this.setSettings({ fit: next });
  }

  /**
   * Laserpointer auf Seite `page` des aktiven Tabs (neue Punkte in PDF-Punkten) bzw. `null` zum
   * Ausblenden. Übertragen wird höchstens einmal pro Frame, mit allen Punkten seitdem (für eine
   * runde Spur). Eingefroren erscheint er nur, wenn er auf der eingefrorenen Seite ist.
   */
  laser(page: number, points: readonly { x: number; y: number }[] | null, color: string): void {
    const tab = this.tab;
    if (this.status !== 'on' || !tab) return;
    const pageId = tab.ink.pageId(page);
    const shown = this.frozen ? this.snapshot?.view : this.lastView;
    if (!shown || shown.docId !== tab.doc.id || shown.pageId !== pageId) points = null;
    if (!points && !this.laserOn && !this.pendingLaser?.points) return;
    const pending = this.pendingLaser;
    const merged =
      points && pending?.points && pending.pageId === pageId && pending.docId === tab.doc.id ? [...pending.points, ...points] : points;
    this.pendingLaser = { type: 'laser', docId: tab.doc.id, pageId, points: merged ? [...merged] : null, color };
    if (this.laserFrame) return;
    const send = (): void => {
      cancelAnimationFrame(this.laserFrame);
      clearTimeout(this.laserTimer);
      this.laserFrame = 0;
      const message = this.pendingLaser;
      this.pendingLaser = null;
      if (!message) return;
      this.laserOn = message.points !== null;
      this.post(message);
    };
    this.laserFrame = requestAnimationFrame(send);
    this.laserTimer = window.setTimeout(send, 50);
  }

  /**
   * Lineal bzw. Geodreieck im Präsentationsfenster (oder `null`). Übertragen wird höchstens
   * einmal pro Frame; eingefroren bleibt das Bild, wie es ist.
   */
  ruler(ruler: PresentRuler | null): void {
    this.rulerShown = ruler ? { ...ruler, pose: { ...ruler.pose } } : null;
    if (this.status !== 'on' || this.frozen || this.rulerFrame) return;
    const send = (): void => {
      cancelAnimationFrame(this.rulerFrame);
      clearTimeout(this.rulerTimer);
      this.rulerFrame = 0;
      if (this.status === 'on' && !this.frozen) this.post({ type: 'ruler', ruler: this.rulerShown });
    };
    this.rulerFrame = requestAnimationFrame(send);
    this.rulerTimer = window.setTimeout(send, 50);
  }

  setSettings(change: Partial<PresentSettings>): void {
    this.settings = { ...this.settings, ...change };
    saveSettings(this.settings);
    this.post({ type: 'settings', settings: this.settings });
    if (!this.frozen) {
      this.lastView = undefined;
      this.schedule();
    }
    this.emit();
  }

  /** Der aktive Tab der Bedienansicht (oder keiner). */
  setTab(tab: PresentableTab | null): void {
    if (tab === this.tab) return;
    for (const cleanup of this.tabCleanup) cleanup();
    this.tabCleanup = [];
    this.tab = tab;
    if (tab) {
      const onScroll = (): void => this.schedule();
      // „Ausschnitt“: auch während der Zwei-Finger-Geste folgen (deren Vorschau ist nur CSS)
      const onTouchMove = (): void => {
        if (this.settings.fit === 'view') this.schedule();
      };
      tab.viewer.element.addEventListener('scroll', onScroll, { passive: true });
      tab.viewer.element.addEventListener('touchmove', onTouchMove, { passive: true });
      this.tabCleanup.push(
        () => tab.viewer.element.removeEventListener('scroll', onScroll),
        () => tab.viewer.element.removeEventListener('touchmove', onTouchMove),
        tab.viewer.onChange(() => this.schedule()),
        tab.ink.onStructureChanged(() => {
          // Seiten eingefügt, gelöscht oder verschoben: Seite und Striche neu übertragen
          this.lastView = undefined;
          this.inkDirty = this.liveDirty = true;
          this.schedule();
        }),
        tab.ink.onContentChanged((page) => {
          if (page !== this.lastView?.page) return;
          this.inkDirty = true;
          this.schedule();
        }),
        tab.overlay.onLiveChanged((page) => {
          if (page !== this.lastView?.page) return;
          this.liveDirty = true;
          this.schedule();
        }),
      );
    }
    this.inkDirty = this.liveDirty = true;
    this.schedule();
  }

  /** Ein Tab wurde geschlossen: Das Präsentationsfenster darf das Dokument freigeben. */
  forgetDocument(id: string): void {
    if (!this.sentDocs.delete(id)) return;
    this.post({ type: 'forget', id });
  }

  // ── intern ────────────────────────────────────────────────────────────────

  private handle(message: FromPresentation): void {
    this.lastHeard = performance.now();
    switch (message.type) {
      case 'hello':
        clearTimeout(this.startTimer);
        this.sentDocs.clear();
        this.sentImages.clear();
        this.setStatus('on');
        this.post({ type: 'settings', settings: this.settings });
        this.post({ type: 'blank', mode: this.blank });
        this.post({ type: 'preview', on: this.previewOn });
        if (this.frozen) {
          this.sendSnapshot();
        } else {
          this.lastView = undefined;
          this.inkDirty = this.liveDirty = true;
          this.flush();
          this.post({ type: 'ruler', ruler: this.rulerShown });
        }
        clearInterval(this.watchdog);
        this.watchdog = window.setInterval(() => {
          if (performance.now() - this.lastHeard > SILENCE_MS) this.finish();
        }, 2000);
        break;
      case 'bye':
        this.finish();
        break;
      case 'fullscreen':
        this.fullscreen = message.on;
        this.emit();
        break;
      case 'key':
        this.events.key(message.key);
        break;
      case 'preview':
        if (!this.previewOn) break;
        this.dropPreview(false);
        this.previewUrl = URL.createObjectURL(message.image);
        for (const listener of this.previewListeners) listener({ url: this.previewUrl, width: message.width, height: message.height });
        break;
      case 'ping':
        break;
    }
  }

  private finish(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.frameTimer);
    this.frame = 0;
    cancelAnimationFrame(this.laserFrame);
    clearTimeout(this.laserTimer);
    this.laserFrame = 0;
    this.pendingLaser = null;
    this.laserOn = false;
    cancelAnimationFrame(this.rulerFrame);
    clearTimeout(this.rulerTimer);
    this.rulerFrame = 0;
    clearTimeout(this.startTimer);
    clearInterval(this.watchdog);
    this.channel?.close();
    this.channel = null;
    this.frozen = false;
    this.snapshot = null;
    this.fullscreen = false;
    this.blank = 'none';
    this.dropPreview();
    this.sentDocs.clear();
    this.sentImages.clear();
    this.lastView = undefined;
    this.setStatus('off');
  }

  /** Altes Vorschaubild freigeben; `notify`: auch melden, dass keins mehr da ist. */
  private dropPreview(notify = true): void {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
    if (notify) for (const listener of this.previewListeners) listener(null);
  }

  private setStatus(status: PresentStatus): void {
    this.status = status;
    this.emit();
  }

  private emit(): void {
    const state = this.state;
    for (const listener of this.listeners) listener(state);
  }

  private post(message: ToPresentation): void {
    this.channel?.postMessage(message);
  }

  /**
   * Überträgt im nächsten Frame. Ist die Bedienansicht verdeckt oder minimiert, gibt es keine
   * Frames – dann sorgt ein Zeitgeber dafür, dass trotzdem übertragen wird.
   */
  private schedule(): void {
    if (this.status !== 'on' || this.frozen || this.frame) return;
    const run = (): void => {
      if (!this.frame) return;
      cancelAnimationFrame(this.frame);
      clearTimeout(this.frameTimer);
      this.frame = 0;
      this.flush();
    };
    this.frame = requestAnimationFrame(run);
    this.frameTimer = window.setTimeout(run, 50);
  }

  /** Überträgt, was sich seit dem letzten Mal geändert hat. */
  private flush(): void {
    if (this.status !== 'on' || this.frozen) return;
    const tab = this.tab;
    const view = tab ? this.currentView(tab) : null;
    if (tab && view && !this.sentDocs.has(view.docId)) {
      this.post({ type: 'doc', id: tab.doc.id, name: tab.doc.name, file: tab.doc.displayFile });
      this.sentDocs.add(view.docId);
    }
    const last = this.lastView;
    if (last === undefined || !sameView(view, last)) {
      if (!view || !last || view.docId !== last.docId || view.pageId !== last.pageId) this.inkDirty = this.liveDirty = true;
      this.post({ type: 'show', view });
      this.lastView = view;
    }
    if (tab && view && this.inkDirty) {
      this.postInk(view.docId, view.pageId, [...tab.ink.elements(view.page)]);
    }
    if (tab && view && this.liveDirty) {
      this.post({ type: 'live', docId: view.docId, pageId: view.pageId, stroke: tab.overlay.liveStroke(view.page) ?? null });
    }
    this.inkDirty = this.liveDirty = false;
  }

  /** Zeichnungen einer Seite schicken – vorher die Daten neuer Bilder (je Bild nur einmal). */
  private postInk(docId: string, pageId: number, strokes: InkElement[]): void {
    const missing = imageStore.list(strokes.filter(isImageObject).map((e) => e.image)).filter((i) => !this.sentImages.has(i.id));
    if (missing.length > 0) {
      this.post({ type: 'images', images: missing });
      for (const image of missing) this.sentImages.add(image.id);
    }
    this.post({ type: 'ink', docId, pageId, strokes });
  }

  private currentView(tab: PresentableTab): ShownView {
    const page = tab.viewer.state.page;
    let focus = 0;
    let region: Region | null = null;
    const slot = this.settings.fit === 'page' ? undefined : tab.viewer.pageElement(page);
    if (slot) {
      const p = slot.getBoundingClientRect();
      const el = tab.viewer.element;
      const v = el.getBoundingClientRect();
      if (this.settings.fit === 'width') {
        focus = Math.round(scrollFocus(p.top, p.height, v.top, v.height) * 1000) / 1000;
      } else {
        // Sichtbarer Bereich ohne Rahmen und Scrollleisten
        region = visibleRegion(p, { left: v.left + el.clientLeft, top: v.top + el.clientTop, width: el.clientWidth, height: el.clientHeight });
      }
    }
    const ink = tab.ink;
    const neighbours = [page + 1, page - 1].filter((i) => i >= 0 && i < ink.pageCount).map((i) => ink.pageSource(i)!);
    return {
      docId: tab.doc.id,
      page,
      pageId: ink.pageId(page),
      source: ink.pageSource(page) ?? { kind: 'pdf', index: 0 },
      neighbours,
      focus,
      region,
    };
  }

  private takeSnapshot(): Snapshot {
    const tab = this.tab;
    const view = this.lastView ?? null;
    if (!tab || !view || tab.doc.id !== view.docId) return { doc: null, view: null, strokes: [] };
    return {
      doc: { id: tab.doc.id, name: tab.doc.name, file: tab.doc.displayFile },
      view,
      strokes: [...tab.ink.elements(view.page)],
    };
  }

  /** Ein neu geladenes Präsentationsfenster bekommt im eingefrorenen Zustand das alte Bild. */
  private sendSnapshot(): void {
    const snap = this.snapshot;
    if (snap?.doc && snap.view) {
      this.post({ type: 'doc', ...snap.doc });
      this.sentDocs.add(snap.doc.id);
      this.post({ type: 'show', view: snap.view });
      this.postInk(snap.view.docId, snap.view.pageId, snap.strokes);
    } else {
      this.post({ type: 'show', view: null });
    }
  }
}

function sameView(a: ShownView | null, b: ShownView | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.docId === b.docId &&
    a.page === b.page &&
    a.pageId === b.pageId &&
    a.focus === b.focus &&
    JSON.stringify(a.region) === JSON.stringify(b.region) &&
    sourceKey(a.source) === sourceKey(b.source) &&
    a.neighbours.map(sourceKey).join() === b.neighbours.map(sourceKey).join()
  );
}
