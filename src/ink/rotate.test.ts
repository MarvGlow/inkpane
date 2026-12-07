import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { rotateElements, rotatePoint } from './rotate';
import { InkDocument } from './ink-document';
import { createStroke, type Stroke } from './stroke';
import { createObject, type PageObject } from './objects';
import { isIdentityPlan, parsePageSource, rotateSource, sourceKey, viewRotation, type PageSource } from '../pdf/page-source';
import { sourceSize } from '../pdf/pages';
import { applyPagePlan } from '../save/pdf-writer';
import { DEFAULT_TOOL_SETTINGS, eraserRadius, parseToolSettings } from './tools';

const A4 = { width: 595, height: 842 };

function stroke(points: number[]): Stroke {
  const s = createStroke('pen', '#000000', 2);
  s.points = points;
  return s;
}

describe('Seite drehen: Umrechnung', () => {
  it('dreht Punkte nach rechts und nach links', () => {
    // Ecke oben links wandert nach rechts gedreht nach oben rechts
    expect(rotatePoint(0, 0, A4, 1)).toEqual({ x: 842, y: 0 });
    expect(rotatePoint(0, 0, A4, -1)).toEqual({ x: 0, y: 595 });
    // Hin und zurück ergibt den Ausgangspunkt
    const p = rotatePoint(100, 200, A4, 1);
    expect(rotatePoint(p.x, p.y, { width: 842, height: 595 }, -1)).toEqual({ x: 100, y: 200 });
  });

  it('dreht Striche mit, Objekte bleiben aufrecht (nur die Mitte dreht sich)', () => {
    const s = stroke([10, 20, 0.5, 30, 40, 0.7]);
    const note = createObject('note', { x: 100, y: 100, w: 170, h: 170 });
    const [rs, rn] = rotateElements([s, note], A4, 1) as [Stroke, PageObject];
    expect(rs.id).toBe(s.id);
    expect(rs.points).toEqual([822, 10, 0.5, 802, 30, 0.7]);
    // Original bleibt unverändert (Rückgängig)
    expect(s.points).toEqual([10, 20, 0.5, 30, 40, 0.7]);
    expect(rn.w).toBe(170);
    expect(rn.h).toBe(170);
    // Mitte (185, 185) → (842 − 185, 185)
    expect(rn.x + rn.w / 2).toBe(657);
    expect(rn.y + rn.h / 2).toBe(185);
  });

  it('schiebt ein Objekt, das über den Rand ragen würde, auf die Seite', () => {
    const wide = createObject('task', { x: 0, y: 700, w: 595, h: 100 });
    const [r] = rotateElements([wide], A4, 1) as [PageObject];
    // Querformat 842 × 595: Breite 595 passt, Lage innerhalb der Seite
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(842);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBeLessThanOrEqual(595);
  });
});

describe('Seite drehen: Seitenbeschreibung', () => {
  it('PDF-Seiten bekommen eine zusätzliche Drehung, leere Seiten das andere Format', () => {
    const pdf: PageSource = { kind: 'pdf', index: 2 };
    expect(rotateSource(pdf, 1)).toEqual({ kind: 'pdf', index: 2, rotation: 90 });
    expect(rotateSource(pdf, -1)).toEqual({ kind: 'pdf', index: 2, rotation: 270 });
    expect(rotateSource(rotateSource(pdf, 1), -1)).toEqual(pdf);
    const blank: PageSource = { kind: 'blank', width: 595, height: 842, background: 'coord1' };
    expect(rotateSource(blank, 1)).toEqual({ kind: 'blank', width: 842, height: 595, background: 'coord1' });
  });

  it('Größe, Schlüssel, Prüfung und Einlesen kennen die Drehung', () => {
    const doc = { pageSizes: [A4] };
    expect(sourceSize(doc, { kind: 'pdf', index: 0, rotation: 90 })).toEqual({ width: 842, height: 595 });
    expect(sourceSize(doc, { kind: 'pdf', index: 0, rotation: 180 })).toEqual(A4);
    expect(sourceKey({ kind: 'pdf', index: 0, rotation: 90 })).not.toBe(sourceKey({ kind: 'pdf', index: 0 }));
    expect(isIdentityPlan([{ kind: 'pdf', index: 0, rotation: 90 }], 1)).toBe(false);
    expect(parsePageSource({ kind: 'pdf', index: 0, rotation: 270 }, 1)).toEqual({ kind: 'pdf', index: 0, rotation: 270 });
    expect(parsePageSource({ kind: 'pdf', index: 0, rotation: 45 }, 1)).toEqual({ kind: 'pdf', index: 0 });
    expect(viewRotation({ rotate: 270 }, 180)).toBe(90);
  });
});

describe('InkDocument: Seite drehen', () => {
  it('ist ein Schritt; Rückgängig stellt Format, Lage der Striche und Schlüssel wieder her', () => {
    const ink = new InkDocument(2);
    const s = stroke([10, 20, 0.5, 30, 40, 0.5]);
    ink.addStroke(0, s);
    const id = ink.pageId(0);
    const key = ink.pageKey(0);
    const changes: number[] = [];
    ink.onStructureChanged((c) => changes.push(c.focus));
    expect(ink.rotatePage(0, 1, A4)).toBe(true);
    expect(changes).toEqual([0]);
    expect(ink.pageSource(0)).toEqual({ kind: 'pdf', index: 0, rotation: 90 });
    expect(ink.strokes(0)[0]!.points).toEqual([822, 10, 0.5, 802, 30, 0.5]);
    // Gleiche Seite (Verlauf), neues Bild (Caches)
    expect(ink.pageId(0)).toBe(id);
    expect(ink.pageKey(0)).not.toBe(key);
    expect(ink.hasOriginalPages).toBe(false);
    expect(ink.state.dirty).toBe(true);

    ink.undo();
    expect(ink.pageSource(0)).toEqual({ kind: 'pdf', index: 0 });
    expect(ink.strokes(0)[0]!.points).toEqual(s.points);
    expect(ink.hasOriginalPages).toBe(true);
    ink.redo();
    expect(ink.pageSource(0)).toEqual({ kind: 'pdf', index: 0, rotation: 90 });
  });

  it('eine Seite verschieben und danach das Drehen rückgängig machen trifft dieselbe Seite', () => {
    const ink = new InkDocument(3);
    ink.rotatePage(0, -1, A4);
    ink.movePage(0, 2);
    ink.undo(); // Verschieben
    ink.undo(); // Drehen
    expect(ink.pagePlan()).toEqual([0, 1, 2].map((index) => ({ kind: 'pdf', index })));
  });
});

describe('Kopie: gedrehte Seiten', () => {
  it('schreibt /Rotate zusätzlich zur Drehung im PDF, auch bei Duplikaten', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const second = doc.addPage([595, 842]);
    const { degrees } = await import('pdf-lib');
    second.setRotation(degrees(90));
    const loaded = await PDFDocument.load(await doc.save());
    const pages = applyPagePlan(loaded, [
      { kind: 'pdf', index: 0, rotation: 90 },
      { kind: 'pdf', index: 0 },
      { kind: 'pdf', index: 1, rotation: 270 },
    ]);
    expect(pages.map((p) => p.getRotation().angle)).toEqual([90, 0, 0]);
    const reloaded = await PDFDocument.load(await loaded.save());
    expect(reloaded.getPages().map((p) => p.getRotation().angle)).toEqual([90, 0, 0]);
  });
});

describe('Radierergrößen', () => {
  it('drei Größen, mittel wie bisher; Unbekanntes fällt auf mittel zurück', () => {
    expect(DEFAULT_TOOL_SETTINGS.eraserSize).toBe('medium');
    expect(eraserRadius('medium')).toBe(10);
    expect(eraserRadius('small')).toBeLessThan(10);
    expect(eraserRadius('large')).toBeGreaterThan(10);
    expect(parseToolSettings({ eraserSize: 'large' }).eraserSize).toBe('large');
    expect(parseToolSettings({ eraserSize: 'riesig' }).eraserSize).toBe('medium');
  });
});
