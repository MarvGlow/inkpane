import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import {
  coveredByObject,
  createObject,
  isPageObject,
  isStroke,
  objectBounds,
  objectGeometry,
  OBJECT_KINDS,
  placeObjectRect,
  type PageObject,
} from './objects';
import { splitLayers } from './compose';
import { InkDocument } from './ink-document';
import { createStroke, type Stroke } from './stroke';
import { duplicateStrokes, recolorStroke, selectInLasso, selectionBounds, strokeAt, strokesOnObject, transformElement } from './selection';
import { parseToolSettings } from './tools';
import { encodeInk, parseInk, serializeInk } from '../save/ink-data';
import { invertMatrix, objectToAnnotation, type Matrix } from '../save/appearance';
import { writeCopy } from '../save/pdf-writer';

function line(points: [number, number][], tool: Stroke['tool'] = 'pen'): Stroke {
  const stroke = createStroke(tool, '#000000', 2);
  stroke.points = points.flatMap(([x, y]) => [x, y, 0.5]);
  return stroke;
}

const PAGE = { width: 595, height: 842 };

describe('Standardobjekte (Etappe 11)', () => {
  it('teilen sich IDs und Zeichenreihenfolge mit den Strichen', () => {
    const a = line([[0, 0], [10, 10]]);
    const obj = createObject('note', { x: 10, y: 10, w: 100, h: 100 });
    const b = line([[0, 0], [10, 10]]);
    expect(obj.id).toBeGreaterThan(a.id);
    expect(b.id).toBeGreaterThan(obj.id);
    expect(obj.z).toBe(obj.id);
    expect(isPageObject(obj)).toBe(true);
    expect(isStroke(obj)).toBe(false);
    expect(isStroke(a)).toBe(true);
    expect(obj.color).toBe('#fff3a8');
  });

  it('werden beim Antippen in Standardgröße mittig und beim Aufziehen passend platziert', () => {
    const tap = placeObjectRect('note', { x: 300, y: 400 }, null, PAGE);
    expect(tap).toEqual({ x: 215, y: 315, w: 170, h: 170 });
    // am Rand: ganz auf der Seite
    const edge = placeObjectRect('task', { x: 5, y: 830 }, null, PAGE);
    expect(edge.x).toBe(0);
    expect(edge.y + edge.h).toBe(PAGE.height);
    // aufgezogen (auch rückwärts), mindestens 20 pt
    expect(placeObjectRect('field', { x: 200, y: 300 }, { x: 100, y: 250 }, PAGE)).toEqual({ x: 100, y: 250, w: 100, h: 50 });
    expect(placeObjectRect('field', { x: 100, y: 100 }, { x: 105, y: 102 }, PAGE)).toEqual({ x: 100, y: 100, w: 20, h: 20 });
    // kleine Seite: höchstens 80 % der Seite
    const small = placeObjectRect('task', { x: 50, y: 50 }, null, { width: 100, height: 100 });
    expect(small.w).toBeCloseTo(80);
    expect(small.h).toBeLessThan(80);
  });

  it('bleiben mit ihrer Geometrie im eigenen Rechteck', () => {
    for (const kind of OBJECT_KINDS) {
      const obj = createObject(kind, { x: 50, y: 60, w: 200, h: 150 });
      const b = objectBounds(obj);
      const g = objectGeometry(obj);
      expect(g.parts.length).toBeGreaterThan(0);
      for (const part of g.parts) {
        for (const cmd of part.path) {
          if (cmd.op === 'Z') continue;
          expect(cmd.x).toBeGreaterThanOrEqual(b.minX);
          expect(cmd.x).toBeLessThanOrEqual(b.maxX);
          expect(cmd.y).toBeGreaterThanOrEqual(b.minY);
          expect(cmd.y).toBeLessThanOrEqual(b.maxY);
        }
      }
      expect(g.text?.text ?? null).toBe(kind === 'task' ? 'Aufgabe' : null);
    }
  });

  it('decken ältere Striche ab, neuere nicht', () => {
    const under = line([[20, 20], [30, 30]]);
    const obj = createObject('note', { x: 0, y: 0, w: 100, h: 100 });
    const over = line([[20, 20], [30, 30]]);
    expect(coveredByObject([obj], under.z, under.id, 25, 25)).toBe(true);
    expect(coveredByObject([obj], over.z, over.id, 25, 25)).toBe(false);
    expect(coveredByObject([obj], under.z, under.id, 150, 25)).toBe(false);
  });

  it('kommen in die Werkzeugeinstellungen (Art wird gemerkt)', () => {
    expect(parseToolSettings({ tool: 'object', objectKind: 'speech' })).toMatchObject({ tool: 'object', objectKind: 'speech' });
    expect(parseToolSettings({ objectKind: 'unbekannt' }).objectKind).toBe('note');
  });
});

describe('Objekte im Dokument', () => {
  it('liegen in Zeichenreihenfolge zwischen den Strichen; Rückgängig und Wiederholen', () => {
    const ink = new InkDocument(2);
    const a = line([[0, 0], [10, 10]]);
    const obj = createObject('speech', { x: 0, y: 0, w: 100, h: 80 });
    const b = line([[0, 0], [10, 10]]);
    ink.addStroke(0, a);
    ink.addStroke(0, obj);
    ink.addStroke(0, b);
    expect(ink.elements(0)).toEqual([a, obj, b]);
    expect(ink.strokes(0)).toEqual([a, b]);
    expect(ink.objects(0)).toEqual([obj]);
    expect(ink.state.strokeCount).toBe(3);
    ink.undo();
    ink.undo();
    expect(ink.objects(0)).toEqual([]);
    expect(ink.strokes(0)).toEqual([a]);
    ink.redo();
    expect(ink.objects(0)).toEqual([obj]);
    expect(ink.isEmpty).toBe(false);
  });

  it('werden beim Duplizieren und Kopieren von Seiten mitkopiert (neue IDs, gleiche Reihenfolge)', () => {
    const ink = new InkDocument(1);
    const a = line([[0, 0], [10, 10]]);
    const obj = createObject('field', { x: 0, y: 0, w: 100, h: 80 });
    ink.addStroke(0, a);
    ink.addStroke(0, obj);
    ink.duplicatePage(0);
    const copy = ink.elements(1);
    expect(copy).toHaveLength(2);
    expect(isPageObject(copy[1]!)).toBe(true);
    expect(copy[1]!.id).not.toBe(obj.id);
    expect((copy[1] as PageObject).w).toBe(100);
    const clip = ink.copyPages(0, 0)!;
    ink.insertPages(2, clip);
    expect(ink.objects(2)).toHaveLength(1);
  });

  it('verteilen sich auf die Ebenen: Textmarker unter dem untersten Objekt bleiben auf ihrer Ebene', () => {
    const h1 = line([[0, 0], [10, 0]], 'highlighter');
    const p1 = line([[0, 0], [10, 0]]);
    const obj = createObject('note', { x: 0, y: 0, w: 50, h: 50 });
    const h2 = line([[0, 0], [10, 0]], 'highlighter');
    expect(splitLayers([h1, p1, obj, h2])).toEqual({ under: [h1], over: [p1, obj, h2], hasObjects: true });
    expect(splitLayers([h1, p1, h2])).toEqual({ under: [h1, h2], over: [p1], hasObjects: false });
  });
});

describe('Objekte mit dem Lasso', () => {
  const obj = createObject('note', { x: 100, y: 100, w: 100, h: 100 });
  const onIt = line([[120, 120], [180, 150]]);
  const outside = line([[300, 300], [320, 320]]);
  const elements = [obj, onIt, outside];

  it('werden mit der Schlinge gewählt, wenn Ecken und Mitte überwiegend darin liegen', () => {
    const around = [90, 90, 210, 90, 210, 210, 90, 210];
    expect(selectInLasso(elements, around)).toEqual([obj.id, onIt.id]);
    const half = [90, 90, 150, 90, 150, 210, 90, 210];
    expect(selectInLasso([obj], half)).toEqual([]);
  });

  it('Antippen trifft das oberste Element; ein Objekt nimmt die Schrift darauf mit', () => {
    expect(strokeAt(elements, 130, 180, 2)).toBe(obj);
    expect(strokeAt(elements, 150, 135, 3)).toBe(onIt);
    expect(strokesOnObject(elements, obj)).toEqual([onIt.id]);
    // Striche unter dem Objekt gehören nicht dazu
    const below = line([[120, 120], [130, 130]]);
    below.z = obj.z - 1;
    expect(strokesOnObject([below, ...elements], obj)).toEqual([onIt.id]);
  });

  it('werden verschoben, skaliert, dupliziert und umgefärbt', () => {
    const moved = transformElement(obj, { dx: 10, dy: -5, scale: 1, origin: { x: 0, y: 0 } }) as PageObject;
    expect(moved).toMatchObject({ id: obj.id, z: obj.z, x: 110, y: 95, w: 100, h: 100 });
    const scaled = transformElement(obj, { dx: 0, dy: 0, scale: 0.5, origin: { x: 100, y: 100 } }) as PageObject;
    expect(scaled).toMatchObject({ x: 100, y: 100, w: 50, h: 50 });
    const bounds = selectionBounds([obj])!;
    expect(bounds.minX).toBeLessThan(100);
    expect(bounds.maxX).toBeGreaterThan(200);

    const [copy, copiedStroke] = duplicateStrokes([obj, onIt], PAGE);
    expect(isPageObject(copy!)).toBe(true);
    expect(copy!.id).not.toBe(obj.id);
    expect(copiedStroke!.z).toBeGreaterThan(copy!.z);
    expect((copy as PageObject).x).toBe(112);

    expect(recolorStroke(obj, '#d9e9ff')).toMatchObject({ id: obj.id, color: '#d9e9ff' });
    expect(recolorStroke(obj, obj.color)).toBeNull();
  });
});

describe('Objekte speichern', () => {
  it('stehen im Datenformat 3 und behalten die Reihenfolge zu den Strichen', () => {
    const a = line([[0, 0], [10, 10]]);
    const obj = createObject('thought', { x: 10.123, y: 20, w: 150, h: 120 }, '#ffdde9');
    const b = line([[5, 5], [10, 10]], 'highlighter');
    const data = serializeInk(1, new Map([[0, [a, obj, b]]]));
    expect(data.version).toBe(5);
    expect(data.pages[0]!.objects).toEqual([{ kind: 'thought', x: 10.12, y: 20, w: 150, h: 120, color: '#ffdde9', z: obj.z }]);
    const parsed = parseInk(encodeInk(data))!.get(0)!;
    expect(parsed.map((e) => (isPageObject(e) ? e.kind : e.tool))).toEqual(['pen', 'thought', 'highlighter']);
    expect(parsed[0]!.z).toBeLessThan(parsed[1]!.z);
    expect(parsed[1]!.z).toBeLessThan(parsed[2]!.z);
    // kaputte Objekte werden übersprungen
    const broken = JSON.stringify({ ...data, pages: [{ page: 0, strokes: [], objects: [{ kind: 'note', x: 1, y: 1, w: -5, h: 3, color: '#ffffff', z: 1 }, { kind: 'stern' }] }] });
    expect(parseInk(broken)!.size).toBe(0);
  });

  it('werden Quadrat-Anmerkungen mit Erscheinungsbild, in Zeichenreihenfolge', async () => {
    const toPdf: Matrix = invertMatrix([1, 0, 0, -1, 0, 842]);
    const task = createObject('task', { x: 100, y: 100, w: 300, h: 180 });
    const annotation = objectToAnnotation(task, toPdf);
    expect(annotation.hasText).toBe(true);
    expect(annotation.content).toContain('(Aufgabe) Tj');
    expect(annotation.rect[0]).toBeLessThan(100);
    expect(annotation.rect[3]).toBeGreaterThan(742);
    expect(annotation.rect[1]).toBeLessThan(562);

    const before = line([[10, 10], [50, 50]]);
    const after = line([[120, 120], [150, 150]]);
    const base = await (async () => {
      const doc = await PDFDocument.create();
      doc.addPage([595, 842]);
      return doc.save();
    })();
    const elements = [before, task, after];
    const out = await writeCopy(base, [{ pageIndex: 0, toPdf, elements }], encodeInk(serializeInk(1, new Map([[0, elements]]))));
    const doc = await PDFDocument.load(out);
    const annots = doc.getPage(0).node.Annots()!;
    const subtypes = [0, 1, 2].map((i) => (doc.context.lookup(annots.get(i)) as PDFDict).lookup(PDFName.of('Subtype'))?.toString());
    expect(subtypes).toEqual(['/Ink', '/Square', '/Ink']);
  });
});
