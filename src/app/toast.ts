import { h } from './dom';

let container: HTMLElement | null = null;

export interface ToastAction {
  label: string;
  run: () => void;
}

/** Kurzer Hinweis unten in der Mitte, verschwindet von selbst. Optional mit einem Knopf. */
export function showToast(message: string, kind: 'info' | 'error' = 'info', durationMs = 5000, action?: ToastAction): void {
  if (!container) {
    container = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(container);
  }
  const toast = h('div', { class: `toast toast-${kind}` }, h('span', {}, message));
  const remove = (): void => toast.remove();
  if (action) {
    const button = h('button', { type: 'button', class: 'toast-action' }, action.label);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      remove();
      action.run();
    });
    toast.append(button);
  }
  container.append(toast);
  toast.addEventListener('click', remove);
  window.setTimeout(remove, action ? Math.max(durationMs, 10_000) : durationMs);
}
