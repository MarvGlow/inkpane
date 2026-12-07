import type { PDFDocumentProxy } from 'pdfjs-dist';
import { h } from '../app/dom';
import { PageInkLayer } from '../ink/ink-overlay';
import type { Stroke } from '../ink/stroke';
import type { InkElement } from '../ink/objects';
import { imageStore } from '../ink/images';
import { LruCache } from '../pdf/lru';
import { loadPdf } from '../pdf/pdfjs';
import { outputScale, releaseCanvas, renderSourceCanvas, renderSourceRegion } from '../pdf/render-page';
import { sourceKey, sourceRotation, viewRotation, type PageSource } from '../pdf/page-source';
import { RenderScheduler, type RenderJob } from '../pdf/render-scheduler';
import { LaserLayer } from '../ink/laser';
import { RulerGraphic } from '../ink/ruler-graphic';
import { DARK_PAGE_FILTER } from '../ink/page-theme';
import {
  DEFAULT_SETTINGS,
  PREVIEW_WIDTH,
  fitPage,
  fitRegion,
  type BlankMode,
  type PresentRuler,
  type PresentSettings,
  type Rect,
  type ShownView,
  type ToPresentation,
} from './protocol';

/** Vorschaubild: höchstens so oft (ms), auch wenn sich laufend etwas ändert (z. B. beim Schreiben) */
const PREVIEW_INTERVAL_MS = 300;

/** Empfänger des Vorschaubilds (Bedienansicht) */
export type PreviewSink = (image: Blob, width: number, height: number) => void;

/** Ausschnitt: so lange nach der letzten Änderung warten, bevor scharf nachgerendert wird (ms) */
const DETAIL_DELAY_MS = 140;

interface DocEntry {
  name: string;
  file: File;
  proxy?: Promise<PDFDocumentProxy>;
  /** In der Bedienansicht geschlossen: freigeben, sobald es nicht mehr gezeigt wird */
  forgotten: boolean;
}

interface Rendered {
  canvas: HTMLCanvasElement;
  /** Geräte-Pixel pro PDF-Punkt */
  scale: number;
}

interface Size {
  width: number;
  height: number;
}

/** Schlüssel des Seitenbilds: gleiche Herkunft ⇒ gleiches Bild (auch bei duplizierten Seiten) */
const pageKey = (docId: string, source: PageSource): string => `${docId}:${sourceKey(source)}`;
/** Schlüssel der Striche: je Seite (Kennung bleibt beim Verschieben gleich) */
const inkKey = (docId: string, pageId: number): string => `${docId}#${pageId}`;

/**
 * Inhalt des Präsentationsfensters: genau eine Seite, eingepasst, mit Zeichnungen. Keine
 * Bedienelemente. Die nächste und vorige Seite werden vorab gerendert, damit das Blättern sofort
 * sichtbar ist. Bis die neue Seite gerendert ist, bleibt die alte stehen (kein Aufblitzen).
 */
export class PresentationView {
  private readonly box: HTMLDivElement;
  private readonly ink = new PageInkLayer();
  private readonly docs = new Map<string, DocEntry>();
  private readonly sizes = new Map<string, Size>();
  private readonly strokes = new Map<string, InkElement[]>();
  private live: { key: string; stroke: Stroke } | null = null;
  private settings: PresentSettings = { ...DEFAULT_SETTINGS };
  private wanted: ShownView | null = null;
  /** Seitenbild, das gerade zu sehen ist */
  private shownKey: string | null = null;
  /** Striche, die gerade zu sehen sind */
  private shownInk: string | null = null;
  private shownCanvas: HTMLCanvasElement | null = null;
  private seq = 0;
  private readonly scheduler = new RenderScheduler((error) => console.error('Rendern fehlgeschlagen', error));
  private readonly cache = new LruCache<string, Rendered>(5, (_, rendered) => {
    if (rendered.canvas !== this.shownCanvas) releaseCanvas(rendered.canvas);
  });

  /** Lage und Größe der gezeigten Seite (für Laserpointer und Ausschnitt) */
  private placed: { rect: Rect; size: Size } | null = null;
  /** Ausschnitt: scharf gerenderter sichtbarer Teil der Seite über dem Grundbild */
  private detail: { canvas: HTMLCanvasElement; abort: AbortController } | null = null;
  private detailTimer = 0;
  private inkTimer = 0;
  private readonly laser: LaserLayer;
  /** Seite (Striche-Schlüssel), auf der der Laserpointer gerade ist */
  private laserKey: string | null = null;
  /** Schwarz- bzw. Weißbild über allem */
  private readonly blankCover: HTMLDivElement;
  private blank: BlankMode = 'none';
  /** Lineal bzw. Geodreieck (nur über der Seite, auf der es liegt) */
  private readonly ruler = new RulerGraphic();
  private rulerShown: PresentRuler | null = null;
  private previewOn = false;
  private previewTimer = 0;
  private lastPreview = 0;

  constructor(
    private readonly stage: HTMLElement,
    private readonly previewSink?: PreviewSink,
  ) {
    this.box = h('div', { class: 'present-page', hidden: true }, this.ink.element);
    this.blankCover = h('div', { class: 'present-blank', hidden: true });
    this.laser = new LaserLayer(
      (x, y) => {
        const p = this.placed;
        if (!p || this.box.hidden) return null;
        return { x: p.rect.left + (x * p.rect.width) / p.size.width, y: p.rect.top + (y * p.rect.height) / p.size.height };
      },
      'present-laser',
      // Punktgröße passend zum Bildschirm (auf Full HD ca. 9 px)
      () => Math.max(6, Math.min(stage.clientWidth, stage.clientHeight) / 120),
    );
    stage.append(this.box, this.laser.canvas, this.blankCover);
    // Ein Bild ist fertig dekodiert: die gezeigte Seite neu zeichnen
    imageStore.onReady(() => {
      if (!this.shownInk) return;
      this.ink.redraw(this.strokes.get(this.shownInk) ?? [], this.liveFor(this.shownInk));
      this.schedulePreview();
    });
    new ResizeObserver(() => void this.update()).observe(stage);
    this.applySettings();
  }

  handle(message: ToPresentation): void {
    switch (message.type) {
      case 'doc':
        if (!this.docs.has(message.id)) this.docs.set(message.id, { name: message.name, file: message.file, forgotten: false });
        else this.docs.get(message.id)!.forgotten = false;
        break;
      case 'forget': {
        const entry = this.docs.get(message.id);
        if (entry) entry.forgotten = true;
        this.releaseForgotten();
        break;
      }
      case 'show':
        this.wanted = message.view;
        void this.update();
        break;
      case 'images':
        for (const image of message.images) void imageStore.add(image);
        break;
      case 'ink': {
        const key = inkKey(message.docId, message.pageId);
        this.strokes.clear(); // nur die zuletzt gemeldete Seite ist von Belang
        this.strokes.set(key, message.strokes);
        if (key === this.shownInk) this.ink.redraw(message.strokes, this.liveFor(key));
        this.schedulePreview();
        break;
      }
      case 'live': {
        const key = inkKey(message.docId, message.pageId);
        this.live = message.stroke ? { key, stroke: message.stroke } : null;
        if (key !== this.shownInk) break;
        if (message.stroke) this.ink.drawLive(message.stroke);
        else this.ink.clearLiveLayer();
        this.schedulePreview();
        break;
      }
      case 'laser': {
        const key = inkKey(message.docId, message.pageId);
        this.laser.setColor(message.color);
        if (!message.points || message.points.length === 0 || key !== this.shownInk) {
          this.laser.hide();
          break;
        }
        if (key !== this.laserKey) this.laser.clear();
        this.laserKey = key;
        this.laser.move(message.points);
        break;
      }
      case 'ruler':
        this.rulerShown = message.ruler;
        this.placeRuler();
        break;
      case 'settings':
        this.settings = message.settings;
        this.applySettings();
        void this.update();
        break;
      case 'blank':
        this.blank = message.mode;
        this.blankCover.hidden = message.mode === 'none';
        this.blankCover.style.background = message.mode === 'white' ? '#ffffff' : '#000000';
        this.schedulePreview();
        break;
      case 'preview':
        this.previewOn = message.on;
        if (message.on) this.schedulePreview(true);
        else clearTimeout(this.previewTimer);
        break;
      case 'close':
        break; // erledigt present-main.ts
    }
  }

  private applySettings(): void {
    document.documentElement.style.setProperty('--present-border', this.settings.border);
    const dark = this.settings.pageTheme === 'dark';
    this.box.classList.toggle('pages-dark', dark);
    if (this.ink.setDark(dark) && this.shownInk) this.ink.redraw(this.strokes.get(this.shownInk) ?? [], this.liveFor(this.shownInk));
    this.schedulePreview();
  }

  // ── Vorschaubild für die Bedienansicht ───────────────────────────────────

  /** Nach einer Änderung ein neues Vorschaubild schicken (gebündelt, höchstens alle 300 ms). */
  private schedulePreview(now = false): void {
    if (!this.previewOn || !this.previewSink) return;
    clearTimeout(this.previewTimer);
    const wait = now ? 0 : Math.max(60, PREVIEW_INTERVAL_MS - (performance.now() - this.lastPreview));
    this.previewTimer = window.setTimeout(() => this.sendPreview(), wait);
  }

  /** Setzt das Bild wie auf dem Bildschirm zusammen: Rand, Seite, Ausschnitt, Zeichnungen. */
  private sendPreview(): void {
    const sink = this.previewSink;
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    if (!sink || !this.previewOn || w <= 0 || h <= 0) return;
    this.lastPreview = performance.now();
    const k = Math.min(1, PREVIEW_WIDTH / w);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = this.blank === 'white' ? '#ffffff' : this.blank === 'black' ? '#000000' : this.settings.border;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const placed = this.placed;
    if (this.blank === 'none' && placed && !this.box.hidden && this.shownCanvas) {
      const r = placed.rect;
      const x = r.left * k;
      const y = r.top * k;
      const pw = r.width * k;
      const ph = r.height * k;
      const dark = this.settings.pageTheme === 'dark';
      ctx.save();
      if (dark) ctx.filter = DARK_PAGE_FILTER;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, pw, ph);
      ctx.drawImage(this.shownCanvas, x, y, pw, ph);
      const detail = this.detail?.canvas;
      if (detail?.isConnected && detail.width > 0) {
        const px = (v: string): number => Number.parseFloat(v) || 0;
        ctx.drawImage(detail, x + px(detail.style.left) * k, y + px(detail.style.top) * k, px(detail.style.width) * k, px(detail.style.height) * k);
      }
      ctx.restore();
      for (const layer of this.ink.element.querySelectorAll('canvas')) {
        if (layer.width === 0) continue;
        ctx.save();
        if (layer.classList.contains('ink-highlight')) {
          ctx.globalAlpha = Number.parseFloat(layer.style.opacity || '1');
          ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
        }
        ctx.drawImage(layer, x, y, pw, ph);
        ctx.restore();
      }
    }
    canvas.toBlob(
      (blob) => {
        releaseCanvas(canvas);
        if (blob && this.previewOn) sink(blob, w, h);
      },
      'image/webp',
      0.8,
    );
  }

  private liveFor(key: string): Stroke | undefined {
    return this.live?.key === key ? this.live.stroke : undefined;
  }

  /** Zeigt `wanted`: sofort aus dem Cache oder nach dem Rendern. */
  private async update(): Promise<void> {
    const seq = ++this.seq;
    const view = this.wanted;
    if (!view) {
      this.scheduler.setJobs('main', []);
      this.box.hidden = true;
      this.schedulePreview();
      this.shownKey = null;
      this.shownInk = null;
      this.dropDetail();
      this.laser.clear();
      this.releaseForgotten();
      return;
    }
    const proxy = await this.proxy(view.docId);
    if (!proxy || seq !== this.seq) return;
    const size = await this.pageSize(proxy, view.docId, view.source);
    if (!size || seq !== this.seq) return;

    const key = pageKey(view.docId, view.source);
    const rect = this.rectFor(size, view);
    // Ausschnitt: Grundbild in der Auflösung „ganze Seite“ (sofort da, auch beim Zoomen);
    // scharf wird der sichtbare Teil danach eigens gerendert
    const scale = this.deviceScale(size, this.settings.fit === 'view' ? this.rectFor(size, null) : rect);
    const cached = this.cache.get(key);
    const jobs: RenderJob[] = [];
    if (cached && closeTo(cached.scale, scale)) {
      this.display(key, cached.canvas, rect, size, view);
    } else {
      // Gleiche Seite in anderer Größe (Vollbild, Fenstergröße): altes Bild bleibt bis dahin gestreckt stehen
      if (key === this.shownKey && inkKey(view.docId, view.pageId) === this.shownInk) this.place(rect, size, false);
      jobs.push(this.renderJob(proxy, view.docId, view.source, scale));
    }
    // Vorausrendern: nächste und vorige Seite
    for (const neighbour of view.neighbours) {
      if (neighbour.kind === 'pdf' && neighbour.index >= proxy.numPages) continue;
      jobs.push(this.prefetchJob(proxy, view.docId, neighbour));
    }
    this.scheduler.setJobs('main', jobs);
  }

  private renderJob(proxy: PDFDocumentProxy, docId: string, source: PageSource, scale: number): RenderJob {
    const key = pageKey(docId, source);
    return {
      key: `${key}@${scale.toFixed(4)}`,
      run: async (signal) => {
        const canvas = await renderSourceCanvas(proxy, source, scale, signal);
        if (!canvas) return;
        canvas.className = 'present-canvas';
        const size = this.sizes.get(key)!;
        const wanted = this.wanted;
        // Nur zeigen, wenn die Seite noch gewünscht ist (sonst bleibt sie im Cache)
        if (wanted && pageKey(wanted.docId, wanted.source) === key) this.display(key, canvas, this.rectFor(size, wanted), size, wanted);
        this.cache.set(key, { canvas, scale });
      },
    };
  }

  private prefetchJob(proxy: PDFDocumentProxy, docId: string, source: PageSource): RenderJob {
    const key = pageKey(docId, source);
    return {
      key: `prefetch:${key}`,
      run: async (signal) => {
        const size = await this.pageSize(proxy, docId, source);
        if (!size || signal.aborted) return;
        const scale = this.deviceScale(size, this.rectFor(size, null));
        const cached = this.cache.peek(key);
        if (cached && closeTo(cached.scale, scale)) return;
        const canvas = await renderSourceCanvas(proxy, source, scale, signal);
        if (!canvas) return;
        canvas.className = 'present-canvas';
        this.cache.set(key, { canvas, scale });
      },
    };
  }

  /** Tauscht das Seitenbild aus und zeichnet die Striche dazu. */
  private display(key: string, canvas: HTMLCanvasElement, rect: Rect, size: Size, view: ShownView): void {
    const ink = inkKey(view.docId, view.pageId);
    const keyChanged = key !== this.shownKey || ink !== this.shownInk;
    if (ink !== this.shownInk) this.laser.clear();
    if (keyChanged) this.dropDetail();
    this.shownInk = ink;
    if (canvas !== this.shownCanvas) {
      const old = this.shownCanvas;
      this.box.prepend(canvas);
      this.shownCanvas = canvas;
      // Das alte Bild freigeben, falls es nicht mehr im Cache liegt
      if (old && old !== canvas) {
        old.remove();
        if (![...this.cachedCanvases()].includes(old)) releaseCanvas(old);
      }
    }
    this.shownKey = key;
    this.box.hidden = false;
    this.place(rect, size, keyChanged);
    this.releaseForgotten();
    this.schedulePreview();
  }

  private *cachedCanvases(): Iterable<HTMLCanvasElement> {
    for (const key of [...this.sizes.keys()]) {
      const entry = this.cache.peek(key);
      if (entry) yield entry.canvas;
    }
  }

  /** Lage und Größe der Seite setzen; Zeichenebene bei Bedarf neu zeichnen. */
  private place(rect: Rect, size: Size, redrawInk: boolean): void {
    const previous = this.placed?.rect;
    const moved = !previous || previous.left !== rect.left || previous.top !== rect.top || previous.width !== rect.width || previous.height !== rect.height;
    this.placed = { rect, size };
    const style = this.box.style;
    style.left = `${rect.left}px`;
    style.top = `${rect.top}px`;
    style.width = `${rect.width}px`;
    style.height = `${rect.height}px`;
    this.laser.refresh();
    this.placeRuler();
    if (this.settings.fit === 'view') {
      if (moved || !this.detail) this.scheduleDetail();
    } else {
      this.dropDetail();
    }
    const key = this.shownInk;
    if (!key) return;
    clearTimeout(this.inkTimer);
    // Ausschnitt: Beim Zoomen ändert sich die Größe laufend – die Zeichenebene wird so lange
    // gestreckt und erst danach in der neuen Größe gezeichnet
    if (this.settings.fit === 'view' && !redrawInk && moved) {
      this.inkTimer = window.setTimeout(() => this.resizeInk(rect, size, false), DETAIL_DELAY_MS);
    } else {
      this.resizeInk(rect, size, redrawInk);
    }
  }

  /** Lineal bzw. Geodreieck auf die gezeigte Seite legen (oder entfernen, wenn es woanders liegt) */
  private placeRuler(): void {
    const ruler = this.rulerShown;
    const placed = this.placed;
    if (!ruler || !placed || inkKey(ruler.docId, ruler.pageId) !== this.shownInk) {
      this.ruler.element.remove();
      return;
    }
    if (this.ruler.element.parentElement !== this.box) this.box.append(this.ruler.element);
    this.ruler.place(ruler.pose, placed.rect.width / placed.size.width);
  }

  private resizeInk(rect: Rect, size: Size, redraw: boolean): void {
    const key = this.shownInk;
    if (!key) return;
    const resized = this.ink.resize(rect.width, rect.height, rect.width / size.width);
    if (resized || redraw) this.ink.redraw(this.strokes.get(key) ?? [], this.liveFor(key));
  }

  /**
   * Ausschnitt: Nach einer kurzen Pause wird der sichtbare Teil der Seite in voller
   * Bildschirmauflösung gerendert und über das Grundbild gelegt (das Grundbild hat nur die
   * Auflösung „ganze Seite“ und wäre vergrößert unscharf).
   */
  private scheduleDetail(): void {
    this.dropDetail();
    this.detailTimer = window.setTimeout(() => void this.renderDetail(), DETAIL_DELAY_MS);
  }

  private dropDetail(): void {
    clearTimeout(this.detailTimer);
    if (!this.detail) return;
    this.detail.abort.abort();
    releaseCanvas(this.detail.canvas);
    this.detail = null;
  }

  private async renderDetail(): Promise<void> {
    const view = this.wanted;
    const placed = this.placed;
    const base = this.shownKey ? this.cache.peek(this.shownKey) : undefined;
    if (!view || !placed || this.settings.fit !== 'view') return;
    const { rect, size } = placed;
    const dpr = outputScale(this.stage.clientWidth, this.stage.clientHeight);
    const scale = (rect.width / size.width) * dpr; // Geräte-Pixel pro PDF-Punkt
    if (base && base.scale >= scale * 0.98) return; // Grundbild ist scharf genug
    // Sichtbarer Teil der Seite (CSS-Pixel relativ zur Seite)
    const left = Math.max(0, -rect.left);
    const top = Math.max(0, -rect.top);
    const right = Math.min(rect.width, this.stage.clientWidth - rect.left);
    const bottom = Math.min(rect.height, this.stage.clientHeight - rect.top);
    if (right <= left || bottom <= top) return;
    const proxy = await this.proxy(view.docId);
    if (!proxy || this.wanted !== view || this.placed !== placed) return;
    const abort = new AbortController();
    const canvas = document.createElement('canvas');
    canvas.className = 'present-detail';
    this.detail = { canvas, abort };
    const rendered = await renderSourceRegion(
      proxy,
      view.source,
      scale,
      { left: left * dpr, top: top * dpr, width: (right - left) * dpr, height: (bottom - top) * dpr },
      canvas,
      abort.signal,
    ).catch((error: unknown) => {
      console.error('Ausschnitt konnte nicht gerendert werden', error);
      return false;
    });
    if (!rendered || this.detail?.canvas !== canvas) return;
    canvas.style.left = `${left}px`;
    canvas.style.top = `${top}px`;
    canvas.style.width = `${right - left}px`;
    canvas.style.height = `${bottom - top}px`;
    // Über dem Grundbild, unter den Zeichnungen
    if (this.shownCanvas) this.shownCanvas.after(canvas);
    else this.box.prepend(canvas);
    this.schedulePreview();
  }

  /** Lage in ganzen CSS-Pixeln, damit das Bild scharf bleibt. `view === null`: ohne Scrollstand und Ausschnitt. */
  private rectFor(size: Size, view: ShownView | null): Rect {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    const fit = this.settings.fit;
    const r =
      fit === 'view'
        ? view?.region
          ? fitRegion(size.width, size.height, view.region, w, h)
          : fitPage(size.width, size.height, w, h, 'page')
        : fitPage(size.width, size.height, w, h, fit, view?.focus ?? 0);
    return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
  }

  /** Volle Bildschirmauflösung (Pixeldichte berücksichtigt, begrenzt wie in der Seitenansicht). */
  private deviceScale(size: Size, rect: Rect): number {
    return (rect.width / size.width) * outputScale(rect.width, rect.height);
  }

  private proxy(docId: string): Promise<PDFDocumentProxy | null> {
    const entry = this.docs.get(docId);
    if (!entry) return Promise.resolve(null);
    entry.proxy ??= entry.file.arrayBuffer().then((buffer) => loadPdf(new Uint8Array(buffer)));
    return entry.proxy.catch((error: unknown) => {
      console.error('PDF konnte im Präsentationsfenster nicht geöffnet werden', error);
      return null;
    });
  }

  private async pageSize(proxy: PDFDocumentProxy, docId: string, source: PageSource): Promise<Size | null> {
    const key = pageKey(docId, source);
    const known = this.sizes.get(key);
    if (known) return known;
    if (source.kind === 'blank') {
      const size = { width: source.width, height: source.height };
      this.sizes.set(key, size);
      return size;
    }
    try {
      const page = await proxy.getPage(source.index + 1);
      const vp = page.getViewport({ scale: 1, rotation: viewRotation(page, sourceRotation(source)) });
      const size = { width: vp.width, height: vp.height };
      this.sizes.set(key, size);
      return size;
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  /** Dokumente, die in der Bedienansicht geschlossen wurden und nicht mehr zu sehen sind, freigeben. */
  private releaseForgotten(): void {
    const showing = this.shownKey?.split(':')[0];
    const wanted = this.wanted?.docId;
    for (const [id, entry] of this.docs) {
      if (!entry.forgotten || id === showing || id === wanted) continue;
      this.docs.delete(id);
      for (const key of [...this.sizes.keys()]) {
        if (!key.startsWith(`${id}:`)) continue;
        this.sizes.delete(key);
        this.cache.delete(key);
      }
      void entry.proxy?.then((proxy) => proxy.loadingTask.destroy()).catch(() => undefined);
    }
  }
}

function closeTo(a: number, b: number): boolean {
  return Math.abs(a - b) / b < 0.01;
}
