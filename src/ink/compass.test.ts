import { describe, expect, it } from 'vitest';
import { MM } from '../pdf/page-source';
import {
  ArcTracker,
  compassPartAt,
  compassSnapPoints,
  formatRadius,
  hingeHeight,
  leadPoint,
  nearestGridPoint,
  parseRadiusCm,
  snapGridForSource,
  snapCenter,
  snapRadius,
  sweepDegrees,
  type CompassPose,
} from './compass';
import { createStroke, type Stroke } from './stroke';
import { insideRuler, guideEdgeAt, poseCenter, toPage } from './ruler';
import { withKind } from './ruler-overlay';
import { parseRulerSettings, RulerState } from './ruler-state';

const pose: CompassPose = { x: 300, y: 400, angle: 0, radius: 40 * MM };

function stroke(points: [number, number][], shape?: Stroke['shape']): Stroke {
  const s = createStroke('pen', '#000000', 2);
  s.points = points.flatMap(([x, y]) => [x, y, 0.5]);
  if (shape) s.shape = shape;
  return s;
}

describe('Radius', () => {
  it('rastet auf halbe Millimeter und bleibt im erlaubten Bereich', () => {
    expect(snapRadius(42.26 * MM) / MM).toBeCloseTo(42.5);
    expect(snapRadius(42.2 * MM) / MM).toBeCloseTo(42);
    expect(snapRadius(1 * MM) / MM).toBeCloseTo(5);
    expect(snapRadius(900 * MM) / MM).toBeCloseTo(500);
  });

  it('zeigt den Radius in cm mit Komma', () => {
    expect(formatRadius(45 * MM)).toBe('4,5 cm');
    expect(formatRadius(42.5 * MM)).toBe('4,25 cm');
    expect(formatRadius(100 * MM)).toBe('10 cm');
  });

  it('liest Eingaben mit Komma oder Punkt, auch mit „cm“', () => {
    expect(parseRadiusCm('4,5')).toBe(45);
    expect(parseRadiusCm('4.25 cm')).toBe(42.5);
    expect(parseRadiusCm(' 12 ')).toBe(120);
    expect(parseRadiusCm('0,1')).toBeNull();
    expect(parseRadiusCm('80')).toBeNull();
    expect(parseRadiusCm('abc')).toBeNull();
    expect(parseRadiusCm('')).toBeNull();
  });

  it('flacht den Zirkel bei großem Radius ab', () => {
    expect(hingeHeight(20 * MM)).toBeGreaterThan(hingeHeight(100 * MM));
    expect(hingeHeight(400 * MM)).toBeCloseTo(14 * MM);
  });
});

describe('Teile des Zirkels', () => {
  it('erkennt Mine, Schenkel, Spitze und freie Fläche', () => {
    expect(compassPartAt(pose, leadPoint(pose))).toBe('lead');
    expect(compassPartAt(pose, { x: 300, y: 400 })).toBe('body');
    // Gelenk mit Griff liegt über der Mitte zwischen Spitze und Mine
    expect(compassPartAt(pose, { x: 300 + 20 * MM, y: 400 - hingeHeight(pose.radius) - 5 * MM })).toBe('handle');
    // Schenkel zur Spitze
    expect(compassPartAt(pose, { x: 300 + 5 * MM, y: 400 - hingeHeight(pose.radius) / 4 })).toBe('body');
    // Unter der Verbindungslinie ist nichts
    expect(compassPartAt(pose, { x: 300 + 20 * MM, y: 400 + 15 * MM })).toBeNull();
  });

  it('hat einen Fangbereich um die schmalen Teile', () => {
    // 6 mm neben der Spitze: ohne Fangbereich nichts, mit 8 mm die Spitze
    const near = { x: 300 - 6 * MM, y: 400 };
    expect(compassPartAt(pose, near)).toBeNull();
    expect(compassPartAt(pose, near, 8 * MM)).toBe('body');
  });

  it('dreht mit: Mine liegt in Richtung des Winkels', () => {
    const turned = { ...pose, angle: Math.PI / 2 };
    const lead = leadPoint(turned);
    expect(lead.x).toBeCloseTo(300);
    expect(lead.y).toBeCloseTo(400 + 40 * MM);
    expect(compassPartAt(turned, lead)).toBe('lead');
  });

  it('gilt als Hilfsmittel ohne Kanten', () => {
    const rp = { kind: 'compass' as const, ...pose };
    expect(insideRuler(rp, leadPoint(pose))).toBe(true);
    expect(guideEdgeAt(rp, leadPoint(pose), 50)).toBeNull();
  });
});

describe('Rastpunkte der Spitze', () => {
  it('nimmt Strichenden und Ecken von Formen, keine Ellipsen', () => {
    const points = compassSnapPoints([
      stroke([
        [0, 0],
        [5, 5],
        [10, 0],
      ]),
      stroke(
        [
          [20, 20],
          [40, 20],
          [30, 0],
          [20, 20],
        ],
        { kind: 'triangle', fill: false },
      ),
      stroke(
        [
          [100, 100],
          [110, 100],
        ],
        { kind: 'ellipse', fill: false },
      ),
    ]);
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 20 },
      { x: 40, y: 20 },
      { x: 30, y: 0 },
      { x: 20, y: 20 },
    ]);
  });

  it('rastet nur im Fangbereich auf den nächsten Punkt ein', () => {
    const targets = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(snapCenter({ x: 8, y: 1 }, targets, 5)).toEqual({ x: 10, y: 0 });
    expect(snapCenter({ x: 5, y: 9 }, targets, 5)).toEqual({ x: 5, y: 9 });
  });
});

describe('Gitter der Vorlage', () => {
  const a4 = { kind: 'blank' as const, width: 210 * MM, height: 297 * MM };

  it('rastet auf Kästchen-Ecken ein (5 mm)', () => {
    const grid = snapGridForSource({ ...a4, background: 'grid' })!;
    expect(grid).not.toBeNull();
    const x = grid.xs[3]!;
    const y = grid.ys[7]!;
    expect(grid.xs[4]! - x).toBeCloseTo(5 * MM);
    const snapped = snapCenter({ x: x + 1.2 * MM, y: y - 1 * MM }, { points: [], grid }, 3 * MM);
    expect(snapped.x).toBeCloseTo(x);
    expect(snapped.y).toBeCloseTo(y);
  });

  it('kennt Millimeterpapier und Koordinatensysteme, aber keine Lineatur und keine PDF-Seite', () => {
    const mm = snapGridForSource({ ...a4, background: 'mm' })!;
    expect(mm.xs[1]! - mm.xs[0]!).toBeCloseTo(MM);
    expect(snapGridForSource({ ...a4, background: 'coord1' })).not.toBeNull();
    expect(snapGridForSource({ ...a4, background: 'coord4' })).not.toBeNull();
    expect(snapGridForSource({ ...a4, background: 'lined' })).toBeNull();
    expect(snapGridForSource({ ...a4, background: 'plain' })).toBeNull();
    expect(snapGridForSource({ kind: 'pdf', index: 0 })).toBeNull();
    expect(snapGridForSource(undefined)).toBeNull();
  });

  it('rastet nicht weit außerhalb des Gitters ein, Strichenden gehen vor', () => {
    const grid = snapGridForSource({ ...a4, background: 'grid' })!;
    expect(nearestGridPoint(grid, { x: -100 * MM, y: 50 * MM })).toBeNull();
    const x = grid.xs[2]!;
    const y = grid.ys[2]!;
    const end = { x: x + 1 * MM, y };
    expect(snapCenter({ x: x + 1 * MM, y: y + 0.2 }, { points: [end], grid }, 3 * MM)).toEqual(end);
  });
});

describe('Bogen', () => {
  const center = { x: 0, y: 0 };

  it('folgt der Drehung des Stifts und liegt genau auf dem Kreis', () => {
    // Stift setzt neben dem Mittelpunkt auf, Mine liegt rechts
    const arc = new ArcTracker(center, 100, 0, { x: 50, y: 0 });
    const points = arc.follow({ x: 0, y: 50 }); // Vierteldrehung im Uhrzeigersinn
    expect(arc.angle).toBeCloseTo(Math.PI / 2);
    expect(sweepDegrees(arc.sweep)).toBe(90);
    expect(points.length).toBeGreaterThanOrEqual(45);
    for (const p of points) expect(Math.hypot(p.x, p.y)).toBeCloseTo(100);
    expect(points[points.length - 1]!.x).toBeCloseTo(0);
    expect(points[points.length - 1]!.y).toBeCloseTo(100);
  });

  it('zählt über ±180° hinaus weiter und hört nach einem vollen Kreis auf', () => {
    const arc = new ArcTracker(center, 100, 0, { x: 1, y: 0 });
    for (let deg = 10; deg <= 400; deg += 10) {
      const a = (deg * Math.PI) / 180;
      arc.follow({ x: Math.cos(a), y: Math.sin(a) });
    }
    expect(arc.angle).toBeCloseTo(2 * Math.PI);
    expect(sweepDegrees(arc.sweep)).toBe(360);
  });

  it('geht auch gegen den Uhrzeigersinn und zurück', () => {
    const arc = new ArcTracker(center, 100, Math.PI, { x: -1, y: 0 });
    arc.follow({ x: 0, y: -1 }); // gegen den Uhrzeigersinn (auf dem Bildschirm nach oben)
    expect(arc.angle).toBeCloseTo(Math.PI * 1.5);
    arc.follow({ x: 0, y: 1 }); // genau gegenüber: Richtung unbestimmt, nimmt den kurzen Weg ±180°
    arc.follow({ x: -1, y: 0 });
    expect(sweepDegrees(arc.sweep)).toBeGreaterThanOrEqual(90);
  });

  it('ignoriert den Stift direkt über dem Mittelpunkt', () => {
    const arc = new ArcTracker(center, 100, 0, { x: 1, y: 0 });
    expect(arc.follow({ x: 0, y: 0 })).toEqual([]);
    expect(arc.angle).toBe(0);
  });
});

describe('Zirkel als Hilfsmittel', () => {
  it('wird gemerkt: Art und Radius', () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const state = new RulerState(store);
    state.update({ kind: 'compass', compassRadiusMm: 62.5, visible: true });
    const again = new RulerState(store);
    expect(again.settings).toEqual({ visible: false, kind: 'compass', present: false, compassRadiusMm: 62.5 });
    expect(parseRulerSettings({ compassRadiusMm: 9999 }).compassRadiusMm).toBe(500);
    expect(parseRulerSettings({ compassRadiusMm: 'x' }).compassRadiusMm).toBe(40);
  });

  it('wechselt an derselben Stelle zwischen Lineal und Zirkel', () => {
    const ruler = { kind: 'ruler' as const, x: 300, y: 400, angle: 0.3 };
    const compass = withKind(ruler, 'compass', 50 * MM);
    expect(compass.angle).toBe(0);
    expect(compass.radius).toBe(50 * MM);
    const mid = toPage(compass, poseCenter(compass));
    expect(mid.x).toBeCloseTo(300);
    expect(mid.y).toBeCloseTo(400);
    // Spitze und Mine liegen links bzw. rechts der Mitte
    expect(compass.x).toBeCloseTo(300 - 25 * MM);
    const back = withKind(compass, 'triangle');
    expect(back.angle).toBe(0);
    const backMid = toPage(back, poseCenter(back));
    expect(backMid.x).toBeCloseTo(300);
    expect(backMid.y).toBeCloseTo(400);
  });
});
