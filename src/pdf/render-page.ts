import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PATTERN_COLOR, PATTERN_WIDTH, patternLines, type PageSource } from './page-source';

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
): Promise<HTMLCanvasElement | null> {
  const page = await proxy.getPage(pageIndex + 1);
  if (signal.aborted) return null;

  const viewport = page.getViewport({ scale });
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
): Promise<boolean> {
  const page = await proxy.getPage(pageIndex + 1);
  if (signal.aborted) return false;
  const viewport = page.getViewport({ scale, offsetX: -Math.floor(clip.left), offsetY: -Math.floor(clip.top) });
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

/** Zeichnet eine leere Seite (weiß, ggf. kariert oder liniert). `scale`: Geräte-Pixel pro PDF-Punkt. */
export function renderBlankCanvas(source: Extract<PageSource, { kind: 'blank' }>, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(source.width * scale));
  canvas.height = Math.max(1, Math.floor(source.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const lines = patternLines(source.width, source.height, source.background);
  if (lines.length > 0) {
    const [r, g, b] = PATTERN_COLOR.map((c) => Math.round(c * 255));
    ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.lineWidth = Math.max(1, PATTERN_WIDTH * scale);
    ctx.beginPath();
    for (const l of lines) {
      ctx.moveTo(l.x1 * scale, l.y1 * scale);
      ctx.lineTo(l.x2 * scale, l.y2 * scale);
    }
    ctx.stroke();
  }
  return canvas;
}

/** Rendert eine Seite nach ihrer Herkunft (PDF-Seite oder leere Seite). */
export async function renderSourceCanvas(
  proxy: PDFDocumentProxy,
  source: PageSource,
  scale: number,
  signal: AbortSignal,
): Promise<HTMLCanvasElement | null> {
  if (source.kind === 'pdf') return renderPageCanvas(proxy, source.index, scale, signal);
  return signal.aborted ? null : renderBlankCanvas(source, scale);
}

/** Gibt den Speicher eines Canvas sofort frei (wichtig bei vielen großen Seiten). */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.remove();
  canvas.width = canvas.height = 0;
}
