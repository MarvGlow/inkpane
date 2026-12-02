import { createStroke, DEFAULT_SPREAD, isClosedShape, POINT_STRIDE, SHAPE_KINDS, type ShapeInfo, type ShapeKind, type Stroke } from '../ink/stroke';

/**
 * Strichdaten, wie Inkpane sie in die gespeicherte Kopie einbettet und lokal zwischenspeichert.
 * Koordinaten wie im Strichmodell: PDF-Punkte relativ zur linken oberen Ecke der angezeigten
 * Seite. So bleiben sie beim Wiederöffnen unverändert bearbeitbar.
 *
 * Version 2 (Etappe 9, siehe decisions/004-objekte.md): Striche können eine Form sein
 * (`shape`). Version 1 wird weiter gelesen; geschrieben wird immer Version 2.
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
export const INK_DATA_VERSION = 2;

/** Name des eingebetteten Anhangs in der Kopie */
export const INK_ATTACHMENT_NAME = 'inkpane-strokes.json';

const COLOR = /^#[0-9a-f]{6}$/i;

/** Rundet auf zwei Nachkommastellen (≈ 0,007 mm) – reicht völlig und hält die Daten klein. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function serializeInk(pageCount: number, pages: ReadonlyMap<number, readonly Stroke[]>): InkData {
  const out: InkDataPage[] = [];
  for (const [page, strokes] of [...pages.entries()].sort((a, b) => a[0] - b[0])) {
    if (strokes.length === 0) continue;
    out.push({
      page,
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
export function parseInk(input: string | Uint8Array): Map<number, Stroke[]> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(typeof input === 'string' ? input : new TextDecoder().decode(input));
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.format !== 'inkpane-ink' || (raw.version !== 1 && raw.version !== 2) || !Array.isArray(raw.pages)) return null;

  const pages = new Map<number, Stroke[]>();
  for (const entry of raw.pages) {
    if (!isRecord(entry) || !Number.isInteger(entry.page) || (entry.page as number) < 0 || !Array.isArray(entry.strokes)) continue;
    const strokes: { stroke: Stroke; z: number }[] = [];
    for (const s of entry.strokes) {
      const stroke = parseStroke(s);
      if (stroke) strokes.push(stroke);
    }
    if (strokes.length === 0) continue;
    // Reihenfolge über die alten z-Werte, dann neue, eindeutige z (= ID, wie beim Zeichnen)
    strokes.sort((a, b) => a.z - b.z);
    pages.set(
      entry.page as number,
      strokes.map(({ stroke }) => stroke),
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
