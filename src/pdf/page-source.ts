/**
 * Herkunft einer angezeigten Seite: eine Seite des geöffneten PDFs (auch mehrfach, wenn sie
 * dupliziert wurde) oder eine eingefügte leere Seite. Ohne DOM, damit Bedienansicht,
 * Präsentationsfenster und Save-Worker dieselbe Beschreibung nutzen.
 */

export type BlankBackground = 'plain' | 'grid' | 'lined';

export type PageSource =
  | { kind: 'pdf'; /** 0-basiert, Seite im geöffneten PDF */ index: number }
  | {
      kind: 'blank';
      /** Größe in PDF-Punkten (wie angezeigt) */
      width: number;
      height: number;
      background: BlankBackground;
    };

export const BLANK_BACKGROUNDS: readonly { value: BlankBackground; label: string }[] = [
  { value: 'plain', label: 'Weiß' },
  { value: 'grid', label: 'Kariert' },
  { value: 'lined', label: 'Liniert' },
];

/** Gleiche Darstellung ⇒ gleicher Schlüssel (für Render-Caches). */
export function sourceKey(source: PageSource): string {
  return source.kind === 'pdf'
    ? `p${source.index}`
    : `b${Math.round(source.width * 100)}x${Math.round(source.height * 100)}${source.background}`;
}

/** 1 mm in PDF-Punkten */
export const MM = 72 / 25.4;
/** Kästchen 5 mm, Linienabstand 8 mm (übliche Schulhefte) */
const GRID_STEP = 5 * MM;
const LINE_STEP = 8 * MM;
/** Rand ohne Muster */
const MARGIN = 10 * MM;
/** Abstand oben bis zur ersten Linie (liniert) */
const LINED_TOP = 20 * MM;

/** Linienfarbe der Muster (hell, kopierfreundlich) */
export const PATTERN_COLOR: readonly [number, number, number] = [0.72, 0.78, 0.86];
/** Linienbreite der Muster in PDF-Punkten */
export const PATTERN_WIDTH = 0.5;

export interface PatternLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Linien des Hintergrundmusters in PDF-Punkten, Ursprung oben links (wie das Strichmodell).
 * Kariert: Gitter mit 5 mm, mittig, mit Rand. Liniert: waagerechte Linien alle 8 mm.
 * Die Größe der Seite bestimmt die Anzahl der Linien; bei sehr kleinen Seiten gibt es keine.
 */
export function patternLines(width: number, height: number, background: BlankBackground): PatternLine[] {
  const lines: PatternLine[] = [];
  if (background === 'plain') return lines;
  const margin = Math.min(MARGIN, width / 10, height / 10);
  const left = margin;
  const right = width - margin;
  if (right - left <= 0) return lines;

  if (background === 'grid') {
    const cols = Math.floor((right - left) / GRID_STEP);
    const rows = Math.floor((height - 2 * margin) / GRID_STEP);
    if (cols < 1 || rows < 1) return lines;
    const x0 = (width - cols * GRID_STEP) / 2;
    const y0 = (height - rows * GRID_STEP) / 2;
    const x1 = x0 + cols * GRID_STEP;
    const y1 = y0 + rows * GRID_STEP;
    for (let c = 0; c <= cols; c++) lines.push({ x1: x0 + c * GRID_STEP, y1: y0, x2: x0 + c * GRID_STEP, y2: y1 });
    for (let r = 0; r <= rows; r++) lines.push({ x1: x0, y1: y0 + r * GRID_STEP, x2: x1, y2: y0 + r * GRID_STEP });
    return lines;
  }

  const top = Math.min(LINED_TOP, height / 5);
  for (let y = top; y <= height - margin + 0.01; y += LINE_STEP) lines.push({ x1: left, y1: y, x2: right, y2: y });
  return lines;
}

/** Prüft eine Seitenbeschreibung aus dem Zwischenspeicher. */
export function parsePageSource(value: unknown, pdfPageCount: number): PageSource | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.kind === 'pdf') {
    const index = v.index;
    return Number.isInteger(index) && (index as number) >= 0 && (index as number) < pdfPageCount
      ? { kind: 'pdf', index: index as number }
      : null;
  }
  if (v.kind === 'blank') {
    const { width, height, background } = v;
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 10 && n <= 14400;
    if (!ok(width) || !ok(height)) return null;
    const bg = BLANK_BACKGROUNDS.some((b) => b.value === background) ? (background as BlankBackground) : 'plain';
    return { kind: 'blank', width, height, background: bg };
  }
  return null;
}

/** Ursprüngliche Seitenfolge des PDFs: jede Seite einmal, in Reihenfolge? */
export function isIdentityPlan(plan: readonly PageSource[], pdfPageCount: number): boolean {
  return plan.length === pdfPageCount && plan.every((s, i) => s.kind === 'pdf' && s.index === i);
}
