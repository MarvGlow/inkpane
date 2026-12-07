import { SHAPE_KINDS, type ShapeKind, type StrokeTool } from './stroke';
import { OBJECT_KINDS, type ObjectKind } from './objects';

export type Tool = 'hand' | StrokeTool | 'shape' | 'object' | 'lasso' | 'eraser' | 'laser';

/** Formen in der Reihenfolge der Zeichenleiste */
export const SHAPE_CHOICES: readonly { kind: ShapeKind; label: string }[] = [
  { kind: 'line', label: 'Linie' },
  { kind: 'arrow', label: 'Pfeil' },
  { kind: 'rect', label: 'Rechteck' },
  { kind: 'ellipse', label: 'Ellipse' },
  { kind: 'triangle', label: 'Dreieck' },
];

export interface ColorChoice {
  value: string;
  label: string;
}

export const PEN_COLORS: ColorChoice[] = [
  { value: '#1a1a1a', label: 'Schwarz' },
  { value: '#1d4ed8', label: 'Blau' },
  { value: '#dc2626', label: 'Rot' },
  { value: '#15803d', label: 'Grün' },
];

/** Kräftige Farben; die Ebene wird halbtransparent und multiplizierend dargestellt. */
export const HIGHLIGHTER_COLORS: ColorChoice[] = [
  { value: '#ffd400', label: 'Gelb' },
  { value: '#3ddc56', label: 'Grün' },
  { value: '#ff3fa4', label: 'Pink' },
  { value: '#2fa8ff', label: 'Blau' },
  { value: '#ff8a00', label: 'Orange' },
];

/** Deckkraft der Textmarker-Ebene (Spezifikation: ca. 30–40 %) */
export const HIGHLIGHTER_OPACITY = 0.4;

/**
 * Wählbare Grundbreiten in PDF-Punkten (1 pt = 1/72 Zoll ≈ 0,35 mm auf der Seite; bei 100 %
 * Zoom ≈ 1,33 Bildschirmpixel). Drei davon liegen als Schnellwahl in der Zeichenleiste.
 */
export const PEN_SIZE_CHOICES = [0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12] as const;
export const HIGHLIGHTER_SIZE_CHOICES = [4, 6, 8, 10, 12, 14, 16, 20, 24, 30] as const;
/** Anzahl der Schnellwahl-Stärken je Werkzeug (Spezifikation: 3, mit einem Tipp erreichbar) */
export const QUICK_SIZE_COUNT = 3;

export type EraserMode = 'stroke' | 'partial';

export type PressureLevel = 'strong' | 'medium' | 'light' | 'none';

/** Druckempfindlichkeit des Stifts: Spannweite der Breite um die Grundbreite */
export const PRESSURE_LEVELS: { level: PressureLevel; label: string; spread: number; hint: string }[] = [
  { level: 'strong', label: 'Stark', spread: 0.8, hint: '20–180 %' },
  { level: 'medium', label: 'Mittel', spread: 0.6, hint: '40–160 %' },
  { level: 'light', label: 'Leicht', spread: 0.35, hint: '65–135 %' },
  { level: 'none', label: 'Keine', spread: 0, hint: 'immer gleich breit' },
];

export type EraserSize = 'small' | 'medium' | 'large';

/**
 * Radierergrößen (Etappe 14): Radius in CSS-Pixeln, unabhängig vom Zoom gleich groß unter dem
 * Stift. „Mittel“ ist die bisherige Größe.
 */
export const ERASER_SIZES: readonly { size: EraserSize; label: string; radius: number }[] = [
  { size: 'small', label: 'Klein', radius: 5 },
  { size: 'medium', label: 'Mittel', radius: 10 },
  { size: 'large', label: 'Groß', radius: 24 },
];

/** Radius des Radierers in CSS-Pixeln für die gewählte Größe */
export function eraserRadius(size: EraserSize): number {
  return ERASER_SIZES.find((s) => s.size === size)?.radius ?? 10;
}

/** Punkte, die näher als dieser Abstand (CSS-Pixel) am vorigen liegen, werden verworfen */
export const MIN_POINT_DISTANCE_PX = 0.4;

export interface ToolSettings {
  tool: Tool;
  penColor: string;
  /** Schnellwahl-Stärken des Stifts (PDF-Punkte) und welche davon gewählt ist */
  penSizes: number[];
  penSize: number;
  highlighterColor: string;
  highlighterSizes: number[];
  highlighterSize: number;
  /** Ganze Striche entfernen oder nur den berührten Teil */
  eraserMode: EraserMode;
  /** Größe des Radierers (gilt auch für Radierer-Ende und Seitentaste) */
  eraserSize: EraserSize;
  /** Druckempfindlichkeit des Stifts */
  pressure: PressureLevel;
  /** frei gewählte Stiftfarbe (fünfter Farbknopf) */
  customColor: string;
  /** Stift-Speicherplätze in der Zeichenleiste (immer `PRESET_COUNT` Stück) */
  presets: PenPreset[];
  /** Werkzeug „Form“: welche Form aufgezogen wird und ob geschlossene Formen gefüllt sind */
  shapeKind: ShapeKind;
  shapeFill: boolean;
  /** Werkzeug „Objekt“: welches Standardobjekt eingefügt wird */
  objectKind: ObjectKind;
}

/** Ein Stift-Speicherplatz: Werkzeug, Farbe, Stärke (PDF-Punkte) und Druckstufe */
export interface PenPreset {
  tool: StrokeTool;
  color: string;
  size: number;
  pressure: PressureLevel;
}

export const PRESET_COUNT = 3;

export const DEFAULT_PRESETS: readonly PenPreset[] = [
  { tool: 'pen', color: '#1a1a1a', size: 1, pressure: 'medium' },
  { tool: 'pen', color: '#dc2626', size: 2, pressure: 'medium' },
  { tool: 'highlighter', color: '#ffd400', size: 14, pressure: 'medium' },
];

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  tool: 'pen',
  penColor: PEN_COLORS[0]!.value,
  penSizes: [1, 2, 4],
  penSize: 1,
  highlighterColor: HIGHLIGHTER_COLORS[0]!.value,
  highlighterSizes: [8, 14, 20],
  highlighterSize: 1,
  eraserMode: 'stroke',
  eraserSize: 'medium',
  pressure: 'medium',
  customColor: '#7c3aed',
  presets: DEFAULT_PRESETS.map((p) => ({ ...p })),
  shapeKind: 'line',
  shapeFill: false,
  objectKind: 'note',
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Liest gespeicherte Einstellungen tolerant ein; Unbekanntes fällt auf den Standard zurück. */
export function parseToolSettings(raw: unknown): ToolSettings {
  const d = DEFAULT_TOOL_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };
  const r = raw as Record<string, unknown>;
  const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v : fallback);
  const size = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < QUICK_SIZE_COUNT ? v : fallback;
  const sizes = (v: unknown, choices: readonly number[], fallback: number[]): number[] =>
    Array.isArray(v) && v.length === QUICK_SIZE_COUNT && v.every((n) => choices.includes(n as number))
      ? [...(v as number[])]
      : [...fallback];
  const tools: Tool[] = ['hand', 'pen', 'highlighter', 'shape', 'object', 'lasso', 'eraser', 'laser'];
  return {
    tool: tools.includes(r.tool as Tool) ? (r.tool as Tool) : d.tool,
    penColor: color(r.penColor, d.penColor),
    penSizes: sizes(r.penSizes, PEN_SIZE_CHOICES, d.penSizes),
    penSize: size(r.penSize, d.penSize),
    highlighterColor: color(r.highlighterColor, d.highlighterColor),
    highlighterSizes: sizes(r.highlighterSizes, HIGHLIGHTER_SIZE_CHOICES, d.highlighterSizes),
    highlighterSize: size(r.highlighterSize, d.highlighterSize),
    eraserMode: r.eraserMode === 'partial' ? 'partial' : 'stroke',
    eraserSize: ERASER_SIZES.some((s) => s.size === r.eraserSize) ? (r.eraserSize as EraserSize) : d.eraserSize,
    pressure: PRESSURE_LEVELS.some((l) => l.level === r.pressure) ? (r.pressure as PressureLevel) : d.pressure,
    customColor: color(r.customColor, d.customColor),
    shapeKind: SHAPE_KINDS.includes(r.shapeKind as ShapeKind) ? (r.shapeKind as ShapeKind) : d.shapeKind,
    shapeFill: r.shapeFill === true,
    objectKind: OBJECT_KINDS.includes(r.objectKind as ObjectKind) ? (r.objectKind as ObjectKind) : d.objectKind,
    presets: Array.from({ length: PRESET_COUNT }, (_, i) => parsePreset(Array.isArray(r.presets) ? r.presets[i] : undefined) ?? { ...DEFAULT_PRESETS[i]! }),
  };
}

function parsePreset(raw: unknown): PenPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.tool !== 'pen' && r.tool !== 'highlighter') return null;
  const choices: readonly number[] = r.tool === 'pen' ? PEN_SIZE_CHOICES : HIGHLIGHTER_SIZE_CHOICES;
  if (typeof r.color !== 'string' || !HEX.test(r.color) || !choices.includes(r.size as number)) return null;
  const pressure = PRESSURE_LEVELS.some((l) => l.level === r.pressure) ? (r.pressure as PressureLevel) : 'medium';
  return { tool: r.tool, color: r.color.toLowerCase(), size: r.size as number, pressure };
}

/** Aktuelle Einstellung als Speicherplatz; `null`, wenn weder Stift noch Textmarker gewählt ist. */
export function presetFromSettings(settings: ToolSettings): PenPreset | null {
  if (settings.tool !== 'pen' && settings.tool !== 'highlighter') return null;
  const { color, width } = strokeStyle(settings, settings.tool);
  return { tool: settings.tool, color: color.toLowerCase(), size: width, pressure: settings.pressure };
}

/**
 * Änderung, die einen Speicherplatz wählt. Liegt seine Stärke nicht unter den drei
 * Schnellwahl-Stärken, ersetzt sie die gerade gewählte Schnellwahl-Stärke.
 */
export function applyPreset(settings: ToolSettings, preset: PenPreset): Partial<ToolSettings> {
  if (preset.tool === 'pen') {
    const sizes = [...settings.penSizes];
    let index = sizes.indexOf(preset.size);
    if (index < 0) {
      index = settings.penSize;
      sizes[index] = preset.size;
    }
    const custom = PEN_COLORS.some((c) => c.value === preset.color) ? {} : { customColor: preset.color };
    return { tool: 'pen', penColor: preset.color, penSizes: sizes, penSize: index, pressure: preset.pressure, ...custom };
  }
  const sizes = [...settings.highlighterSizes];
  let index = sizes.indexOf(preset.size);
  if (index < 0) {
    index = settings.highlighterSize;
    sizes[index] = preset.size;
  }
  return { tool: 'highlighter', highlighterColor: preset.color, highlighterSizes: sizes, highlighterSize: index };
}

/** Entspricht die aktuelle Einstellung dem Speicherplatz? (für die Anzeige „gewählt“) */
export function presetActive(settings: ToolSettings, preset: PenPreset): boolean {
  const current = presetFromSettings(settings);
  if (!current || current.tool !== preset.tool || current.color !== preset.color.toLowerCase() || current.size !== preset.size) return false;
  return preset.tool === 'highlighter' || current.pressure === preset.pressure;
}

/** Farbe und Grundbreite (PDF-Punkte) für ein Strichwerkzeug. */
export function strokeStyle(settings: ToolSettings, tool: StrokeTool): { color: string; width: number; spread: number } {
  return tool === 'pen'
    ? {
        color: settings.penColor,
        width: settings.penSizes[settings.penSize] ?? 2,
        spread: PRESSURE_LEVELS.find((l) => l.level === settings.pressure)?.spread ?? 0.6,
      }
    : { color: settings.highlighterColor, width: settings.highlighterSizes[settings.highlighterSize] ?? 14, spread: 0 };
}

/** Anzeige einer Stärke, z. B. „2,5 pt“. */
export function formatSize(size: number): string {
  return `${size.toLocaleString('de-DE')} pt`;
}
