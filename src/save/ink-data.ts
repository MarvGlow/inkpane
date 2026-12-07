import { createStroke, newElementId, DEFAULT_SPREAD, isClosedShape, POINT_STRIDE, SHAPE_KINDS, type ShapeInfo, type ShapeKind, type Stroke } from '../ink/stroke';
import { createImageObject, createObject, isImageObject, isPageObject, OBJECT_KINDS, type InkElement, type ObjectKind, type ObjectRotation, type PageObject, type PageObjectKind } from '../ink/objects';
import { base64ToBytes, IMAGE_ID_PATTERN, IMAGE_TYPES, type ImageType } from '../ink/images';

/**
 * Strichdaten, wie Inkpane sie in die gespeicherte Kopie einbettet und lokal zwischenspeichert.
 * Koordinaten wie im Strichmodell: PDF-Punkte relativ zur linken oberen Ecke der angezeigten
 * Seite. So bleiben sie beim Wiederöffnen unverändert bearbeitbar.
 *
 * Version 2 (Etappe 9, siehe decisions/004-objekte.md): Striche können eine Form sein
 * (`shape`). Version 3 (Etappe 11): je Seite zusätzlich eine Liste `objects` (Notizzettel,
 * Sprechblase …), die sich mit den Strichen die Zeichenreihenfolge `z` teilt. Version 4
 * (Etappe 12): Objekte der Art `image` verweisen über `image` auf ein Bild; die Bilddaten stehen
 * einmal je Bild in der Liste `images` (Base64) – im Zwischenspeicher fehlt sie, dort liegen die
 * Bilder als eigene Daten. Version 5 (0.15.1, „Seite drehen“): Objekte und Bilder können gedreht
 * sein (`rotation` 90, 180, 270; `x`, `y`, `w`, `h` = gedrehtes Rechteck). Gelesen werden die
 * Versionen 1 bis 5; geschrieben wird immer Version 5.
 */
export interface InkData {
  format: 'inkpane-ink';
  version: typeof INK_DATA_VERSION;
  /** Seitenzahl des Dokuments beim Speichern (zur Plausibilitätsprüfung) */
  pageCount: number;
  pages: InkDataPage[];
  /** Bilddaten der eingefügten Bilder (ab Version 4; nur in der gespeicherten Kopie) */
  images?: InkDataImage[];
}

export interface InkDataImage {
  id: string;
  type: ImageType;
  /** Bildpunkte */
  width: number;
  height: number;
  /** Base64 */
  data: string;
}

/** Bilddaten nach dem Lesen */
export interface ParsedImage {
  id: string;
  type: ImageType;
  width: number;
  height: number;
  bytes: Uint8Array;
}

export interface InkDataPage {
  /** 0-basiert */
  page: number;
  strokes: InkDataStroke[];
  /** Standardobjekte (ab Version 3; fehlt, wenn die Seite keine hat) */
  objects?: InkDataObject[];
}

export interface InkDataObject {
  kind: PageObjectKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Fehlt bei Bildern */
  color?: string;
  /** Nur bei Bildern: Kennung der Bilddaten */
  image?: string;
  /** Drehung im Uhrzeigersinn (ab Version 5; fehlt = aufrecht) */
  rotation?: ObjectRotation;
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
export const INK_DATA_VERSION = 5;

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
        ? { objects: objects.map((o): InkDataObject => ({ kind: o.kind, x: round(o.x), y: round(o.y), w: round(o.w), h: round(o.h), ...(isImageObject(o) ? { image: o.image } : { color: o.color }), ...(o.rotation ? { rotation: o.rotation } : {}), z: o.z })) }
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

/** Kennungen aller Bilder, die auf den Seiten vorkommen. */
export function usedImageIds(pages: ReadonlyMap<number, readonly InkElement[]>): string[] {
  const out = new Set<string>();
  for (const elements of pages.values()) for (const e of elements) if (isImageObject(e)) out.add(e.image);
  return [...out];
}

export function encodeInk(data: InkData): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(data));
}

/**
 * Liest eingebettete bzw. zwischengespeicherte Strichdaten. Unbekannte oder kaputte Einträge
 * werden übersprungen; `null`, wenn es gar keine Inkpane-Daten sind. Die Striche bekommen neue
 * IDs, ihre Zeichenreihenfolge bleibt erhalten.
 */
export function parseInk(input: string | Uint8Array | InkData): Map<number, InkElement[]> | null {
  return readInk(input)?.pages ?? null;
}

/** Wie `parseInk`, liefert zusätzlich die eingebetteten Bilddaten (Version 4). */
export function readInk(input: string | Uint8Array | InkData): { pages: Map<number, InkElement[]>; images: ParsedImage[] } | null {
  let raw: unknown;
  try {
    raw = typeof input === 'string' ? JSON.parse(input) : ArrayBuffer.isView(input) ? JSON.parse(new TextDecoder().decode(input)) : input;
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.format !== 'inkpane-ink' || ![1, 2, 3, 4, 5].includes(raw.version as number) || !Array.isArray(raw.pages)) return null;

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
  return { pages, images: parseImages(raw.images) };
}

function parseImages(value: unknown): ParsedImage[] {
  if (!Array.isArray(value)) return [];
  const out: ParsedImage[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const { id, type, width, height, data } = entry;
    if (typeof id !== 'string' || !IMAGE_ID_PATTERN.test(id) || !IMAGE_TYPES.includes(type as ImageType)) continue;
    if (!isFiniteNumber(width) || !isFiniteNumber(height) || width < 1 || height < 1 || typeof data !== 'string') continue;
    const bytes = base64ToBytes(data);
    if (bytes && bytes.length > 0) out.push({ id, type: type as ImageType, width, height, bytes });
  }
  return out;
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
  if (!isRecord(value)) return null;
  const { x, y, w, h, color, z } = value;
  if (![x, y, w, h].every(isFiniteNumber)) return null;
  if ((w as number) <= 0 || (h as number) <= 0 || (w as number) > 20000 || (h as number) > 20000) return null;
  const rect = { x: x as number, y: y as number, w: w as number, h: h as number };
  let object: PageObject;
  if (value.kind === 'image') {
    if (typeof value.image !== 'string' || !IMAGE_ID_PATTERN.test(value.image)) return null;
    object = createImageObject(value.image, rect);
  } else {
    if (!OBJECT_KINDS.includes(value.kind as ObjectKind)) return null;
    if (typeof color !== 'string' || !COLOR.test(color)) return null;
    object = createObject(value.kind as ObjectKind, rect, color.toLowerCase());
  }
  const rotation = value.rotation;
  if (rotation === 90 || rotation === 180 || rotation === 270) object.rotation = rotation;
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
