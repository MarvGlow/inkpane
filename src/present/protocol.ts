import type { Stroke } from '../ink/stroke';
import type { InkElement } from '../ink/objects';
import type { StoredImage } from '../ink/images';
import type { PageSource } from '../pdf/page-source';
import type { BlackKeyAction } from '../app/app-settings';
import type { RulerPose } from '../ink/ruler';

/**
 * Nachrichten zwischen Bedienansicht und Präsentationsfenster. Beide Fenster sprechen über einen
 * `BroadcastChannel`, dessen Name eine Sitzungs-ID enthält (mehrere Inkpane-Fenster stören sich
 * so nicht). Das Präsentationsfenster wird mit `noopener` geöffnet und läuft dadurch in einem
 * eigenen Prozess: Rendert es eine Seite, blockiert das die Stifteingabe der Bedienansicht nicht.
 */

/**
 * Einpassen im Präsentationsfenster: ganze Seite, Breite (Ansicht folgt dem Scrollen) oder
 * Ausschnitt (zeigt den sichtbaren Bereich der Bedienansicht und zoomt mit).
 */
export type FitMode = 'page' | 'width' | 'view';

export const FIT_MODES: readonly FitMode[] = ['page', 'width', 'view'];

/** Seitendarstellung im Präsentationsfenster: normal oder dunkel (Farben umgekehrt) */
export type PresentPageTheme = 'normal' | 'dark';

export interface PresentSettings {
  fit: FitMode;
  /** Farbe der freien Ränder (CSS-Farbe) */
  border: string;
  pageTheme: PresentPageTheme;
}

export const DEFAULT_SETTINGS: PresentSettings = { fit: 'page', border: '#000000', pageTheme: 'normal' };

/** Schwarz- bzw. Weißbild: Das Präsentationsfenster zeigt nur eine schwarze bzw. weiße Fläche */
export type BlankMode = 'none' | 'black' | 'white';

/** Breite des Vorschaubilds der Präsentation (Bildpunkte) */
export const PREVIEW_WIDTH = 320;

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
  /** Sichtbarer Bereich der Bedienansicht in Anteilen der Seite, nur bei `fit: 'view'` */
  region: Region | null;
}

/** Bereich in Anteilen der Seite (darf über die Seite hinausragen) */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Lineal bzw. Geodreieck für das Präsentationsfenster */
export interface PresentRuler {
  docId: string;
  pageId: number;
  pose: RulerPose;
}

export type ToPresentation =
  | { type: 'doc'; id: string; name: string; file: File }
  | { type: 'forget'; id: string }
  | { type: 'show'; view: ShownView | null }
  /** Bilddaten eingefügter Bilder; jedes Bild wird nur einmal je Fenster geschickt (vor `ink`) */
  | { type: 'images'; images: StoredImage[] }
  | { type: 'ink'; docId: string; pageId: number; strokes: InkElement[] }
  | { type: 'live'; docId: string; pageId: number; stroke: Stroke | null }
  /** Laserpointer: neue Punkte in PDF-Punkten der Seite (ältester zuerst) oder `null` (ausblenden) */
  | { type: 'laser'; docId: string; pageId: number; points: { x: number; y: number }[] | null; color: string }
  /** Lineal bzw. Geodreieck auf einer Seite (Lage in PDF-Punkten) oder `null` (nicht zeigen) */
  | { type: 'ruler'; ruler: PresentRuler | null }
  | { type: 'settings'; settings: PresentSettings }
  | { type: 'blank'; mode: BlankMode }
  /** Vorschaubild für die Bedienansicht ein/aus */
  | { type: 'preview'; on: boolean }
  | { type: 'close' };

export type FromPresentation =
  | { type: 'hello' }
  | { type: 'ping' }
  | { type: 'bye' }
  | { type: 'fullscreen'; on: boolean }
  /** Blättertaste im Präsentationsfenster (z. B. Presenter-Fernbedienung, wenn es den Fokus hat) */
  | { type: 'key'; key: string }
  /** Vorschaubild dessen, was gerade zu sehen ist (klein, nur nach Änderungen) */
  | { type: 'preview'; image: Blob; width: number; height: number };

/** Tasten, die das Präsentationsfenster an die Bedienansicht weiterreicht */
export const FORWARDED_KEYS: readonly string[] = [
  'PageDown',
  'PageUp',
  'ArrowRight',
  'ArrowLeft',
  'Home',
  'End',
  // Einfrieren (F), Schwarzbild (B und Punkt senden Presenter-Fernbedienungen für „Bild
  // schwarz“), Weißbild (W)
  'f',
  'F',
  'b',
  'B',
  '.',
  'w',
  'W',
];

/** Was eine Taste mit der Präsentation macht (oder `null`). */
export function presentKeyAction(key: string, blackKey: BlackKeyAction): 'freeze' | 'black' | 'white' | null {
  if (key === 'f' || key === 'F') return 'freeze';
  if (key === 'b' || key === 'B' || key === '.') return blackKey === 'black' ? 'black' : 'freeze';
  if (key === 'w' || key === 'W') return 'white';
  return null;
}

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
 * Lage der Seite im Modus „Ausschnitt“: `region` (Anteile der Seite) wird so groß wie möglich
 * und mittig gezeigt; was daneben von der Seite noch aufs Bild passt, ist ebenfalls zu sehen.
 * Die Seite darf dabei weit über den Bildschirm hinausragen.
 */
export function fitRegion(pageWidth: number, pageHeight: number, region: Region, screenWidth: number, screenHeight: number): Rect {
  const rw = region.width * pageWidth;
  const rh = region.height * pageHeight;
  if (!(rw > 0 && rh > 0 && pageWidth > 0 && pageHeight > 0 && screenWidth > 0 && screenHeight > 0)) {
    return fitPage(pageWidth, pageHeight, screenWidth, screenHeight, 'page');
  }
  const scale = Math.min(screenWidth / rw, screenHeight / rh);
  const centerX = (region.x + region.width / 2) * pageWidth * scale;
  const centerY = (region.y + region.height / 2) * pageHeight * scale;
  return { left: screenWidth / 2 - centerX, top: screenHeight / 2 - centerY, width: pageWidth * scale, height: pageHeight * scale };
}

/**
 * Sichtbarer Bereich `view` in Anteilen der Seite `page` (beides Bildschirmkoordinaten), gerundet,
 * damit kleinste Rundungsunterschiede nichts neu übertragen.
 */
export function visibleRegion(page: Rect, view: Rect): Region | null {
  if (page.width <= 0 || page.height <= 0 || view.width <= 0 || view.height <= 0) return null;
  const round = (v: number): number => Math.round(v * 10000) / 10000;
  return {
    x: round((view.left - page.left) / page.width),
    y: round((view.top - page.top) / page.height),
    width: round(view.width / page.width),
    height: round(view.height / page.height),
  };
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
      fit: FIT_MODES.includes(parsed.fit as FitMode) ? parsed.fit! : 'page',
      border: BORDER_COLORS.some((c) => c.value === parsed.border) ? parsed.border! : DEFAULT_SETTINGS.border,
      pageTheme: parsed.pageTheme === 'dark' ? 'dark' : 'normal',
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
