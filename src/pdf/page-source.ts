/**
 * Herkunft einer angezeigten Seite: eine Seite des geöffneten PDFs (auch mehrfach, wenn sie
 * dupliziert wurde) oder eine eingefügte leere Seite. Ohne DOM, damit Bedienansicht,
 * Präsentationsfenster und Save-Worker dieselbe Beschreibung nutzen.
 */

export type BlankBackground = 'plain' | 'grid' | 'lined' | 'school12' | 'school34' | 'mm' | 'coord1' | 'coord4';

/** Zusätzliche Drehung einer PDF-Seite im Uhrzeigersinn (Grad), zur Drehung im PDF selbst */
export type PageRotation = 90 | 180 | 270;

export type PageSource =
  | {
      kind: 'pdf';
      /** 0-basiert, Seite im geöffneten PDF */
      index: number;
      /** „Seite drehen“ (Etappe 14); fehlt = wie im PDF */
      rotation?: PageRotation;
    }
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
  { value: 'school12', label: 'Lineatur Kl. 1–2' },
  { value: 'school34', label: 'Lineatur Kl. 3–4' },
  { value: 'mm', label: 'Millimeterpapier' },
  { value: 'coord1', label: 'Koordinaten I' },
  { value: 'coord4', label: 'Koordinaten ±' },
];

/** Gleiche Darstellung ⇒ gleicher Schlüssel (für Render-Caches). */
export function sourceKey(source: PageSource): string {
  return source.kind === 'pdf'
    ? `p${source.index}${source.rotation ? `r${source.rotation}` : ''}`
    : `b${Math.round(source.width * 100)}x${Math.round(source.height * 100)}${source.background}`;
}

/**
 * Dieselbe Seite um 90° gedreht (`direction` 1 = nach rechts, −1 = nach links). Eine PDF-Seite
 * bekommt eine zusätzliche Drehung; eine leere Seite tauscht Breite und Höhe – ihr Muster wird
 * für das neue Format neu berechnet (so gibt es alle Vorlagen auch im Querformat).
 */
export function rotateSource(source: PageSource, direction: 1 | -1): PageSource {
  if (source.kind === 'blank') return { ...source, width: source.height, height: source.width };
  const angle = ((((source.rotation ?? 0) + direction * 90) % 360) + 360) % 360;
  return angle === 0 ? { kind: 'pdf', index: source.index } : { kind: 'pdf', index: source.index, rotation: angle as PageRotation };
}

/** Zusätzliche Drehung einer Seite in Grad (0, 90, 180, 270); leere Seiten haben keine. */
export function sourceRotation(source: PageSource): number {
  return source.kind === 'pdf' ? (source.rotation ?? 0) : 0;
}

/** Drehung für den PDF.js-Viewport: Drehung im PDF plus „Seite drehen“ (`extra`, Grad) */
export function viewRotation(page: { readonly rotate: number }, extra = 0): number {
  return (((page.rotate + extra) % 360) + 360) % 360;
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

/**
 * Gewicht einer Musterlinie: fein (Hilfslinien, Millimeter), normal, kräftig (Grundlinie,
 * Zentimeter) und Achse (Koordinatensystem, dunkler).
 */
export type PatternWeight = 'fine' | 'normal' | 'strong' | 'axis';

/** Breite (PDF-Punkte) und Farbe (0–1) je Gewicht */
export const PATTERN_STYLES: Readonly<Record<PatternWeight, { width: number; color: readonly [number, number, number] }>> = {
  fine: { width: 0.3, color: [0.8, 0.85, 0.91] },
  normal: { width: PATTERN_WIDTH, color: PATTERN_COLOR },
  strong: { width: 0.8, color: [0.6, 0.67, 0.77] },
  axis: { width: 1, color: [0.22, 0.25, 0.3] },
};

/** Gewichte in Zeichenreihenfolge (Achsen obenauf) */
export const PATTERN_WEIGHTS: readonly PatternWeight[] = ['fine', 'normal', 'strong', 'axis'];

export interface PatternLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** fehlt = normal */
  weight?: PatternWeight;
}

/** Lineatur Klasse 1–2: Ober-, Mittel-, Grund- und Unterlinie je 4 mm, 6 mm Abstand zum nächsten System */
const SCHOOL12_BAND = 4 * MM;
const SCHOOL12_GAP = 6 * MM;
/** Lineatur Klasse 3–4: Grundlinien alle 10 mm, feine Mittellinie 4 mm darüber */
const SCHOOL34_STEP = 10 * MM;
const SCHOOL34_BAND = 4 * MM;
/** Koordinatensystem: Skalenstrich alle 1 cm, 2 mm lang; Pfeilspitze 3 mm lang */
const TICK_STEP = 10 * MM;
const TICK_HALF = 1 * MM;
const ARROW_LENGTH = 3 * MM;
const ARROW_HALF_WIDTH = 1.3 * MM;

/**
 * Linien des Hintergrundmusters in PDF-Punkten, Ursprung oben links (wie das Strichmodell).
 * Kariert: Gitter mit 5 mm, mittig, mit Rand. Liniert: waagerechte Linien alle 8 mm.
 * Lineaturen, Millimeterpapier und Koordinatensysteme siehe SPEC 3.12.
 * Die Größe der Seite bestimmt die Anzahl der Linien; bei sehr kleinen Seiten gibt es keine.
 */
export function patternLines(width: number, height: number, background: BlankBackground): PatternLine[] {
  const lines: PatternLine[] = [];
  if (background === 'plain') return lines;
  const margin = Math.min(MARGIN, width / 10, height / 10);
  const left = margin;
  const right = width - margin;
  if (right - left <= 0) return lines;
  const top = Math.min(LINED_TOP, height / 5);

  switch (background) {
    case 'grid': {
      const frame = gridFrame(width, height, margin, GRID_STEP);
      if (frame) gridLines(lines, frame, GRID_STEP, () => 'normal');
      return lines;
    }
    case 'mm': {
      // Ganze Zentimeter, damit kräftige Linien den Rand bilden
      const frame = gridFrame(width, height, margin, 10 * MM);
      if (frame) gridLines(lines, { ...frame, cols: frame.cols * 10, rows: frame.rows * 10 }, MM, (i) => (i % 10 === 0 ? 'strong' : i % 5 === 0 ? 'normal' : 'fine'));
      return lines;
    }
    case 'coord1':
    case 'coord4':
      return coordinateLines(width, height, margin, background === 'coord4');
    case 'school12': {
      const weights: PatternWeight[] = ['fine', 'normal', 'strong', 'fine'];
      for (let y = top; y + 3 * SCHOOL12_BAND <= height - margin + 0.01; y += 3 * SCHOOL12_BAND + SCHOOL12_GAP) {
        weights.forEach((weight, k) => lines.push({ x1: left, y1: y + k * SCHOOL12_BAND, x2: right, y2: y + k * SCHOOL12_BAND, weight }));
      }
      return lines;
    }
    case 'school34':
      for (let y = top + SCHOOL34_BAND; y <= height - margin + 0.01; y += SCHOOL34_STEP) {
        lines.push({ x1: left, y1: y - SCHOOL34_BAND, x2: right, y2: y - SCHOOL34_BAND, weight: 'fine' });
        lines.push({ x1: left, y1: y, x2: right, y2: y, weight: 'normal' });
      }
      return lines;
    case 'lined':
      for (let y = top; y <= height - margin + 0.01; y += LINE_STEP) lines.push({ x1: left, y1: y, x2: right, y2: y });
      return lines;
  }
}

interface GridFrame {
  x0: number;
  y0: number;
  cols: number;
  rows: number;
}

/** Größtes Gitter mit Schrittweite `step` innerhalb des Rands, mittig auf der Seite. */
function gridFrame(width: number, height: number, margin: number, step: number): GridFrame | null {
  const cols = Math.floor((width - 2 * margin) / step);
  const rows = Math.floor((height - 2 * margin) / step);
  if (cols < 1 || rows < 1) return null;
  return { x0: (width - cols * step) / 2, y0: (height - rows * step) / 2, cols, rows };
}

/** Gitterlinien; `weight(i)` bestimmt das Gewicht der i-ten Linie (von links bzw. oben). */
function gridLines(lines: PatternLine[], f: GridFrame, step: number, weight: (index: number) => PatternWeight): void {
  const x1 = f.x0 + f.cols * step;
  const y1 = f.y0 + f.rows * step;
  for (let c = 0; c <= f.cols; c++) lines.push({ x1: f.x0 + c * step, y1: f.y0, x2: f.x0 + c * step, y2: y1, weight: weight(c) });
  for (let r = 0; r <= f.rows; r++) lines.push({ x1: f.x0, y1: f.y0 + r * step, x2: x1, y2: f.y0 + r * step, weight: weight(r) });
}

/**
 * Koordinatensystem auf feinem 5-mm-Gitter: Achsen mit Pfeilspitzen und Skalenstrichen alle 1 cm.
 * I. Quadrant (seit Etappe 13): zwei Systeme übereinander, Achsen enden 1 cm vor dem Rand.
 * Vier Quadranten: Ursprung auf einem Zentimeter-Gitterpunkt nahe der Mitte.
 */
function coordinateLines(width: number, height: number, margin: number, allQuadrants: boolean): PatternLine[] {
  const lines: PatternLine[] = [];
  const frame = gridFrame(width, height, margin, GRID_STEP);
  if (!frame || frame.cols < 4 || frame.rows < 4) return lines;
  gridLines(lines, frame, GRID_STEP, () => 'fine');
  const left = frame.x0;
  const top = frame.y0;
  const right = frame.x0 + frame.cols * GRID_STEP;
  const bottom = frame.y0 + frame.rows * GRID_STEP;
  if (allQuadrants) {
    const ox = left + Math.round(frame.cols / 4) * 2 * GRID_STEP;
    const oy = bottom - Math.round(frame.rows / 4) * 2 * GRID_STEP;
    coordinateAxes(lines, { ox, oy, left, right, top, bottom });
    return lines;
  }
  // I. Quadrant: zwei Systeme übereinander (auf niedrigen Seiten eines). Ursprung zwei Kästchen
  // über bzw. neben der linken unteren Ecke seines Bereichs; die Pfeilspitzen enden zwei
  // Kästchen vor dem Gitterrand bzw. vor dem Bereich des anderen Systems (Platz für „x“, „y“).
  const gapCols = frame.cols >= 3 * COORD1_GAP ? COORD1_GAP : 0;
  const split = frame.rows >= COORD1_MIN_ROWS * 2 ? Math.round(frame.rows / 2) : frame.rows;
  const bands = split < frame.rows ? [[0, split], [split, frame.rows]] : [[0, frame.rows]];
  for (const [first, last] of bands as [number, number][]) {
    const gapRows = last - first >= 3 * COORD1_GAP ? COORD1_GAP : 0;
    const bandTop = top + first * GRID_STEP;
    const oy = top + (last - COORD1_GAP) * GRID_STEP;
    const ox = left + COORD1_GAP * GRID_STEP;
    coordinateAxes(lines, { ox, oy, left: ox, right: right - gapCols * GRID_STEP, top: bandTop + gapRows * GRID_STEP, bottom: oy });
  }
  return lines;
}

/** Abstand (Kästchen) der Achsen-Enden zum Rand bzw. zum anderen System (I. Quadrant) */
const COORD1_GAP = 2;
/** So viele Kästchen hoch muss ein System mindestens sein, damit zwei auf die Seite passen */
const COORD1_MIN_ROWS = 12;

/**
 * Achsen eines Koordinatensystems mit Ursprung (`ox`, `oy`): x-Achse von `left` bis `right`
 * (Pfeilspitze rechts), y-Achse von `bottom` bis `top` (Pfeilspitze oben), Skalenstriche alle 1 cm.
 */
function coordinateAxes(lines: PatternLine[], a: { ox: number; oy: number; left: number; right: number; top: number; bottom: number }): void {
  const { ox, oy, right, top } = a;
  const axisLeft = a.left;
  const axisBottom = a.bottom;
  const axis = (x1: number, y1: number, x2: number, y2: number): void => {
    lines.push({ x1, y1, x2, y2, weight: 'axis' });
  };

  // x-Achse nach rechts, y-Achse nach oben, je mit Pfeilspitze
  axis(axisLeft, oy, right, oy);
  axis(right, oy, right - ARROW_LENGTH, oy - ARROW_HALF_WIDTH);
  axis(right, oy, right - ARROW_LENGTH, oy + ARROW_HALF_WIDTH);
  axis(ox, axisBottom, ox, top);
  axis(ox, top, ox - ARROW_HALF_WIDTH, top + ARROW_LENGTH);
  axis(ox, top, ox + ARROW_HALF_WIDTH, top + ARROW_LENGTH);

  // Skalenstriche alle 1 cm, nicht am Ursprung und nicht unter den Pfeilspitzen
  const clear = ARROW_LENGTH + 0.5 * MM;
  for (let x = ox + TICK_STEP; x <= right - clear; x += TICK_STEP) axis(x, oy - TICK_HALF, x, oy + TICK_HALF);
  for (let x = ox - TICK_STEP; x >= axisLeft - 0.01; x -= TICK_STEP) axis(x, oy - TICK_HALF, x, oy + TICK_HALF);
  for (let y = oy - TICK_STEP; y >= top + clear; y -= TICK_STEP) axis(ox - TICK_HALF, y, ox + TICK_HALF, y);
  for (let y = oy + TICK_STEP; y <= axisBottom + 0.01; y += TICK_STEP) axis(ox - TICK_HALF, y, ox + TICK_HALF, y);
}

/** Prüft eine Seitenbeschreibung aus dem Zwischenspeicher. */
export function parsePageSource(value: unknown, pdfPageCount: number): PageSource | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.kind === 'pdf') {
    const index = v.index;
    if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= pdfPageCount) return null;
    const rotation = v.rotation;
    return rotation === 90 || rotation === 180 || rotation === 270
      ? { kind: 'pdf', index: index as number, rotation }
      : { kind: 'pdf', index: index as number };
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
  return plan.length === pdfPageCount && plan.every((s, i) => s.kind === 'pdf' && s.index === i && !s.rotation);
}
