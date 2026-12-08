import { h } from './dom';
import { icon, type IconName } from './icons';
import type { ViewState } from '../pdf/viewer';
import { formatZoom } from '../pdf/zoom';

export interface ViewControlHandlers {
  toggleSidebar(): void;
  previousPage(): void;
  nextPage(): void;
  goToPage(index: number): void;
  zoomOut(): void;
  zoomIn(): void;
  zoomReset(): void;
  fitWidth(): void;
  fitPage(): void;
}

function iconButton(name: IconName, label: string, onClick: () => void): HTMLButtonElement {
  const button = h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label }, icon(name));
  button.addEventListener('click', onClick);
  return button;
}

/** Seiten- und Zoomsteuerung in der Werkzeugleiste. */
export class ViewControls {
  readonly element: HTMLDivElement;
  private readonly sidebarButton: HTMLButtonElement;
  private readonly pageInput: HTMLInputElement;
  private readonly pageCount: HTMLSpanElement;
  private readonly prevButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly zoomLabel: HTMLButtonElement;
  private readonly fitWidthButton: HTMLButtonElement;
  private readonly fitPageButton: HTMLButtonElement;
  private readonly pageGroup: HTMLDivElement;
  /** Schmale Fenster (z. B. Surface hochkant): Zoom als ein Knopf „122 %“ mit Popover */
  private readonly zoomCompact: HTMLButtonElement;
  private readonly zoomPanelLabel: HTMLButtonElement;
  private readonly panelFitWidth: HTMLButtonElement;
  private readonly panelFitPage: HTMLButtonElement;
  private currentPage = 0;

  constructor(handlers: ViewControlHandlers) {
    this.sidebarButton = iconButton('sidebar', 'Seitenübersicht ein/aus', handlers.toggleSidebar);
    this.prevButton = iconButton('prev', 'Vorherige Seite', handlers.previousPage);
    this.nextButton = iconButton('next', 'Nächste Seite', handlers.nextPage);

    this.pageInput = h('input', {
      type: 'text',
      inputmode: 'numeric',
      class: 'page-input page-jump',
      'aria-label': 'Seitenzahl – antippen, Zahl eintippen und Eingabe drücken (Strg+G)',
      title: 'Zu Seite springen: antippen, Zahl eintippen, Eingabe (Strg+G)',
      autocomplete: 'off',
      enterkeyhint: 'go',
    });
    const commit = (): void => {
      const value = Number.parseInt(this.pageInput.value, 10);
      if (Number.isFinite(value)) handlers.goToPage(value - 1);
      this.pageInput.value = String(this.currentPage + 1);
    };
    this.pageInput.addEventListener('change', commit);
    this.pageInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        commit();
        this.pageInput.blur();
      } else if (event.key === 'Escape') {
        this.pageInput.value = String(this.currentPage + 1);
        this.pageInput.blur();
      }
    });
    this.pageInput.addEventListener('focus', () => this.pageInput.select());
    this.pageCount = h('span', { class: 'page-count' });

    this.zoomLabel = h('button', { type: 'button', class: 'zoom-label', title: 'Auf 100 % setzen' });
    this.zoomLabel.addEventListener('click', handlers.zoomReset);
    this.fitWidthButton = iconButton('fitWidth', 'Breite einpassen', handlers.fitWidth);
    this.fitPageButton = iconButton('fitPage', 'Ganze Seite', handlers.fitPage);

    this.pageGroup = h(
      'div',
      { class: 'control-group' },
      this.sidebarButton,
      this.prevButton,
      // Ganzes Feld antippbar: „12 / 320“ – die Zahl lässt sich direkt überschreiben
      h('label', { class: 'page-field' }, this.pageInput, this.pageCount),
      this.nextButton,
    );

    // Zoom-Popover für schmale Fenster (dieselben Befehle wie die Leiste)
    this.zoomPanelLabel = h('button', { type: 'button', class: 'zoom-label', title: 'Auf 100 % setzen' });
    this.zoomPanelLabel.addEventListener('click', handlers.zoomReset);
    this.panelFitWidth = h('button', { type: 'button', class: 'segment' }, 'Breite');
    this.panelFitWidth.addEventListener('click', handlers.fitWidth);
    this.panelFitPage = h('button', { type: 'button', class: 'segment' }, 'Ganze Seite');
    this.panelFitPage.addEventListener('click', handlers.fitPage);
    const zoomPanel = h(
      'div',
      { class: 'popover zoom-panel', id: 'zoom-panel', popover: 'auto' },
      h(
        'div',
        { class: 'control-group zoom-panel-row' },
        iconButton('minus', 'Verkleinern', handlers.zoomOut),
        this.zoomPanelLabel,
        iconButton('plus', 'Vergrößern', handlers.zoomIn),
      ),
      h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Einpassen' }, this.panelFitWidth, this.panelFitPage),
    );
    this.zoomCompact = h('button', { type: 'button', class: 'zoom-label zoom-compact', title: 'Zoom', popovertarget: 'zoom-panel' });
    zoomPanel.addEventListener('toggle', (event) => {
      if ((event as ToggleEvent).newState !== 'open') return;
      const rect = this.zoomCompact.getBoundingClientRect();
      zoomPanel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - zoomPanel.offsetWidth - 8))}px`;
      zoomPanel.style.top = `${rect.bottom + 6}px`;
    });

    this.element = h(
      'div',
      { class: 'view-controls' },
      // Trenner zur Datei-Gruppe davor und zwischen Seiten und Zoom
      h('span', { class: 'separator', 'aria-hidden': 'true' }),
      this.pageGroup,
      h('span', { class: 'separator', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'control-group zoom-inline' },
        iconButton('minus', 'Verkleinern', handlers.zoomOut),
        this.zoomLabel,
        iconButton('plus', 'Vergrößern', handlers.zoomIn),
        this.fitWidthButton,
        this.fitPageButton,
      ),
      this.zoomCompact,
      zoomPanel,
    );
  }

  /** Knopf hinter „nächste Seite“ einreihen (Seitenmenü). */
  addToPageGroup(element: HTMLElement): void {
    this.pageGroup.append(element);
  }

  /** Seitenfeld zum Eintippen fokussieren (Strg+G). */
  focusPageInput(): void {
    if (this.element.hidden) return;
    this.pageInput.focus();
    this.pageInput.select();
  }

  update(state: ViewState | null, sidebarOpen: boolean): void {
    this.element.hidden = state === null;
    if (!state) return;
    this.currentPage = state.page;
    if (document.activeElement !== this.pageInput) this.pageInput.value = String(state.page + 1);
    this.pageCount.textContent = `/ ${state.pageCount}`;
    this.prevButton.disabled = state.page <= 0;
    this.nextButton.disabled = state.page >= state.pageCount - 1;
    this.zoomLabel.textContent = formatZoom(state.zoom);
    this.zoomPanelLabel.textContent = formatZoom(state.zoom);
    this.zoomCompact.textContent = formatZoom(state.zoom);
    this.panelFitWidth.setAttribute('aria-pressed', String(state.mode === 'fit-width'));
    this.panelFitPage.setAttribute('aria-pressed', String(state.mode === 'fit-page'));
    this.fitWidthButton.setAttribute('aria-pressed', String(state.mode === 'fit-width'));
    this.fitPageButton.setAttribute('aria-pressed', String(state.mode === 'fit-page'));
    this.sidebarButton.setAttribute('aria-pressed', String(sidebarOpen));
  }
}
