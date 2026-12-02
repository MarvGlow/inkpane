import { h } from '../app/dom';
import { outputScale, releaseCanvas } from '../pdf/render-page';
import { drawStroke } from './draw';
import { darkInkColor } from './page-theme';
import type { InkDocument } from './ink-document';
import type { Bounds as StrokeBounds, Stroke, StrokeTool } from './stroke';
import { elementBounds, objectBounds, type InkElement, type PageObject } from './objects';
import { drawComposite, drawObject, splitLayers } from './compose';

function overlaps(a: StrokeBounds, b: StrokeBounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

/** Vereinigung zweier Bereiche (`null` = ganze Seite) */
export function unionBounds(a: StrokeBounds | null, b: StrokeBounds | null): StrokeBounds | null {
  if (!a || !b) return null;
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
}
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
  /** Dunkle Seitendarstellung: Stiftstriche in umgerechneter Farbe */
  private dark = false;
  /** Die Seite hat Objekte (Textmarker über Objekten liegen dann auf der Stift-Ebene) */
  private hasObjects = false;

  constructor() {
    this.element = h('div', { class: 'ink-layer' });
  }

  /** Dunkle Seitendarstellung ein/aus; gibt zurück, ob neu gezeichnet werden muss. */
  setDark(dark: boolean): boolean {
    if (dark === this.dark) return false;
    this.dark = dark;
    return true;
  }

  private draw(ctx: CanvasRenderingContext2D, stroke: Stroke): ReturnType<typeof drawStroke> {
    return drawStroke(ctx, stroke, this.scale, this.dark && stroke.tool === 'pen' ? darkInkColor(stroke.color) : stroke.color);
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

  /**
   * Zeichnet die fertigen Striche und Objekte neu und ggf. den entstehenden Strich auf der
   * Live-Ebene. Aufteilung auf die Ebenen siehe `splitLayers` (ink/compose.ts).
   */
  redraw(elements: readonly InkElement[], live?: Stroke, region?: StrokeBounds): void {
    // Nur ein Bereich (PDF-Punkte, z. B. beim Radieren): löschen und nur die Elemente zeichnen,
    // die ihn berühren – auf vollen Seiten viel schneller als alles neu zu zeichnen
    const clip = region ? this.deviceRect(region) : null;
    const { under, over, hasObjects } = splitLayers(elements);
    this.hasObjects = hasObjects;
    const content = { highlighter: under, pen: over };
    for (const tool of ['highlighter', 'pen'] as const) {
      if (content[tool].length === 0) {
        this.release(tool);
        continue;
      }
      const { ctx } = this.ensure(tool);
      if (clip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(clip.x, clip.y, clip.w, clip.h);
        ctx.clip();
        ctx.clearRect(clip.x, clip.y, clip.w, clip.h);
      } else {
        ctx.clearRect(0, 0, this.width, this.height);
      }
    }
    const touches = (e: InkElement): boolean => !region || overlaps(elementBounds(e), region);
    const highlighter = this.canvases.get('highlighter');
    if (highlighter) for (const stroke of under) if (touches(stroke)) this.draw(highlighter.ctx, stroke);
    const pen = this.canvases.get('pen');
    if (pen) {
      if (hasObjects) drawComposite(pen.ctx, region ? over.filter(touches) : over, this.scale, this.dark);
      else for (const stroke of over) if (touches(stroke)) this.draw(pen.ctx, stroke as Stroke);
    }
    if (clip) for (const tool of ['highlighter', 'pen'] as const) this.canvases.get(tool)?.ctx.restore();
    if (live) this.drawLive(live);
  }

  /** Bereich in PDF-Punkten → ganze Geräte-Pixel (etwas größer, wegen Kantenglättung) */
  private deviceRect(b: StrokeBounds): { x: number; y: number; w: number; h: number } {
    const x = Math.max(0, Math.floor(b.minX * this.scale) - 2);
    const y = Math.max(0, Math.floor(b.minY * this.scale) - 2);
    const right = Math.min(this.width, Math.ceil(b.maxX * this.scale) + 2);
    const bottom = Math.min(this.height, Math.ceil(b.maxY * this.scale) + 2);
    return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
  }

  /** Zeichnet den entstehenden Strich komplett neu auf der Live-Ebene. */
  drawLive(stroke: Stroke): void {
    clearTimeout(this.liveTimer);
    const { ctx } = this.ensureLive(stroke.tool);
    this.clearLive(ctx);
    this.liveBounds = this.draw(ctx, stroke);
  }

  /** Leert die Live-Ebene (ohne den Strich zu übernehmen). */
  clearLiveLayer(): void {
    const live = this.canvases.get('live');
    if (live) this.clearLive(live.ctx);
  }

  /**
   * Vorschau eines Objekts, das gerade aufgezogen wird (Live-Ebene). Ohne Objekt wird die
   * Vorschau entfernt.
   */
  drawLiveObject(obj: PageObject | null): void {
    clearTimeout(this.liveTimer);
    if (!obj) {
      this.clearLiveLayer();
      this.liveTimer = window.setTimeout(() => this.release('live'), LIVE_KEEP_MS);
      return;
    }
    const { ctx } = this.ensureLive('pen');
    this.clearLive(ctx);
    drawObject(ctx, obj, this.scale, this.dark);
    this.liveBounds = this.deviceRect(objectBounds(obj));
  }

  /** Übernimmt den fertigen Strich auf die Ebene seines Werkzeugs und leert die Live-Ebene. */
  commitLive(stroke: Stroke): void {
    // Mit Objekten liegt ein neuer Textmarker-Strich über ihnen, also auf der Stift-Ebene
    if (this.hasObjects && stroke.tool === 'highlighter') drawComposite(this.ensure('pen').ctx, [stroke], this.scale, this.dark);
    else this.draw(this.ensure(stroke.tool).ctx, stroke);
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
    // Mit Objekten liegt der Textmarker obenauf, sonst verschwände er unter einem Objekt
    const below = highlight && !this.hasObjects;
    if (below && pen && entry.canvas.nextElementSibling !== pen) this.element.insertBefore(entry.canvas, pen);
    if (!below && this.element.lastElementChild !== entry.canvas) this.element.append(entry.canvas);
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
  /** Seiten, die im nächsten Frame neu gezeichnet werden, mit Bereich (`null` = ganze Seite) */
  private readonly pendingRedraw = new Map<number, StrokeBounds | null>();
  private redrawFrame = 0;
  private dark = false;

  constructor(
    private readonly host: PageHost,
    private readonly ink: InkDocument,
  ) {
    // Gebündelt einmal pro Frame und möglichst nur der geänderte Bereich: Beim Radieren ändert
    // sich eine Seite oft mehrmals je Bewegung; alles neu zu zeichnen hätte den Stift ausgebremst
    this.unsubscribe = ink.onPageChanged((page, region) => this.scheduleRedraw(page, region ?? null));
  }

  private scheduleRedraw(page: number, region: StrokeBounds | null): void {
    this.pendingRedraw.set(page, this.pendingRedraw.has(page) ? unionBounds(this.pendingRedraw.get(page)!, region) : region);
    if (this.redrawFrame) return;
    this.redrawFrame = requestAnimationFrame(() => {
      this.redrawFrame = 0;
      const pages = [...this.pendingRedraw];
      this.pendingRedraw.clear();
      for (const [p, r] of pages) this.redrawPage(p, r ?? undefined);
    });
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
      layer.setDark(this.dark);
      this.layers.set(page, layer);
    }
    // Kein z-index (sonst eigener Stapelkontext und der Textmarker könnte nicht mit der Seite
    // multiplizieren): Die Ebene liegt als letztes Kind über dem PDF-Canvas, das die
    // Seitenansicht stets vorne einfügt.
    if (layer.element.parentElement !== slot) slot.append(layer.element);
    const size = this.host.pageCssSize(page);
    if (layer.resize(size.width, size.height, this.host.cssPerPoint(page))) layer.redraw(this.ink.elements(page), this.live.get(page));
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

  /** Vorschau eines Objekts, das gerade aufgezogen wird (`null`: Vorschau entfernen). */
  previewObject(page: number, obj: PageObject | null): void {
    (obj ? this.ensure(page) : this.layers.get(page))?.drawLiveObject(obj);
  }

  /**
   * Die Seitenfolge hat sich geändert: Alle Ebenen freigeben, die Seitenansicht legt danach die
   * sichtbaren neu an (Positionen haben sich verschoben).
   */
  reset(): void {
    for (const layer of this.layers.values()) layer.destroy();
    this.layers.clear();
  }

  /** Dunkle Seitendarstellung ein/aus: Stiftstriche in umgerechneter Farbe neu zeichnen. */
  setDark(dark: boolean): void {
    this.dark = dark;
    for (const [page, layer] of this.layers) if (layer.setDark(dark)) this.redrawPage(page);
  }

  redrawPage(page: number, region?: StrokeBounds): void {
    this.layers.get(page)?.redraw(this.ink.elements(page), this.live.get(page), region);
  }

  destroy(): void {
    this.unsubscribe();
    cancelAnimationFrame(this.redrawFrame);
    this.pendingRedraw.clear();
    this.live.clear();
    this.liveListeners.clear();
    for (const layer of this.layers.values()) layer.destroy();
    this.layers.clear();
  }
}
