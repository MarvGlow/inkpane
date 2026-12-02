/**
 * Strichmodell. Alle Koordinaten sind PDF-Punkte relativ zur linken oberen Ecke der Seite,
 * so wie sie angezeigt wird (Seitendrehung bereits angewandt). Damit sind Striche unabhängig
 * vom Zoom; in Etappe 4 werden sie über den PDF.js-Viewport in PDF-Nutzerkoordinaten umgerechnet.
 */

export type StrokeTool = 'pen' | 'highlighter';

/** Formen (Etappe 9): Werkzeug „Form“ oder Formerkennung */
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle';

export const SHAPE_KINDS: readonly ShapeKind[] = ['line', 'arrow', 'rect', 'ellipse', 'triangle'];

/**
 * Ein Strich, der eine Form ist. Die Geometrie steckt wie bei jedem Strich in `points` (Ecken
 * bzw. Stützpunkte, geschlossene Formen enden wieder am Anfang); sie wird ohne Glättung mit
 * gleichbleibender Breite gezeichnet. `fill`: Fläche in der Strichfarbe, halbtransparent.
 */
export interface ShapeInfo {
  kind: ShapeKind;
  fill: boolean;
}

/** Deckkraft der Füllung einer Form */
export const SHAPE_FILL_OPACITY = 0.25;

/** Geschlossene Form (Rechteck, Ellipse, Dreieck)? Nur diese können gefüllt sein. */
export function isClosedShape(kind: ShapeKind): boolean {
  return kind === 'rect' || kind === 'ellipse' || kind === 'triangle';
}

export interface Stroke {
  id: number;
  /**
   * Zeichenreihenfolge: neue Striche bekommen ihre ID, Teilstücke aus dem Teilradieren erben
   * den Wert des zerteilten Strichs und bleiben so an dessen Stelle.
   */
  z: number;
  tool: StrokeTool;
  /** CSS-Farbe als `#rrggbb` */
  color: string;
  /** Grundbreite in PDF-Punkten (bei Druck 0,5) */
  width: number;
  /**
   * Druckempfindlichkeit beim Zeichnen (0 = keine, 0,8 = stark): Breite = Grundbreite ×
   * (1 + spread × (2 × Druck − 1)). Wird am Strich gespeichert, damit er auch nach einer
   * späteren Änderung der Einstellung gleich aussieht.
   */
  spread: number;
  /** Flach gespeichert: x, y, Druck (0–1), x, y, Druck, … */
  points: number[];
  /** Nur bei Formen (siehe `ShapeInfo`) */
  shape?: ShapeInfo;
}

/** Werte pro Punkt in `Stroke.points` */
export const POINT_STRIDE = 3;

let nextId = 1;

/** Neue, eindeutige ID für ein Element einer Seite (Striche und Objekte teilen sich den Zähler). */
export function newElementId(): number {
  return nextId++;
}

export function createStroke(tool: StrokeTool, color: string, width: number, spread = DEFAULT_SPREAD): Stroke {
  const id = nextId++;
  return { id, z: id, tool, color, width, spread: tool === 'highlighter' ? 0 : spread, points: [] };
}

/** Sortierung nach Zeichenreihenfolge (z, dann ID). */
export function compareStrokes(a: Pick<Stroke, 'z' | 'id'>, b: Pick<Stroke, 'z' | 'id'>): number {
  return a.z - b.z || a.id - b.id;
}

export function pointCount(stroke: Stroke): number {
  return stroke.points.length / POINT_STRIDE;
}

/** Standard-Druckempfindlichkeit „mittel“: 40 % (kaum Druck) bis 160 % (voller Druck) */
export const DEFAULT_SPREAD = 0.6;

/**
 * Strichbreite bei gegebenem Druck: linear um die Grundbreite (Druck 0,5, auch Maus) herum,
 * Spannweite je nach Druckempfindlichkeit des Strichs. Der Textmarker ist nicht druckempfindlich.
 */
export function widthAt(stroke: Pick<Stroke, 'tool' | 'width' | 'spread'>, pressure: number): number {
  if (stroke.tool === 'highlighter') return stroke.width;
  const p = Math.min(1, Math.max(0, pressure));
  return stroke.width * (1 + stroke.spread * (2 * p - 1));
}

/**
 * Hängt einen Punkt an, wenn er sich weit genug vom letzten unterscheidet.
 * Gibt zurück, ob der Punkt übernommen wurde.
 */
export function appendPoint(stroke: Stroke, x: number, y: number, pressure: number, minDistance: number): boolean {
  const pts = stroke.points;
  const n = pts.length;
  if (n >= POINT_STRIDE) {
    const dx = x - pts[n - 3]!;
    const dy = y - pts[n - 2]!;
    if (dx * dx + dy * dy < minDistance * minDistance) {
      // Druck trotzdem nachführen, damit das Strichende stimmt
      pts[n - 1] = Math.max(pts[n - 1]!, pressure);
      return false;
    }
  }
  pts.push(x, y, pressure);
  return true;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Zwischengespeicherte Rechtecke (beim Radieren wird je Bewegung jeder Strich geprüft) */
const boundsCache = new WeakMap<Stroke, { length: number; bounds: Bounds }>();

/** Umgebendes Rechteck inklusive halber maximaler Strichbreite. */
export function strokeBounds(stroke: Stroke): Bounds {
  const cached = boundsCache.get(stroke);
  if (cached && cached.length === stroke.points.length) return cached.bounds;
  const bounds = computeBounds(stroke);
  boundsCache.set(stroke, { length: stroke.points.length, bounds });
  return bounds;
}

function computeBounds(stroke: Stroke): Bounds {
  const pts = stroke.points;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxWidth = 0;
  for (let i = 0; i < pts.length; i += POINT_STRIDE) {
    const x = pts[i]!;
    const y = pts[i + 1]!;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    maxWidth = Math.max(maxWidth, widthAt(stroke, pts[i + 2]!));
  }
  const r = maxWidth / 2;
  return { minX: minX - r, minY: minY - r, maxX: maxX + r, maxY: maxY + r };
}

/** Abstand des Punkts (px, py) zur Strecke a–b. */
export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Trifft ein Kreis (Radierer) mit Mittelpunkt (x, y) und Radius `radius` den Strich? */
export function hitsStroke(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const b = strokeBounds(stroke);
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) return false;
  const pts = stroke.points;
  if (pts.length === POINT_STRIDE) {
    return Math.hypot(x - pts[0]!, y - pts[1]!) <= radius + widthAt(stroke, pts[2]!) / 2;
  }
  // Gefüllte Form: auch die Fläche zählt
  if (stroke.shape?.fill && pointInPolygon(pts, x, y)) return true;
  for (let i = POINT_STRIDE; i < pts.length; i += POINT_STRIDE) {
    const half = widthAt(stroke, Math.max(pts[i - 1]!, pts[i + 2]!)) / 2;
    const d = distanceToSegment(x, y, pts[i - 3]!, pts[i - 2]!, pts[i]!, pts[i + 1]!);
    if (d <= radius + half) return true;
  }
  return false;
}

/** Liegt (x, y) in dem Vieleck aus den Punkten (Strichformat, gerade-ungerade-Regel)? */
export function pointInPolygon(pts: readonly number[], x: number, y: number): boolean {
  let inside = false;
  const n = pts.length / POINT_STRIDE;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * POINT_STRIDE]!;
    const yi = pts[i * POINT_STRIDE + 1]!;
    const xj = pts[j * POINT_STRIDE]!;
    const yj = pts[j * POINT_STRIDE + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Teilradieren: Entfernt den Teil des Strichs, der im Kreis um (x, y) mit Radius `radius` liegt
 * (Strichbreite eingerechnet). Strecken in Kreisnähe werden dazu fein unterteilt, damit der
 * Schnitt nah am Kreisrand liegt. Gibt die verbleibenden Teilstücke als neue Striche zurück
 * (leer, wenn nichts übrig bleibt) oder `null`, wenn der Kreis den Strich nicht berührt.
 */
export function splitStroke(stroke: Stroke, x: number, y: number, radius: number): Stroke[] | null {
  const pts = stroke.points;
  const n = pts.length / POINT_STRIDE;
  if (n === 0) return null;
  const inside = (px: number, py: number, p: number): boolean =>
    Math.hypot(px - x, py - y) <= radius + widthAt(stroke, p) / 2;

  if (n === 1) return inside(pts[0]!, pts[1]!, pts[2]!) ? [] : null;

  // Feiner unterteilte Punktliste (nur in Kreisnähe)
  const maxHalf = widthAt(stroke, 1) / 2;
  const step = Math.max(radius / 4, 0.05);
  const dense: number[] = [pts[0]!, pts[1]!, pts[2]!];
  for (let i = POINT_STRIDE; i < pts.length; i += POINT_STRIDE) {
    const ax = pts[i - 3]!, ay = pts[i - 2]!, ap = pts[i - 1]!;
    const bx = pts[i]!, by = pts[i + 1]!, bp = pts[i + 2]!;
    if (distanceToSegment(x, y, ax, ay, bx, by) <= radius + maxHalf) {
      const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let k = 1; k <= m; k++) {
        const t = k / m;
        dense.push(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t);
      }
    } else {
      dense.push(bx, by, bp);
    }
  }

  const pieces: number[][] = [];
  let current: number[] = [];
  let hit = false;
  for (let i = 0; i < dense.length; i += POINT_STRIDE) {
    if (inside(dense[i]!, dense[i + 1]!, dense[i + 2]!)) {
      hit = true;
      if (current.length > 0) pieces.push(current);
      current = [];
    } else {
      current.push(dense[i]!, dense[i + 1]!, dense[i + 2]!);
    }
  }
  if (current.length > 0) pieces.push(current);
  if (!hit) return null;

  // Einzelne Restpunkte wären nur Krümel
  return pieces
    .filter((points) => points.length >= 2 * POINT_STRIDE)
    .map((points) => ({ ...createStroke(stroke.tool, stroke.color, stroke.width, stroke.spread), z: stroke.z, points }));
}
