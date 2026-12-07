/**
 * Standardobjekte (Etappe 11, siehe decisions/004-objekte.md): Notizzettel, Aufgabe,
 * Schreibfeld, Gedanken- und Sprechblase. Ein Objekt ist eine eigene Elementart neben den
 * Strichen: ein Rechteck (PDF-Punkte der Seite, wie die Striche) mit Art und Farbe. Es teilt sich
 * mit den Strichen die Zeichenreihenfolge `z` – so deckt es ältere Striche ab, und der Stift
 * schreibt darauf (neuere Striche liegen darüber).
 *
 * Die Geometrie (`objectGeometry`) ist für Bildschirm und gespeicherte Kopie dieselbe.
 */
import { newElementId, strokeBounds, type Bounds, type Stroke } from './stroke';

/** Standardobjekte (Werkzeug „Objekt“) */
export type ObjectKind = 'note' | 'task' | 'field' | 'thought' | 'speech';

/** Alle Objektarten: Standardobjekte und eingefügte Bilder (Etappe 12) */
export type PageObjectKind = ObjectKind | 'image';

export const OBJECT_KINDS: readonly ObjectKind[] = ['note', 'task', 'field', 'thought', 'speech'];

export interface PageObject {
  /** Unterscheidet Objekte von Strichen (`isPageObject`) */
  type: 'object';
  /** Aus demselben Zähler wie die Strich-IDs */
  id: number;
  /** Zeichenreihenfolge, gemeinsam mit den Strichen */
  z: number;
  kind: PageObjectKind;
  /** Linke obere Ecke, Breite und Höhe in PDF-Punkten (umgebendes Rechteck, wie angezeigt) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Flächenfarbe `#rrggbb` (Rand und Kopf ergeben sich daraus); bei Bildern ohne Bedeutung */
  color: string;
  /** Nur bei Bildern: Kennung der Bilddaten (`ink/images.ts`), die getrennt gespeichert sind */
  image?: string;
  /**
   * Drehung im Uhrzeigersinn (seit 0.15.1, „Seite drehen“); fehlt = aufrecht. Gezeichnet wird das
   * Objekt aufrecht in seinem Rahmen (`objectFrame`) und dann gedreht; `x`, `y`, `w`, `h`
   * beschreiben das gedrehte Rechteck auf der Seite.
   */
  rotation?: ObjectRotation;
}

export type ObjectRotation = 90 | 180 | 270;

/** Affine Abbildung [a, b, c, d, e, f]: (u, v) → (a·u + c·v + e, b·u + d·v + f) */
export type ObjectMatrix = [number, number, number, number, number, number];

/**
 * Aufrechter Rahmen eines gedrehten Objekts: dasselbe Objekt ohne Drehung mit Ursprung (0, 0)
 * und die Abbildung von dort auf die Seite. `null` bei aufrechten Objekten.
 */
export function objectFrame(obj: PageObject): { local: PageObject; matrix: ObjectMatrix } | null {
  const r = obj.rotation;
  if (!r) return null;
  const { x, y, w, h } = obj;
  const quarter = r === 90 || r === 270;
  const local: PageObject = { ...obj, x: 0, y: 0, w: quarter ? h : w, h: quarter ? w : h, rotation: undefined };
  delete local.rotation;
  const matrix: ObjectMatrix =
    r === 90 ? [0, 1, -1, 0, x + w, y] : r === 180 ? [-1, 0, 0, -1, x + w, y + h] : [0, -1, 1, 0, x, y + h];
  return { local, matrix };
}

/** Alles, was auf einer Seite liegt: Striche und Objekte, in Zeichenreihenfolge */
export type InkElement = Stroke | PageObject;

export function isPageObject(element: InkElement): element is PageObject {
  return (element as PageObject).type === 'object';
}

/** Ein eingefügtes Bild (Objekt der Art `image`) */
export function isImageObject(element: InkElement): element is PageObject & { kind: 'image'; image: string } {
  return isPageObject(element) && element.kind === 'image' && typeof element.image === 'string';
}

export function isStroke(element: InkElement): element is Stroke {
  return (element as PageObject).type !== 'object';
}

/** Arten in der Reihenfolge der Zeichenleiste, mit Standardgröße (PDF-Punkte) */
export const OBJECT_CHOICES: readonly { kind: ObjectKind; label: string; width: number; height: number }[] = [
  { kind: 'note', label: 'Notizzettel', width: 170, height: 170 },
  { kind: 'task', label: 'Aufgabe', width: 320, height: 190 },
  { kind: 'field', label: 'Schreibfeld', width: 320, height: 150 },
  { kind: 'thought', label: 'Gedankenblase', width: 240, height: 180 },
  { kind: 'speech', label: 'Sprechblase', width: 240, height: 170 },
];

export interface ObjectColor {
  /** Fläche */
  value: string;
  label: string;
  /** Rand */
  line: string;
  /** Kopf der Aufgabe, Eselsohr des Notizzettels */
  strong: string;
}

/** Zurückhaltende Farben für Objekte (Umfärben mit dem Lasso) */
export const OBJECT_COLORS: readonly ObjectColor[] = [
  { value: '#fff3a8', label: 'Gelb', line: '#c7a200', strong: '#ffe066' },
  { value: '#d6f5d0', label: 'Grün', line: '#4f9e4b', strong: '#aee3a6' },
  { value: '#d9e9ff', label: 'Blau', line: '#4b84d6', strong: '#adcdff' },
  { value: '#ffdde9', label: 'Rosa', line: '#cf6191', strong: '#ffb8d0' },
  { value: '#ffffff', label: 'Weiß', line: '#7d8794', strong: '#e5e9ee' },
];

/** Standardfarbe je Art */
export const DEFAULT_OBJECT_COLORS: Record<ObjectKind, string> = {
  note: '#fff3a8',
  task: '#d9e9ff',
  field: '#ffffff',
  thought: '#ffffff',
  speech: '#ffffff',
};

/** Schriftfarbe im Kopf der Aufgabe */
export const OBJECT_TEXT_COLOR = '#1f2937';

/** Kleinste Kantenlänge eines Objekts (PDF-Punkte, ca. 7 mm) */
export const MIN_OBJECT_SIZE = 20;

/** Farben von Rand und Kopf zu einer Flächenfarbe (bekannte Farben oder abgeleitet). */
export function objectPalette(color: string): ObjectColor {
  const known = OBJECT_COLORS.find((c) => c.value === color);
  if (known) return known;
  return { value: color, label: 'Farbe', line: mixWithBlack(color, 0.45), strong: mixWithBlack(color, 0.12) };
}

function mixWithBlack(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  if (!Number.isFinite(n)) return '#808080';
  const channel = (shift: number): string =>
    Math.round(((n >> shift) & 255) * (1 - amount))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

export function createObject(kind: ObjectKind, rect: { x: number; y: number; w: number; h: number }, color = DEFAULT_OBJECT_COLORS[kind]): PageObject {
  const id = newElementId();
  return { type: 'object', id, z: id, kind, x: rect.x, y: rect.y, w: rect.w, h: rect.h, color };
}

/**
 * Rechteck für ein neues Objekt: aufgezogen von `from` bis `to` (mindestens MIN_OBJECT_SIZE)
 * oder – bei `to === null` (Antippen) – in Standardgröße mittig um `from`. Immer ganz auf der
 * Seite, soweit sie groß genug ist.
 */
export function placeObjectRect(
  kind: ObjectKind,
  from: { x: number; y: number },
  to: { x: number; y: number } | null,
  page: { width: number; height: number },
): { x: number; y: number; w: number; h: number } {
  let x: number;
  let y: number;
  let w: number;
  let h: number;
  if (to) {
    x = Math.min(from.x, to.x);
    y = Math.min(from.y, to.y);
    w = Math.max(MIN_OBJECT_SIZE, Math.abs(to.x - from.x));
    h = Math.max(MIN_OBJECT_SIZE, Math.abs(to.y - from.y));
  } else {
    const choice = OBJECT_CHOICES.find((c) => c.kind === kind)!;
    // Auf kleinen Seiten höchstens 80 % der Seite (Seitenverhältnis bleibt)
    const fit = Math.min(1, (page.width * 0.8) / choice.width, (page.height * 0.8) / choice.height);
    w = choice.width * fit;
    h = choice.height * fit;
    x = from.x - w / 2;
    y = from.y - h / 2;
  }
  w = Math.min(w, page.width);
  h = Math.min(h, page.height);
  x = Math.min(Math.max(0, x), page.width - w);
  y = Math.min(Math.max(0, y), page.height - h);
  return { x, y, w, h };
}

/** Randbreite (PDF-Punkte); wächst mit der Größe, in Grenzen. Bilder haben keinen Rand. */
export function objectLineWidth(obj: Pick<PageObject, 'kind' | 'w' | 'h'>): number {
  if (obj.kind === 'image') return 0;
  const base = Math.min(2.5, Math.max(0.75, Math.min(obj.w, obj.h) * 0.012));
  return obj.kind === 'field' ? base * 1.6 : base;
}

/** Umgebendes Rechteck inklusive halber Randbreite. */
export function objectBounds(obj: PageObject): Bounds {
  const r = objectLineWidth(obj) / 2 + 0.5;
  return { minX: obj.x - r, minY: obj.y - r, maxX: obj.x + obj.w + r, maxY: obj.y + obj.h + r };
}

/** Umgebendes Rechteck eines Strichs oder Objekts. */
export function elementBounds(element: InkElement): Bounds {
  return isPageObject(element) ? objectBounds(element) : strokeBounds(element);
}

/** Liegt (x, y) auf dem Objekt (Umriss-Rechteck, `margin` zusätzlich)? */
export function objectContains(obj: PageObject, x: number, y: number, margin = 0): boolean {
  return x >= obj.x - margin && x <= obj.x + obj.w + margin && y >= obj.y - margin && y <= obj.y + obj.h + margin;
}

/** Wird der Punkt (x, y) eines Strichs mit Reihenfolge `z` von einem Objekt darüber verdeckt? */
export function coveredByObject(objects: readonly PageObject[], z: number, id: number, x: number, y: number): boolean {
  for (const obj of objects) {
    if ((obj.z > z || (obj.z === z && obj.id > id)) && objectContains(obj, x, y)) return true;
  }
  return false;
}

/** Bildpunkte eines eingefügten Bilds → PDF-Punkte (96 dpi wie im Browser) */
export const IMAGE_PT_PER_PX = 0.75;
/** Ein eingefügtes Bild nimmt höchstens diesen Anteil der Seitenbreite bzw. -höhe ein */
export const IMAGE_MAX_PAGE_SHARE = 0.7;

/**
 * Rechteck für ein eingefügtes Bild (`width` × `height` Bildpunkte): natürliche Größe (96 dpi),
 * höchstens `IMAGE_MAX_PAGE_SHARE` der Seite, mindestens `MIN_OBJECT_SIZE` an der kürzeren Kante;
 * das Seitenverhältnis bleibt. Mittig um `center`, ganz auf der Seite.
 */
export function placeImageRect(
  width: number,
  height: number,
  center: { x: number; y: number },
  page: { width: number; height: number },
): { x: number; y: number; w: number; h: number } {
  const pw = Math.max(1, width);
  const ph = Math.max(1, height);
  let s = Math.min(IMAGE_PT_PER_PX, (page.width * IMAGE_MAX_PAGE_SHARE) / pw, (page.height * IMAGE_MAX_PAGE_SHARE) / ph);
  s = Math.max(s, MIN_OBJECT_SIZE / Math.min(pw, ph));
  // Nie größer als die Seite
  s = Math.min(s, page.width / pw, page.height / ph);
  const w = pw * s;
  const h = ph * s;
  const x = Math.min(Math.max(0, center.x - w / 2), Math.max(0, page.width - w));
  const y = Math.min(Math.max(0, center.y - h / 2), Math.max(0, page.height - h));
  return { x, y, w, h };
}

/** Neues Bild-Objekt (obenauf) für die Bilddaten mit der Kennung `image` */
export function createImageObject(image: string, rect: { x: number; y: number; w: number; h: number }): PageObject {
  const id = newElementId();
  return { type: 'object', id, z: id, kind: 'image', x: rect.x, y: rect.y, w: rect.w, h: rect.h, color: '#ffffff', image };
}

// ── Geometrie ─────────────────────────────────────────────────────────────

export type PathCmd =
  | { op: 'M' | 'L'; x: number; y: number }
  | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { op: 'Z' };

/** Ein Teil des Objekts: Fläche und/oder Kontur */
export interface ObjectPart {
  path: PathCmd[];
  fill?: string;
  stroke?: string;
  lineWidth?: number;
}

export interface ObjectText {
  text: string;
  /** Anfang der Grundlinie */
  x: number;
  y: number;
  size: number;
  color: string;
}

export interface ObjectGeometry {
  parts: ObjectPart[];
  text: ObjectText | null;
}

/** Kreis aus vier Bézierkurven */
const KAPPA = 0.5522847498;

function roundedRect(x: number, y: number, w: number, h: number, r: number, corners = { tl: true, tr: true, br: true, bl: true }): PathCmd[] {
  const k = r * (1 - KAPPA);
  const rr = (on: boolean): number => (on ? r : 0);
  const kk = (on: boolean): number => (on ? k : 0);
  const { tl, tr, br, bl } = corners;
  const out: PathCmd[] = [{ op: 'M', x: x + rr(tl), y }];
  out.push({ op: 'L', x: x + w - rr(tr), y });
  if (tr) out.push({ op: 'C', x1: x + w - kk(tr), y1: y, x2: x + w, y2: y + kk(tr), x: x + w, y: y + r });
  out.push({ op: 'L', x: x + w, y: y + h - rr(br) });
  if (br) out.push({ op: 'C', x1: x + w, y1: y + h - kk(br), x2: x + w - kk(br), y2: y + h, x: x + w - r, y: y + h });
  out.push({ op: 'L', x: x + rr(bl), y: y + h });
  if (bl) out.push({ op: 'C', x1: x + kk(bl), y1: y + h, x2: x, y2: y + h - kk(bl), x, y: y + h - r });
  out.push({ op: 'L', x, y: y + rr(tl) });
  if (tl) out.push({ op: 'C', x1: x, y1: y + kk(tl), x2: x + kk(tl), y2: y, x: x + r, y });
  out.push({ op: 'Z' });
  return out;
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): PathCmd[] {
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return [
    { op: 'M', x: cx + rx, y: cy },
    { op: 'C', x1: cx + rx, y1: cy + ky, x2: cx + kx, y2: cy + ry, x: cx, y: cy + ry },
    { op: 'C', x1: cx - kx, y1: cy + ry, x2: cx - rx, y2: cy + ky, x: cx - rx, y: cy },
    { op: 'C', x1: cx - rx, y1: cy - ky, x2: cx - kx, y2: cy - ry, x: cx, y: cy - ry },
    { op: 'C', x1: cx + kx, y1: cy - ry, x2: cx + rx, y2: cy - ky, x: cx + rx, y: cy },
    { op: 'Z' },
  ];
}

/** Wolke im Einheitsquadrat [0, 1]² (einmal berechnet, dann auf das Objekt gestreckt) */
const UNIT_CLOUD = buildUnitCloud();

function buildUnitCloud(): PathCmd[] {
  const bumps = 11;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < bumps; i++) {
    // leicht unregelmäßig, damit es nach Wolke aussieht
    const angle = (2 * Math.PI * (i + (i % 2) * 0.12)) / bumps - Math.PI / 2;
    pts.push({ x: Math.cos(angle), y: Math.sin(angle) });
  }
  const raw: PathCmd[] = [{ op: 'M', x: pts[0]!.x, y: pts[0]!.y }];
  for (let i = 0; i < bumps; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % bumps]!;
    const k = Math.hypot(b.x - a.x, b.y - a.y) * 0.62;
    // Kontrollpunkte radial nach außen: Bögen mit Spitzen dazwischen
    raw.push({ op: 'C', x1: a.x * (1 + k), y1: a.y * (1 + k), x2: b.x * (1 + k), y2: b.y * (1 + k), x: b.x, y: b.y });
  }
  raw.push({ op: 'Z' });
  // Tatsächliche Ausdehnung über abgetastete Kurven, dann auf [0, 1]² bringen
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let px = 0;
  let py = 0;
  for (const cmd of raw) {
    if (cmd.op === 'Z') continue;
    if (cmd.op === 'C') {
      for (let t = 0; t <= 1; t += 0.05) {
        const u = 1 - t;
        const x = u * u * u * px + 3 * u * u * t * cmd.x1 + 3 * u * t * t * cmd.x2 + t * t * t * cmd.x;
        const y = u * u * u * py + 3 * u * u * t * cmd.y1 + 3 * u * t * t * cmd.y2 + t * t * t * cmd.y;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
    px = cmd.x;
    py = cmd.y;
  }
  const sx = 1 / (maxX - minX);
  const sy = 1 / (maxY - minY);
  return mapPath(raw, (x, y) => [(x - minX) * sx, (y - minY) * sy]);
}

function mapPath(path: readonly PathCmd[], f: (x: number, y: number) => [number, number]): PathCmd[] {
  return path.map((cmd): PathCmd => {
    if (cmd.op === 'Z') return cmd;
    const [x, y] = f(cmd.x, cmd.y);
    if (cmd.op === 'C') {
      const [x1, y1] = f(cmd.x1, cmd.y1);
      const [x2, y2] = f(cmd.x2, cmd.y2);
      return { op: 'C', x1, y1, x2, y2, x, y };
    }
    return { op: cmd.op, x, y };
  });
}

/** Wie das Objekt gezeichnet wird (PDF-Punkte der Seite). */
export function objectGeometry(obj: PageObject): ObjectGeometry {
  const { x, y, w, h } = obj;
  const m = Math.min(w, h);
  const palette = objectPalette(obj.color);
  const lineWidth = objectLineWidth(obj);
  const outline = { fill: palette.value, stroke: palette.line, lineWidth };
  switch (obj.kind) {
    case 'note': {
      // Zettel mit Eselsohr unten rechts
      const c = m * 0.16;
      const body: PathCmd[] = [
        { op: 'M', x, y },
        { op: 'L', x: x + w, y },
        { op: 'L', x: x + w, y: y + h - c },
        { op: 'L', x: x + w - c, y: y + h },
        { op: 'L', x, y: y + h },
        { op: 'Z' },
      ];
      const fold: PathCmd[] = [
        { op: 'M', x: x + w, y: y + h - c },
        { op: 'L', x: x + w - c, y: y + h - c },
        { op: 'L', x: x + w - c, y: y + h },
        { op: 'Z' },
      ];
      return { parts: [{ path: body, ...outline }, { path: fold, fill: palette.strong, stroke: palette.line, lineWidth }], text: null };
    }
    case 'task': {
      const r = m * 0.06;
      const head = Math.min(h * 0.3, w * 0.12);
      const parts: ObjectPart[] = [
        { path: roundedRect(x, y, w, h, r), fill: palette.value },
        { path: roundedRect(x, y, w, head, Math.min(r, head / 2), { tl: true, tr: true, br: false, bl: false }), fill: palette.strong },
        { path: [{ op: 'M', x, y: y + head }, { op: 'L', x: x + w, y: y + head }], stroke: palette.line, lineWidth },
        { path: roundedRect(x, y, w, h, r), stroke: palette.line, lineWidth },
      ];
      const size = head * 0.52;
      return { parts, text: { text: 'Aufgabe', x: x + Math.max(head * 0.4, r), y: y + head * 0.69, size, color: OBJECT_TEXT_COLOR } };
    }
    case 'field':
      return { parts: [{ path: roundedRect(x, y, w, h, m * 0.05), ...outline }], text: null };
    case 'speech': {
      // Blase oben, Spitze unten links
      const bh = h * 0.8;
      const r = Math.min(w * 0.14, bh * 0.25);
      const k = r * (1 - KAPPA);
      const path: PathCmd[] = [
        { op: 'M', x: x + r, y },
        { op: 'L', x: x + w - r, y },
        { op: 'C', x1: x + w - k, y1: y, x2: x + w, y2: y + k, x: x + w, y: y + r },
        { op: 'L', x: x + w, y: y + bh - r },
        { op: 'C', x1: x + w, y1: y + bh - k, x2: x + w - k, y2: y + bh, x: x + w - r, y: y + bh },
        { op: 'L', x: x + w * 0.38, y: y + bh },
        { op: 'L', x: x + w * 0.1, y: y + h },
        { op: 'L', x: x + w * 0.22, y: y + bh },
        { op: 'L', x: x + r, y: y + bh },
        { op: 'C', x1: x + k, y1: y + bh, x2: x, y2: y + bh - k, x, y: y + bh - r },
        { op: 'L', x, y: y + r },
        { op: 'C', x1: x, y1: y + k, x2: x + k, y2: y, x: x + r, y },
        { op: 'Z' },
      ];
      return { parts: [{ path, ...outline }], text: null };
    }
    case 'thought': {
      // Wolke oben, zwei kleine Blasen nach unten links
      const bh = h * 0.8;
      const cloud = mapPath(UNIT_CLOUD, (u, v) => [x + u * w, y + v * bh]);
      const r1 = m * 0.055;
      const r2 = m * 0.032;
      return {
        parts: [
          { path: cloud, ...outline },
          { path: ellipsePath(x + w * 0.22, y + h - r2 * 2 - r1 * 1.4, r1, r1), ...outline },
          { path: ellipsePath(x + w * 0.11, y + h - r2 - lineWidth / 2, r2, r2), ...outline },
        ],
        text: null,
      };
    }
    case 'image':
      // Bilder zeichnen `drawObject` bzw. das PDF direkt aus den Bilddaten
      return { parts: [], text: null };
  }
}

// ── Bearbeiten ────────────────────────────────────────────────────────────

/** Kopie mit neuer Lage bzw. Größe (gleiche ID und Reihenfolge). */
export function moveObject(obj: PageObject, t: { dx: number; dy: number; scale: number; origin: { x: number; y: number } }): PageObject {
  const { scale: s, dx, dy, origin } = t;
  return {
    ...obj,
    x: origin.x + (obj.x - origin.x) * s + dx,
    y: origin.y + (obj.y - origin.y) * s + dy,
    w: Math.max(1, obj.w * s),
    h: Math.max(1, obj.h * s),
  };
}

/** Kopie mit neuer ID (obenauf) */
export function cloneObjectFresh(obj: PageObject): PageObject {
  const id = newElementId();
  return { ...obj, id, z: id };
}
