import { describe, expect, it } from 'vitest';
import { renderPoints, smooth, tangentQuad } from './draw';
import { History } from './history';
import { InkDocument } from './ink-document';
import { eraserSamples, isEraserButton } from './pen-input';
import { describeButtons } from './pen-test';
import { appendPoint, createStroke, distanceToSegment, hitsStroke, pointCount, splitStroke, strokeBounds, widthAt, type Stroke } from './stroke';
import { ToolState, type KeyValueStore } from './tool-state';
import { DEFAULT_TOOL_SETTINGS, parseToolSettings, strokeStyle } from './tools';

function line(points: [number, number][], tool: Stroke['tool'] = 'pen', width = 2): Stroke {
  const stroke = createStroke(tool, '#000000', width);
  for (const [x, y] of points) stroke.points.push(x, y, 0.5);
  return stroke;
}

describe('Strichmodell', () => {
  it('verwirft Punkte, die zu nah am vorigen liegen, übernimmt aber höheren Druck', () => {
    const stroke = createStroke('pen', '#000000', 2);
    expect(appendPoint(stroke, 0, 0, 0.2, 1)).toBe(true);
    expect(appendPoint(stroke, 0.5, 0, 0.8, 1)).toBe(false);
    expect(appendPoint(stroke, 2, 0, 0.5, 1)).toBe(true);
    expect(pointCount(stroke)).toBe(2);
    expect(stroke.points[2]).toBe(0.8);
  });

  it('macht die Stiftbreite druckabhängig, den Textmarker nicht', () => {
    const pen = { tool: 'pen' as const, width: 2, spread: 0.8 };
    expect(widthAt(pen, 0.5)).toBeCloseTo(2);
    expect(widthAt(pen, 1)).toBeCloseTo(3.6);
    expect(widthAt(pen, 0)).toBeCloseTo(0.4);
    expect(widthAt({ ...pen, spread: 0 }, 1)).toBeCloseTo(2);
    expect(widthAt({ ...pen, spread: 0.35 }, 0)).toBeCloseTo(1.3);
    expect(widthAt({ tool: 'highlighter', width: 14, spread: 0.8 }, 0.1)).toBe(14);
  });

  it('gibt Strichen die Druckempfindlichkeit der Einstellung mit', () => {
    expect(createStroke('pen', '#000000', 2, 0.35).spread).toBe(0.35);
    expect(createStroke('highlighter', '#ffd400', 14, 0.8).spread).toBe(0);
    expect(strokeStyle({ ...DEFAULT_TOOL_SETTINGS, pressure: 'none' }, 'pen').spread).toBe(0);
    expect(parseToolSettings({ pressure: 'light' }).pressure).toBe('light');
    expect(parseToolSettings({ pressure: 'extrem' }).pressure).toBe('medium');
  });

  it('berechnet Abstände zu Strecken', () => {
    expect(distanceToSegment(5, 3, 0, 0, 10, 0)).toBeCloseTo(3);
    expect(distanceToSegment(-4, 3, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(distanceToSegment(1, 1, 0, 0, 0, 0)).toBeCloseTo(Math.SQRT2);
  });

  it('erkennt Treffer des Radierers inklusive Strichbreite', () => {
    const stroke = line([
      [0, 0],
      [100, 0],
    ]);
    expect(hitsStroke(stroke, 50, 5, 4)).toBe(true); // 5 ≤ 4 + 1 (halbe Breite)
    expect(hitsStroke(stroke, 50, 6, 4)).toBe(false);
    expect(hitsStroke(stroke, 300, 0, 4)).toBe(false);
    expect(hitsStroke(line([[10, 10]]), 12, 10, 1.5)).toBe(true);
  });

  it('zerteilt Striche beim Teilradieren', () => {
    const stroke = line([
      [0, 0],
      [100, 0],
    ]);
    const pieces = splitStroke(stroke, 50, 0, 5)!;
    expect(pieces).toHaveLength(2);
    const [left, right] = pieces;
    // Schnitt nah am Kreisrand: Radius 5 + halbe Strichbreite 1
    const leftEnd = left!.points.at(-3)!;
    const rightStart = right!.points[0]!;
    expect(leftEnd).toBeLessThan(44);
    expect(leftEnd).toBeGreaterThan(40);
    expect(rightStart).toBeGreaterThan(56);
    expect(rightStart).toBeLessThan(60);
    expect(left!.z).toBe(stroke.z);
    expect(left!.id).not.toBe(stroke.id);
  });

  it('meldet beim Teilradieren „nicht getroffen“ bzw. „ganz entfernt“', () => {
    const stroke = line([
      [0, 0],
      [100, 0],
    ]);
    expect(splitStroke(stroke, 50, 30, 5)).toBeNull();
    expect(splitStroke(stroke, 0, 0, 5)).toHaveLength(1); // nur ein Ende ab
    expect(splitStroke(line([[3, 3]]), 3, 3, 2)).toEqual([]);
    expect(
      splitStroke(
        line([
          [0, 0],
          [4, 0],
        ]),
        2,
        0,
        10,
      ),
    ).toEqual([]);
  });

  it('berechnet das umgebende Rechteck', () => {
    const b = strokeBounds(line([
      [10, 20],
      [30, 5],
    ]));
    expect(b).toEqual({ minX: 9, minY: 4, maxX: 31, maxY: 21 });
  });
});

describe('History', () => {
  it('begrenzt die Schrittzahl und verwirft Wiederholen nach neuem Schritt', () => {
    const log: string[] = [];
    const history = new History(10);
    for (let i = 0; i < 12; i++) {
      history.push({ undo: () => log.push(`u${i}`), redo: () => log.push(`r${i}`) });
    }
    expect(history.size).toBe(10);
    while (history.undo());
    expect(log.at(-1)).toBe('u2');
    expect(history.redo()).toBe(true);
    history.push({ undo: () => undefined, redo: () => undefined });
    expect(history.canRedo).toBe(false);
  });

  it('hält die Grenze im erlaubten Bereich 10–50', () => {
    expect(History.clampLimit(3)).toBe(10);
    expect(History.clampLimit(99)).toBe(50);
    expect(History.clampLimit(Number.NaN)).toBe(20);
  });
});

describe('InkDocument', () => {
  it('macht Striche rückgängig und wiederholt sie', () => {
    const ink = new InkDocument(5);
    const changed: number[] = [];
    ink.onPageChanged((p) => changed.push(p));
    const a = line([[0, 0]]);
    ink.addStroke(2, a);
    expect(ink.strokes(2)).toEqual([a]);
    expect(ink.undo()).toBe(true);
    expect(ink.strokes(2)).toEqual([]);
    expect(ink.isEmpty).toBe(true);
    expect(ink.redo()).toBe(true);
    expect(ink.strokes(2)).toEqual([a]);
    expect(changed).toEqual([2, 2, 2]);
    expect(ink.pagesWithInk()).toEqual([2]);
  });

  it('meldet beim stillen Hinzufügen keine Seitenänderung', () => {
    const ink = new InkDocument(5);
    const changed: number[] = [];
    ink.onPageChanged((p) => changed.push(p));
    ink.addStroke(0, line([[0, 0]]), true);
    expect(changed).toEqual([]);
    expect(ink.state).toEqual({ canUndo: true, canRedo: false, strokeCount: 1, dirty: true });
  });

  it('fasst eine Radiergeste zu einem Schritt zusammen und stellt die Reihenfolge wieder her', () => {
    const ink = new InkDocument(5);
    const [a, b, c] = [line([[0, 0]]), line([[1, 1]]), line([[2, 2]])];
    for (const s of [a, b, c]) ink.addStroke(0, s);
    // erst a, dann c radieren – in getrennten Aufrufen wie bei einer echten Geste
    const erased = [...ink.replaceNow(0, [a.id]), ...ink.replaceNow(0, [c.id])];
    ink.commitChange(0, erased);
    expect(ink.strokes(0)).toEqual([b]);
    ink.undo();
    expect(ink.strokes(0)).toEqual([a, b, c]);
    ink.redo();
    expect(ink.strokes(0)).toEqual([b]);
    // Rückgängig ein zweites Mal: jetzt ist der Radierschritt dran, dann die Striche
    ink.undo();
    ink.undo();
    expect(ink.strokes(0)).toEqual([a, b]);
  });

  it('legt für eine Radiergeste ohne Treffer keinen Schritt an', () => {
    const ink = new InkDocument(5);
    ink.commitChange(0, ink.replaceNow(0, [123]));
    expect(ink.state.canUndo).toBe(false);
  });

  it('macht Teilradieren als einen Schritt rückgängig; Teilstücke bleiben an der Stelle des Originals', () => {
    const ink = new InkDocument(5);
    const a = line([
      [0, 0],
      [100, 0],
    ]);
    const b = line([[50, 50]]);
    ink.addStroke(0, a);
    ink.addStroke(0, b);
    const pieces = splitStroke(a, 50, 0, 5)!;
    const removed = ink.replaceNow(0, [a.id], pieces);
    ink.commitChange(0, removed, pieces);
    expect(ink.strokes(0).map((s) => s.id)).toEqual([...pieces.map((p) => p.id), b.id]);
    expect(ink.state.strokeCount).toBe(3);
    ink.undo();
    expect(ink.strokes(0)).toEqual([a, b]);
    ink.redo();
    expect(ink.strokes(0)).toHaveLength(3);
  });
});

describe('Werkzeuge', () => {
  it('liest gespeicherte Einstellungen tolerant', () => {
    expect(parseToolSettings(null)).toEqual(DEFAULT_TOOL_SETTINGS);
    const parsed = parseToolSettings({ tool: 'zauberstab', penColor: 'red', penSize: 2, highlighterSize: 7 });
    expect(parsed.tool).toBe('pen');
    expect(parsed.penColor).toBe(DEFAULT_TOOL_SETTINGS.penColor);
    expect(parsed.penSize).toBe(2);
    expect(parsed.highlighterSize).toBe(DEFAULT_TOOL_SETTINGS.highlighterSize);
  });

  it('liefert Farbe und Breite je Werkzeug', () => {
    const settings = { ...DEFAULT_TOOL_SETTINGS, penSize: 0, highlighterSize: 2 };
    expect(strokeStyle(settings, 'pen').width).toBe(1);
    expect(strokeStyle(settings, 'highlighter')).toEqual({ color: settings.highlighterColor, width: 20, spread: 0 });
  });

  it('übernimmt nur gültige Schnellwahl-Stärken und Radiermodi', () => {
    const ok = parseToolSettings({ penSizes: [0.5, 2.5, 12], eraserMode: 'partial' });
    expect(ok.penSizes).toEqual([0.5, 2.5, 12]);
    expect(ok.eraserMode).toBe('partial');
    const bad = parseToolSettings({ penSizes: [1, 2], highlighterSizes: [8, 9, 10], eraserMode: 'x' });
    expect(bad.penSizes).toEqual(DEFAULT_TOOL_SETTINGS.penSizes);
    expect(bad.highlighterSizes).toEqual(DEFAULT_TOOL_SETTINGS.highlighterSizes);
    expect(bad.eraserMode).toBe('stroke');
  });

  it('merkt sich Einstellungen im lokalen Speicher', () => {
    const data = new Map<string, string>();
    const store: KeyValueStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
    new ToolState(store).update({ tool: 'highlighter', highlighterColor: '#ff3fa4' });
    const restored = new ToolState(store).settings;
    expect(restored.tool).toBe('highlighter');
    expect(restored.highlighterColor).toBe('#ff3fa4');
  });

  it('übersteht defekte gespeicherte Daten', () => {
    const store: KeyValueStore = { getItem: () => '{kaputt', setItem: () => undefined };
    expect(new ToolState(store).settings).toEqual(DEFAULT_TOOL_SETTINGS);
  });
});

describe('Stifttasten', () => {
  it('erkennt Radierer-Ende und Seitentaste nur beim Stift', () => {
    expect(isEraserButton({ pointerType: 'pen', button: 5, buttons: 32 })).toBe(true);
    expect(isEraserButton({ pointerType: 'pen', button: 2, buttons: 2 })).toBe(true);
    expect(isEraserButton({ pointerType: 'pen', button: 0, buttons: 1 })).toBe(false);
    expect(isEraserButton({ pointerType: 'mouse', button: 2, buttons: 2 })).toBe(false);
  });

  it('verteilt Radier-Prüfpunkte gleichmäßig über schnelle Bewegungen', () => {
    const samples = eraserSamples({ x: 0, y: 0 }, { x: 10, y: 0 }, 4);
    expect(samples.map(([x]) => x.toFixed(3))).toEqual(['3.333', '6.667', '10.000']);
    expect(eraserSamples({ x: 5, y: 5 }, { x: 5, y: 5 }, 4)).toEqual([[5, 5]]);
  });

  it('beschreibt die Tasten in Worten', () => {
    expect(describeButtons({ pointerType: 'pen', button: -1, buttons: 0 })).toBe('schwebt');
    expect(describeButtons({ pointerType: 'pen', button: 0, buttons: 1 })).toBe('Spitze');
    expect(describeButtons({ pointerType: 'pen', button: 2, buttons: 3 })).toBe('Seitentaste');
    expect(describeButtons({ pointerType: 'pen', button: 5, buttons: 32 })).toBe('Radierer-Ende');
  });
});

describe('Glatte Darstellung', () => {
  it('glättet Werte und lässt die Enden fest', () => {
    const values = new Float64Array([0, 10, 0, 10, 0]);
    smooth(values, 2);
    expect(values[0]).toBe(0);
    expect(values[4]).toBe(0);
    expect(Math.max(...values.slice(1, 4)) - Math.min(...values.slice(1, 4))).toBeLessThan(3);
  });

  it('füllt Lücken auf und behält Anfang und Ende', () => {
    const stroke = line([
      [0, 0],
      [10, 0],
      [20, 10],
    ]);
    const points = renderPoints(stroke, 2);
    expect(points[0]).toMatchObject({ x: 0, y: 0 });
    expect(points.at(-1)).toMatchObject({ x: 40, y: 20 });
    for (let i = 1; i < points.length; i++) {
      const gap = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
      expect(gap).toBeLessThanOrEqual(2.6);
    }
  });

  it('glättet Druckschwankungen in der Breite', () => {
    const stroke = createStroke('pen', '#000000', 2, 0.6);
    for (let i = 0; i < 9; i++) stroke.points.push(i, 0, i % 2 === 0 ? 0.2 : 0.8);
    const radii = renderPoints(stroke, 1)
      .slice(5, -5)
      .map((p) => p.r);
    const raw = widthAt(stroke, 0.8) / 2 - widthAt(stroke, 0.2) / 2;
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(raw / 3);
  });

  it('lässt kleine Schleifen mit wenigen Messpunkten nicht zusammenschrumpfen', () => {
    // „o“ mit 2 pt Radius, nur 6 Punkte pro Umlauf, dann ein kurzer Abstrich
    const pts: [number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI / 4 + (2 * Math.PI * i) / 6;
      pts.push([10 + 2 * Math.cos(a), 10 + 2 * Math.sin(a)]);
    }
    for (let i = 1; i <= 3; i++) pts.push([10 + 2 * Math.cos(Math.PI / 4), 10 + 2 * Math.sin(Math.PI / 4) + i]);
    const scale = 3;
    const points = renderPoints(line(pts), scale);
    const loop = points.slice(2, Math.round(points.length * 0.6));
    const radius = loop.reduce((sum, p) => sum + Math.hypot(p.x - 30, p.y - 30), 0) / loop.length / scale;
    expect(radius).toBeGreaterThan(1.5); // ohne Begrenzung ≈ 1,2
  });

  it('glättet weiterhin das Zittern einer geraden Linie', () => {
    const stroke = line(Array.from({ length: 20 }, (_, i): [number, number] => [i, i % 2 === 0 ? 0.3 : -0.3]));
    const ys = renderPoints(stroke, 1)
      .slice(8, -8)
      .map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.6);
  });

  it('legt die Tangenten-Vierecke außen an beide Kreise, im Umlaufsinn der Kreise', () => {
    const a = { x: 0, y: 0, r: 2 };
    const b = { x: 10, y: 0, r: 1 };
    const quad = tangentQuad(a, b)!;
    const corners = [0, 2, 4, 6].map((k) => ({ x: quad[k]!, y: quad[k + 1]! }));
    expect(Math.hypot(corners[0]!.x - a.x, corners[0]!.y - a.y)).toBeCloseTo(2);
    expect(Math.hypot(corners[1]!.x - b.x, corners[1]!.y - b.y)).toBeCloseTo(1);
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const p = corners[i]!;
      const q = corners[(i + 1) % 4]!;
      area += p.x * q.y - q.x * p.y;
    }
    expect(area).toBeGreaterThan(0);
    expect(tangentQuad(a, { x: 0.5, y: 0, r: 1 })).toBeNull(); // kleiner Kreis liegt im großen
  });
});
