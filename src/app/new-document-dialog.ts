import { h } from './dom';
import { BLANK_BACKGROUNDS, type BlankBackground } from '../pdf/page-source';
import { NEW_DOCUMENT_FORMATS, type NewDocumentChoice, type NewDocumentFormat } from '../pdf/new-document';

const STORAGE_KEY = 'inkpane.newDocument';
const DEFAULT_CHOICE: NewDocumentChoice = { format: 'a4-portrait', background: 'grid' };

/** Zuletzt gewähltes Format und Vorlage (tolerant gelesen). */
export function parseNewDocumentChoice(raw: unknown): NewDocumentChoice {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CHOICE };
  const r = raw as Record<string, unknown>;
  return {
    format: NEW_DOCUMENT_FORMATS.some((f) => f.value === r.format) ? (r.format as NewDocumentFormat) : DEFAULT_CHOICE.format,
    background: BLANK_BACKGROUNDS.some((b) => b.value === r.background) ? (r.background as BlankBackground) : DEFAULT_CHOICE.background,
  };
}

function loadChoice(): NewDocumentChoice {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    return parseNewDocumentChoice(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_CHOICE };
  }
}

function storeChoice(choice: NewDocumentChoice): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // nur Komfort
  }
}

/**
 * Dialog „Neues Dokument“: Format (A4 hoch, A4 quer, 16:9) und Vorlage (wie bei leeren Seiten).
 * Die letzte Wahl wird gemerkt. `null`: abgebrochen.
 */
export function askNewDocument(): Promise<NewDocumentChoice | null> {
  const choice = loadChoice();
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'dialog new-document' });
    let done = false;
    const finish = (value: NewDocumentChoice | null): void => {
      if (done) return;
      done = true;
      if (value) storeChoice(value);
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };

    /** Umschalter: genau ein Segment gedrückt; Doppeltippen erstellt sofort */
    const segments = <T extends string>(options: readonly { value: T; label: string }[], current: () => T, set: (value: T) => void, extra: string, label: string): HTMLDivElement => {
      const group = h('div', { class: `control-group segmented ${extra}`, role: 'group', 'aria-label': label });
      const buttons = options.map(({ value, label: text }) => {
        const button = h('button', { type: 'button', class: 'segment', 'aria-pressed': String(value === current()) }, text);
        button.addEventListener('click', () => {
          set(value);
          for (const [i, b] of buttons.entries()) b.setAttribute('aria-pressed', String(options[i]!.value === value));
        });
        button.addEventListener('dblclick', () => finish({ ...choice }));
        return button;
      });
      group.append(...buttons);
      return group;
    };

    const formats = segments(NEW_DOCUMENT_FORMATS, () => choice.format, (v) => (choice.format = v), 'format-options', 'Format');
    const backgrounds = segments(BLANK_BACKGROUNDS, () => choice.background, (v) => (choice.background = v), 'blank-options', 'Vorlage');
    const create = h('button', { type: 'button', class: 'btn btn-accent' }, 'Erstellen');
    create.addEventListener('click', () => finish({ ...choice }));
    const cancel = h('button', { type: 'button', class: 'btn' }, 'Abbrechen');
    cancel.addEventListener('click', () => finish(null));

    dialog.append(
      h('h2', {}, 'Neues Dokument'),
      h('h3', {}, 'Format'),
      formats,
      h('h3', {}, 'Vorlage'),
      backgrounds,
      h('p', { class: 'hint' }, 'Weitere Seiten über das Seitenmenü. Beim ersten Speichern fragt Inkpane nach Ort und Namen.'),
      h('div', { class: 'dialog-buttons' }, create, cancel),
    );
    dialog.addEventListener('close', () => finish(null)); // Escape
    document.body.append(dialog);
    dialog.showModal();
    create.focus();
  });
}
