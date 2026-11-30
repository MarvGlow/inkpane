/** Zustand des Offline-Caches, wie er in der Statusleiste angezeigt wird. */
export type OfflineState =
  | 'unsupported' // Browser ohne Service Worker
  | 'dev' // Entwicklungsserver: kein Service Worker aktiv
  | 'installing' // Service Worker lädt die App in den Cache
  | 'ready' // App ist vollständig offline verfügbar
  | 'update' // Neue Version liegt bereit
  | 'error';

export function offlineStatusText(state: OfflineState): string {
  switch (state) {
    case 'unsupported':
      return 'Offline-Betrieb nicht verfügbar';
    case 'dev':
      return 'Entwicklungsmodus – kein Offline-Cache';
    case 'installing':
      return 'Wird für die Offline-Nutzung vorbereitet …';
    case 'ready':
      return 'Offline bereit';
    case 'update':
      return 'Neue Version verfügbar';
    case 'error':
      return 'Offline-Cache konnte nicht eingerichtet werden';
  }
}
