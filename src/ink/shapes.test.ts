import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName, PDFStream } from 'pdf-lib';
import { createShapeStroke, dragShapePoints, ellipsePoints, recognizeShape, shapeLargeEnough } from './shapes';
import { createStroke, hitsStroke, splitStroke, POINT_STRIDE, type Stroke } from './stroke';
import { renderPoints } from './draw';
import { InkDocument } from './ink-document';
import { DEFAULT_TOOL_SETTINGS, parseToolSettings } from './tools';
import { encodeInk, parseInk, serializeInk } from '../save/ink-data';
import { invertMatrix, strokeToAnnotation, type Matrix } from '../save/appearance';
import { writeCopy } from '../save/pdf-writer';
import { MM, BLANK_BACKGROUNDS, parsePageSource, patternLines } from '../pdf/page-source';
import { parseAppSettings } from '../app/app-settings';

interface Point {
  x: number;
  y: number;
}

/** Reproduzierbares „Zittern“ wie von Hand (kein Math.random, damit die Tests stabil sind) */
function jitter(points: Point[], amount: number, seed = 1): Point[] {
  let s = seed;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647 - 0.5;
  };
  return points.map((p) => ({ x: p.x + rand() * amount, y: p.y + rand() * amount }));
}

/** Punktliste → Strichformat (x, y, Druck) */
function strokePoints(points: Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y, 0.5]);
}

/** Linienzug durch die Ecken, fein unterteilt (wie ein gezeichneter Strich) */
function polyline(corners: Point[], step = 2): Point[] {
  const out: Point[] = [corners[0]!];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1]!;
    const b = corners[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

function recognize(points: Point[]): ReturnType<typeof recognizeShape> {
  return recognizeShape(strokePoints(points));
}

describe('Formerkennung', () => {
  it('erkennt eine gerade Linie und richtet sie fast waagerecht aus', () => {
    const result = recognize(jitter(polyline([{ x: 10, y: 50 }, { x: 210, y: 58 }]), 2));
    expect(result?.kind).toBe('line');
    const [a, b] = result!.points;
    // 2,3° Neigung liegt unter 7°: wird waagerecht
    expect(b!.y).toBeCloseTo(a!.y, 5);
  });

  it('lässt eine deutlich schräge Linie schräg', () => {
    const result = recognize(polyline([{ x: 0, y: 0 }, { x: 100, y: 60 }]));
    expect(result?.kind).toBe('line');
    expect(result!.points[1]!.y).toBeCloseTo(60, 0);
  });

  it('erkennt keinen Bogen und keine kurzen Striche als Linie', () => {
    const arc = Array.from({ length: 60 }, (_, i) => {
      const t = (i / 59) * Math.PI;
      return { x: 100 - 80 * Math.cos(t), y: 100 - 80 * Math.sin(t) };
    });
    expect(recognize(arc)).toBeNull();
    expect(recognize(polyline([{ x: 0, y: 0 }, { x: 15, y: 0 }]))).toBeNull();
  });

  it('erkennt einen Kreis (auch leicht überzeichnet)', () => {
    const circle = Array.from({ length: 120 }, (_, i) => {
      const t = (i / 110) * Math.PI * 2; // etwas über den Anfang hinaus
      return { x: 200 + 50 * Math.cos(t), y: 200 + 48 * Math.sin(t) };
    });
    const result = recognize(jitter(circle, 3));
    expect(result?.kind).toBe('ellipse');
    // Achsen fast gleich → Kreis
    const xs = result!.points.map((p) => p.x);
    const ys = result!.points.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(w).toBeCloseTo(h, 5);
    expect(w).toBeGreaterThan(90);
    expect(w).toBeLessThan(105);
  });

  it('erkennt eine flache Ellipse', () => {
    const ellipse = ellipsePoints(150, 100, 90, 40).map((p) => ({ x: p.x, y: p.y }));
    const result = recognize(jitter(ellipse, 2));
    expect(result?.kind).toBe('ellipse');
    const xs = result!.points.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(170);
  });

  it('erkennt ein Rechteck und richtet es aus', () => {
    const corners = [
      { x: 30, y: 30 },
      { x: 230, y: 33 },
      { x: 228, y: 130 },
      { x: 31, y: 128 },
      { x: 32, y: 32 },
    ];
    const result = recognize(jitter(polyline(corners), 2));
    expect(result?.kind).toBe('rect');
    const pts = result!.points;
    expect(pts).toHaveLength(5);
    // achsenparallel: gegenüberliegende Seiten mit gleichen Koordinaten
    expect(pts[0]!.y).toBeCloseTo(pts[1]!.y, 5);
    expect(pts[1]!.x).toBeCloseTo(pts[2]!.x, 5);
  });

  it('erkennt ein gedrehtes Rechteck', () => {
    const angle = (30 * Math.PI) / 180;
    const rot = (x: number, y: number): Point => ({ x: 200 + x * Math.cos(angle) - y * Math.sin(angle), y: 200 + x * Math.sin(angle) + y * Math.cos(angle) });
    const corners = [rot(-80, -40), rot(80, -40), rot(80, 40), rot(-80, 40), rot(-80, -40)];
    const result = recognize(jitter(polyline(corners), 1.5));
    expect(result?.kind).toBe('rect');
    const [a, b] = result!.points;
    const edgeAngle = Math.atan2(b!.y - a!.y, b!.x - a!.x);
    // Kante um 30° (oder 30° ± 90°) gedreht
    const mod = (((edgeAngle - angle) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    expect(Math.min(mod, Math.PI / 2 - mod)).toBeLessThan(0.05);
  });

  it('erkennt ein Dreieck, auch mit Anfang mitten auf einer Seite', () => {
    const corners = [
      { x: 100, y: 120 },
      { x: 150, y: 120 },
      { x: 100, y: 20 },
      { x: 50, y: 120 },
      { x: 102, y: 121 },
    ];
    const result = recognize(jitter(polyline(corners), 1.5));
    expect(result?.kind).toBe('triangle');
    expect(result!.points).toHaveLength(4);
  });

  it('lässt Gekritzel und Schrift in Ruhe', () => {
    const scribble = jitter(
      Array.from({ length: 80 }, (_, i) => ({ x: 50 + i * 2, y: 50 + 30 * Math.sin(i / 3) })),
      1,
    );
    expect(recognize(scribble)).toBeNull();
    // kleines „o“ (Buchstabengröße) wird kein Kreis
    const letter = Array.from({ length: 30 }, (_, i) => ({ x: 10 + 4 * Math.cos((i / 29) * 2 * Math.PI), y: 10 + 5 * Math.sin((i / 29) * 2 * Math.PI) }));
    expect(recognize(letter)).toBeNull();
  });
});

describe('Werkzeug Form', () => {
  const from = { x: 10, y: 10 };

  it('zieht Rechteck, Quadrat, Ellipse und Kreis auf', () => {
    const rect = dragShapePoints('rect', from, { x: 110, y: 60 }, false, 2);
    expect(rect).toHaveLength(5);
    expect(rect[2]).toEqual({ x: 110, y: 60 });
    const square = dragShapePoints('rect', from, { x: 110, y: 60 }, true, 2);
    expect(square[2]).toEqual({ x: 110, y: 110 });
    const circle = dragShapePoints('ellipse', from, { x: 110, y: 40 }, true, 2);
    const ys = circle.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(100, 5);
    expect(circle[0]).toEqual(circle[circle.length - 1]);
  });

  it('rastet Linien in 15°-Schritten ein und baut eine Pfeilspitze', () => {
    const [, end] = dragShapePoints('line', from, { x: 110, y: 18 }, true, 2);
    expect(end!.y).toBeCloseTo(10, 5);
    const arrow = dragShapePoints('arrow', from, { x: 110, y: 10 }, false, 2);
    expect(arrow).toHaveLength(5);
    expect(arrow[1]).toEqual({ x: 110, y: 10 });
    expect(arrow[3]).toEqual({ x: 110, y: 10 });
    expect(arrow[2]!.x).toBeLessThan(110);
  });

  it('zieht gleichseitige Dreiecke auf und verwirft winzige Formen', () => {
    const tri = dragShapePoints('triangle', from, { x: 110, y: 20 }, true, 2);
    const side = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);
    expect(side(tri[0]!, tri[1]!)).toBeCloseTo(side(tri[1]!, tri[2]!), 5);
    expect(shapeLargeEnough([from, { x: 11, y: 11 }], 3)).toBe(false);
    expect(shapeLargeEnough(tri, 3)).toBe(true);
  });

  it('füllt nur geschlossene Formen des Stifts', () => {
    expect(createShapeStroke('rect', [from, from], { color: '#1a1a1a', width: 2, fill: true }).shape).toEqual({ kind: 'rect', fill: true });
    expect(createShapeStroke('line', [from, from], { color: '#1a1a1a', width: 2, fill: true }).shape?.fill).toBe(false);
    expect(createShapeStroke('rect', [from, from], { tool: 'highlighter', color: '#ffd400', width: 14, fill: true }).shape?.fill).toBe(false);
  });

  it('merkt sich Form und Füllung in den Werkzeugeinstellungen', () => {
    expect(DEFAULT_TOOL_SETTINGS.shapeKind).toBe('line');
    expect(parseToolSettings({ tool: 'shape', shapeKind: 'ellipse', shapeFill: true })).toMatchObject({ tool: 'shape', shapeKind: 'ellipse', shapeFill: true });
    expect(parseToolSettings({ shapeKind: 'stern' }).shapeKind).toBe('line');
    expect(parseAppSettings({}).shapeRecognition).toBe(true);
    expect(parseAppSettings({ shapeRecognition: false }).shapeRecognition).toBe(false);
  });
});

describe('Formen als Striche', () => {
  const rect = (fill: boolean) =>
    createShapeStroke('rect', dragShapePoints('rect', { x: 10, y: 10 }, { x: 110, y: 60 }, false, 2), { color: '#1d4ed8', width: 2, fill });

  it('werden ohne Glättung gezeichnet (Ecken bleiben scharf)', () => {
    const points = renderPoints(rect(false), 2);
    expect(points).toHaveLength(5);
    expect(points[1]).toMatchObject({ x: 220, y: 20 });
  });

  it('gefüllt lassen sie sich auch innen radieren; Teilstücke sind gewöhnliche Striche', () => {
    expect(hitsStroke(rect(false), 60, 35, 3)).toBe(false);
    expect(hitsStroke(rect(true), 60, 35, 3)).toBe(true);
    const pieces = splitStroke(rect(true), 110, 35, 4)!;
    expect(pieces.length).toBeGreaterThan(0);
    expect(pieces.every((p) => p.shape === undefined)).toBe(true);
  });

  it('bleiben beim Duplizieren einer Seite Formen', () => {
    const ink = new InkDocument(1);
    ink.addStroke(0, rect(true));
    ink.duplicatePage(0);
    expect(ink.strokes(1)[0]!.shape).toEqual({ kind: 'rect', fill: true });
  });

  it('werden im Datenformat gespeichert und gelesen; Version 1 bleibt lesbar', () => {
    const s = rect(true);
    const data = serializeInk(1, new Map([[0, [s]]]));
    expect(data.version).toBe(4);
    const parsed = parseInk(encodeInk(data))!;
    expect((parsed.get(0)![0] as Stroke).shape).toEqual({ kind: 'rect', fill: true });
    const v1 = JSON.stringify({ format: 'inkpane-ink', version: 1, pageCount: 1, pages: [{ page: 0, strokes: [{ tool: 'pen', color: '#000000', width: 1, spread: 0.6, z: 1, points: [1, 1, 0.5, 2, 2, 0.5] }] }] });
    expect((parseInk(v1)!.get(0)![0] as Stroke).shape).toBeUndefined();
    // unbekannte Form wird ignoriert, eine Linie kann nicht gefüllt sein
    const odd = JSON.stringify({ ...data, pages: [{ page: 0, strokes: [{ ...data.pages[0]!.strokes[0]!, shape: { kind: 'line', fill: true } }] }] });
    expect((parseInk(odd)!.get(0)![0] as Stroke).shape).toEqual({ kind: 'line', fill: false });
    expect(parseInk(JSON.stringify({ ...data, version: 5 }))).toBeNull();
  });

  it('bekommen im PDF eine halbtransparente Füllung', async () => {
    const toPdf: Matrix = invertMatrix([1, 0, 0, -1, 0, 842]);
    const annotation = strokeToAnnotation(rect(true), toPdf)!;
    expect(annotation.fill).toBe(true);
    expect(annotation.content).toContain('/GS1 gs');
    expect(strokeToAnnotation(rect(false), toPdf)!.fill).toBe(false);

    const base = await (async () => {
      const doc = await PDFDocument.create();
      doc.addPage([595, 842]);
      return doc.save();
    })();
    const out = await writeCopy(base, [{ pageIndex: 0, toPdf, elements: [rect(true)] }], encodeInk(serializeInk(1, new Map([[0, [rect(true)]]]))));
    const doc = await PDFDocument.load(out);
    const annot = doc.context.lookup(doc.getPage(0).node.Annots()!.get(0)) as PDFDict;
    const ap = annot.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N')) as PDFStream;
    const gs = ap.dict.lookup(PDFName.of('Resources'), PDFDict).lookup(PDFName.of('ExtGState'), PDFDict).lookup(PDFName.of('GS1'), PDFDict);
    expect(gs.get(PDFName.of('ca'))?.toString()).toBe('0.25');
  });

  it('sind unabhängig von der Punktdichte (Strichformat bleibt x, y, Druck)', () => {
    const s = rect(false);
    expect(s.points.length % POINT_STRIDE).toBe(0);
    expect(createStroke('pen', '#000000', 1).shape).toBeUndefined();
  });
});

describe('Vorlagen für leere Seiten', () => {
  const w = 210 * MM;
  const h = 297 * MM;

  it('bietet alle Vorlagen an und liest sie aus dem Zwischenspeicher', () => {
    expect(BLANK_BACKGROUNDS.map((b) => b.value)).toEqual(['plain', 'grid', 'lined', 'school12', 'school34', 'mm', 'coord1', 'coord4']);
    expect(parsePageSource({ kind: 'blank', width: w, height: h, background: 'coord4' }, 1)).toMatchObject({ background: 'coord4' });
  });

  it('Lineatur Klasse 1–2: Systeme aus vier Linien im Abstand von 4 mm', () => {
    const lines = patternLines(w, h, 'school12');
    expect(lines.length % 4).toBe(0);
    expect(lines[1]!.y1 - lines[0]!.y1).toBeCloseTo(4 * MM);
    expect(lines.slice(0, 4).map((l) => l.weight)).toEqual(['fine', 'normal', 'strong', 'fine']);
    expect(lines[4]!.y1 - lines[3]!.y1).toBeCloseTo(6 * MM);
  });

  it('Lineatur Klasse 3–4: Grundlinien alle 10 mm mit feiner Mittellinie', () => {
    const lines = patternLines(w, h, 'school34');
    const base = lines.filter((l) => l.weight === 'normal');
    expect(base[1]!.y1 - base[0]!.y1).toBeCloseTo(10 * MM);
    expect(lines.filter((l) => l.weight === 'fine')).toHaveLength(base.length);
  });

  it('Millimeterpapier: 1 mm fein, 5 mm normal, 1 cm kräftig, Rand kräftig', () => {
    const vertical = patternLines(w, h, 'mm').filter((l) => l.x1 === l.x2);
    expect(vertical[1]!.x1 - vertical[0]!.x1).toBeCloseTo(MM);
    expect(vertical[0]!.weight).toBe('strong');
    expect(vertical[5]!.weight).toBe('normal');
    expect(vertical[10]!.weight).toBe('strong');
    expect(vertical[vertical.length - 1]!.weight).toBe('strong');
  });

  it('Koordinatensysteme: Achsen mit Pfeilen und Skalenstrichen, alles auf der Seite', () => {
    for (const background of ['coord1', 'coord4'] as const) {
      const lines = patternLines(w, h, background);
      const axes = lines.filter((l) => l.weight === 'axis');
      const xAxis = axes.find((l) => l.y1 === l.y2 && l.x2 - l.x1 > 50 * MM)!;
      const yAxis = axes.find((l) => l.x1 === l.x2 && l.y1 - l.y2 > 50 * MM)!;
      expect(xAxis).toBeDefined();
      expect(yAxis).toBeDefined();
      // Pfeilspitzen: schräge Linien (I. Quadrant: zwei Systeme)
      expect(axes.filter((l) => l.x1 !== l.x2 && l.y1 !== l.y2)).toHaveLength(background === 'coord1' ? 8 : 4);
      // Skalenstriche 2 mm lang, Abstand 1 cm
      const ticks = [...new Set(axes.filter((l) => l.x1 === l.x2 && Math.abs(l.y2 - l.y1 - 2 * MM) < 0.01).map((l) => l.x1))].sort((a, b) => a - b);
      expect(ticks[1]! - ticks[0]!).toBeCloseTo(10 * MM);
      for (const l of lines) {
        expect(Math.min(l.x1, l.x2)).toBeGreaterThan(0);
        expect(Math.max(l.y1, l.y2)).toBeLessThan(h);
      }
      if (background === 'coord1') {
        // nur positive Achsen: Ursprung links unten
        expect(xAxis.x1).toBeCloseTo(yAxis.x1);
      } else {
        // vier Quadranten: Achsen reichen über den Ursprung hinaus
        expect(xAxis.x1).toBeLessThan(yAxis.x1 - 50 * MM);
      }
    }
  });

  it('Koordinatensystem I. Quadrant: zwei Systeme übereinander, Achsen enden 1 cm vor dem Rand', () => {
    for (const [pw, ph] of [[w, h], [h, w]] as const) {
      const lines = patternLines(pw, ph, 'coord1');
      const grid = lines.filter((l) => l.weight === 'fine');
      const gridLeft = Math.min(...grid.map((l) => l.x1));
      const gridRight = Math.max(...grid.map((l) => l.x2));
      const gridTop = Math.min(...grid.map((l) => l.y1));
      const axes = lines.filter((l) => l.weight === 'axis');
      const xAxes = axes.filter((l) => l.y1 === l.y2 && l.x2 - l.x1 > 30 * MM).sort((a, b) => a.y1 - b.y1);
      const yAxes = axes.filter((l) => l.x1 === l.x2 && l.y1 - l.y2 > 30 * MM).sort((a, b) => a.y2 - b.y2);
      expect(xAxes).toHaveLength(2);
      expect(yAxes).toHaveLength(2);
      // Ursprung jeweils links unten, beide Systeme gleich ausgerichtet
      for (let i = 0; i < 2; i++) {
        expect(xAxes[i]!.x1).toBeCloseTo(yAxes[i]!.x1);
        expect(xAxes[i]!.y1).toBeCloseTo(yAxes[i]!.y1);
        expect(xAxes[i]!.x1 - gridLeft).toBeCloseTo(10 * MM);
      }
      // alle Achsen samt Pfeilspitzen enden mindestens 1 cm vor dem Gitterrand
      for (const l of axes) {
        expect(Math.max(l.x1, l.x2)).toBeLessThanOrEqual(gridRight - 10 * MM + 0.01);
        expect(Math.min(l.y1, l.y2)).toBeGreaterThanOrEqual(gridTop + 10 * MM - 0.01);
      }
      // unteres System: Pfeilspitze der y-Achse mindestens 1 cm unter allem vom oberen System
      const upperLowest = Math.max(...axes.filter((l) => Math.max(l.y1, l.y2) <= xAxes[0]!.y1 + 2 * MM).map((l) => Math.max(l.y1, l.y2)));
      expect(yAxes[1]!.y2 - upperLowest).toBeGreaterThanOrEqual(10 * MM - 0.01);
    }
  });

  it('Koordinatensystem I. Quadrant: auf sehr niedrigen Seiten nur ein System', () => {
    const lines = patternLines(w, 80 * MM, 'coord1');
    const axes = lines.filter((l) => l.weight === 'axis');
    expect(axes.filter((l) => l.x1 !== l.x2 && l.y1 !== l.y2)).toHaveLength(4);
  });
});
