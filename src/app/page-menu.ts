import { h } from './dom';
import { icon } from './icons';
import { onLongPress } from './long-press';
import { BLANK_BACKGROUNDS, type BlankBackground } from '../pdf/page-source';

/** Seitenoperationen, die das Menü auslöst (jeweils für die Seite, für die es geöffnet wurde). */
export interface PageActions {
  duplicate(index: number): void;
  insertBlank(index: number, background: BlankBackground): void;
  moveBy(index: number, delta: -1 | 1): void;
  remove(index: number): void;
}

export interface PageMenuContext {
  index: number;
  count: number;
}

/**
 * Seitenmenü: Duplizieren, leere Seite einfügen (weiß, kariert, liniert), verschieben, löschen.
 * Ein natives Popover – geöffnet über den Knopf „Seite“ (aktuelle Seite) oder über eine Miniatur.
 */
export class PageMenu {
  readonly button: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly upButton: HTMLButtonElement;
  private readonly downButton: HTMLButtonElement;
  private readonly deleteButton: HTMLButtonElement;
  private context: PageMenuContext = { index: 0, count: 0 };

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
    this.upButton = item('Nach vorne', 'pageUp', run((i) => actions.moveBy(i, -1)));
    this.downButton = item('Nach hinten', 'pageDown', run((i) => actions.moveBy(i, 1)));
    this.deleteButton = item('Seite löschen', 'trash', run((i) => actions.remove(i)), 'danger');

    this.panel = h(
      'div',
      { class: 'popover page-menu', id: 'page-menu', popover: 'auto' },
      this.title,
      duplicate,
      h('div', { class: 'popover-title popover-section' }, 'Leere Seite dahinter einfügen'),
      h('div', { class: 'control-group segmented blank-options', role: 'group', 'aria-label': 'Leere Seite einfügen' }, ...blanks),
      h('div', { class: 'menu-row' }, this.upButton, this.downButton),
      this.deleteButton,
      h('p', { class: 'popover-hint' }, 'Miniaturen lassen sich auch ziehen. Jeder Schritt lässt sich rückgängig machen.'),
    );

    this.button = h(
      'button',
      { type: 'button', class: 'btn btn-tool', title: 'Seite duplizieren, einfügen, verschieben oder löschen', disabled: true },
      icon('pages'),
      h('span', {}, 'Seite'),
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
