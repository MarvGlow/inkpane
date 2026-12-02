import { POINT_STRIDE, SHAPE_FILL_OPACITY, widthAt, type Stroke } from './stroke';

/** Ein Punkt der geglätteten Mittellinie in Geräte-Pixeln; `r` = halbe Strichbreite */
export interface RenderPoint {
  x: number;
  y: number;
  r: number;
}

/** Glättungsdurchgänge (Filter 1-2-1) für Position bzw. Breite */
const POSITION_PASSES = 2;
const RADIUS_PASSES = 4;
/** Größter Abstand (Geräte-Pixel) zwischen zwei gezeichneten Punkten; größere Lücken werden auf einer Kurve aufgefüllt */
const MAX_GAP_PX = 2;
const MIN_RADIUS_PX = 0.35;
/**
 * Höchstens so weit (PDF-Punkte, ca. 0,15 mm) darf die Glättung einen Punkt verschieben. Das
 * reicht für das Zittern des Digitizers, lässt aber kleine Schleifen (o, a, e) bei wenigen
 * Messpunkten nicht zu einem Bogen zusammenschrumpfen.
 */
export const MAX_SMOOTH_SHIFT_PT = 0.4;

/**
 * Bereitet einen Strich zum Zeichnen vor: in Geräte-Pixel umrechnen, Position und Breite
 * glätten (Endpunkte bleiben fest), Lücken per Catmull-Rom-Kurve auffüllen.
 * Die gespeicherten Strichdaten bleiben unverändert.
 */
export function renderPoints(stroke: Stroke, scale: number): RenderPoint[] {
  const pts = stroke.points;
  const n = pts.length / POINT_STRIDE;
  if (stroke.shape) {
    // Formen: Ecken und Stützpunkte genau so, wie sie sind (keine Glättung)
    const out: RenderPoint[] = [];
    for (let i = 0; i < n; i++) {
      out.push({ x: pts[i * POINT_STRIDE]! * scale, y: pts[i * POINT_STRIDE + 1]! * scale, r: Math.max(MIN_RADIUS_PX, (stroke.width * scale) / 2) });
    }
    return out;
  }
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const rs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = pts[i * POINT_STRIDE]! * scale;
    ys[i] = pts[i * POINT_STRIDE + 1]! * scale;
    rs[i] = (widthAt(stroke, pts[i * POINT_STRIDE + 2]!) * scale) / 2;
  }
  const rawX = xs.slice();
  const rawY = ys.slice();
  smooth(xs, POSITION_PASSES);
  smooth(ys, POSITION_PASSES);
  limitShift(xs, ys, rawX, rawY, MAX_SMOOTH_SHIFT_PT * scale);
  smooth(rs, RADIUS_PASSES);

  const out: RenderPoint[] = [];
  const at = (i: number): RenderPoint => {
    const k = Math.max(0, Math.min(n - 1, i));
    return { x: xs[k]!, y: ys[k]!, r: Math.max(MIN_RADIUS_PX, rs[k]!) };
  };
  if (n > 0) out.push(at(0));
  for (let i = 1; i < n; i++) {
    const p0 = at(i - 2);
    const p1 = at(i - 1);
    const p2 = at(i);
    const p3 = at(i + 1);
    const steps = Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / MAX_GAP_PX);
    for (let s = 1; s < steps; s++) out.push(catmullRom(p0, p1, p2, p3, s / steps));
    out.push(p2);
  }
  return out;
}

/** Begrenzt die Verschiebung jedes geglätteten Punkts gegenüber dem gemessenen auf `max`. */
export function limitShift(xs: Float64Array, ys: Float64Array, rawX: Float64Array, rawY: Float64Array, max: number): void {
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - rawX[i]!;
    const dy = ys[i]! - rawY[i]!;
    const d = Math.hypot(dx, dy);
    if (d <= max) continue;
    const k = max / d;
    xs[i] = rawX[i]! + dx * k;
    ys[i] = rawY[i]! + dy * k;
  }
}

/** Filter 1-2-1, mehrfach; erster und letzter Wert bleiben fest. */
export function smooth(values: Float64Array, passes: number): void {
  const n = values.length;
  if (n < 3) return;
  const tmp = new Float64Array(n);
  for (let pass = 0; pass < passes; pass++) {
    tmp.set(values);
    for (let i = 1; i < n - 1; i++) values[i] = (tmp[i - 1]! + 2 * tmp[i]! + tmp[i + 1]!) / 4;
  }
}

function catmullRom(p0: RenderPoint, p1: RenderPoint, p2: RenderPoint, p3: RenderPoint, t: number): RenderPoint {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), r: p1.r + (p2.r - p1.r) * t };
}

/**
 * Umriss eines Strichs mit wechselnder Breite als **eine** Fläche: Kreise an allen Punkten
 * plus die Trapeze entlang der äußeren Tangenten zwischen benachbarten Kreisen. Alles wird in
 * gleicher Umlaufrichtung angelegt und einmal gefüllt – so entstehen keine Perlen oder Nähte.
 */
export function outlinePath(points: readonly RenderPoint[]): Path2D {
  const path = new Path2D();
  for (const p of points) {
    path.moveTo(p.x + p.r, p.y);
    path.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  }
  for (let i = 1; i < points.length; i++) {
    const quad = tangentQuad(points[i - 1]!, points[i]!);
    if (!quad) continue;
    path.moveTo(quad[0]!, quad[1]!);
    for (let k = 2; k < 8; k += 2) path.lineTo(quad[k]!, quad[k + 1]!);
    path.closePath();
  }
  return path;
}

/**
 * Viereck zwischen den äußeren Tangenten zweier Kreise (x0, y0, x1, y1, …), im selben
 * Umlaufsinn wie `arc` (positive Fläche). `null`, wenn ein Kreis den anderen enthält.
 */
export function tangentQuad(a: RenderPoint, b: RenderPoint): number[] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(a.r - b.r) || d === 0) return null;
  const ux = dx / d;
  const uy = dy / d;
  const cos = (a.r - b.r) / d;
  const sin = Math.sqrt(1 - cos * cos);
  // Normalen der beiden Tangenten
  const n1x = cos * ux - sin * uy;
  const n1y = cos * uy + sin * ux;
  const n2x = cos * ux + sin * uy;
  const n2y = cos * uy - sin * ux;
  const quad = [
    a.x + a.r * n1x, a.y + a.r * n1y,
    b.x + b.r * n1x, b.y + b.r * n1y,
    b.x + b.r * n2x, b.y + b.r * n2y,
    a.x + a.r * n2x, a.y + a.r * n2y,
  ];
  if (signedArea(quad) < 0) {
    // Reihenfolge umdrehen
    return [quad[6]!, quad[7]!, quad[4]!, quad[5]!, quad[2]!, quad[3]!, quad[0]!, quad[1]!];
  }
  return quad;
}

function signedArea(poly: number[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 2) {
    const j = (i + 2) % poly.length;
    sum += poly[i]! * poly[j + 1]! - poly[j]! * poly[i + 1]!;
  }
  return sum / 2;
}

/** Umgebendes Rechteck der gezeichneten Form in Geräte-Pixeln (mit 2 px Rand für Kantenglättung). */
export function renderBounds(points: readonly RenderPoint[]): { x: number; y: number; w: number; h: number } | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x - p.r);
    minY = Math.min(minY, p.y - p.r);
    maxX = Math.max(maxX, p.x + p.r);
    maxY = Math.max(maxY, p.y + p.r);
  }
  return { x: Math.floor(minX) - 2, y: Math.floor(minY) - 2, w: Math.ceil(maxX - minX) + 5, h: Math.ceil(maxY - minY) + 5 };
}

/**
 * Zeichnet einen Strich. `scale` sind Geräte-Pixel pro PDF-Punkt; `color` ersetzt die Farbe des
 * Strichs (dunkle Seitendarstellung). Gibt das Rechteck zurück,
 * das der Strich belegt (zum gezielten Löschen auf der Live-Ebene).
 */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, scale: number, color = stroke.color): ReturnType<typeof renderBounds> {
  if (stroke.points.length === 0) return null;
  const points = renderPoints(stroke, scale);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  if (stroke.shape?.fill && points.length > 2) {
    // Fläche unter der Kontur, halbtransparent in der Strichfarbe
    ctx.save();
    ctx.globalAlpha *= SHAPE_FILL_OPACITY;
    ctx.beginPath();
    ctx.moveTo(points[0]!.x, points[0]!.y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]!.x, points[i]!.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const constantWidth = stroke.tool === 'highlighter' || stroke.spread === 0;
  if (constantWidth && points.length > 1) {
    // Gleichbleibende Breite: ein einziger Pfad mit runden Ecken und Enden
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(MIN_RADIUS_PX * 2, widthAt(stroke, 0.5) * scale);
    ctx.beginPath();
    ctx.moveTo(points[0]!.x, points[0]!.y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]!.x, points[i]!.y);
    ctx.stroke();
  } else {
    ctx.fill(outlinePath(points), 'nonzero');
  }
  return renderBounds(points);
}
