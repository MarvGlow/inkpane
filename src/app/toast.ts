import { h } from './dom';

let container: HTMLElement | null = null;

export interface ToastAction {
  label: string;
  run: () => void;
}

/**
 * Kurzer Hinweis unten in der Mitte, verschwindet von selbst. Optional mit Knöpfen (z. B.
 * „Rückgängig“ oder „Kopie öffnen“ / „Original zeigen“); ein Knopf schließt den Hinweis.
 */
export function showToast(message: string, kind: 'info' | 'error' = 'info', durationMs = 5000, action?: ToastAction | ToastAction[]): void {
  if (!container) {
    container = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(container);
  }
  const actions = action ? (Array.isArray(action) ? action : [action]) : [];
  const toast = h('div', { class: `toast toast-${kind}` }, h('span', {}, message));
  const remove = (): void => toast.remove();
  for (const a of actions) {
    const button = h('button', { type: 'button', class: 'toast-action' }, a.label);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      remove();
      a.run();
    });
    toast.append(button);
  }
  container.append(toast);
  toast.addEventListener('click', remove);
  window.setTimeout(remove, actions.length > 0 ? Math.max(durationMs, 10_000) : durationMs);
}
