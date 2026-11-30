import { h } from './dom';

let container: HTMLElement | null = null;

/** Kurzer Hinweis unten in der Mitte, verschwindet von selbst. */
export function showToast(message: string, kind: 'info' | 'error' = 'info', durationMs = 5000): void {
  if (!container) {
    container = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(container);
  }
  const toast = h('div', { class: `toast toast-${kind}` }, message);
  container.append(toast);
  const remove = (): void => toast.remove();
  toast.addEventListener('click', remove);
  window.setTimeout(remove, durationMs);
}
