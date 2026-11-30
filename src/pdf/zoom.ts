/** CSS-Pixel pro PDF-Punkt bei 100 % (96 dpi Bildschirm / 72 dpi PDF), wie in Acrobat und PDF.js. */
export const PDF_TO_CSS = 96 / 72;

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 5;

/** Stufen für die Zoom-Knöpfe und Strg +/−. */
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

export type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Nächste Zoomstufe oberhalb (`direction = 1`) bzw. unterhalb (`-1`) des aktuellen Werts. */
export function nextZoomStep(current: number, direction: 1 | -1): number {
  const epsilon = 0.005;
  if (direction > 0) {
    return ZOOM_STEPS.find((s) => s > current + epsilon) ?? MAX_ZOOM;
  }
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
    const step = ZOOM_STEPS[i]!;
    if (step < current - epsilon) return step;
  }
  return MIN_ZOOM;
}

/** Zoom, bei dem die breiteste Seite die verfügbare Breite (CSS-Pixel) genau füllt. */
export function fitWidthZoom(maxPageWidthPt: number, availableWidth: number): number {
  if (maxPageWidthPt <= 0 || availableWidth <= 0) return 1;
  return clampZoom(availableWidth / (maxPageWidthPt * PDF_TO_CSS));
}

/** Zoom, bei dem eine Seite vollständig (Breite und Höhe) in den verfügbaren Platz passt. */
export function fitPageZoom(
  pageWidthPt: number,
  pageHeightPt: number,
  availableWidth: number,
  availableHeight: number,
): number {
  if (pageWidthPt <= 0 || pageHeightPt <= 0 || availableWidth <= 0 || availableHeight <= 0) return 1;
  return clampZoom(
    Math.min(availableWidth / (pageWidthPt * PDF_TO_CSS), availableHeight / (pageHeightPt * PDF_TO_CSS)),
  );
}

/** Anzeige wie „125 %“. */
export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)} %`;
}
