import { h } from './dom';
import { icon } from './icons';
import { onLongPress } from './long-press';
import { BLANK_BACKGROUNDS, type BlankBackground } from '../pdf/page-source';

/** Seitenoperationen, die das Menü auslöst (jeweils für die Seite, für die es geöffnet wurde). */
export interface PageActions {
  duplicate(index: number): void;
  insertBlank(index: number, background: BlankBackground): void;
  moveBy(index: number, delta: -1 | 1): void;
  /** Um 90° drehen: 1 = nach rechts, −1 = nach links */
  rotate(index: number, direction: 1 | -1): void;
  remove(index: number): void;
  /** Seiten `from`…`to` (0-basiert, eingeschlossen) in die Zwischenablage des Dokuments */
  copy(from: number, to: number): void;
  /** Kopierte Seiten vor bzw. hinter Seite `index` einfügen */
  paste(index: number, where: 'before' | 'after'): void;
}

export interface PageMenuContext {
  index: number;
  count: number;
  /** Anzahl kopierter Seiten in der Zwischenablage dieses Dokuments (0 = keine) */
  clip: number;
}

/**
 * Seitenmenü: Duplizieren, leere Seite einfügen (weiß, kariert, liniert), drehen, verschieben, löschen.
 * Ein natives Popover – geöffnet über den Knopf „Seite“ (aktuelle Seite) oder über eine Miniatur.
 */
export class PageMenu {
  readonly button: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly upButton: HTMLButtonElement;
  private readonly downButton: HTMLButtonElement;
  private readonly deleteButton: HTMLButtonElement;
  private readonly rangeFrom: HTMLInputElement;
  private readonly rangeTo: HTMLInputElement;
  private readonly pasteSection: HTMLDivElement;
  private readonly pasteTitle: HTMLDivElement;
  private context: PageMenuContext = { index: 0, count: 0, clip: 0 };

  constructor(
    actions: PageActions,
    /** Aktuelle Seite (für den Knopf in der Werkzeugleiste) */
    private readonly currentContext: () => PageMenuContext | null,
  ) {
    const run = (action: (index: number) => void) => () => {
      const index = this.context.index;
      this.panel.hidePopover();
      action(index);
    };
    const item = (label: string, iconName: Parameters<typeof icon>[0], handler: () => void, extra = ''): HTMLButtonElement => {
      const button = h('button', { type: 'button', class: `menu-item ${extra}`.trim() }, icon(iconName), h('span', {}, label));
      button.addEventListener('click', handler);
      return button;
    };

    this.title = h('div', { class: 'popover-title' });
    const duplicate = item('Seite duplizieren', 'duplicate', run((i) => actions.duplicate(i)));
    const blanks = BLANK_BACKGROUNDS.map(({ value, label }) => {
      const button = h('button', { type: 'button', class: 'segment' }, label);
      button.addEventListener('click', run((i) => actions.insertBlank(i, value)));
      return button;
    });
    const rotateLeft = item('Nach links drehen', 'rotateLeft', run((i) => actions.rotate(i, -1)));
    const rotateRight = item('Nach rechts drehen', 'rotateRight', run((i) => actions.rotate(i, 1)));
    rotateLeft.title = rotateRight.title = 'Seite samt Zeichnungen um 90° drehen (leere Seiten wechseln ins Hoch- bzw. Querformat)';
    this.upButton = item('Nach vorne', 'pageUp', run((i) => actions.moveBy(i, -1)));
    this.downButton = item('Nach hinten', 'pageDown', run((i) => actions.moveBy(i, 1)));
    this.deleteButton = item('Seite löschen', 'trash', run((i) => actions.remove(i)), 'danger');

    // Kopieren und Einfügen (nur innerhalb dieses Dokuments): z. B. Seite 3 hinter Seite 100
    const copyOne = item('Seite kopieren', 'copy', run((i) => actions.copy(i, i)));
    const pageField = (label: string): HTMLInputElement =>
      h('input', { type: 'text', inputmode: 'numeric', class: 'page-input range-input', 'aria-label': label, autocomplete: 'off' });
    this.rangeFrom = pageField('Erste Seite');
    this.rangeTo = pageField('Letzte Seite');
    for (const field of [this.rangeFrom, this.rangeTo]) field.addEventListener('focus', () => field.select());
    const copyRange = h('button', { type: 'button', class: 'btn' }, 'Kopieren');
    const doCopyRange = (): void => {
      const from = Number.parseInt(this.rangeFrom.value, 10);
      const to = Number.parseInt(this.rangeTo.value, 10);
      if (!Number.isFinite(from) || !Number.isFinite(to)) return;
      const clamp = (n: number): number => Math.max(0, Math.min(this.context.count - 1, n - 1));
      this.panel.hidePopover();
      actions.copy(clamp(Math.min(from, to)), clamp(Math.max(from, to)));
    };
    copyRange.addEventListener('click', doCopyRange);
    for (const field of [this.rangeFrom, this.rangeTo]) {
      field.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') doCopyRange();
      });
    }
    this.pasteTitle = h('div', { class: 'popover-title popover-section' });
    const pasteBefore = item('Davor', 'paste', run((i) => actions.paste(i, 'before')));
    const pasteAfter = item('Dahinter', 'paste', run((i) => actions.paste(i, 'after')));
    pasteBefore.title = 'Kopierte Seite(n) vor dieser Seite einfügen';
    pasteAfter.title = 'Kopierte Seite(n) hinter dieser Seite einfügen';
    this.pasteSection = h('div', { class: 'paste-section' }, this.pasteTitle, h('div', { class: 'menu-row' }, pasteBefore, pasteAfter));

    this.panel = h(
      'div',
      { class: 'popover page-menu', id: 'page-menu', popover: 'auto' },
      this.title,
      duplicate,
      copyOne,
      h(
        'div',
        { class: 'range-row', role: 'group', 'aria-label': 'Mehrere Seiten kopieren' },
        h('span', {}, 'Seiten'),
        this.rangeFrom,
        h('span', {}, 'bis'),
        this.rangeTo,
        copyRange,
      ),
      this.pasteSection,
      h('div', { class: 'popover-title popover-section' }, 'Leere Seite dahinter einfügen'),
      h('div', { class: 'control-group segmented blank-options', role: 'group', 'aria-label': 'Leere Seite einfügen' }, ...blanks),
      h('div', { class: 'menu-row' }, rotateLeft, rotateRight),
      h('div', { class: 'menu-row' }, this.upButton, this.downButton),
      this.deleteButton,
      h('p', { class: 'popover-hint' }, 'Miniaturen lassen sich auch ziehen. Kopierte Seiten gelten nur in diesem Dokument. Jeder Schritt lässt sich rückgängig machen.'),
    );

    this.button = h(
      'button',
      {
        type: 'button',
        class: 'icon-btn',
        title: 'Seitenmenü: duplizieren, kopieren, einfügen, drehen, verschieben, löschen',
        'aria-label': 'Seitenmenü',
        disabled: true,
      },
      icon('pages'),
    );
    const openForCurrent = (): void => {
      const context = this.currentContext();
      if (context && !this.button.disabled) this.open(context, this.button.getBoundingClientRect(), 'below');
    };
    this.button.addEventListener('click', openForCurrent);
    // Auch langes Drücken (Stift, Finger) und Rechtsklick öffnen das Menü
    onLongPress(this.button, openForCurrent);
    document.body.append(this.panel);
  }

  setEnabled(enabled: boolean): void {
    this.button.disabled = !enabled;
    if (!enabled) this.close();
  }

  close(): void {
    if (this.panel.matches(':popover-open')) this.panel.hidePopover();
  }

  /** Öffnet das Menü für eine Seite; `side`: unter dem Knopf bzw. neben der Miniatur. */
  open(context: PageMenuContext, anchor: DOMRect, side: 'below' | 'beside' = 'beside'): void {
    this.context = context;
    this.title.textContent = `Seite ${context.index + 1} von ${context.count}`;
    this.upButton.disabled = context.index <= 0;
    this.downButton.disabled = context.index >= context.count - 1;
    this.deleteButton.disabled = context.count <= 1;
    this.deleteButton.title = context.count <= 1 ? 'Die letzte Seite kann nicht gelöscht werden' : '';
    this.rangeFrom.value = String(context.index + 1);
    this.rangeTo.value = String(context.index + 1);
    this.pasteSection.hidden = context.clip === 0;
    this.pasteTitle.textContent = context.clip === 1 ? 'Kopierte Seite einfügen' : `${context.clip} kopierte Seiten einfügen`;
    if (!this.panel.matches(':popover-open')) this.panel.showPopover();
    const width = this.panel.offsetWidth;
    const height = this.panel.offsetHeight;
    let left: number;
    let top: number;
    if (side === 'below') {
      left = anchor.left;
      top = anchor.bottom + 6;
    } else {
      left = anchor.right + 8;
      top = anchor.top;
    }
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
    this.panel.style.left = `${left}px`;
    this.panel.style.top = `${top}px`;
  }
}
