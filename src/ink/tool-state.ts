import { DEFAULT_TOOL_SETTINGS, parseToolSettings, type ToolSettings } from './tools';

const STORAGE_KEY = 'inkpane.tools';

/** Minimaler Ausschnitt von `Storage`, im Test austauschbar. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Gewähltes Werkzeug mit Farben und Stärken, gemeinsam für alle Tabs. Wird lokal gemerkt,
 * damit Inkpane mit den zuletzt benutzten Werkzeugen startet.
 */
export class ToolState {
  private value: ToolSettings;
  private readonly listeners = new Set<(settings: ToolSettings) => void>();

  constructor(private readonly store: KeyValueStore | null = defaultStore()) {
    let raw: unknown;
    try {
      const text = store?.getItem(STORAGE_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.value = raw ? parseToolSettings(raw) : { ...DEFAULT_TOOL_SETTINGS };
  }

  get settings(): ToolSettings {
    return this.value;
  }

  onChange(listener: (settings: ToolSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  update(patch: Partial<ToolSettings>): void {
    this.value = parseToolSettings({ ...this.value, ...patch });
    try {
      this.store?.setItem(STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      // Speicher voll oder gesperrt: Einstellungen gelten dann nur bis zum Neustart
    }
    for (const listener of this.listeners) listener(this.value);
  }
}
