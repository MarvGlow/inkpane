import { describe, expect, it } from 'vitest';
import { MM } from '../pdf/page-source';
import {
  RULER_LENGTH,
  RULER_WIDTH,
  TRIANGLE_HALF,
  angleDegrees,
  guideEdgeAt,
  insideRuler,
  movedPose,
  normalizeAngle,
  projectToEdge,
  rulerBounds,
  snapAngle,
  toLocal,
  toPage,
  type RulerPose,
} from './ruler';
import { parseRulerSettings, RulerState } from './ruler-state';
import { withKind } from './ruler-overlay';

const deg = (d: number): number => (d * Math.PI) / 180;
const ruler: RulerPose = { kind: 'ruler', x: 300, y: 400, angle: 0 };
const triangle: RulerPose = { kind: 'triangle', x: 300, y: 400, angle: 0 };

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('Lineal: Lage', () => {
  it('rechnet zwischen Seite und Hilfsmittel hin und zurück', () => {
    const pose: RulerPose = { kind: 'ruler', x: 120, y: 80, angle: deg(33) };
    const p = { x: 17, y: -42 };
    const back = toLocal(pose, toPage(pose, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it('erkennt Punkte auf dem Lineal und dem Geodreieck', () => {
    expect(insideRuler(ruler, { x: 300, y: 400 })).toBe(true);
    expect(insideRuler(ruler, { x: 300 + RULER_LENGTH / 2 + 1, y: 400 })).toBe(false);
    expect(insideRuler(ruler, { x: 300, y: 400 + RULER_WIDTH / 2 + 1 })).toBe(false);
    // Geodreieck: Spitze nach oben, lange Kante bei y = 400
    expect(insideRuler(triangle, { x: 300, y: 390 })).toBe(true);
    expect(insideRuler(triangle, { x: 300, y: 410 })).toBe(false);
    expect(insideRuler(triangle, { x: 300 + TRIANGLE_HALF - 5, y: 370 })).toBe(false);
  });

  it('Maße: Lineal 17 × 2,5 cm, Geodreieck 16 × 8 cm', () => {
    expect(rulerBounds('ruler').width).toBeCloseTo(170 * MM);
    expect(rulerBounds('ruler').height).toBeCloseTo(25 * MM);
    expect(rulerBounds('triangle').width).toBeCloseTo(160 * MM);
    expect(rulerBounds('triangle').height).toBeCloseTo(80 * MM);
  });
});

describe('Lineal: Kante finden', () => {
  const top = 400 - RULER_WIDTH / 2;
  const bottom = 400 + RULER_WIDTH / 2;

  it('nimmt nahe der Kante außerhalb die Kante', () => {
    const edge = guideEdgeAt(ruler, { x: 320, y: top - 8 }, 15);
    expect(edge).not.toBeNull();
    expect(edge!.a.y).toBeCloseTo(top);
    expect(edge!.normal.y).toBeCloseTo(-1);
  });

  it('zeichnet weiter weg frei', () => {
    expect(guideEdgeAt(ruler, { x: 320, y: top - 20 }, 15)).toBeNull();
    // neben dem Ende des Lineals
    expect(guideEdgeAt(ruler, { x: 300 + RULER_LENGTH / 2 + 5, y: top - 2 }, 15)).toBeNull();
  });

  it('nimmt auf dem Lineal die nächste Kante', () => {
    expect(guideEdgeAt(ruler, { x: 320, y: top + 3 }, 15)!.normal.y).toBeCloseTo(-1);
    expect(guideEdgeAt(ruler, { x: 320, y: bottom - 3 }, 15)!.normal.y).toBeCloseTo(1);
  });

  it('beim Geodreieck auch die schrägen Kanten', () => {
    // links oberhalb der linken Kante (Normale zeigt nach links oben)
    const p = toPage(triangle, { x: -TRIANGLE_HALF / 2 - 4, y: -TRIANGLE_HALF / 2 - 4 });
    const edge = guideEdgeAt(triangle, p, 15)!;
    expect(edge.normal.x).toBeCloseTo(-Math.SQRT1_2);
    expect(edge.normal.y).toBeCloseTo(-Math.SQRT1_2);
  });

  it('folgt der Drehung', () => {
    const turned: RulerPose = { ...ruler, angle: deg(90) };
    // um 90° im Uhrzeigersinn gedreht: die obere Kante liegt jetzt rechts
    const edge = guideEdgeAt(turned, { x: 300 + RULER_WIDTH / 2 + 5, y: 420 }, 15)!;
    expect(edge.normal.x).toBeCloseTo(1);
    expect(edge.a.x).toBeCloseTo(300 + RULER_WIDTH / 2);
  });
});

describe('Lineal: an der Kante zeichnen', () => {
  const edge = guideEdgeAt(ruler, { x: 300, y: 400 - RULER_WIDTH / 2 - 5 }, 15)!;

  it('legt Punkte auf die Kante, um die halbe Strichbreite nach außen', () => {
    const p = projectToEdge(edge, { x: 310, y: 330 }, 1.5);
    expect(p.x).toBeCloseTo(310);
    expect(p.y).toBeCloseTo(400 - RULER_WIDTH / 2 - 1.5);
  });

  it('nicht über die Enden hinaus', () => {
    const p = projectToEdge(edge, { x: 2000, y: 0 }, 0);
    expect(p.x).toBeCloseTo(300 + RULER_LENGTH / 2);
  });
});

describe('Lineal: drehen und verschieben', () => {
  it('rastet bei 0°, 45°, 90° … ein', () => {
    expect(snapAngle(deg(2))).toBe(0);
    expect(snapAngle(deg(44))).toBeCloseTo(deg(45));
    expect(snapAngle(deg(-91.5))).toBeCloseTo(deg(-90));
    expect(snapAngle(deg(30))).toBeCloseTo(deg(30));
  });

  it('zeigt Grad gegen den Uhrzeigersinn', () => {
    expect(angleDegrees(0)).toBe(0);
    expect(angleDegrees(deg(-30))).toBe(30);
    expect(angleDegrees(deg(30))).toBe(330);
    expect(normalizeAngle(deg(270))).toBeCloseTo(deg(-90));
  });

  it('verschiebt mit einem Finger', () => {
    const moved = movedPose(ruler, [{ x: 10, y: 10 }], [{ x: 25, y: 5 }]);
    expect(moved).toEqual({ ...ruler, x: 315, y: 395 });
  });

  it('dreht mit zwei Fingern um ihre Mitte', () => {
    const from = [
      { x: 250, y: 400 },
      { x: 350, y: 400 },
    ];
    // Finger um 30° im Uhrzeigersinn um (300, 400)
    const c = Math.cos(deg(30));
    const s = Math.sin(deg(30));
    const to = [
      { x: 300 - 50 * c, y: 400 - 50 * s },
      { x: 300 + 50 * c, y: 400 + 50 * s },
    ];
    const moved = movedPose(ruler, from, to);
    expect(moved.angle).toBeCloseTo(deg(30));
    expect(moved.x).toBeCloseTo(300);
    expect(moved.y).toBeCloseTo(400);
    // Fast 45°: rastet ein, der Punkt unter der Fingermitte bleibt dort
    const near = movedPose({ ...ruler, x: 400 }, from, [
      { x: 300 - 50 * Math.cos(deg(44)), y: 400 - 50 * Math.sin(deg(44)) },
      { x: 300 + 50 * Math.cos(deg(44)), y: 400 + 50 * Math.sin(deg(44)) },
    ]);
    expect(near.angle).toBeCloseTo(deg(45));
    expect(Math.hypot(near.x - 300, near.y - 400)).toBeCloseTo(100);
  });

  it('Wechsel Lineal ↔ Geodreieck behält die Mitte', () => {
    const t = withKind(ruler, 'triangle');
    expect(t.kind).toBe('triangle');
    const b = rulerBounds('triangle');
    const mid = toPage(t, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    expect(mid.x).toBeCloseTo(300);
    expect(mid.y).toBeCloseTo(400);
  });
});

describe('Lineal: Einstellungen', () => {
  it('ist nach dem Start nie eingeblendet und merkt Art und Präsentation', () => {
    expect(parseRulerSettings({ visible: true, kind: 'triangle', present: true })).toEqual({ visible: false, kind: 'triangle', present: true, compassRadiusMm: 40 });
    expect(parseRulerSettings('kaputt')).toEqual({ visible: false, kind: 'ruler', present: false, compassRadiusMm: 40 });
    const store = memoryStore();
    const state = new RulerState(store);
    state.update({ visible: true, kind: 'triangle' });
    expect(state.settings.visible).toBe(true);
    expect(JSON.parse(store.data.get('inkpane.ruler')!)).toEqual({ kind: 'triangle', present: false, compassRadiusMm: 40 });
    expect(new RulerState(store).settings).toEqual({ visible: false, kind: 'triangle', present: false, compassRadiusMm: 40 });
  });
});
