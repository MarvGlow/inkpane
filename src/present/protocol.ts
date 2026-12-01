import type { Stroke } from '../ink/stroke';
import type { PageSource } from '../pdf/page-source';

/**
 * Nachrichten zwischen Bedienansicht und Präsentationsfenster. Beide Fenster sprechen über einen
 * `BroadcastChannel`, dessen Name eine Sitzungs-ID enthält (mehrere Inkpane-Fenster stören sich
 * so nicht). Das Präsentationsfenster wird mit `noopener` geöffnet und läuft dadurch in einem
 * eigenen Prozess: Rendert es eine Seite, blockiert das die Stifteingabe der Bedienansicht nicht.
 */

/** Einpassen im Präsentationsfenster: ganze Seite oder Breite (Ansicht folgt dem Scrollen). */
export type FitMode = 'page' | 'width';

export interface PresentSettings {
  fit: FitMode;
  /** Farbe der freien Ränder (CSS-Farbe) */
  border: string;
}

export const DEFAULT_SETTINGS: PresentSettings = { fit: 'page', border: '#000000' };

export const BORDER_COLORS: readonly { value: string; label: string }[] = [
  { value: '#000000', label: 'Schwarz' },
  { value: '#1e293b', label: 'Dunkelgrau' },
  { value: '#ffffff', label: 'Weiß' },
];

/** Was das Präsentationsfenster zeigen soll. */
export interface ShownView {
  docId: string;
  /** Position der Seite in der Bedienansicht, 0-basiert (für Anzeigen wie „Seite 3“) */
  page: number;
  /** Dauerhafte Kennung der Seite (bleibt beim Verschieben gleich) */
  pageId: number;
  /** Was zu zeigen ist: PDF-Seite (auch dupliziert) oder leere Seite */
  source: PageSource;
  /** Nachbarseiten (nächste, vorige) zum Vorausrendern */
  neighbours: PageSource[];
  /** Scrollstand innerhalb der Seite (0 = Seitenanfang oben, 1 = Seitenende unten), nur bei `fit: 'width'` */
  focus: number;
}

export type ToPresentation =
  | { type: 'doc'; id: string; name: string; file: File }
  | { type: 'forget'; id: string }
  | { type: 'show'; view: ShownView | null }
  | { type: 'ink'; docId: string; pageId: number; strokes: Stroke[] }
  | { type: 'live'; docId: string; pageId: number; stroke: Stroke | null }
  | { type: 'settings'; settings: PresentSettings }
  | { type: 'close' };

export type FromPresentation =
  | { type: 'hello' }
  | { type: 'ping' }
  | { type: 'bye' }
  | { type: 'fullscreen'; on: boolean }
  /** Blättertaste im Präsentationsfenster (z. B. Presenter-Fernbedienung, wenn es den Fokus hat) */
  | { type: 'key'; key: string };

/** Tasten, die das Präsentationsfenster an die Bedienansicht weiterreicht */
export const FORWARDED_KEYS: readonly string[] = ['PageDown', 'PageUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'];

export function channelName(session: string): string {
  return `inkpane-present-${session}`;
}

/** Sitzungs-ID steht im Hash (nicht in der Query: sonst findet der Offline-Cache die Seite nicht). */
export function presentationUrl(session: string, base = document.baseURI): string {
  return new URL(`present.html#${encodeURIComponent(session)}`, base).href;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Lage der Seite (CSS-Pixel) im Präsentationsfenster. `page`: so groß wie möglich unter Erhalt
 * des Seitenverhältnisses, mittig. `width`: volle Breite; ist die Seite höher als der Bildschirm,
 * wird sie gemäß `focus` verschoben, sonst senkrecht mittig.
 */
export function fitPage(
  pageWidth: number,
  pageHeight: number,
  screenWidth: number,
  screenHeight: number,
  fit: FitMode,
  focus = 0,
): Rect {
  if (pageWidth <= 0 || pageHeight <= 0 || screenWidth <= 0 || screenHeight <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const scale = fit === 'width' ? screenWidth / pageWidth : Math.min(screenWidth / pageWidth, screenHeight / pageHeight);
  const width = pageWidth * scale;
  const height = pageHeight * scale;
  const left = (screenWidth - width) / 2;
  const top = height > screenHeight ? -clamp01(focus) * (height - screenHeight) : (screenHeight - height) / 2;
  return { left, top, width, height };
}

/**
 * Scrollstand innerhalb einer Seite der Bedienansicht: 0, wenn der Seitenanfang am oberen Rand
 * steht, 1, wenn das Seitenende am unteren Rand steht (dazwischen linear). Passt die Seite ganz
 * ins Bild, ist der Wert 0.
 */
export function scrollFocus(pageTop: number, pageHeight: number, viewTop: number, viewHeight: number): number {
  const range = pageHeight - viewHeight;
  if (range <= 0) return 0;
  return clamp01((viewTop - pageTop) / range);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

const SETTINGS_KEY = 'inkpane.present';

export function loadSettings(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): PresentSettings {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PresentSettings>;
    return {
      fit: parsed.fit === 'width' ? 'width' : 'page',
      border: BORDER_COLORS.some((c) => c.value === parsed.border) ? parsed.border! : DEFAULT_SETTINGS.border,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: PresentSettings, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Speichern ist nur Komfort
  }
}
