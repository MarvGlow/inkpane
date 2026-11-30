import { describe, expect, it } from 'vitest';
import { anchoredScroll, layoutPages, mostVisiblePage, pageIndexAt, pagesInRange } from './layout';

const options = { gap: 10, padding: 20, minWidth: 500 };
const pages = (n: number, width = 100, height = 200) => Array.from({ length: n }, () => ({ width, height }));

describe('layoutPages', () => {
  it('legt Seiten untereinander mit Abstand an und zentriert sie', () => {
    const layout = layoutPages(pages(3), options);
    expect(layout.tops).toEqual([20, 230, 440]);
    expect(layout.lefts).toEqual([200, 200, 200]);
    expect(layout.height).toBe(20 + 3 * 200 + 2 * 10 + 20);
    expect(layout.width).toBe(500);
  });

  it('wird breiter als der sichtbare Bereich, wenn die Seiten breiter sind', () => {
    const layout = layoutPages([{ width: 800, height: 100 }, { width: 400, height: 100 }], options);
    expect(layout.width).toBe(840);
    expect(layout.lefts).toEqual([20, 220]);
  });

  it('kommt mit leeren Dokumenten zurecht', () => {
    const layout = layoutPages([], options);
    expect(layout.tops).toEqual([]);
    expect(pagesInRange(layout, 0, 100)).toBeNull();
    expect(pageIndexAt(layout, 50)).toBe(-1);
  });
});

describe('Sichtbarkeit', () => {
  const layout = layoutPages(pages(300), options);

  it('findet die Seite an einer Position', () => {
    expect(pageIndexAt(layout, 0)).toBe(0);
    expect(pageIndexAt(layout, 229)).toBe(0);
    expect(pageIndexAt(layout, 230)).toBe(1);
    expect(pageIndexAt(layout, 1e9)).toBe(299);
  });

  it('findet nur die sichtbaren Seiten', () => {
    expect(pagesInRange(layout, 0, 500)).toEqual([0, 2]);
    // Oberkante in der Lücke zwischen Seite 1 und 2
    expect(pagesInRange(layout, 225, 300)).toEqual([1, 1]);
    expect(pagesInRange(layout, 210 * 150 + 20, 210 * 150 + 20 + 100)).toEqual([150, 150]);
  });

  it('wählt die Seite mit dem größten sichtbaren Anteil', () => {
    expect(mostVisiblePage(layout, 0, 300)).toBe(0);
    expect(mostVisiblePage(layout, 150, 450)).toBe(1);
    expect(mostVisiblePage(layout, layout.height - 300, layout.height)).toBe(299);
  });
});

describe('anchoredScroll', () => {
  it('hält den Punkt unter dem Fokus beim Zoomen fest', () => {
    const before = layoutPages(pages(10), options);
    const after = layoutPages(pages(10, 200, 400), options);
    const scroll = { x: 0, y: 500 };
    const focus = { x: 250, y: 100 };
    // Inhaltspunkt (250, 600) liegt auf Seite 3 (Index 2, top 440) bei 160/200 = 80 % Höhe, 50 % Breite
    const next = anchoredScroll(before, after, scroll, focus);
    const page = 2;
    expect(next.y + focus.y).toBeCloseTo(after.tops[page]! + 0.8 * 400);
    expect(next.x + focus.x).toBeCloseTo(after.lefts[page]! + 0.5 * 200);
  });

  it('verschiebt den Fokus, wenn sich die Finger beim Zoomen bewegt haben', () => {
    const layout = layoutPages(pages(5), options);
    const next = anchoredScroll(layout, layout, { x: 0, y: 300 }, { x: 0, y: 100 }, { x: 0, y: 150 });
    expect(next.y).toBe(250);
  });

  it('behält Randabstände neben der Seite in Pixeln bei', () => {
    const before = layoutPages(pages(3, 200, 400), options);
    const after = layoutPages(pages(3), options);
    // Oben links im Rand: oberer Rand bleibt 20 px, links 150 px vor der Seitenkante
    expect(anchoredScroll(before, after, { x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({ x: 50, y: 0 });
  });

  it('scrollt nie ins Negative', () => {
    const layout = layoutPages(pages(3), options);
    expect(anchoredScroll(layout, layout, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 300, y: 300 })).toEqual({ x: 0, y: 0 });
  });
});
