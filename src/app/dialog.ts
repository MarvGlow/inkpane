import { h } from './dom';

export interface DialogButton<T extends string> {
  value: T;
  label: string;
  kind?: 'accent' | 'danger';
}

/**
 * Modaler Dialog (natives `<dialog>`) mit Knöpfen. Escape bzw. Abbrechen liefert `cancel`.
 */
export function askDialog<T extends string>(options: {
  title: string;
  message: string | Node;
  buttons: DialogButton<T>[];
  cancel: T;
}): Promise<T> {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'dialog' });
    const body = typeof options.message === 'string' ? h('p', {}, options.message) : options.message;
    const row = h('div', { class: 'dialog-buttons' });
    // Direkt auflösen (nicht erst im „close“-Ereignis, das in einem verdeckten Fenster verzögert sein kann)
    let done = false;
    const finish = (value: T): void => {
      if (done) return;
      done = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };
    for (const button of options.buttons) {
      const el = h('button', { type: 'button', class: `btn${button.kind === 'accent' ? ' btn-accent' : button.kind === 'danger' ? ' btn-danger' : ''}` }, button.label);
      el.addEventListener('click', () => finish(button.value));
      row.append(el);
    }
    dialog.append(h('h2', {}, options.title), body, row);
    // Escape
    dialog.addEventListener('close', () => finish(options.cancel));
    document.body.append(dialog);
    dialog.showModal();
    // Fokus auf den Hauptknopf (Enter bestätigt ihn)
    (row.querySelector<HTMLButtonElement>('.btn-accent') ?? row.querySelector('button'))?.focus();
  });
}

export type UnsavedChoice = 'save' | 'discard' | 'cancel';

/** „Änderungen speichern?“ für ein oder mehrere Dokumente. */
export function askUnsaved(names: string[], closing: 'document' | 'app'): Promise<UnsavedChoice> {
  const single = names.length === 1;
  const message = h(
    'div',
    {},
    h(
      'p',
      {},
      single
        ? `„${names[0]}“ enthält Änderungen (Zeichnungen oder Seiten), die noch nicht als Kopie gespeichert sind.`
        : 'Diese Dokumente enthalten Änderungen, die noch nicht als Kopie gespeichert sind:',
    ),
    ...(single ? [] : [h('ul', { class: 'dialog-list' }, ...names.map((n) => h('li', {}, n)))]),
    h('p', { class: 'hint' }, 'Gespeichert wird immer eine Kopie (…_inkpane.pdf), das Original bleibt unverändert. Neue Dokumente werden als neue PDF gespeichert.'),
  );
  return askDialog<UnsavedChoice>({
    title: closing === 'app' ? 'Alle Fenster schließen' : 'Dokument schließen',
    message,
    buttons: [
      { value: 'save', label: single ? 'Speichern' : 'Alle speichern', kind: 'accent' },
      { value: 'discard', label: 'Nicht speichern', kind: 'danger' },
      { value: 'cancel', label: 'Abbrechen' },
    ],
    cancel: 'cancel',
  });
}
