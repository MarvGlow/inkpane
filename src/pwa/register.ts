import { registerSW } from 'virtual:pwa-register';
import type { OfflineState } from './status';

export interface OfflineController {
  /** Spielt eine bereitliegende neue Version ein und lädt die App neu. */
  applyUpdate(): void;
}

/**
 * Registriert den Service Worker. Updates werden nie automatisch eingespielt,
 * sondern nur angezeigt – ein Neuladen mitten in der Präsentation wäre fatal.
 */
export function registerOfflineCache(onState: (state: OfflineState) => void): OfflineController {
  if (!('serviceWorker' in navigator)) {
    onState('unsupported');
    return { applyUpdate: () => undefined };
  }
  if (import.meta.env.DEV) {
    onState('dev');
    return { applyUpdate: () => undefined };
  }

  onState(navigator.serviceWorker.controller ? 'ready' : 'installing');

  const updateSW = registerSW({
    immediate: true,
    onOfflineReady: () => onState('ready'),
    onNeedRefresh: () => onState('update'),
    onRegisterError: () => onState('error'),
  });

  return { applyUpdate: () => void updateSW(true) };
}
