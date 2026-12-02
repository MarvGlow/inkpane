import { createStroke, newElementId, DEFAULT_SPREAD, isClosedShape, POINT_STRIDE, SHAPE_KINDS, type ShapeInfo, type ShapeKind, type Stroke } from '../ink/stroke';
import { createObject, isPageObject, OBJECT_KINDS, type InkElement, type ObjectKind, type PageObject } from '../ink/objects';

/**
 * Strichdaten, wie Inkpane sie in die gespeicherte Kopie einbettet und lokal zwischenspeichert.
 * Koordinaten wie im Strichmodell: PDF-Punkte relativ zur linken oberen Ecke der angezeigten
 * Seite. So bleiben sie beim Wiederöffnen unverändert bearbeitbar.
 *
 * Version 2 (Etappe 9, siehe decisions/004-objekte.md): Striche können eine Form sein
 * (`shape`). Version 3 (Etappe 11): je Seite zusätzlich eine Liste `objects` (Notizzettel,
 * Sprechblase …), die sich mit den Strichen die Zeichenreihenfolge `z` teilt. Gelesen werden die
 * Versionen 1 bis 3; geschrieben wird immer Version 3.
 */
export interface InkData {
  format: 'inkpane-ink';
  version: typeof INK_DATA_VERSION;
  /** Seitenzahl des Dokuments beim Speichern (zur Plausibilitätsprüfung) */
  pageCount: number;
  pages: InkDataPage[];
}

export interface InkDataPage {
  /** 0-basiert */
  page: number;
  strokes: InkDataStroke[];
  /** Standardobjekte (ab Version 3; fehlt, wenn die Seite keine hat) */
  objects?: InkDataObject[];
}

export interface InkDataObject {
  kind: ObjectKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  z: number;
}

export interface InkDataStroke {
  tool: Stroke['tool'];
  color: string;
  width: number;
  spread: number;
  z: number;
  points: number[];
  /** nur bei Formen (ab Version 2) */
  shape?: ShapeInfo;
}

/** Version des Datenformats, die geschrieben wird */
export const INK_DATA_VERSION = 3;

/** Name des eingebetteten Anhangs in der Kopie */
export const INK_ATTACHMENT_NAME = 'inkpane-strokes.json';

const COLOR = /^#[0-9a-f]{6}$/i;

/** Rundet auf zwei Nachkommastellen (≈ 0,007 mm) – reicht völlig und hält die Daten klein. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function serializeInk(pageCount: number, pages: ReadonlyMap<number, readonly InkElement[]>): InkData {
  const out: InkDataPage[] = [];
  for (const [page, elements] of [...pages.entries()].sort((a, b) => a[0] - b[0])) {
    if (elements.length === 0) continue;
    const strokes = elements.filter((e): e is Stroke => !isPageObject(e));
    const objects = elements.filter(isPageObject);
    out.push({
      page,
      ...(objects.length > 0
        ? { objects: objects.map((o) => ({ kind: o.kind, x: round(o.x), y: round(o.y), w: round(o.w), h: round(o.h), color: o.color, z: o.z })) }
        : {}),
      strokes: strokes.map((s) => ({
        tool: s.tool,
        color: s.color,
        width: round(s.width),
        spread: s.spread,
        z: s.z,
        points: s.points.map((v, i) => (i % POINT_STRIDE === 2 ? Math.round(v * 1000) / 1000 : round(v))),
        ...(s.shape ? { shape: { kind: s.shape.kind, fill: s.shape.fill } } : {}),
      })),
    });
  }
  return { format: 'inkpane-ink', version: INK_DATA_VERSION, pageCount, pages: out };
}

export function encodeInk(data: InkData): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(data));
}

/**
 * Liest eingebettete bzw. zwischengespeicherte Strichdaten. Unbekannte oder kaputte Einträge
 * werden übersprungen; `null`, wenn es gar keine Inkpane-Daten sind. Die Striche bekommen neue
 * IDs, ihre Zeichenreihenfolge bleibt erhalten.
 */
export function parseInk(input: string | Uint8Array): Map<number, InkElement[]> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(typeof input === 'string' ? input : new TextDecoder().decode(input));
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.format !== 'inkpane-ink' || (raw.version !== 1 && raw.version !== 2 && raw.version !== 3) || !Array.isArray(raw.pages)) return null;

  const pages = new Map<number, InkElement[]>();
  for (const entry of raw.pages) {
    if (!isRecord(entry) || !Number.isInteger(entry.page) || (entry.page as number) < 0 || !Array.isArray(entry.strokes)) continue;
    const strokes: { stroke: InkElement; z: number }[] = [];
    for (const s of entry.strokes) {
      const stroke = parseStroke(s);
      if (stroke) strokes.push(stroke);
    }
    if (Array.isArray(entry.objects)) {
      for (const o of entry.objects) {
        const object = parseObject(o);
        if (object) strokes.push(object);
      }
    }
    if (strokes.length === 0) continue;
    // Reihenfolge über die alten z-Werte (stabil), dann neue, eindeutige und steigende z – auch
    // über Striche und Objekte hinweg, die in getrennten Listen stehen
    strokes.sort((a, b) => a.z - b.z);
    pages.set(
      entry.page as number,
      strokes.map(({ stroke }) => {
        stroke.z = newElementId();
        return stroke;
      }),
    );
  }
  return pages;
}

function parseStroke(value: unknown): { stroke: Stroke; z: number } | null {
  if (!isRecord(value)) return null;
  const { tool, color, width, spread, z, points } = value;
  if (tool !== 'pen' && tool !== 'highlighter') return null;
  if (typeof color !== 'string' || !COLOR.test(color)) return null;
  if (!isFiniteNumber(width) || width <= 0 || width > 200) return null;
  if (!Array.isArray(points) || points.length < POINT_STRIDE || points.length % POINT_STRIDE !== 0) return null;
  if (!points.every(isFiniteNumber)) return null;
  const stroke = createStroke(tool, color.toLowerCase(), width, isFiniteNumber(spread) ? Math.min(1, Math.max(0, spread)) : DEFAULT_SPREAD);
  stroke.points = points.map((v, i) => (i % POINT_STRIDE === 2 ? Math.min(1, Math.max(0, v)) : v));
  const shape = parseShape(value.shape);
  if (shape) stroke.shape = shape;
  return { stroke, z: isFiniteNumber(z) ? z : 0 };
}

function parseObject(value: unknown): { stroke: PageObject; z: number } | null {
  if (!isRecord(value) || !OBJECT_KINDS.includes(value.kind as ObjectKind)) return null;
  const { x, y, w, h, color, z } = value;
  if (![x, y, w, h].every(isFiniteNumber)) return null;
  if ((w as number) <= 0 || (h as number) <= 0 || (w as number) > 20000 || (h as number) > 20000) return null;
  if (typeof color !== 'string' || !COLOR.test(color)) return null;
  const object = createObject(value.kind as ObjectKind, { x: x as number, y: y as number, w: w as number, h: h as number }, color.toLowerCase());
  return { stroke: object, z: isFiniteNumber(z) ? z : 0 };
}

function parseShape(value: unknown): ShapeInfo | null {
  if (!isRecord(value) || !SHAPE_KINDS.includes(value.kind as ShapeKind)) return null;
  const kind = value.kind as ShapeKind;
  return { kind, fill: value.fill === true && isClosedShape(kind) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
