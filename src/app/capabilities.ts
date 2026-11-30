/** Browser-Funktionen, auf die Inkpane in späteren Etappen angewiesen ist. */
export interface Capability {
  id: string;
  label: string;
  /** Etappe, ab der die Funktion gebraucht wird */
  stage: number;
  available: boolean;
}

/** Prüft die benötigten Browser-APIs. `scope` ist im Test austauschbar. */
export function detectCapabilities(scope: Record<string, unknown> = globalThis as never): Capability[] {
  const has = (name: string): boolean => name in scope && scope[name] !== undefined;
  const pointerEvent = scope.PointerEvent as { prototype?: object } | undefined;
  const nav = (scope.navigator ?? {}) as Record<string, unknown>;
  const doc = (scope.document ?? {}) as { documentElement?: Record<string, unknown> };

  return [
    { id: 'service-worker', label: 'Offline-Betrieb (Service Worker)', stage: 0, available: 'serviceWorker' in nav },
    {
      id: 'coalesced-events',
      label: 'Stift mit hoher Abtastrate (getCoalescedEvents)',
      stage: 2,
      available: !!pointerEvent?.prototype && 'getCoalescedEvents' in pointerEvent.prototype,
    },
    {
      id: 'window-management',
      label: 'Zweiter Bildschirm (Window Management API)',
      stage: 3,
      available: has('getScreenDetails'),
    },
    {
      id: 'fullscreen',
      label: 'Vollbild (Fullscreen API)',
      stage: 3,
      available: !!doc.documentElement && 'requestFullscreen' in doc.documentElement,
    },
    {
      id: 'file-system-access',
      label: 'Kopie neben dem Original speichern (File System Access API)',
      stage: 4,
      available: has('showOpenFilePicker') && has('showSaveFilePicker'),
    },
    {
      id: 'file-handling',
      label: '„Öffnen mit Inkpane“ (File Handling API)',
      stage: 7,
      available: has('launchQueue'),
    },
  ];
}
