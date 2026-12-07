import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PATTERN_STYLES, PATTERN_WEIGHTS, PATTERN_WIDTH, patternLines, sourceRotation, viewRotation, type PageSource, type PatternLine, type PatternWeight } from './page-source';

/**
 * Obergrenze für die Pixelzahl eines Seiten-Canvas (16 MP ≈ 64 MB). Bei sehr hohem Zoom wird
 * dann mit geringerer Auflösung gerendert; Kachel-Rendering folgt bei Bedarf in Etappe 7.
 */
export const MAX_CANVAS_PIXELS = 16_777_216;

/** Geräte-Pixel pro CSS-Pixel für eine Seite dieser CSS-Größe, begrenzt durch MAX_CANVAS_PIXELS. */
export function outputScale(cssWidth: number, cssHeight: number, devicePixelRatio = window.devicePixelRatio || 1): number {
  const area = cssWidth * cssHeight;
  if (area <= 0) return devicePixelRatio;
  return Math.min(devicePixelRatio, Math.sqrt(MAX_CANVAS_PIXELS / area));
}

/**
 * Rendert eine Seite in ein neues Canvas. `scale` sind Geräte-Pixel pro PDF-Punkt.
 * Gibt `null` zurück, wenn der Auftrag abgebrochen wurde.
 */
export async function renderPageCanvas(
  proxy: PDFDocumentProxy,
  pageIndex: number,
  scale: number,
  signal: AbortSignal,
  /** Zusätzliche Drehung (Grad, „Seite drehen“) */
  rotation = 0,
): Promise<HTMLCanvasElement | null> {
  const page = await proxy.getPage(pageIndex + 1);
  if (signal.aborted) return null;

  const viewport = page.getViewport({ scale, rotation: viewRotation(page, rotation) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const task = page.render({ canvas, viewport });
  const abort = (): void => task.cancel();
  signal.addEventListener('abort', abort, { once: true });
  try {
    await task.promise;
  } catch (error) {
    canvas.width = canvas.height = 0;
    if (signal.aborted) return null;
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
  return signal.aborted ? null : canvas;
}

/**
 * Rendert nur einen Ausschnitt einer Seite in `canvas` (Präsentations-Zoom). `scale`: Geräte-Pixel
 * pro PDF-Punkt; `clip`: Ausschnitt in Geräte-Pixeln der so skalierten Seite. Gibt zurück, ob
 * fertig gerendert wurde (nicht abgebrochen).
 */
export async function renderPageRegion(
  proxy: PDFDocumentProxy,
  pageIndex: number,
  scale: number,
  clip: { left: number; top: number; width: number; height: number },
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  rotation = 0,
): Promise<boolean> {
  const page = await proxy.getPage(pageIndex + 1);
  if (signal.aborted) return false;
  const viewport = page.getViewport({ scale, rotation: viewRotation(page, rotation), offsetX: -Math.floor(clip.left), offsetY: -Math.floor(clip.top) });
  canvas.width = Math.max(1, Math.ceil(clip.width));
  canvas.height = Math.max(1, Math.ceil(clip.height));
  const task = page.render({ canvas, viewport });
  const abort = (): void => task.cancel();
  signal.addEventListener('abort', abort, { once: true });
  try {
    await task.promise;
  } catch (error) {
    canvas.width = canvas.height = 0;
    if (signal.aborted) return false;
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
  if (signal.aborted) {
    canvas.width = canvas.height = 0;
    return false;
  }
  return true;
}

type BlankSource = Extract<PageSource, { kind: 'blank' }>;

/**
 * Lage einer Musterlinie in Geräte-Pixeln, auf das Pixelraster gelegt: Eine Linie mit ungerader
 * Breite liegt auf der Pixelmitte, sonst auf der Kante. Ohne das verteilt sich eine dünne Linie
 * auf zwei Pixelreihen und wirkt (v. a. auf großen Bildschirmen) unscharf.
 */
export function snapLine(position: number, lineWidth: number): number {
  return lineWidth % 2 === 1 ? Math.floor(position) + 0.5 : Math.round(position);
}

/** Linienbreite der Muster in ganzen Geräte-Pixeln */
export function patternLineWidth(scale: number, width = PATTERN_WIDTH): number {
  return Math.max(1, Math.round(width * scale));
}

/**
 * Zeichnet eine leere Seite (weiß, ggf. kariert oder liniert) in `ctx`. `scale`: Geräte-Pixel pro
 * PDF-Punkt; `left`/`top`: Versatz des Ausschnitts in Geräte-Pixeln (0 = ganze Seite).
 */
function drawBlank(ctx: CanvasRenderingContext2D, source: BlankSource, scale: number, left = 0, top = 0): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const lines = patternLines(source.width, source.height, source.background);
  // Nach Gewicht gruppiert: feine Linien zuerst, Achsen obenauf
  for (const weight of PATTERN_WEIGHTS) {
    const group = lines.filter((l) => (l.weight ?? 'normal') === weight);
    if (group.length > 0) drawPatternLines(ctx, group, weight, scale, left, top);
  }
}

function drawPatternLines(ctx: CanvasRenderingContext2D, lines: readonly PatternLine[], weight: PatternWeight, scale: number, left: number, top: number): void {
  const style = PATTERN_STYLES[weight];
  const [r, g, b] = style.color.map((c) => Math.round(c * 255));
  const width = patternLineWidth(scale, style.width);
  ctx.lineCap = weight === 'axis' ? 'round' : 'butt';
  ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const l of lines) {
    let x1 = l.x1 * scale - left;
    let x2 = l.x2 * scale - left;
    let y1 = l.y1 * scale - top;
    let y2 = l.y2 * scale - top;
    if (l.x1 === l.x2) x1 = x2 = snapLine(x1, width);
    if (l.y1 === l.y2) y1 = y2 = snapLine(y1, width);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

/** Zeichnet eine leere Seite in ein neues Canvas. `scale`: Geräte-Pixel pro PDF-Punkt. */
export function renderBlankCanvas(source: BlankSource, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(source.width * scale));
  canvas.height = Math.max(1, Math.floor(source.height * scale));
  drawBlank(canvas.getContext('2d')!, source, scale);
  return canvas;
}

/**
 * Wie `renderPageRegion`, aber nach Herkunft: PDF-Seite über PDF.js, leere Seite direkt (mit
 * scharfen Linien auch bei hohem Zoom). Gibt zurück, ob fertig gerendert wurde.
 */
export async function renderSourceRegion(
  proxy: PDFDocumentProxy,
  source: PageSource,
  scale: number,
  clip: { left: number; top: number; width: number; height: number },
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<boolean> {
  if (source.kind === 'pdf') return renderPageRegion(proxy, source.index, scale, clip, canvas, signal, sourceRotation(source));
  if (signal.aborted) return false;
  canvas.width = Math.max(1, Math.ceil(clip.width));
  canvas.height = Math.max(1, Math.ceil(clip.height));
  drawBlank(canvas.getContext('2d')!, source, scale, Math.floor(clip.left), Math.floor(clip.top));
  return true;
}

/** Rendert eine Seite nach ihrer Herkunft (PDF-Seite oder leere Seite). */
export async function renderSourceCanvas(
  proxy: PDFDocumentProxy,
  source: PageSource,
  scale: number,
  signal: AbortSignal,
): Promise<HTMLCanvasElement | null> {
  if (source.kind === 'pdf') return renderPageCanvas(proxy, source.index, scale, signal, sourceRotation(source));
  return signal.aborted ? null : renderBlankCanvas(source, scale);
}

/** Gibt den Speicher eines Canvas sofort frei (wichtig bei vielen großen Seiten). */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.remove();
  canvas.width = canvas.height = 0;
}
