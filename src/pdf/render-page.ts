import type { PDFDocumentProxy } from 'pdfjs-dist';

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

/** Gibt den Speicher eines Canvas sofort frei (wichtig bei vielen großen Seiten). */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.remove();
  canvas.width = canvas.height = 0;
}
