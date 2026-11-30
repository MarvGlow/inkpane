import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, MIN_ZOOM, PDF_TO_CSS, clampZoom, fitPageZoom, fitWidthZoom, formatZoom, nextZoomStep } from './zoom';

const A4 = { width: 595, height: 842 };

describe('zoom', () => {
  it('begrenzt den Zoom', () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(1.3)).toBe(1.3);
  });

  it('findet die nächste Zoomstufe', () => {
    expect(nextZoomStep(1, 1)).toBe(1.1);
    expect(nextZoomStep(1, -1)).toBe(0.9);
    expect(nextZoomStep(1.03, 1)).toBe(1.1);
    expect(nextZoomStep(1.03, -1)).toBe(1);
    expect(nextZoomStep(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
    expect(nextZoomStep(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  });

  it('passt die Breite ein', () => {
    const zoom = fitWidthZoom(A4.width, 1000);
    expect(A4.width * PDF_TO_CSS * zoom).toBeCloseTo(1000);
  });

  it('passt eine hochkante Seite in einen Querformat-Bereich nach der Höhe ein', () => {
    const zoom = fitPageZoom(A4.width, A4.height, 1600, 900);
    expect(A4.height * PDF_TO_CSS * zoom).toBeCloseTo(900);
    expect(A4.width * PDF_TO_CSS * zoom).toBeLessThan(1600);
  });

  it('passt eine 4:3-Folie in 16:9 nach der Höhe ein', () => {
    const zoom = fitPageZoom(720, 540, 1920, 1080);
    expect(540 * PDF_TO_CSS * zoom).toBeCloseTo(1080);
  });

  it('formatiert Prozent', () => {
    expect(formatZoom(1.254)).toBe('125 %');
  });
});
