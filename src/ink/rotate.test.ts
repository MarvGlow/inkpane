import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { rotateElements, rotatePoint } from './rotate';
import { InkDocument } from './ink-document';
import { createStroke, type Stroke } from './stroke';
import { createImageObject, createObject, objectFrame, type InkElement, type PageObject } from './objects';
import { imageToAnnotation, type Matrix } from '../save/appearance';
import { encodeInk, readInk, serializeInk } from '../save/ink-data';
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

  it('dreht Striche, Objekte und Bilder mit (wie ein gedrehtes Blatt)', () => {
    const s = stroke([10, 20, 0.5, 30, 40, 0.7]);
    const task = createObject('task', { x: 100, y: 50, w: 320, h: 190 });
    const [rs, rt] = rotateElements([s, task], A4, 1) as [Stroke, PageObject];
    expect(rs.id).toBe(s.id);
    expect(rs.points).toEqual([822, 10, 0.5, 802, 30, 0.7]);
    // Original bleibt unverändert (Rückgängig)
    expect(s.points).toEqual([10, 20, 0.5, 30, 40, 0.7]);
    expect(task.rotation).toBeUndefined();
    // Gedrehtes Rechteck: Ecken (100, 50) und (420, 240) → (792, 100) und (602, 420)
    expect(rt).toMatchObject({ id: task.id, x: 602, y: 100, w: 190, h: 320, rotation: 90 });
  });

  it('viermal nach rechts bzw. hin und zurück ergibt das Ausgangsobjekt', () => {
    const note = createObject('note', { x: 30, y: 60, w: 170, h: 120 });
    let items: InkElement[] = [note];
    let size = A4;
    for (let i = 0; i < 4; i++) {
      items = rotateElements(items, size, 1);
      size = { width: size.height, height: size.width };
    }
    expect(items[0]).toEqual(note);
    const [left] = rotateElements([note], A4, -1) as [PageObject];
    expect(left.rotation).toBe(270);
    const [back] = rotateElements([left], { width: 842, height: 595 }, 1) as [PageObject];
    expect(back).toEqual(note);
  });

  it('Rahmen gedrehter Objekte: aufrecht gezeichnet, Ecke oben links an der richtigen Stelle', () => {
    const image = { ...createImageObject('a'.repeat(32), { x: 100, y: 50, w: 200, h: 100 }), rotation: 90 as const };
    const [r] = rotateElements([createImageObject('a'.repeat(32), { x: 100, y: 50, w: 200, h: 100 })], A4, 1) as [PageObject];
    const frame = objectFrame(r)!;
    expect(frame.local).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
    expect(frame.local.rotation).toBeUndefined();
    // Bildecke oben links (0, 0) liegt dort, wohin die Seite (100, 50) gedreht hat
    const [a, b, c, d, e, f] = frame.matrix;
    const corner = { x: a * 0 + c * 0 + e, y: b * 0 + d * 0 + f };
    expect(corner).toEqual(rotatePoint(100, 50, A4, 1));
    expect(objectFrame(image)).not.toBeNull();
    expect(objectFrame(createObject('note', { x: 0, y: 0, w: 10, h: 10 }))).toBeNull();
  });

  it('Kopie: gedrehtes Bild bildet das Einheitsquadrat gedreht ab, Drehung bleibt in den Inkpane-Daten', () => {
    const upright = createImageObject('b'.repeat(32), { x: 100, y: 50, w: 200, h: 100 });
    const [r] = rotateElements([upright], A4, 1) as [PageObject];
    const toPdf: Matrix = [1, 0, 0, -1, 0, 595];
    const data = imageToAnnotation(r, toPdf);
    const cm = data.content.split('\n')[1]!.split(' ').slice(0, 6).map(Number);
    // Bild-Oberkante (v = 1) entlang der Seiten-y-Achse: um 90° gedreht
    expect(cm[0]).toBeCloseTo(0);
    expect(Math.abs(cm[1]!)).toBeCloseTo(200);
    const parsed = readInk(encodeInk(serializeInk(1, new Map([[0, [r]]]))))!;
    expect(parsed.pages.get(0)![0]).toMatchObject({ x: r.x, y: r.y, w: 100, h: 200, rotation: 90 });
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
