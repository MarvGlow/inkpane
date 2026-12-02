import { describe, expect, it } from 'vitest';
import { InkDocument } from './ink-document';
import { LassoSelection } from './lasso';
import type { PageHost } from './ink-overlay';
import {
  clampMove,
  cornerScale,
  duplicateStrokes,
  recolorStroke,
  selectInLasso,
  selectionBounds,
  strokeAt,
  transformBounds,
  transformStroke,
} from './selection';
import { createStroke, type Stroke } from './stroke';
import { ToolState } from './tool-state';

function line(points: [number, number][], tool: Stroke['tool'] = 'pen', width = 2, color = '#000000'): Stroke {
  const stroke = createStroke(tool, color, width);
  for (const [x, y] of points) stroke.points.push(x, y, 0.5);
  return stroke;
}

/** Quadratische Schlinge von (a, a) bis (b, b) */
function square(a: number, b: number): number[] {
  return [a, a, b, a, b, b, a, b];
}

const PAGE = { width: 600, height: 800 };

describe('Lasso: Auswahl', () => {
  it('wählt Striche, die zum größten Teil in der Schlinge liegen', () => {
    const inside = line([[10, 10], [20, 20], [30, 30]]);
    const half = line([[40, 40], [60, 60], [90, 90], [120, 120]]); // zwei von vier Punkten drin
    const mostlyOut = line([[45, 45], [150, 150], [160, 160]]);
    const outside = line([[200, 200], [210, 210]]);
    const ids = selectInLasso([inside, half, mostlyOut, outside], square(0, 100));
    expect(ids).toEqual([inside.id, half.id]);
  });

  it('wählt nichts mit einer Schlinge aus weniger als drei Punkten', () => {
    expect(selectInLasso([line([[1, 1], [2, 2]])], [0, 0, 10, 10])).toEqual([]);
  });

  it('wählt beim Antippen den obersten getroffenen Strich', () => {
    const below = line([[0, 50], [100, 50]]);
    const above = line([[50, 0], [50, 100]]);
    expect(strokeAt([below, above], 50, 50, 3)?.id).toBe(above.id);
    expect(strokeAt([below, above], 300, 300, 3)).toBeNull();
  });

  it('berechnet den Rahmen inklusive Strichbreite', () => {
    const b = selectionBounds([line([[10, 10], [20, 10]], 'pen', 4), line([[5, 30], [6, 31]], 'pen', 2)]);
    expect(b).toEqual({ minX: 4, minY: 8, maxX: 22, maxY: 32 });
    expect(selectionBounds([])).toBeNull();
  });
});

describe('Lasso: Verschieben und Skalieren', () => {
  it('verschiebt Punkte, behält ID, Zeichenreihenfolge, Druck und Form', () => {
    const stroke = line([[0, 0], [10, 0], [10, 10], [0, 0]]);
    stroke.shape = { kind: 'triangle', fill: true };
    const moved = transformStroke(stroke, { dx: 5, dy: -2, scale: 1, origin: { x: 0, y: 0 } });
    expect(moved.id).toBe(stroke.id);
    expect(moved.z).toBe(stroke.z);
    expect(moved.points.slice(0, 6)).toEqual([5, -2, 0.5, 15, -2, 0.5]);
    expect(moved.shape).toEqual({ kind: 'triangle', fill: true });
    expect(moved.shape).not.toBe(stroke.shape);
    expect(stroke.points[0]).toBe(0); // Original unverändert
  });

  it('skaliert um die gegenüberliegende Ecke und lässt die Strichbreite mitwachsen', () => {
    const stroke = line([[10, 10], [30, 30]], 'pen', 2);
    const b = selectionBounds([stroke])!; // 9…31
    const t = cornerScale(b, 'se', { x: 9 + 44, y: 9 + 44 }); // Diagonale verdoppelt
    expect(t.scale).toBeCloseTo(2);
    expect(t.origin).toEqual({ x: 9, y: 9 });
    const scaled = transformStroke(stroke, t);
    expect(scaled.width).toBeCloseTo(4);
    expect(scaled.points[0]).toBeCloseTo(11);
    expect(selectionBounds([scaled])!.maxX).toBeCloseTo(53);
    expect(transformBounds(b, t).maxX).toBeCloseTo(53);
  });

  it('hält beim Skalieren eine Mindestgröße ein (auch beim Ziehen über die Ecke hinaus)', () => {
    const b = { minX: 0, minY: 0, maxX: 60, maxY: 60 };
    const t = cornerScale(b, 'nw', { x: 100, y: 100 });
    expect(t.scale).toBeCloseTo(0.1);
    expect(t.origin).toEqual({ x: 60, y: 60 });
  });

  it('lässt die Auswahl nicht ganz von der Seite schieben', () => {
    const b = { minX: 100, minY: 100, maxX: 200, maxY: 150 };
    expect(clampMove(b, 10, 10, PAGE)).toEqual({ dx: 10, dy: 10 });
    expect(clampMove(b, -1000, 2000, PAGE)).toEqual({ dx: -188, dy: 688 });
  });
});

describe('Lasso: Duplizieren und Umfärben', () => {
  it('dupliziert mit neuen IDs obenauf, versetzt und in gleicher Reihenfolge', () => {
    const a = line([[10, 10], [20, 20]]);
    const b = line([[30, 30], [40, 40]], 'highlighter', 8, '#ffd400');
    const copies = duplicateStrokes([a, b], PAGE);
    expect(copies).toHaveLength(2);
    expect(copies[0]!.id).toBeGreaterThan(b.id);
    expect(copies[0]!.z).toBeLessThan(copies[1]!.z);
    expect(copies[0]!.points[0]).toBe(22);
    expect(copies[1]!.tool).toBe('highlighter');
    expect(copies[1]!.color).toBe('#ffd400');
  });

  it('versetzt die Kopie am rechten unteren Seitenrand in die Gegenrichtung', () => {
    const copies = duplicateStrokes([line([[590, 790], [595, 795]])], PAGE);
    expect(copies[0]!.points.slice(0, 2)).toEqual([578, 778]);
  });

  it('färbt um und meldet, wenn sich nichts ändert', () => {
    const stroke = line([[0, 0], [1, 1]]);
    expect(recolorStroke(stroke, '#000000')).toBeNull();
    const red = recolorStroke(stroke, '#dc2626')!;
    expect(red.id).toBe(stroke.id);
    expect(red.color).toBe('#dc2626');
  });
});

describe('InkDocument: Auswahl-Schritte', () => {
  it('fasst Ersetzen zu einem Schritt zusammen (Rückgängig/Wiederholen)', () => {
    const ink = new InkDocument(1);
    const a = line([[0, 0], [10, 10]]);
    ink.addStroke(0, a);
    const red = recolorStroke(a, '#dc2626')!;
    expect(ink.replaceStep(0, [a.id], [red])).toBe(true);
    expect(ink.strokes(0)[0]!.color).toBe('#dc2626');
    ink.undo();
    expect(ink.strokes(0)[0]!.color).toBe('#000000');
    ink.redo();
    expect(ink.strokes(0)[0]!.color).toBe('#dc2626');
    expect(ink.replaceStep(0, [999])).toBe(false);
  });

  it('liefert Striche nach ID in Zeichenreihenfolge', () => {
    const ink = new InkDocument(1);
    const a = line([[0, 0], [1, 1]]);
    const b = line([[2, 2], [3, 3]]);
    ink.addStroke(0, a);
    ink.addStroke(0, b);
    expect(ink.strokesById(0, [b.id, a.id]).map((s) => s.id)).toEqual([a.id, b.id]);
  });
});

/** Seitenansicht für die Auswahl: eine Seite 600 × 800 pt, 1 CSS-Pixel pro Punkt */
function host(): { host: PageHost; slot: HTMLElement } {
  const slot = document.createElement('div');
  slot.className = 'page';
  document.body.append(slot);
  return {
    slot,
    host: {
      pageElement: (i) => (i === 0 ? slot : undefined),
      cssPerPoint: () => 1,
      pageCssSize: () => ({ width: 600, height: 800 }),
    },
  };
}

function memoryTools(): ToolState {
  const data = new Map<string, string>();
  return new ToolState({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
}

describe('LassoSelection', () => {
  function setup(): { ink: InkDocument; sel: LassoSelection; slot: HTMLElement; a: Stroke; b: Stroke } {
    const ink = new InkDocument(1);
    const a = line([[10, 10], [40, 40]]);
    const b = line([[300, 300], [320, 320]]);
    ink.addStroke(0, a);
    ink.addStroke(0, b);
    const { host: h, slot } = host();
    const sel = new LassoSelection(h, ink, memoryTools());
    return { ink, sel, slot, a, b };
  }

  function lasso(sel: LassoSelection, slot: HTMLElement, from: number, to: number): void {
    sel.begin(0, slot, { x: from, y: from }, slot, 1);
    sel.move({ x: to, y: from });
    sel.move({ x: to, y: to });
    sel.move({ x: from, y: to });
    sel.end();
  }

  it('wählt per Schlinge und zeigt den Rahmen in der Seite', () => {
    const { sel, slot, a } = setup();
    lasso(sel, slot, 0, 100);
    expect([...sel.selectedIds]).toEqual([a.id]);
    const frame = slot.querySelector<HTMLElement>('.selection-frame')!;
    expect(frame.hidden).toBe(false);
    expect(slot.querySelector('.lasso-path')).toBeNull();
  });

  it('verschiebt die Auswahl als einen Schritt', () => {
    const { ink, sel, slot, a } = setup();
    lasso(sel, slot, 0, 100);
    sel.begin(0, slot, { x: 20, y: 20 }, slot, 1);
    sel.move({ x: 60, y: 30 });
    sel.move({ x: 70, y: 40 });
    sel.end();
    const moved = ink.strokesById(0, [a.id])[0]!;
    expect(moved.points.slice(0, 2)).toEqual([60, 30]);
    ink.undo();
    expect(ink.strokesById(0, [a.id])[0]!.points.slice(0, 2)).toEqual([10, 10]);
    ink.redo();
    expect(ink.strokesById(0, [a.id])[0]!.points.slice(0, 2)).toEqual([60, 30]);
  });

  it('skaliert an einer Ecke', () => {
    const { ink, sel, slot, a } = setup();
    lasso(sel, slot, 0, 100);
    const handle = slot.querySelector<HTMLElement>('.sel-se')!;
    // Rahmen 9…41: Ecke von (41, 41) nach (73, 73) → doppelt so groß
    sel.begin(0, slot, { x: 41, y: 41 }, handle, 1);
    sel.move({ x: 73, y: 73 });
    sel.end();
    const scaled = ink.strokesById(0, [a.id])[0]!;
    expect(scaled.width).toBeCloseTo(4);
    expect(scaled.points[3]).toBeCloseTo(71);
  });

  it('dupliziert, färbt um und löscht – jeweils ein Schritt', () => {
    const { ink, sel, slot, a } = setup();
    lasso(sel, slot, 0, 100);
    expect(sel.duplicate()).toBe(true);
    expect(ink.strokes(0)).toHaveLength(3);
    expect(sel.selectedIds.has(a.id)).toBe(false);
    expect(sel.recolor('pen', '#15803d')).toBe(true);
    expect(ink.strokes(0)[2]!.color).toBe('#15803d');
    expect(ink.strokes(0)[0]!.color).toBe('#000000');
    expect(sel.deleteSelected()).toBe(true);
    expect(ink.strokes(0)).toHaveLength(2);
    expect(sel.hasSelection).toBe(false);
    ink.undo(); // Löschen
    ink.undo(); // Umfärben
    expect(ink.strokes(0)[2]!.color).toBe('#000000');
    ink.undo(); // Duplizieren
    expect(ink.strokes(0)).toHaveLength(2);
  });

  it('wählt per Antippen einen Strich, Antippen ins Leere hebt die Auswahl auf', () => {
    const { sel, slot, b } = setup();
    sel.begin(0, slot, { x: 310, y: 310 }, slot, 1);
    sel.end();
    expect([...sel.selectedIds]).toEqual([b.id]);
    sel.begin(0, slot, { x: 500, y: 100 }, slot, 1);
    sel.end();
    expect(sel.hasSelection).toBe(false);
  });

  it('bricht eine Bewegung ab und legt die Striche zurück', () => {
    const { ink, sel, slot, a } = setup();
    lasso(sel, slot, 0, 100);
    sel.begin(0, slot, { x: 20, y: 20 }, slot, 1);
    sel.move({ x: 80, y: 80 });
    sel.cancel();
    expect(ink.strokesById(0, [a.id])[0]!.points.slice(0, 2)).toEqual([10, 10]);
    expect(ink.state.canUndo).toBe(true); // nur die beiden Striche
    ink.undo();
    ink.undo();
    expect(ink.state.canUndo).toBe(false);
  });
});
