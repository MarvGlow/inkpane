/**
 * Lasso-Auswahl (Etappe 10): reine Geometrie ohne DOM. Koordinaten sind PDF-Punkte der Seite
 * (wie bei den Strichen). Verschieben und Skalieren erzeugen Kopien der Striche mit derselben
 * ID und Zeichenreihenfolge, damit Rückgängig sie an ihre alte Stelle zurücklegen kann.
 */
import { createStroke, hitsStroke, pointInPolygon, POINT_STRIDE, type Bounds, type Stroke } from './stroke';
import { cloneObjectFresh, elementBounds, isPageObject, moveObject, objectContains, type InkElement, type PageObject } from './objects';

/** Anteil der Punkte eines Strichs, der in der Schlinge liegen muss */
export const LASSO_MIN_INSIDE = 0.5;

/** Strichbreite nach dem Skalieren (PDF-Punkte); das Datenformat erlaubt höchstens 200 */
const MIN_WIDTH = 0.1;
const MAX_WIDTH = 200;

/** Größte bzw. kleinste Kantenlänge (PDF-Punkte), auf die eine Auswahl skaliert werden kann */
const MIN_SELECTION_SIZE = 6;
const MAX_SCALE = 40;

/** Prüfpunkte eines Objekts für die Schlinge: die vier Ecken und die Mitte */
function objectSamples(obj: PageObject): number[] {
  const { x, y, w, h } = obj;
  return [x, y, 0, x + w, y, 0, x, y + h, 0, x + w, y + h, 0, x + w / 2, y + h / 2, 0];
}

/**
 * IDs der Striche und Objekte, die zum größten Teil (≥ `LASSO_MIN_INSIDE` ihrer Punkte; bei
 * Objekten: Ecken und Mitte) in der Schlinge liegen. `lasso`: x, y, x, y, … (mindestens drei
 * Punkte, wird automatisch geschlossen).
 */
export function selectInLasso(strokes: readonly InkElement[], lasso: readonly number[]): number[] {
  if (lasso.length < 6) return [];
  // pointInPolygon erwartet das Strichformat (x, y, Druck)
  const polygon: number[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < lasso.length; i += 2) {
    const x = lasso[i]!;
    const y = lasso[i + 1]!;
    polygon.push(x, y, 0);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const out: number[] = [];
  for (const stroke of strokes) {
    const b = elementBounds(stroke);
    if (b.maxX < minX || b.minX > maxX || b.maxY < minY || b.minY > maxY) continue;
    const pts = isPageObject(stroke) ? objectSamples(stroke) : stroke.points;
    const n = pts.length / POINT_STRIDE;
    if (n === 0) continue;
    let inside = 0;
    for (let i = 0; i < pts.length; i += POINT_STRIDE) {
      if (pointInPolygon(polygon, pts[i]!, pts[i + 1]!)) inside++;
    }
    if (inside / n >= LASSO_MIN_INSIDE) out.push(stroke.id);
  }
  return out;
}

/**
 * Das oberste Element, das ein Antippen bei (x, y) mit Radius `radius` trifft: ein Strich in
 * Reichweite oder ein Objekt, auf dessen Fläche getippt wurde.
 */
export function strokeAt<T extends InkElement>(elements: readonly T[], x: number, y: number, radius: number): T | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const element = elements[i]!;
    if (isPageObject(element) ? objectContains(element, x, y) : hitsStroke(element, x, y, radius)) return element;
  }
  return null;
}

/**
 * Was auf einem Objekt geschrieben ist: Striche darüber (in der Zeichenreihenfolge nach dem
 * Objekt), die zum größten Teil auf seiner Fläche liegen. Antippen eines Objekts wählt sie mit.
 */
export function strokesOnObject(elements: readonly InkElement[], obj: PageObject): number[] {
  const out: number[] = [];
  let above = false;
  for (const element of elements) {
    if (element === obj || element.id === obj.id) {
      above = true;
      continue;
    }
    if (!above || isPageObject(element)) continue;
    const pts = element.points;
    const n = pts.length / POINT_STRIDE;
    if (n === 0) continue;
    let inside = 0;
    for (let i = 0; i < pts.length; i += POINT_STRIDE) if (objectContains(obj, pts[i]!, pts[i + 1]!)) inside++;
    if (inside / n >= LASSO_MIN_INSIDE) out.push(element.id);
  }
  return out;
}

/** Umgebendes Rechteck mehrerer Striche bzw. Objekte (inklusive Strichbreite); `null` ohne. */
export function selectionBounds(strokes: readonly InkElement[]): Bounds | null {
  let out: Bounds | null = null;
  for (const stroke of strokes) {
    if (!isPageObject(stroke) && stroke.points.length === 0) continue;
    const b = elementBounds(stroke);
    out = out
      ? { minX: Math.min(out.minX, b.minX), minY: Math.min(out.minY, b.minY), maxX: Math.max(out.maxX, b.maxX), maxY: Math.max(out.maxY, b.maxY) }
      : { ...b };
  }
  return out;
}

/**
 * Verschieben und gleichmäßig Skalieren: Erst wird um `origin` mit dem Faktor `scale` skaliert,
 * dann um (`dx`, `dy`) verschoben.
 */
export interface SelectionTransform {
  dx: number;
  dy: number;
  scale: number;
  origin: { x: number; y: number };
}

export const IDENTITY_TRANSFORM: SelectionTransform = { dx: 0, dy: 0, scale: 1, origin: { x: 0, y: 0 } };

/** Kopie des Strichs bzw. Objekts (gleiche ID, gleiches `z`), verschoben bzw. skaliert. */
export function transformElement(element: InkElement, t: SelectionTransform): InkElement {
  return isPageObject(element) ? moveObject(element, t) : transformStroke(element, t);
}

/** Kopie des Strichs (gleiche ID, gleiches `z`) mit verschobenen bzw. skalierten Punkten. */
export function transformStroke(stroke: Stroke, t: SelectionTransform): Stroke {
  const { scale: s, dx, dy, origin } = t;
  const pts = stroke.points;
  const points = new Array<number>(pts.length);
  for (let i = 0; i < pts.length; i += POINT_STRIDE) {
    points[i] = origin.x + (pts[i]! - origin.x) * s + dx;
    points[i + 1] = origin.y + (pts[i + 1]! - origin.y) * s + dy;
    points[i + 2] = pts[i + 2]!;
  }
  const copy: Stroke = { ...stroke, points, width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, stroke.width * s)) };
  if (stroke.shape) copy.shape = { ...stroke.shape };
  return copy;
}

/** Ecken des Auswahlrahmens */
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se'];

export function cornerPoint(b: Bounds, corner: Corner): { x: number; y: number } {
  return { x: corner === 'nw' || corner === 'sw' ? b.minX : b.maxX, y: corner === 'nw' || corner === 'ne' ? b.minY : b.maxY };
}

export function oppositeCorner(corner: Corner): Corner {
  return ({ nw: 'se', ne: 'sw', sw: 'ne', se: 'nw' } as const)[corner];
}

/**
 * Skalierung beim Ziehen einer Ecke: Die gegenüberliegende Ecke bleibt stehen, der Faktor ergibt
 * sich aus der Lage des Zeigers entlang der Diagonale (gleichmäßig, das Seitenverhältnis bleibt).
 */
export function cornerScale(b: Bounds, corner: Corner, pointer: { x: number; y: number }): SelectionTransform {
  const anchor = cornerPoint(b, oppositeCorner(corner));
  const grabbed = cornerPoint(b, corner);
  const vx = grabbed.x - anchor.x;
  const vy = grabbed.y - anchor.y;
  const lengthSq = vx * vx + vy * vy;
  let scale = lengthSq > 0 ? ((pointer.x - anchor.x) * vx + (pointer.y - anchor.y) * vy) / lengthSq : 1;
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const minScale = size > 0 ? Math.min(1, MIN_SELECTION_SIZE / size) : 1;
  scale = Math.min(MAX_SCALE, Math.max(minScale, scale));
  return { dx: 0, dy: 0, scale, origin: anchor };
}

/** Umgebendes Rechteck nach einer Transformation (die Strichbreite wächst mit). */
export function transformBounds(b: Bounds, t: SelectionTransform): Bounds {
  const map = (x: number, y: number): [number, number] => [t.origin.x + (x - t.origin.x) * t.scale + t.dx, t.origin.y + (y - t.origin.y) * t.scale + t.dy];
  const [x1, y1] = map(b.minX, b.minY);
  const [x2, y2] = map(b.maxX, b.maxY);
  return { minX: Math.min(x1, x2), minY: Math.min(y1, y2), maxX: Math.max(x1, x2), maxY: Math.max(y1, y2) };
}

/**
 * Verschiebung, die das Rechteck `b` (nach `dx`, `dy`) so weit wie möglich auf der Seite hält:
 * Eine Auswahl lässt sich nicht ganz von der Seite schieben (mindestens `keep` Punkte bleiben
 * sichtbar).
 */
export function clampMove(b: Bounds, dx: number, dy: number, page: { width: number; height: number }, keep = 12): { dx: number; dy: number } {
  const minDx = keep - b.maxX;
  const maxDx = page.width - keep - b.minX;
  const minDy = keep - b.maxY;
  const maxDy = page.height - keep - b.minY;
  return { dx: Math.min(maxDx, Math.max(minDx, dx)), dy: Math.min(maxDy, Math.max(minDy, dy)) };
}

/** Versatz der Kopie beim Duplizieren (PDF-Punkte, ca. 4 mm) */
export const DUPLICATE_OFFSET = 12;

/**
 * Kopien der Striche mit neuen IDs, versetzt um `offset`; sie liegen obenauf (neue
 * Zeichenreihenfolge, die Reihenfolge untereinander bleibt). Ragt die Kopie rechts bzw. unten
 * über die Seite, wird sie in die Gegenrichtung versetzt.
 */
export function duplicateStrokes<T extends InkElement>(strokes: readonly T[], page: { width: number; height: number }, offset = DUPLICATE_OFFSET): T[] {
  const b = selectionBounds(strokes);
  if (!b) return [];
  const dx = b.maxX + offset > page.width && b.minX - offset >= 0 ? -offset : offset;
  const dy = b.maxY + offset > page.height && b.minY - offset >= 0 ? -offset : offset;
  return copyElements(strokes, { dx, dy, scale: 1, origin: { x: 0, y: 0 } });
}

/**
 * Kopien mit neuen IDs, verschoben bzw. skaliert um `t`; sie liegen obenauf (neue
 * Zeichenreihenfolge, die Reihenfolge untereinander bleibt).
 */
export function copyElements<T extends InkElement>(elements: readonly T[], t: SelectionTransform): T[] {
  return [...elements].map((element): T => {
    if (isPageObject(element)) return cloneObjectFresh(moveObject(element, t)) as T;
    const moved = transformStroke(element, t);
    const fresh = createStroke(element.tool, element.color, moved.width, element.spread);
    const copy: Stroke = { ...fresh, points: moved.points };
    if (element.shape) copy.shape = { ...element.shape };
    return copy as T;
  });
}

/** Abstand (PDF-Punkte) zum Seitenrand, wenn eine eingefügte Auswahl verkleinert werden muss */
export const PASTE_MARGIN = 12;

/**
 * Einfügen einer kopierten Auswahl (Etappe 17): Verschiebung bzw. Verkleinerung, damit die
 * Auswahl mit ihrer Mitte bei `center` liegt und ganz auf der Seite ist. Die Größe bleibt wie
 * beim Original; nur eine Auswahl, die größer als die Seite ist, wird verkleinert.
 */
export function pasteTransform(bounds: Bounds, center: { x: number; y: number }, page: { width: number; height: number }): SelectionTransform {
  const w = Math.max(1e-6, bounds.maxX - bounds.minX);
  const h = Math.max(1e-6, bounds.maxY - bounds.minY);
  const fit = w <= page.width && h <= page.height ? 1 : Math.min((page.width - 2 * PASTE_MARGIN) / w, (page.height - 2 * PASTE_MARGIN) / h);
  const scale = Math.min(1, Math.max(0.01, fit));
  const sw = w * scale;
  const sh = h * scale;
  const left = Math.min(Math.max(0, center.x - sw / 2), Math.max(0, page.width - sw));
  const top = Math.min(Math.max(0, center.y - sh / 2), Math.max(0, page.height - sh));
  return { scale, origin: { x: bounds.minX, y: bounds.minY }, dx: left - bounds.minX, dy: top - bounds.minY };
}

/** Kopien der Elemente (neue IDs, obenauf), mittig um `center` eingefügt (siehe `pasteTransform`). */
export function pasteElements<T extends InkElement>(elements: readonly T[], center: { x: number; y: number }, page: { width: number; height: number }): T[] {
  const b = selectionBounds(elements);
  if (!b) return [];
  return copyElements(elements, pasteTransform(b, center, page));
}

/**
 * Was ein Antippen mit dem Lasso wählt: einen Strich, ein Objekt samt der Schrift darauf – oder
 * ein Bild allein (seit Etappe 17, damit es sich ohne die Notizen darauf kopieren lässt).
 */
export function tapSelection(elements: readonly InkElement[], hit: InkElement | null): number[] {
  if (!hit) return [];
  if (!isPageObject(hit) || hit.kind === 'image') return [hit.id];
  return [hit.id, ...strokesOnObject(elements, hit)];
}

/** Das oberste Objekt an der Stelle (x, y), wenn es ein Bild ist (Striche darauf zählen nicht). */
export function imageAt<T extends InkElement>(elements: readonly T[], x: number, y: number): (T & PageObject) | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const element = elements[i]!;
    if (!isPageObject(element) || !objectContains(element, x, y)) continue;
    return element.kind === 'image' ? (element as T & PageObject) : null;
  }
  return null;
}

/** Kopie mit neuer Farbe (gleiche ID); `null`, wenn sich nichts ändert. */
export function recolorStroke<T extends InkElement>(stroke: T, color: string): T | null {
  if (stroke.color === color) return null;
  if (isPageObject(stroke)) return { ...stroke, color };
  const copy: Stroke = { ...stroke, color, points: stroke.points };
  if (stroke.shape) copy.shape = { ...stroke.shape };
  return copy as T;
}

/** Richtung für „Nach vorne“ bzw. „Nach hinten“ */
export type ArrangeDirection = 'front' | 'back';

/** Kleinster Abstand zweier `z`-Werte, bevor die Seite neu durchnummeriert wird */
const MIN_Z_GAP = 1e-6;

function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function withZ<T extends InkElement>(element: T, z: number): T {
  if (isPageObject(element)) return { ...element, z };
  const copy: Stroke = { ...element, z, points: element.points };
  if (element.shape) copy.shape = { ...element.shape };
  return copy as T;
}

/**
 * Ebenen-Reihenfolge (Etappe 13): legt die gewählten Elemente direkt vor das oberste
 * (`front`) bzw. hinter das unterste (`back`) nicht gewählte Element, das eines von ihnen
 * überschneidet (umgebende Rechtecke). Die Reihenfolge innerhalb der Auswahl bleibt.
 *
 * `elements` in Zeichenreihenfolge. Gibt Kopien (gleiche ID, neues `z`) der Elemente zurück,
 * deren `z` sich ändert – leer, wenn nichts überschneidet oder die Auswahl schon dort liegt.
 * Meist bekommen nur die gewählten Elemente ein neues `z` zwischen den Nachbarn; ist dort kein
 * Platz (gleiches `z`, z. B. Teilstücke eines radierten Strichs), wird die Seite neu
 * durchnummeriert.
 */
export function arrangeSelection<T extends InkElement>(elements: readonly T[], selectedIds: Iterable<number>, direction: ArrangeDirection): T[] {
  const wanted = new Set(selectedIds);
  const selected = elements.filter((e) => wanted.has(e.id));
  if (selected.length === 0) return [];
  const boxes = selected.filter((e) => isPageObject(e) || e.points.length > 0).map(elementBounds);
  const overlaps = (e: T): boolean => {
    if (!isPageObject(e) && e.points.length === 0) return false;
    const b = elementBounds(e);
    return boxes.some((box) => boundsOverlap(box, b));
  };
  const rest = elements.filter((e) => !wanted.has(e.id));
  const positionOf = new Map(elements.map((e, i) => [e.id, i]));

  // Ziel: Index in `rest`, hinter dem bzw. vor dem die Auswahl liegen soll
  let target = -1;
  if (direction === 'front') {
    for (let i = rest.length - 1; i >= 0; i--) {
      if (overlaps(rest[i]!)) {
        target = i;
        break;
      }
    }
    if (target < 0) return [];
    // Liegt die ganze Auswahl schon davor, ändert sich nichts
    const anchor = positionOf.get(rest[target]!.id)!;
    if (selected.every((e) => positionOf.get(e.id)! > anchor)) return [];
  } else {
    target = rest.findIndex(overlaps);
    if (target < 0) return [];
    const anchor = positionOf.get(rest[target]!.id)!;
    if (selected.every((e) => positionOf.get(e.id)! < anchor)) return [];
  }

  // Neue Zeichenreihenfolge
  const insertAt = direction === 'front' ? target + 1 : target;
  const order = [...rest.slice(0, insertAt), ...selected, ...rest.slice(insertAt)];

  // Platz zwischen den Nachbarn?
  const before = order[insertAt - 1];
  const after = order[insertAt + selected.length];
  const lower = before ? before.z : after!.z - 1;
  const upper = after ? after.z : before!.z + 1;
  if (upper - lower > MIN_Z_GAP * (selected.length + 1)) {
    const step = (upper - lower) / (selected.length + 1);
    return selected.map((e, k) => withZ(e, lower + step * (k + 1)));
  }

  // Kein Platz: die ganze Seite neu durchnummerieren (nur geänderte Elemente zurückgeben)
  const out: T[] = [];
  order.forEach((e, i) => {
    if (e.z !== i) out.push(withZ(e, i));
  });
  return out;
}
