import { MM, patternLines, type PageSource, type PatternLine } from '../pdf/page-source';
import { POINT_STRIDE, type Stroke } from './stroke';

/**
 * Zirkel (Etappe 18): drittes Hilfsmittel neben Lineal und Geodreieck, kein Teil des Dokuments.
 * Alle Maße in PDF-Punkten der Seite (wie die Skalen von Lineal und Geodreieck).
 *
 * Lage: Die Spitze (Mittelpunkt) liegt bei `x`, `y`; die Mine im Abstand `radius` in Richtung
 * `angle` (Bogenmaß, im Uhrzeigersinn wie CSS, 0 = nach rechts). Im lokalen System liegt die
 * Spitze im Ursprung und die Mine bei (radius, 0); Gelenk und Griff zeigen nach oben (−y).
 */
export interface CompassPose {
  x: number;
  y: number;
  angle: number;
  radius: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Radius: 0,5 cm bis 50 cm, eingestellt in halben Millimetern */
export const MIN_COMPASS_RADIUS_MM = 5;
export const MAX_COMPASS_RADIUS_MM = 500;
export const DEFAULT_COMPASS_RADIUS_MM = 40;
export const COMPASS_RADIUS_STEP_MM = 0.5;

/** Schenkellänge (Gelenk bis Spitze bzw. Mine) und Mindesthöhe des Gelenks über der Seite */
const LEG = 70 * MM;
const MIN_HINGE = 14 * MM;
/** Griff über dem Gelenk */
export const HANDLE_LENGTH = 13 * MM;
export const HANDLE_WIDTH = 7 * MM;
/** Breite der Schenkel (am Gelenk) */
export const LEG_WIDTH = 5 * MM;
/** Griffring um die Mine (zum Einstellen des Radius) */
export const LEAD_RING = 5 * MM;
/** Schutzkreis um die Spitze */
export const NEEDLE_RING = 3 * MM;

/** So nah (CSS-Pixel) an einem Strichende, einer Ecke bzw. einem Gitterpunkt rastet die Spitze ein */
export const CENTER_SNAP_PX = 14;
/**
 * Fangbereich für Finger, Maus und Stift um die Teile des Zirkels (CSS-Pixel, halbe Breite):
 * auch bei kleinem Zoom gut zu treffen, ohne dass daneben die Ansicht verschoben wird
 */
export const COMPASS_HIT_PX = 18;
/** Finger bzw. Maus an der Mine: erst nach so viel Bewegung (CSS-Pixel) steht fest, ob Radius oder Bogen */
export const LEAD_DECIDE_PX = 8;
/** So nah (CSS-Pixel) neben der Mine beginnt der Stift einen Bogen */
export const LEAD_SNAP_PX = 22;

/** Radius auf halbe Millimeter runden und begrenzen (PDF-Punkte) */
export function snapRadius(radius: number): number {
  const mm = Math.round(radius / MM / COMPASS_RADIUS_STEP_MM) * COMPASS_RADIUS_STEP_MM;
  return clampRadiusMm(mm) * MM;
}

export function clampRadiusMm(mm: number): number {
  if (!Number.isFinite(mm)) return DEFAULT_COMPASS_RADIUS_MM;
  return Math.min(MAX_COMPASS_RADIUS_MM, Math.max(MIN_COMPASS_RADIUS_MM, mm));
}

/** Radius zur Anzeige: „4,5 cm“ (bis auf halbe Millimeter) */
export function formatRadius(radius: number): string {
  const cm = Math.round((radius / MM) * 2) / 20;
  return `${cm.toLocaleString('de-DE', { maximumFractionDigits: 2 })} cm`;
}

/** Eingabe „4,5“ bzw. „4.5“ (cm) → Millimeter; `null`, wenn keine Zahl im erlaubten Bereich */
export function parseRadiusCm(text: string): number | null {
  const value = Number(text.trim().replace(/\s*cm$/i, '').replace(',', '.'));
  if (!text.trim() || !Number.isFinite(value)) return null;
  const mm = Math.round((value * 10) / COMPASS_RADIUS_STEP_MM) * COMPASS_RADIUS_STEP_MM;
  if (mm < MIN_COMPASS_RADIUS_MM || mm > MAX_COMPASS_RADIUS_MM) return null;
  return mm;
}

/** Höhe des Gelenks über der Verbindung Spitze–Mine (wie beim echten Zirkel: flacher bei großem Radius) */
export function hingeHeight(radius: number): number {
  const half = radius / 2;
  return Math.max(MIN_HINGE, Math.sqrt(Math.max(0, LEG * LEG - half * half)));
}

/** Gelenk im lokalen System */
export function compassHinge(radius: number): Point {
  return { x: radius / 2, y: -hingeHeight(radius) };
}

/** Umgebendes Rechteck im lokalen System (Zirkel ohne den Hilfskreis) */
export function compassBounds(radius: number): { x: number; y: number; width: number; height: number } {
  const hinge = compassHinge(radius);
  const x = -LEAD_RING;
  const y = hinge.y - HANDLE_LENGTH - LEG_WIDTH;
  return { x, y, width: radius + 2 * LEAD_RING, height: LEAD_RING - y };
}

export function compassToPage(pose: CompassPose, p: Point): Point {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  return { x: pose.x + p.x * c - p.y * s, y: pose.y + p.x * s + p.y * c };
}

export function compassToLocal(pose: CompassPose, p: Point): Point {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  const dx = p.x - pose.x;
  const dy = p.y - pose.y;
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/** Lage der Mine auf der Seite */
export function leadPoint(pose: CompassPose): Point {
  return { x: pose.x + Math.cos(pose.angle) * pose.radius, y: pose.y + Math.sin(pose.angle) * pose.radius };
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** Teile des Zirkels: Mine (Radius bzw. Bogen), Griff (drehen = Bogen), Rest (verschieben) */
export type CompassPart = 'lead' | 'handle' | 'body';

/**
 * Welcher Teil des Zirkels liegt bei `p` (Seitenpunkt)? `'lead'`: Mine mit Griffring,
 * `'handle'`: Griff über dem Gelenk, `'body'`: Spitze oder Schenkel, sonst `null`.
 * `margin`: zusätzlicher Fangbereich (PDF-Punkte) um die Teile.
 */
export function compassPartAt(pose: CompassPose, p: Point, margin = 0): CompassPart | null {
  const q = compassToLocal(pose, p);
  const lead = { x: pose.radius, y: 0 };
  if (Math.hypot(q.x - lead.x, q.y - lead.y) <= LEAD_RING + margin) return 'lead';
  const hinge = compassHinge(pose.radius);
  const top = { x: hinge.x, y: hinge.y - HANDLE_LENGTH };
  if (distanceToSegment(q, hinge, top) <= HANDLE_WIDTH / 2 + margin) return 'handle';
  if (distanceToSegment(q, hinge, { x: 0, y: 0 }) <= LEG_WIDTH / 2 + margin) return 'body';
  if (distanceToSegment(q, hinge, lead) <= LEG_WIDTH / 2 + margin) return 'body';
  if (Math.hypot(q.x, q.y) <= NEEDLE_RING + margin) return 'body';
  return null;
}

/**
 * Punkte, auf die die Spitze einrastet: Anfang und Ende jedes Strichs sowie die Ecken von
 * Formen (Strecke, Rechteck, Dreieck – nicht die Stützpunkte von Ellipsen und Pfeilspitzen).
 */
export function compassSnapPoints(strokes: readonly Stroke[]): Point[] {
  const out: Point[] = [];
  for (const stroke of strokes) {
    const pts = stroke.points;
    const n = pts.length / POINT_STRIDE;
    if (n === 0) continue;
    const at = (i: number): Point => ({ x: pts[i * POINT_STRIDE]!, y: pts[i * POINT_STRIDE + 1]! });
    const kind = stroke.shape?.kind;
    if (kind === 'ellipse') continue;
    if (kind === 'rect' || kind === 'triangle' || kind === 'line') {
      for (let i = 0; i < n; i++) out.push(at(i));
    } else if (kind === 'arrow') {
      out.push(at(0));
    } else {
      out.push(at(0));
      if (n > 1) out.push(at(n - 1));
    }
  }
  return out;
}

/**
 * Gitter einer Vorlage für das Einrasten: Lage der senkrechten und waagrechten Gitterlinien
 * (sortiert) und das Rechteck, in dem sie sich kreuzen. Nur Vorlagen mit Gitter (Kariert,
 * Millimeterpapier, Koordinatensysteme); Lineaturen haben keine Gitterpunkte.
 */
export interface SnapGrid {
  xs: number[];
  ys: number[];
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Gitterlinien müssen mindestens so lang sein (sonst Skalenstriche oder Pfeilspitzen) */
const MIN_GRID_LINE = 20 * MM;

export function snapGridFromLines(lines: readonly PatternLine[]): SnapGrid | null {
  const xs = new Set<number>();
  const ys = new Set<number>();
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const l of lines) {
    if (l.x1 === l.x2 && Math.abs(l.y2 - l.y1) >= MIN_GRID_LINE) {
      xs.add(l.x1);
      top = Math.min(top, l.y1, l.y2);
      bottom = Math.max(bottom, l.y1, l.y2);
    } else if (l.y1 === l.y2 && Math.abs(l.x2 - l.x1) >= MIN_GRID_LINE) {
      ys.add(l.y1);
      left = Math.min(left, l.x1, l.x2);
      right = Math.max(right, l.x1, l.x2);
    }
  }
  if (xs.size === 0 || ys.size === 0) return null;
  const sort = (set: Set<number>): number[] => [...set].sort((a, b) => a - b);
  return { xs: sort(xs), ys: sort(ys), left, top, right, bottom };
}

/** Gitter der Vorlage einer Seite (nur leere Seiten haben eine Vorlage) */
export function snapGridForSource(source: PageSource | undefined): SnapGrid | null {
  if (!source || source.kind !== 'blank') return null;
  return snapGridFromLines(patternLines(source.width, source.height, source.background));
}

/** Nächster Wert in der sortierten Liste */
function nearest(sorted: readonly number[], v: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < v) lo = mid;
    else hi = mid;
  }
  const a = sorted[lo]!;
  const b = sorted[hi]!;
  return Math.abs(a - v) <= Math.abs(b - v) ? a : b;
}

/** Nächster Gitterpunkt (Kreuzung zweier Gitterlinien) zu `p` */
export function nearestGridPoint(grid: SnapGrid, p: Point): Point | null {
  const tolerance = 0.01;
  if (p.x < grid.left - MIN_GRID_LINE || p.x > grid.right + MIN_GRID_LINE) return null;
  if (p.y < grid.top - MIN_GRID_LINE || p.y > grid.bottom + MIN_GRID_LINE) return null;
  const x = nearest(grid.xs, Math.min(grid.right, Math.max(grid.left, p.x)));
  const y = nearest(grid.ys, Math.min(grid.bottom, Math.max(grid.top, p.y)));
  if (x < grid.left - tolerance || x > grid.right + tolerance || y < grid.top - tolerance || y > grid.bottom + tolerance) return null;
  return { x, y };
}

/** Wohin die Spitze einrasten kann: Strichenden und Ecken sowie das Gitter der Vorlage */
export interface SnapTargets {
  points: readonly Point[];
  grid: SnapGrid | null;
}

/**
 * Nächster Rastpunkt höchstens `maxDistance` von `p` entfernt, sonst `p` selbst. Strichenden
 * und Ecken gehen bei gleichem Abstand dem Gitter vor.
 */
export function snapCenter(p: Point, targets: readonly Point[] | SnapTargets, maxDistance: number): Point {
  const points = Array.isArray(targets) ? (targets as readonly Point[]) : (targets as SnapTargets).points;
  const grid = Array.isArray(targets) ? null : (targets as SnapTargets).grid;
  let best: Point | null = null;
  let bestDistance = maxDistance;
  for (const t of points) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d <= bestDistance) {
      best = t;
      bestDistance = d;
    }
  }
  const g = grid ? nearestGridPoint(grid, p) : null;
  if (g && Math.hypot(g.x - p.x, g.y - p.y) < bestDistance) best = g;
  return best ? { x: best.x, y: best.y } : p;
}

/** Winkel auf (−π, π] */
function wrap(angle: number): number {
  let a = angle % (2 * Math.PI);
  if (a <= -Math.PI) a += 2 * Math.PI;
  if (a > Math.PI) a -= 2 * Math.PI;
  return a;
}

/** Schrittweite der Punkte auf dem Bogen (höchstens) */
const ARC_STEP = (2 * Math.PI) / 180;

/**
 * Ein Bogen, der gerade gezeichnet wird. Die Mine beginnt bei `start` (Winkel der Mine beim
 * Aufsetzen) und folgt der Drehung des Stifts um den Mittelpunkt – auch über mehrere Umläufe
 * gezählt, aber der überstrichene Bereich bleibt höchstens ein voller Kreis.
 */
export class ArcTracker {
  /** Aktueller Winkel der Mine (fortlaufend, nicht auf ±π begrenzt) */
  angle: number;
  private min: number;
  private max: number;
  private lastPen: number;

  constructor(
    readonly center: Point,
    readonly radius: number,
    start: number,
    pen: Point,
  ) {
    this.angle = start;
    this.min = start;
    this.max = start;
    this.lastPen = Math.atan2(pen.y - center.y, pen.x - center.x);
  }

  /** Überstrichener Winkel (Bogenmaß, 0 bis 2π) */
  get sweep(): number {
    return this.max - this.min;
  }

  /**
   * Stift ist jetzt bei `pen`: neue Lage der Mine und die Punkte, die dabei überstrichen werden
   * (ohne den bisherigen, mit dem neuen Endpunkt; im Abstand von höchstens 2°).
   */
  follow(pen: Point): Point[] {
    const dx = pen.x - this.center.x;
    const dy = pen.y - this.center.y;
    // Direkt über dem Mittelpunkt ist die Richtung unbestimmt: nichts tun
    if (Math.hypot(dx, dy) < 1e-3) return [];
    const penAngle = Math.atan2(dy, dx);
    const delta = wrap(penAngle - this.lastPen);
    this.lastPen = penAngle;
    const from = this.angle;
    let to = from + delta;
    // Höchstens ein voller Kreis
    to = Math.max(this.max - 2 * Math.PI, Math.min(this.min + 2 * Math.PI, to));
    if (to === from) return [];
    this.angle = to;
    this.min = Math.min(this.min, to);
    this.max = Math.max(this.max, to);
    const steps = Math.max(1, Math.ceil(Math.abs(to - from) / ARC_STEP));
    const out: Point[] = [];
    for (let i = 1; i <= steps; i++) out.push(this.pointAt(from + ((to - from) * i) / steps));
    return out;
  }

  pointAt(angle: number): Point {
    return { x: this.center.x + Math.cos(angle) * this.radius, y: this.center.y + Math.sin(angle) * this.radius };
  }
}

/** Überstrichener Winkel zur Anzeige in ganzen Grad (0–360) */
export function sweepDegrees(sweep: number): number {
  return Math.min(360, Math.round((Math.abs(sweep) * 180) / Math.PI));
}
