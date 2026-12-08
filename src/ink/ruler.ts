import { MM } from '../pdf/page-source';
import { compassBounds, compassPartAt, DEFAULT_COMPASS_RADIUS_MM } from './compass';

/**
 * Lineal und Geodreieck (Etappe 15): Hilfsmittel über der Seite, kein Teil des Dokuments.
 * Alle Maße in PDF-Punkten der Seite (wie die Vorlagen), damit die Skala echte Zentimeter zeigt.
 *
 * Jedes Hilfsmittel hat ein eigenes Koordinatensystem („lokal“), dessen Ursprung der Drehpunkt
 * ist: beim Lineal die Mitte, beim Geodreieck die Mitte der langen Kante (Nullpunkt der Skalen).
 * Auf der Seite liegt es bei `x`, `y`, gedreht um `angle` (Bogenmaß, im Uhrzeigersinn wie CSS).
 */
export type RulerKind = 'ruler' | 'triangle' | 'compass';
/** Hilfsmittel mit geraden Kanten */
export type StraightKind = Exclude<RulerKind, 'compass'>;

export interface RulerPose {
  kind: RulerKind;
  x: number;
  y: number;
  angle: number;
  /**
   * Nur Zirkel (Etappe 18, siehe compass.ts): Abstand Spitze–Mine in PDF-Punkten. Beim Zirkel
   * ist (`x`, `y`) die Spitze und `angle` die Richtung zur Mine.
   */
  radius?: number;
}

/** Radius des Zirkels (PDF-Punkte) */
export function compassRadius(pose: RulerPose): number {
  return pose.radius ?? DEFAULT_COMPASS_RADIUS_MM * MM;
}

export interface Point {
  x: number;
  y: number;
}

/** Lineal: 17 cm lang, 2,5 cm breit, Skala 0–16 cm an der oberen Kante */
export const RULER_LENGTH = 170 * MM;
export const RULER_WIDTH = 25 * MM;
export const RULER_SCALE_CM = 16;
/** Geodreieck: lange Kante 16 cm, Höhe 8 cm; Skala −7…7 cm, Winkelskala um den Nullpunkt */
export const TRIANGLE_HALF = 80 * MM;
export const TRIANGLE_SCALE_CM = 7;

/** So nah (CSS-Pixel) an einer Kante zeichnet der Stift an der Kante entlang */
export const EDGE_SNAP_PX = 22;
/** So nah (Grad) an 0°, 45°, 90° … rastet die Drehung ein */
export const ANGLE_SNAP_DEG = 2.5;

/** Umriss im lokalen System, im Uhrzeigersinn (y nach unten) – Normale `(d.y, −d.x)` zeigt nach außen */
export function rulerOutline(kind: StraightKind): Point[] {
  if (kind === 'ruler') {
    const l = RULER_LENGTH / 2;
    const w = RULER_WIDTH / 2;
    return [
      { x: -l, y: -w },
      { x: l, y: -w },
      { x: l, y: w },
      { x: -l, y: w },
    ];
  }
  const s = TRIANGLE_HALF;
  return [
    { x: -s, y: 0 },
    { x: 0, y: -s },
    { x: s, y: 0 },
  ];
}

/** Kanten, an denen gezeichnet werden kann: beim Lineal die langen Seiten, beim Geodreieck alle drei */
function drawingEdges(kind: StraightKind): [Point, Point][] {
  const o = rulerOutline(kind);
  const edges = o.map((a, i): [Point, Point] => [a, o[(i + 1) % o.length]!]);
  return kind === 'ruler' ? [edges[0]!, edges[2]!] : edges;
}

/** Umgebendes Rechteck im lokalen System */
export function rulerBounds(kind: StraightKind): { x: number; y: number; width: number; height: number } {
  const o = rulerOutline(kind);
  const xs = o.map((p) => p.x);
  const ys = o.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Umgebendes Rechteck im lokalen System für jedes Hilfsmittel (beim Zirkel abhängig vom Radius) */
export function poseBounds(pose: RulerPose): { x: number; y: number; width: number; height: number } {
  return pose.kind === 'compass' ? compassBounds(compassRadius(pose)) : rulerBounds(pose.kind);
}

/** Mitte des Hilfsmittels im lokalen System (beim Zirkel die Mitte zwischen Spitze und Mine) */
export function poseCenter(pose: RulerPose): Point {
  if (pose.kind === 'compass') return { x: compassRadius(pose) / 2, y: 0 };
  const b = rulerBounds(pose.kind);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export function toPage(pose: RulerPose, p: Point): Point {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  return { x: pose.x + p.x * c - p.y * s, y: pose.y + p.x * s + p.y * c };
}

export function toLocal(pose: RulerPose, p: Point): Point {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  const dx = p.x - pose.x;
  const dy = p.y - pose.y;
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/** Liegt der Seitenpunkt `p` auf dem Hilfsmittel? */
export function insideRuler(pose: RulerPose, p: Point): boolean {
  if (pose.kind === 'compass') return compassPartAt({ ...pose, radius: compassRadius(pose) }, p) !== null;
  const q = toLocal(pose, p);
  const o = rulerOutline(pose.kind);
  let inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const a = o[i]!;
    const b = o[j]!;
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Kante als Strecke auf der Seite mit nach außen zeigender Normale (Länge 1) */
export interface GuideEdge {
  a: Point;
  b: Point;
  normal: Point;
}

/**
 * Kante, an der ein Strich ab `p` entlanglaufen soll: Beginnt er auf dem Hilfsmittel, die
 * nächste Kante; beginnt er außerhalb, eine Kante, die höchstens `maxDistance` (PDF-Punkte)
 * entfernt ist und neben der er liegt (nicht hinter ihrem Ende). Sonst `null` (frei zeichnen).
 */
export function guideEdgeAt(pose: RulerPose, p: Point, maxDistance: number): GuideEdge | null {
  if (pose.kind === 'compass') return null;
  const inside = insideRuler(pose, p);
  const q = toLocal(pose, p);
  let best: { edge: [Point, Point]; distance: number } | null = null;
  for (const edge of drawingEdges(pose.kind)) {
    const [a, b] = edge;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / (length * length);
    // Abstand zur Geraden der Kante (positiv: außen)
    const outside = ((q.x - a.x) * dy - (q.y - a.y) * dx) / length;
    let distance: number;
    if (inside) {
      distance = Math.abs(outside);
    } else {
      if (outside < 0 || t < 0 || t > 1) continue;
      distance = outside;
      if (distance > maxDistance) continue;
    }
    if (!best || distance < best.distance) best = { edge, distance };
  }
  if (!best) return null;
  const [a, b] = best.edge;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const localNormal = { x: (b.y - a.y) / length, y: -(b.x - a.x) / length };
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  return {
    a: toPage(pose, a),
    b: toPage(pose, b),
    normal: { x: localNormal.x * c - localNormal.y * s, y: localNormal.x * s + localNormal.y * c },
  };
}

/**
 * Punkt `p` auf die Kante legen (senkrecht projiziert, nicht über ihre Enden hinaus) und um
 * `offset` nach außen schieben – so liegt ein Strich der Breite 2·offset genau an der Kante.
 */
export function projectToEdge(edge: GuideEdge, p: Point, offset: number): Point {
  const dx = edge.b.x - edge.a.x;
  const dy = edge.b.y - edge.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - edge.a.x) * dx + (p.y - edge.a.y) * dy) / (dx * dx + dy * dy)));
  return { x: edge.a.x + dx * t + edge.normal.x * offset, y: edge.a.y + dy * t + edge.normal.y * offset };
}

/** Rastet bei 0°, 45°, 90° … ein, wenn der Winkel höchstens ANGLE_SNAP_DEG davon entfernt ist. */
export function snapAngle(angle: number): number {
  const step = Math.PI / 4;
  const nearest = Math.round(angle / step) * step;
  return Math.abs(angle - nearest) <= (ANGLE_SNAP_DEG * Math.PI) / 180 ? nearest : angle;
}

/** Winkel zur Anzeige: ganze Grad gegen den Uhrzeigersinn (wie in der Mathematik), 0–359 */
export function angleDegrees(angle: number): number {
  const deg = Math.round((-angle * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}

/**
 * Neue Lage nach einer Bewegung mit einem oder zwei Fingern. `from`/`to`: Fingerpunkte (PDF-Punkte
 * der Seite) zu Beginn bzw. jetzt; bei zwei Fingern wird um ihre Mitte gedreht (eingerastet),
 * die Größe bleibt. Bezugslage ist `start` (Lage zu Beginn).
 */
export function movedPose(start: RulerPose, from: readonly Point[], to: readonly Point[]): RulerPose {
  if (from.length === 0 || from.length !== to.length) return start;
  if (from.length === 1) {
    return { ...start, x: start.x + to[0]!.x - from[0]!.x, y: start.y + to[0]!.y - from[0]!.y };
  }
  const [a0, b0] = from as [Point, Point];
  const [a1, b1] = to as [Point, Point];
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  const turn = Math.atan2(b1.y - a1.y, b1.x - a1.x) - Math.atan2(b0.y - a0.y, b0.x - a0.x);
  const angle = snapAngle(normalizeAngle(start.angle + turn));
  const delta = angle - start.angle;
  // Der Punkt unter der Fingermitte bleibt unter der Fingermitte
  const c = Math.cos(delta);
  const s = Math.sin(delta);
  const rx = start.x - m0.x;
  const ry = start.y - m0.y;
  return { ...start, angle, x: m1.x + rx * c - ry * s, y: m1.y + rx * s + ry * c };
}

/** Winkel auf (−π, π] */
export function normalizeAngle(angle: number): number {
  let a = angle % (2 * Math.PI);
  if (a <= -Math.PI) a += 2 * Math.PI;
  if (a > Math.PI) a -= 2 * Math.PI;
  return a;
}
