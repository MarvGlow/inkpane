/** Lage eines Bildschirms in Bildschirmkoordinaten (CSS-Pixel). */
export interface ScreenArea {
  left: number;
  top: number;
  width: number;
  height: number;
  label: string;
}

/**
 * Wählt den Bildschirm für die Präsentation: nicht der, auf dem die Bedienansicht liegt, und
 * bevorzugt ein externer (nicht eingebauter) Bildschirm. `null`, wenn es keinen zweiten gibt.
 */
export function pickPresentationScreen<T extends Pick<ScreenDetailed, 'isInternal'>>(screens: readonly T[], current: T): T | null {
  const others = screens.filter((s) => s !== current);
  return others.find((s) => !s.isInternal) ?? others[0] ?? null;
}

export type ScreenResult =
  | { kind: 'external'; area: ScreenArea }
  | { kind: 'single' }
  /** Window Management API fehlt oder Berechtigung verweigert */
  | { kind: 'unknown'; reason: 'unsupported' | 'denied' };

/**
 * Fragt (beim ersten Mal mit Rückfrage von Edge) die angeschlossenen Bildschirme ab und gibt den
 * externen Bildschirm zurück.
 */
export async function findPresentationScreen(): Promise<ScreenResult> {
  if (!window.getScreenDetails) {
    return window.screen.isExtended === false ? { kind: 'single' } : { kind: 'unknown', reason: 'unsupported' };
  }
  if (window.screen.isExtended === false) return { kind: 'single' };
  let details: ScreenDetails;
  try {
    details = await window.getScreenDetails();
  } catch {
    return { kind: 'unknown', reason: 'denied' };
  }
  const target = pickPresentationScreen(details.screens, details.currentScreen);
  if (!target) return { kind: 'single' };
  return {
    kind: 'external',
    area: {
      left: target.availLeft,
      top: target.availTop,
      width: target.availWidth,
      height: target.availHeight,
      label: target.label,
    },
  };
}

/**
 * Fenstereigenschaften für `window.open`. Auf dem externen Bildschirm füllt das Fenster die
 * ganze Fläche; `fullscreen` öffnet es dort direkt im Vollbild, sofern Edge das erlaubt
 * (Fullscreen-Popups, sonst wird es ignoriert). `noopener`: eigener Prozess, siehe protocol.ts.
 */
export function windowFeatures(screen: ScreenResult): string {
  if (screen.kind === 'external') {
    const { left, top, width, height } = screen.area;
    return `noopener,popup,left=${left},top=${top},width=${width},height=${height},fullscreen`;
  }
  return 'noopener,popup,width=960,height=600';
}
