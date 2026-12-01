import { h } from '../app/dom';
import { outputScale, releaseCanvas } from '../pdf/render-page';
import { drawStroke } from './draw';
import type { InkDocument } from './ink-document';
import type { Stroke, StrokeTool } from './stroke';
import { HIGHLIGHTER_OPACITY } from './tools';

/**
 * Live-Ebene mit `desynchronized` (Low-Latency-Canvas in Chromium): Der entstehende Strich
 * erscheint, ohne auf den nächsten Frame der Seite zu warten. Nur ein Hinweis an den Browser.
 */
const LOW_LATENCY = lowLatencyEnabled();

/** Testschalter: `?lowlatency=0` in der Adresse schaltet den Low-Latency-Canvas ab. */
function lowLatencyEnabled(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('lowlatency') !== '0';
  } catch {
    return true;
  }
}

/** Die Live-Ebene wird so lange nach dem letzten Strich behalten (Neuanlegen kostet Zeit) */
const LIVE_KEEP_MS = 4000;

/** Was die Zeichenebenen von der Seitenansicht brauchen. */
export interface PageHost {
  pageElement(index: number): HTMLElement | undefined;
  /** CSS-Pixel pro PDF-Punkt der Seite im aktuellen Layout */
  cssPerPoint(index: number): number;
  pageCssSize(index: number): { width: number; height: number };
}

interface InkCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

type CanvasKind = StrokeTool | 'live';
type Bounds = ReturnType<typeof drawStroke>;

/**
 * Zeichenebene einer Seite mit bis zu drei Canvas: Textmarker (multiplizierend,
 * halbtransparent), Stift und die Live-Ebene für den Strich, der gerade entsteht.
 * Ein Canvas wird **erst angelegt, wenn es gebraucht wird** – ein Canvas in voller
 * Bildschirmauflösung kostet auf dem Surface schnell 30–60 MB, und bei jedem Zoom müssten alle
 * neu angelegt werden.
 *
 * Der entstehende Strich wird bei jeder Bewegung auf der Live-Ebene **komplett neu**
 * gezeichnet (gelöscht wird nur sein Rechteck). So ist er schon während des Zeichnens
 * vollständig geglättet; am Ende wandert er einmal auf die Ebene seines Werkzeugs.
 */
export class PageInkLayer {
  readonly element: HTMLDivElement;
  private readonly canvases = new Map<CanvasKind, InkCanvas>();
  private width = 0;
  private height = 0;
  private cssWidth = 0;
  private cssHeight = 0;
  private liveBounds: Bounds = null;
  private liveTimer = 0;
  /** Geräte-Pixel pro PDF-Punkt */
  scale = 1;

  constructor() {
    this.element = h('div', { class: 'ink-layer' });
  }

  /** Merkt sich die neue Größe; gibt zurück, ob neu gezeichnet werden muss. */
  resize(cssWidth: number, cssHeight: number, cssPerPoint: number): boolean {
    if (cssWidth === this.cssWidth && cssHeight === this.cssHeight) return false;
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    const dpr = outputScale(cssWidth, cssHeight);
    this.width = Math.max(1, Math.round(cssWidth * dpr));
    this.height = Math.max(1, Math.round(cssHeight * dpr));
    this.scale = cssPerPoint * (this.width / Math.max(1, cssWidth));
    for (const { canvas } of this.canvases.values()) {
      canvas.width = this.width;
      canvas.height = this.height;
    }
    this.liveBounds = null;
    return true;
  }

  /** Zeichnet die fertigen Striche neu und ggf. den entstehenden auf der Live-Ebene. */
  redraw(strokes: readonly Stroke[], live?: Stroke): void {
    for (const tool of ['highlighter', 'pen'] as const) {
      if (!strokes.some((s) => s.tool === tool)) {
        this.release(tool);
        continue;
      }
      this.ensure(tool).ctx.clearRect(0, 0, this.width, this.height);
    }
    for (const stroke of strokes) drawStroke(this.ensure(stroke.tool).ctx, stroke, this.scale);
    if (live) this.drawLive(live);
  }

  /** Zeichnet den entstehenden Strich komplett neu auf der Live-Ebene. */
  drawLive(stroke: Stroke): void {
    clearTimeout(this.liveTimer);
    const { ctx } = this.ensureLive(stroke.tool);
    this.clearLive(ctx);
    this.liveBounds = drawStroke(ctx, stroke, this.scale);
  }

  /** Leert die Live-Ebene (ohne den Strich zu übernehmen). */
  clearLiveLayer(): void {
    const live = this.canvases.get('live');
    if (live) this.clearLive(live.ctx);
  }

  /** Übernimmt den fertigen Strich auf die Ebene seines Werkzeugs und leert die Live-Ebene. */
  commitLive(stroke: Stroke): void {
    drawStroke(this.ensure(stroke.tool).ctx, stroke, this.scale);
    const live = this.canvases.get('live');
    if (live) this.clearLive(live.ctx);
    clearTimeout(this.liveTimer);
    this.liveTimer = window.setTimeout(() => this.release('live'), LIVE_KEEP_MS);
  }

  destroy(): void {
    clearTimeout(this.liveTimer);
    for (const kind of [...this.canvases.keys()]) this.release(kind);
    this.element.remove();
  }

  private clearLive(ctx: CanvasRenderingContext2D): void {
    const b = this.liveBounds;
    if (b) ctx.clearRect(b.x, b.y, b.w, b.h);
    else ctx.clearRect(0, 0, this.width, this.height);
    this.liveBounds = null;
  }

  /** Live-Ebene; beim Textmarker liegt sie unter dem Stift und sieht aus wie dessen Ebene. */
  private ensureLive(tool: StrokeTool): InkCanvas {
    const entry = this.canvases.get('live') ?? this.create('live');
    const highlight = tool === 'highlighter';
    entry.canvas.classList.toggle('ink-highlight', highlight);
    entry.canvas.style.opacity = highlight ? String(HIGHLIGHTER_OPACITY) : '';
    const pen = this.canvases.get('pen')?.canvas;
    if (highlight && pen && entry.canvas.nextElementSibling !== pen) this.element.insertBefore(entry.canvas, pen);
    if (!highlight && this.element.lastElementChild !== entry.canvas) this.element.append(entry.canvas);
    return entry;
  }

  private ensure(tool: StrokeTool): InkCanvas {
    return this.canvases.get(tool) ?? this.create(tool);
  }

  private create(kind: CanvasKind): InkCanvas {
    const canvas = h('canvas', { class: `ink-canvas ink-${kind === 'highlighter' ? 'highlight' : kind}` });
    canvas.width = this.width;
    canvas.height = this.height;
    let ctx: CanvasRenderingContext2D;
    if (kind === 'live') {
      ctx = canvas.getContext('2d', LOW_LATENCY ? { desynchronized: true } : undefined)!;
      this.element.append(canvas);
    } else if (kind === 'highlighter') {
      canvas.style.opacity = String(HIGHLIGHTER_OPACITY);
      ctx = canvas.getContext('2d')!;
      this.element.prepend(canvas); // Textmarker ganz unten
    } else {
      ctx = canvas.getContext('2d')!;
      const live = this.canvases.get('live')?.canvas;
      // Stift über dem Textmarker, aber unter einer Live-Ebene des Stifts
      if (live && !live.classList.contains('ink-highlight')) this.element.insertBefore(canvas, live);
      else this.element.append(canvas);
    }
    const entry = { canvas, ctx };
    this.canvases.set(kind, entry);
    return entry;
  }

  private release(kind: CanvasKind): void {
    const entry = this.canvases.get(kind);
    if (!entry) return;
    releaseCanvas(entry.canvas);
    this.canvases.delete(kind);
    if (kind === 'live') this.liveBounds = null;
  }
}

/**
 * Verwaltet die Zeichenebenen der Seiten im sichtbaren Bereich (plus Vorlauf). Ebenen anderer
 * Seiten werden freigegeben; die Striche selbst liegen im `InkDocument`.
 */
export class InkOverlay {
  private readonly layers = new Map<number, PageInkLayer>();
  /** Striche, die gerade entstehen (noch nicht im Dokument), je Seite */
  private readonly live = new Map<number, Stroke>();
  private readonly liveListeners = new Set<(page: number) => void>();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly host: PageHost,
    private readonly ink: InkDocument,
  ) {
    this.unsubscribe = ink.onPageChanged((page) => this.redrawPage(page));
  }

  /** Hält Ebenen genau für die Seiten `first`…`last` bereit und passt ihre Größe an. */
  sync(first: number, last: number): void {
    for (const [page, layer] of this.layers) {
      if (page < first || page > last) {
        layer.destroy();
        this.layers.delete(page);
      }
    }
    for (let page = first; page <= last; page++) this.ensure(page);
  }

  /** Ebene einer Seite (wird bei Bedarf angelegt). */
  ensure(page: number): PageInkLayer | undefined {
    const slot = this.host.pageElement(page);
    if (!slot) return undefined;
    let layer = this.layers.get(page);
    if (!layer) {
      layer = new PageInkLayer();
      this.layers.set(page, layer);
    }
    // Kein z-index (sonst eigener Stapelkontext und der Textmarker könnte nicht mit der Seite
    // multiplizieren): Die Ebene liegt als letztes Kind über dem PDF-Canvas, das die
    // Seitenansicht stets vorne einfügt.
    if (layer.element.parentElement !== slot) slot.append(layer.element);
    const size = this.host.pageCssSize(page);
    if (layer.resize(size.width, size.height, this.host.cssPerPoint(page))) layer.redraw(this.ink.strokes(page), this.live.get(page));
    return layer;
  }

  /** Zeichnet den entstehenden Strich (komplett, geglättet) auf der Live-Ebene der Seite. */
  drawLive(page: number, stroke: Stroke): void {
    this.live.set(page, stroke);
    this.ensure(page)?.drawLive(stroke);
    for (const listener of this.liveListeners) listener(page);
  }

  /** Der Strich, der auf der Seite gerade entsteht (falls vorhanden). */
  liveStroke(page: number): Stroke | undefined {
    return this.live.get(page);
  }

  /** Meldet, wenn sich der entstehende Strich einer Seite ändert oder endet. */
  onLiveChanged(listener: (page: number) => void): () => void {
    this.liveListeners.add(listener);
    return () => this.liveListeners.delete(listener);
  }

  /**
   * Der entstehende Strich ist fertig: Er wandert auf die Ebene seines Werkzeugs. Danach wird
   * er (ohne erneutes Zeichnen) ins Dokument übernommen.
   */
  endLive(page: number): void {
    const stroke = this.live.get(page);
    this.live.delete(page);
    if (stroke && stroke.points.length > 0) this.ensure(page)?.commitLive(stroke);
    for (const listener of this.liveListeners) listener(page);
  }

  /** Der entstehende Strich wird verworfen (z. B. zweiter Finger bei „Mit Finger zeichnen“). */
  cancelLive(page: number): void {
    if (!this.live.delete(page)) return;
    this.layers.get(page)?.clearLiveLayer();
    for (const listener of this.liveListeners) listener(page);
  }

  /**
   * Die Seitenfolge hat sich geändert: Alle Ebenen freigeben, die Seitenansicht legt danach die
   * sichtbaren neu an (Positionen haben sich verschoben).
   */
  reset(): void {
    for (const layer of this.layers.values()) layer.destroy();
    this.layers.clear();
  }

  redrawPage(page: number): void {
    this.layers.get(page)?.redraw(this.ink.strokes(page), this.live.get(page));
  }

  destroy(): void {
    this.unsubscribe();
    this.live.clear();
    this.liveListeners.clear();
    for (const layer of this.layers.values()) layer.destroy();
    this.layers.clear();
  }
}
