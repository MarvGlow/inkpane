/** Design der Bedienansicht: nach Windows-Einstellung oder fest hell bzw. dunkel */
export type Theme = 'system' | 'light' | 'dark';

export const THEMES: readonly { value: Theme; label: string }[] = [
  { value: 'system', label: 'Wie Windows' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

/** Farbe der Titelleiste (Manifest `theme_color`, im App-Fenster neben den Fensterknöpfen) */
const TITLE_BAR = { light: '#ffffff', dark: '#1e293b' } as const;

export function parseTheme(raw: unknown): Theme {
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

/** Tatsächlich gezeigtes Design */
export function resolveTheme(theme: Theme, systemPrefersLight: boolean): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  return systemPrefersLight ? 'light' : 'dark';
}

let mediaListener: (() => void) | null = null;

/**
 * Setzt das Design über `data-theme` am Wurzelelement (die Farben stehen in app.css) und passt
 * die Farbe der Titelleiste an. Bei „Wie Windows“ folgt Inkpane Änderungen der Systemeinstellung.
 */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;

  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: light)') : null;
  const update = (): void => {
    const shown = resolveTheme(theme, media?.matches ?? false);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', TITLE_BAR[shown]);
  };
  if (mediaListener) media?.removeEventListener('change', mediaListener);
  mediaListener = theme === 'system' ? update : null;
  if (mediaListener) media?.addEventListener('change', mediaListener);
  update();
}
