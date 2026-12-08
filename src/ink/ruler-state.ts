import type { KeyValueStore } from './tool-state';
import type { RulerKind } from './ruler';
import { clampRadiusMm, DEFAULT_COMPASS_RADIUS_MM } from './compass';

const STORAGE_KEY = 'inkpane.ruler';

export interface RulerSettings {
  /** Lineal bzw. Geodreieck eingeblendet (gilt für alle Tabs, wird nicht gemerkt) */
  visible: boolean;
  kind: RulerKind;
  /** Auch im Präsentationsfenster zeigen (Standard: nein) */
  present: boolean;
  /** Radius des Zirkels in Millimetern (gilt für alle Tabs, wird gemerkt) */
  compassRadiusMm: number;
}

export const DEFAULT_RULER_SETTINGS: RulerSettings = { visible: false, kind: 'ruler', present: false, compassRadiusMm: DEFAULT_COMPASS_RADIUS_MM };

/** Gemerkte Werte prüfen; Unbekanntes fällt auf den Standard zurück. Eingeblendet ist es nach dem Start nie. */
export function parseRulerSettings(raw: unknown): RulerSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof RulerSettings, unknown>>;
  return {
    visible: false,
    kind: value.kind === 'triangle' || value.kind === 'compass' ? value.kind : 'ruler',
    present: value.present === true,
    compassRadiusMm: typeof value.compassRadiusMm === 'number' ? clampRadiusMm(value.compassRadiusMm) : DEFAULT_COMPASS_RADIUS_MM,
  };
}

function defaultStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Lineal, Geodreieck bzw. Zirkel: ein- oder ausgeblendet, welches, Radius des Zirkels und ob im Präsentationsfenster. */
export class RulerState {
  private value: RulerSettings;
  private readonly listeners = new Set<(settings: RulerSettings) => void>();

  constructor(private readonly store: KeyValueStore | null = defaultStore()) {
    let raw: unknown;
    try {
      const text = store?.getItem(STORAGE_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.value = parseRulerSettings(raw);
  }

  get settings(): RulerSettings {
    return this.value;
  }

  onChange(listener: (settings: RulerSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  update(patch: Partial<RulerSettings>): void {
    const next = { ...this.value, ...patch };
    this.value = { ...parseRulerSettings(next), visible: next.visible === true };
    try {
      this.store?.setItem(STORAGE_KEY, JSON.stringify({ kind: this.value.kind, present: this.value.present, compassRadiusMm: this.value.compassRadiusMm }));
    } catch {
      // Speicher voll oder gesperrt: gilt dann nur bis zum Neustart
    }
    for (const listener of this.listeners) listener(this.value);
  }
}
