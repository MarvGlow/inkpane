import { describe, expect, it } from 'vitest';
import { covers, detailRegion, needsDetail } from './detail';
import { MAX_CANVAS_PIXELS } from './render-page';

describe('needsDetail', () => {
  it('erst, wenn die Seite die Canvas-Grenze sprengt', () => {
    // A4 bei 100 % (794 × 1123 CSS-Pixel) mit Pixeldichte 2: 3,6 MP
    expect(needsDetail(794, 1123, 2)).toBe(false);
    // A4 bei 400 %: 57 MP
    expect(needsDetail(3176, 4492, 2)).toBe(true);
  });
});

describe('detailRegion', () => {
  const page = { left: 16, top: 16, width: 3176, height: 4492 };

  it('liefert den sichtbaren Teil samt Vorrat in Geräte-Pixeln', () => {
    const view = { left: 1016, top: 2016, width: 1000, height: 800 };
    const region = detailRegion(page, view, 2, 0.1)!;
    // sichtbar ab Seitenkoordinate (1000, 2000), Vorrat 100 bzw. 80 CSS-Pixel
    expect(region.css).toEqual({ left: 900, top: 1920, width: 1200, height: 960 });
    expect(region.clip).toEqual({ left: 1800, top: 3840, width: 2400, height: 1920 });
  });

  it('schneidet am Seitenrand ab', () => {
    const view = { left: 0, top: 0, width: 1000, height: 800 };
    const region = detailRegion(page, view, 2, 0.1)!;
    expect(region.css.left).toBe(0);
    expect(region.css.top).toBe(0);
    expect(region.css.width).toBe(1084); // 984 sichtbar + 100 Vorrat
  });

  it('ist null für unsichtbare Seiten', () => {
    expect(detailRegion(page, { left: 0, top: 5000, width: 1000, height: 800 }, 2)).toBeNull();
  });

  it('bleibt unter der Canvas-Grenze', () => {
    const view = { left: 16, top: 16, width: 1500, height: 1000 };
    const region = detailRegion(page, view, 2, 0.5)!;
    expect(region.clip.width * region.clip.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    expect(covers(region.css, { left: 0, top: 0, width: 1500, height: 1000 })).toBe(true);
  });
});
