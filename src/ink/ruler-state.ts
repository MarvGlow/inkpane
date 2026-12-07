import type { KeyValueStore } from './tool-state';
import type { RulerKind } from './ruler';

const STORAGE_KEY = 'inkpane.ruler';

export interface RulerSettings {
  /** Lineal bzw. Geodreieck eingeblendet (gilt für alle Tabs, wird nicht gemerkt) */
  visible: boolean;
  kind: RulerKind;
  /** Auch im Präsentationsfenster zeigen (Standard: nein) */
  present: boolean;
}

export const DEFAULT_RULER_SETTINGS: RulerSettings = { visible: false, kind: 'ruler', present: false };

/** Gemerkte Werte prüfen; Unbekanntes fällt auf den Standard zurück. Eingeblendet ist es nach dem Start nie. */
export function parseRulerSettings(raw: unknown): RulerSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof RulerSettings, unknown>>;
  return {
    visible: false,
    kind: value.kind === 'triangle' ? 'triangle' : 'ruler',
    present: value.present === true,
  };
}

function defaultStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Lineal bzw. Geodreieck: ein- oder ausgeblendet, welches, und ob im Präsentationsfenster. */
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
      this.store?.setItem(STORAGE_KEY, JSON.stringify({ kind: this.value.kind, present: this.value.present }));
    } catch {
      // Speicher voll oder gesperrt: gilt dann nur bis zum Neustart
    }
    for (const listener of this.listeners) listener(this.value);
  }
}
