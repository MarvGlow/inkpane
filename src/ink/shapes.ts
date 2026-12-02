import { createStroke, POINT_STRIDE, type ShapeKind, type Stroke, type StrokeTool } from './stroke';

/**
 * Formen (Etappe 9): Geometrie für das Werkzeug „Form“ (aufziehen) und die Formerkennung
 * (Stift am Ende eines Strichs kurz stillhalten). Ohne DOM. Alle Koordinaten in PDF-Punkten der
 * angezeigten Seite, Ursprung oben links, y nach unten.
 */

interface Point {
  x: number;
  y: number;
}

/** Druck der Formpunkte (Formen sind nicht druckempfindlich) */
const SHAPE_PRESSURE = 0.5;
/** Stützpunkte einer Ellipse */
const ELLIPSE_SEGMENTS = 72;
/** Einrasten beim Aufziehen mit Umschalt bzw. Seitentaste: Winkel in 15°-Schritten */
export const ANGLE_STEP = Math.PI / 12;

/** Punktliste (x, y) → Strichformat (x, y, Druck) */
function toStrokePoints(points: readonly Point[]): number[] {
  const out: number[] = [];
  for (const p of points) out.push(p.x, p.y, SHAPE_PRESSURE);
  return out;
}

/** Neuer Strich, der eine Form ist (gleichbleibende Breite, Füllung nur bei geschlossenen Formen). */
export function createShapeStroke(
  kind: ShapeKind,
  points: readonly Point[],
  style: { tool?: StrokeTool; color: string; width: number; fill?: boolean },
): Stroke {
  const stroke = createStroke(style.tool ?? 'pen', style.color, style.width, 0);
  stroke.points = toStrokePoints(points);
  const closed = kind === 'rect' || kind === 'ellipse' || kind === 'triangle';
  stroke.shape = { kind, fill: closed && style.tool !== 'highlighter' && style.fill === true };
  return stroke;
}

/** Rundet einen Winkel auf Vielfache von `step`. */
export function snapAngle(angle: number, step = ANGLE_STEP): number {
  return Math.round(angle / step) * step;
}

/** Ellipse um (cx, cy) mit Halbachsen a, b, um `angle` gedreht; geschlossen (letzter = erster Punkt). */
export function ellipsePoints(cx: number, cy: number, a: number, b: number, angle = 0, segments = ELLIPSE_SEGMENTS): Point[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const out: Point[] = [];
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const x = a * Math.cos(t);
    const y = b * Math.sin(t);
    out.push({ x: cx + x * cos - y * sin, y: cy + x * sin + y * cos });
  }
  out.push({ ...out[0]! });
  return out;
}

/** Pfeil: Linie plus Spitze, als ein Linienzug Ende → Spitze → linke Kante → Spitze → rechte Kante. */
export function arrowPoints(from: Point, to: Point, width: number): Point[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return [from, to];
  const head = Math.min(length * 0.45, Math.max(8, width * 4 + 6));
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const spread = (28 * Math.PI) / 180;
  const wing = (a: number): Point => ({ x: to.x - head * Math.cos(a), y: to.y - head * Math.sin(a) });
  return [from, to, wing(angle - spread), to, wing(angle + spread)];
}

/**
 * Punkte einer aufgezogenen Form von `from` nach `to`. `constrain` (Umschalt bzw. Seitentaste):
 * Linie und Pfeil in 15°-Schritten, Quadrat, Kreis, gleichseitiges Dreieck.
 */
export function dragShapePoints(kind: ShapeKind, from: Point, to: Point, constrain: boolean, width: number): Point[] {
  let dx = to.x - from.x;
  let dy = to.y - from.y;
  if (kind === 'line' || kind === 'arrow') {
    let end = to;
    if (constrain) {
      const length = Math.hypot(dx, dy);
      const angle = snapAngle(Math.atan2(dy, dx));
      end = { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) };
    }
    return kind === 'line' ? [from, end] : arrowPoints(from, end, width);
  }
  if (constrain) {
    if (kind === 'triangle') {
      // gleichseitig: Höhe = Breite · √3 / 2
      const w = Math.max(Math.abs(dx), Math.abs(dy) / (Math.sqrt(3) / 2));
      dx = Math.sign(dx || 1) * w;
      dy = Math.sign(dy || 1) * w * (Math.sqrt(3) / 2);
    } else {
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * size;
      dy = Math.sign(dy || 1) * size;
    }
  }
  const left = Math.min(from.x, from.x + dx);
  const right = Math.max(from.x, from.x + dx);
  const top = Math.min(from.y, from.y + dy);
  const bottom = Math.max(from.y, from.y + dy);
  switch (kind) {
    case 'rect':
      return rectPoints(left, top, right, bottom);
    case 'ellipse':
      return ellipsePoints((left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2);
    case 'triangle': {
      // Spitze oben in der Mitte (beim Aufziehen nach oben: unten)
      const up = dy >= 0;
      const apex = { x: (left + right) / 2, y: up ? top : bottom };
      const baseY = up ? bottom : top;
      return [apex, { x: right, y: baseY }, { x: left, y: baseY }, apex];
    }
  }
}

function rectPoints(left: number, top: number, right: number, bottom: number): Point[] {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
    { x: left, y: top },
  ];
}

/** Ist die aufgezogene Form groß genug, um sie zu behalten? (Antippen erzeugt keine Form) */
export function shapeLargeEnough(points: readonly Point[], minSize: number): boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return Math.max(maxX - minX, maxY - minY) >= minSize;
}

// ---- Formerkennung ----

export interface RecognizedShape {
  kind: ShapeKind;
  points: Point[];
}

/** Kleinste Linie bzw. kleinste geschlossene Form (PDF-Punkte), die erkannt wird – Buchstaben bleiben Schrift */
export const MIN_LINE_LENGTH = 24;
export const MIN_CLOSED_SIZE = 18;
/** Winkel, unter dem eine Linie bzw. Form waagerecht/senkrecht ausgerichtet wird */
const AXIS_SNAP = (7 * Math.PI) / 180;
/** Seitenverhältnis, bis zu dem eine Ellipse zum Kreis wird */
const CIRCLE_RATIO = 1.2;
/** Mittlere relative Abweichung von der Ellipse, bis zu der der Strich eine Ellipse ist */
const ELLIPSE_TOLERANCE = 0.09;

/**
 * Erkennt in einem Strich (Strichformat x, y, Druck) eine gerade Linie, eine Ellipse bzw. einen
 * Kreis, ein Rechteck oder ein Dreieck. `null`, wenn nichts davon passt.
 */
export function recognizeShape(strokePoints: readonly number[]): RecognizedShape | null {
  const raw: Point[] = [];
  for (let i = 0; i + 1 < strokePoints.length; i += POINT_STRIDE) raw.push({ x: strokePoints[i]!, y: strokePoints[i + 1]! });
  if (raw.length < 3) return null;
  const length = pathLength(raw);
  if (length === 0) return null;
  const first = raw[0]!;
  const last = raw[raw.length - 1]!;
  const gap = Math.hypot(last.x - first.x, last.y - first.y);

  if (gap > 0.3 * length) return recognizeLine(raw, length);

  const box = bounds(raw);
  const size = Math.max(box.maxX - box.minX, box.maxY - box.minY);
  if (size < MIN_CLOSED_SIZE) return null;
  const points = resample(raw, 96);
  return recognizeEllipse(points) ?? recognizePolygon(points, size);
}

/** Offener Strich: gerade Linie, wenn er kaum von der Verbindung seiner Enden abweicht. */
function recognizeLine(points: readonly Point[], length: number): RecognizedShape | null {
  const a = points[0]!;
  let b = points[points.length - 1]!;
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord < MIN_LINE_LENGTH || length > 1.12 * chord) return null;
  let deviation = 0;
  for (const p of points) deviation = Math.max(deviation, distanceToLine(p, a, b));
  if (deviation > Math.max(0.07 * chord, 2)) return null;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const axis = snapAngle(angle, Math.PI / 2);
  if (Math.abs(angle - axis) < AXIS_SNAP) b = { x: a.x + chord * Math.cos(axis), y: a.y + chord * Math.sin(axis) };
  return { kind: 'line', points: [a, b] };
}

/** Ellipse über Schwerpunkt und Hauptachsen; Kreis, wenn die Achsen fast gleich lang sind. */
function recognizeEllipse(points: readonly Point[]): RecognizedShape | null {
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - cx) ** 2;
    syy += (p.y - cy) ** 2;
    sxy += (p.x - cx) * (p.y - cy);
  }
  let angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const axis = snapAngle(angle, Math.PI / 2);
  if (Math.abs(angle - axis) < AXIS_SNAP * 1.5) angle = axis;

  // In das Achsensystem der Ellipse drehen; Mitte und Halbachsen aus dem umgebenden Rechteck
  const local = rotate(points, -angle, cx, cy);
  const box = bounds(local);
  let a = (box.maxX - box.minX) / 2;
  let b = (box.maxY - box.minY) / 2;
  if (a <= 0 || b <= 0) return null;
  const mx = (box.minX + box.maxX) / 2;
  const my = (box.minY + box.maxY) / 2;
  let error = 0;
  for (const p of local) error += Math.abs(Math.hypot((p.x - mx) / a, (p.y - my) / b) - 1);
  error /= local.length;
  if (error > ELLIPSE_TOLERANCE) return null;

  const ratio = Math.max(a, b) / Math.min(a, b);
  if (ratio <= CIRCLE_RATIO) a = b = (a + b) / 2;
  const [center] = rotate([{ x: mx, y: my }], angle, cx, cy);
  return { kind: 'ellipse', points: ellipsePoints(center!.x, center!.y, a, b, a === b ? 0 : angle) };
}

/** Geschlossener Linienzug mit drei (Dreieck) oder vier Ecken mit fast rechten Winkeln (Rechteck). */
function recognizePolygon(points: readonly Point[], size: number): RecognizedShape | null {
  const corners = closedCorners(points, size);
  if (corners.length === 3) return { kind: 'triangle', points: [...corners, corners[0]!] };
  if (corners.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const angle = cornerAngle(corners[(i + 3) % 4]!, corners[i]!, corners[(i + 1) % 4]!);
    if (Math.abs(angle - Math.PI / 2) > (25 * Math.PI) / 180) return null;
  }
  // Ausrichtung: Mittel der Kantenrichtungen modulo 90°
  let c = 0;
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const p = corners[i]!;
    const q = corners[(i + 1) % 4]!;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    const a = Math.atan2(q.y - p.y, q.x - p.x);
    c += len * Math.cos(4 * a);
    s += len * Math.sin(4 * a);
  }
  let angle = Math.atan2(s, c) / 4;
  if (Math.abs(angle) < AXIS_SNAP * 1.5) angle = 0;
  const center = { x: 0, y: 0 };
  for (const p of corners) {
    center.x += p.x / 4;
    center.y += p.y / 4;
  }
  const box = bounds(rotate(points, -angle, center.x, center.y));
  const rect = rectPoints(box.minX, box.minY, box.maxX, box.maxY);
  return { kind: 'rect', points: rotate(rect, angle, center.x, center.y) };
}

/**
 * Ecken eines geschlossenen Linienzugs: Douglas-Peucker in zwei Hälften (Anfang und der davon
 * am weitesten entfernte Punkt), danach zu kurze Kanten und fast gerade Ecken entfernen.
 */
export function closedCorners(points: readonly Point[], size: number): Point[] {
  const start = points[0]!;
  let far = 0;
  let farDistance = -1;
  points.forEach((p, i) => {
    const d = Math.hypot(p.x - start.x, p.y - start.y);
    if (d > farDistance) {
      farDistance = d;
      far = i;
    }
  });
  if (far === 0) return [];
  const epsilon = 0.06 * size;
  const firstHalf = simplify(points.slice(0, far + 1), epsilon);
  const secondHalf = simplify([...points.slice(far), start], epsilon);
  let corners = [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];

  // Sehr kurze Kanten (überzeichnetes Ende, verrundete Ecken) zusammenfassen
  const minEdge = 0.15 * size;
  let changed = true;
  while (changed && corners.length > 2) {
    changed = false;
    for (let i = 0; i < corners.length; i++) {
      const p = corners[i]!;
      const q = corners[(i + 1) % corners.length]!;
      if (Math.hypot(q.x - p.x, q.y - p.y) < minEdge) {
        const merged = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        corners = corners.filter((_, k) => k !== i && k !== (i + 1) % corners.length);
        corners.splice(Math.min(i, corners.length), 0, merged);
        changed = true;
        break;
      }
    }
  }
  // Fast gerade „Ecken“ (z. B. der Anfangspunkt mitten auf einer Seite) entfernen
  changed = true;
  while (changed && corners.length > 3) {
    changed = false;
    for (let i = 0; i < corners.length; i++) {
      const angle = cornerAngle(corners[(i - 1 + corners.length) % corners.length]!, corners[i]!, corners[(i + 1) % corners.length]!);
      if (angle > (150 * Math.PI) / 180) {
        corners.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return corners;
}

/** Innenwinkel an `b` (0 … π) */
function cornerAngle(a: Point, b: Point, c: Point): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const len = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (len === 0) return Math.PI;
  return Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / len)));
}

/** Douglas-Peucker: behält Anfang, Ende und alle Punkte, die mehr als `epsilon` abweichen. */
export function simplify(points: readonly Point[], epsilon: number): Point[] {
  if (points.length <= 2) return [...points];
  const a = points[0]!;
  const b = points[points.length - 1]!;
  let index = -1;
  let max = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i]!, a, b);
    if (d > max) {
      max = d;
      index = i;
    }
  }
  if (max <= epsilon || index < 0) return [a, b];
  const left = simplify(points.slice(0, index + 1), epsilon);
  const right = simplify(points.slice(index), epsilon);
  return [...left.slice(0, -1), ...right];
}

/** Verteilt `count` Punkte gleichmäßig entlang des Linienzugs (gleiche Dichte für die Auswertung). */
export function resample(points: readonly Point[], count: number): Point[] {
  const total = pathLength(points);
  if (total === 0 || points.length < 2) return [...points];
  const step = total / (count - 1);
  const out: Point[] = [points[0]!];
  let carried = 0;
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1]!;
    const b = points[i]!;
    let segment = Math.hypot(b.x - a.x, b.y - a.y);
    while (carried + segment >= step && out.length < count) {
      const t = (step - carried) / segment;
      a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      out.push(a);
      segment = Math.hypot(b.x - a.x, b.y - a.y);
      carried = 0;
    }
    carried += segment;
  }
  if (out.length < count) out.push(points[points.length - 1]!);
  return out;
}

function pathLength(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  return sum;
}

function bounds(points: readonly Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

function rotate(points: readonly Point[], angle: number, cx: number, cy: number): Point[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return points.map((p) => {
    const x = p.x - cx;
    const y = p.y - cy;
    return { x: cx + x * cos - y * sin, y: cy + x * sin + y * cos };
  });
}

function distanceToLine(p: Point, a: Point, b: Point): number {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ersetzt die Geometrie eines Form-Strichs (beim Aufziehen und nach der Erkennung). */
export function setShapePoints(stroke: Stroke, points: readonly Point[]): void {
  stroke.points = toStrokePoints(points);
}
