import type { PDFDocumentProxy } from 'pdfjs-dist';
import { h } from '../app/dom';
import { PageInkLayer } from '../ink/ink-overlay';
import type { Stroke } from '../ink/stroke';
import { LruCache } from '../pdf/lru';
import { loadPdf } from '../pdf/pdfjs';
import { outputScale, releaseCanvas, renderSourceCanvas } from '../pdf/render-page';
import { sourceKey, type PageSource } from '../pdf/page-source';
import { RenderScheduler, type RenderJob } from '../pdf/render-scheduler';
import { DEFAULT_SETTINGS, fitPage, type PresentSettings, type Rect, type ShownView, type ToPresentation } from './protocol';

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
  private readonly strokes = new Map<string, Stroke[]>();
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

  constructor(private readonly stage: HTMLElement) {
    this.box = h('div', { class: 'present-page', hidden: true }, this.ink.element);
    stage.append(this.box);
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
      case 'ink': {
        const key = inkKey(message.docId, message.pageId);
        this.strokes.clear(); // nur die zuletzt gemeldete Seite ist von Belang
        this.strokes.set(key, message.strokes);
        if (key === this.shownInk) this.ink.redraw(message.strokes, this.liveFor(key));
        break;
      }
      case 'live': {
        const key = inkKey(message.docId, message.pageId);
        this.live = message.stroke ? { key, stroke: message.stroke } : null;
        if (key !== this.shownInk) break;
        if (message.stroke) this.ink.drawLive(message.stroke);
        else this.ink.clearLiveLayer();
        break;
      }
      case 'settings':
        this.settings = message.settings;
        this.applySettings();
        void this.update();
        break;
      case 'close':
        break; // erledigt present-main.ts
    }
  }

  private applySettings(): void {
    document.documentElement.style.setProperty('--present-border', this.settings.border);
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
      this.shownKey = null;
      this.shownInk = null;
      this.releaseForgotten();
      return;
    }
    const proxy = await this.proxy(view.docId);
    if (!proxy || seq !== this.seq) return;
    const size = await this.pageSize(proxy, view.docId, view.source);
    if (!size || seq !== this.seq) return;

    const key = pageKey(view.docId, view.source);
    const rect = this.rectFor(size, view.focus);
    const scale = this.deviceScale(size, rect);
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
        if (wanted && pageKey(wanted.docId, wanted.source) === key) this.display(key, canvas, this.rectFor(size, wanted.focus), size, wanted);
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
        const scale = this.deviceScale(size, this.rectFor(size, 0));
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
  }

  private *cachedCanvases(): Iterable<HTMLCanvasElement> {
    for (const key of [...this.sizes.keys()]) {
      const entry = this.cache.peek(key);
      if (entry) yield entry.canvas;
    }
  }

  /** Lage und Größe der Seite setzen; Zeichenebene bei Bedarf neu zeichnen. */
  private place(rect: Rect, size: Size, redrawInk: boolean): void {
    const style = this.box.style;
    style.left = `${rect.left}px`;
    style.top = `${rect.top}px`;
    style.width = `${rect.width}px`;
    style.height = `${rect.height}px`;
    const key = this.shownInk;
    if (!key) return;
    const resized = this.ink.resize(rect.width, rect.height, rect.width / size.width);
    if (resized || redrawInk) this.ink.redraw(this.strokes.get(key) ?? [], this.liveFor(key));
  }

  /** Lage in ganzen CSS-Pixeln, damit das Bild scharf bleibt. */
  private rectFor(size: Size, focus: number): Rect {
    const r = fitPage(size.width, size.height, this.stage.clientWidth, this.stage.clientHeight, this.settings.fit, focus);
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
      const vp = (await proxy.getPage(source.index + 1)).getViewport({ scale: 1 });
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
