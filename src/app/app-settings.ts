import { DEFAULT_HISTORY_LIMIT, History } from '../ink/history';
import { parseTheme, type Theme } from './theme';

/** Belegung der Seitentaste des Stifts (solange gedrückt, vor dem Aufsetzen) */
export type BarrelAction = 'eraser' | 'laser' | 'none';

export interface LaserColor {
  value: string;
  label: string;
}

export const LASER_COLORS: readonly LaserColor[] = [
  { value: '#ff2a2a', label: 'Rot' },
  { value: '#22e05a', label: 'Grün' },
  { value: '#ff2bd6', label: 'Magenta' },
];

/** Lage der Zeichenleiste */
export type InkbarPosition = 'top' | 'bottom' | 'left' | 'right';

export const INKBAR_POSITIONS: readonly { value: InkbarPosition; label: string }[] = [
  { value: 'top', label: 'Oben' },
  { value: 'bottom', label: 'Unten' },
  { value: 'left', label: 'Links' },
  { value: 'right', label: 'Rechts' },
];

/** Was die Tasten B und „.“ tun (Presenter-Fernbedienungen senden sie für „Bild schwarz“) */
export type BlackKeyAction = 'black' | 'freeze';

export const BLACK_KEY_ACTIONS: readonly { value: BlackKeyAction; label: string }[] = [
  { value: 'black', label: 'Schwarzbild' },
  { value: 'freeze', label: 'Einfrieren' },
];

/** Darstellung der Seiten in der Bedienansicht: normal, dunkel (invertiert) oder wie das Design */
export type PageTheme = 'light' | 'dark' | 'theme';

export const PAGE_THEMES: readonly { value: PageTheme; label: string }[] = [
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
  { value: 'theme', label: 'Wie Design' },
];

/** Allgemeine Einstellungen (Dialog „Einstellungen“), lokal gemerkt. */
export interface AppSettings {
  /** Schritte für Rückgängig je Dokument (10–50) */
  historyLimit: number;
  /** Notfall ohne Stift: ein Finger zeichnet, zwei Finger scrollen und zoomen */
  fingerDraw: boolean;
  barrel: BarrelAction;
  laserColor: string;
  /** Design der Bedienansicht */
  theme: Theme;
  /** Kleines Vorschaubild der Präsentation in der Bedienansicht */
  presentPreview: boolean;
  inkbarPosition: InkbarPosition;
  pageTheme: PageTheme;
  /** Tasten B und „.“: Schwarzbild (Standard) oder Einfrieren */
  blackKey: BlackKeyAction;
  /** Formerkennung: Stift am Ende eines Strichs kurz stillhalten macht daraus eine Form */
  shapeRecognition: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  historyLimit: DEFAULT_HISTORY_LIMIT,
  fingerDraw: false,
  barrel: 'eraser',
  laserColor: LASER_COLORS[0]!.value,
  theme: 'system',
  presentPreview: false,
  inkbarPosition: 'top',
  pageTheme: 'light',
  blackKey: 'black',
  shapeRecognition: true,
};

/** Liest gespeicherte Einstellungen tolerant ein; Unbekanntes fällt auf den Standard zurück. */
export function parseAppSettings(raw: unknown): AppSettings {
  const d = DEFAULT_APP_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };
  const r = raw as Record<string, unknown>;
  return {
    historyLimit: typeof r.historyLimit === 'number' ? History.clampLimit(r.historyLimit) : d.historyLimit,
    fingerDraw: r.fingerDraw === true,
    barrel: r.barrel === 'laser' || r.barrel === 'none' ? r.barrel : 'eraser',
    laserColor: LASER_COLORS.some((c) => c.value === r.laserColor) ? (r.laserColor as string) : d.laserColor,
    theme: parseTheme(r.theme),
    presentPreview: r.presentPreview === true,
    inkbarPosition: INKBAR_POSITIONS.some((p) => p.value === r.inkbarPosition) ? (r.inkbarPosition as InkbarPosition) : d.inkbarPosition,
    pageTheme: PAGE_THEMES.some((p) => p.value === r.pageTheme) ? (r.pageTheme as PageTheme) : d.pageTheme,
    blackKey: r.blackKey === 'freeze' ? 'freeze' : 'black',
    shapeRecognition: r.shapeRecognition !== false,
  };
}

const STORAGE_KEY = 'inkpane.settings';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Einstellungen mit Änderungsmeldung; gemeinsam für alle Tabs. */
export class AppSettingsStore {
  private value: AppSettings;
  private readonly listeners = new Set<(settings: AppSettings) => void>();

  constructor(private readonly store: Store | null = defaultStore()) {
    let raw: unknown;
    try {
      const text = store?.getItem(STORAGE_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.value = parseAppSettings(raw);
  }

  get settings(): AppSettings {
    return this.value;
  }

  onChange(listener: (settings: AppSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  update(patch: Partial<AppSettings>): void {
    this.value = parseAppSettings({ ...this.value, ...patch });
    try {
      this.store?.setItem(STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      // nur Komfort
    }
    for (const listener of this.listeners) listener(this.value);
  }
}
