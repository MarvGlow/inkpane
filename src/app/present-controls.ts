import { h } from './dom';
import { icon } from './icons';
import { BORDER_COLORS, type FitMode } from '../present/protocol';
import type { Presenter, PresenterState } from '../present/presenter';

/**
 * Knöpfe „Präsentieren“, „Einfrieren/Freigeben“, Einstellungen und „Beenden“ in der
 * Werkzeugleiste sowie die Anzeige „eingefroren“ (farbiger Rahmen und Hinweis) über der
 * Arbeitsfläche.
 */
export class PresentControls {
  readonly element: HTMLDivElement;
  private readonly startButton: HTMLButtonElement;
  private readonly startLabel: HTMLSpanElement;
  private readonly freezeButton: HTMLButtonElement;
  private readonly stopButton: HTMLButtonElement;
  private readonly fitButtons: Map<FitMode, HTMLButtonElement>;
  private readonly borderButtons: HTMLButtonElement[];
  private readonly fullscreenNote: HTMLParagraphElement;
  private readonly fitHint: HTMLParagraphElement;
  private readonly badge: HTMLDivElement;
  private readonly blankButtons: Map<'black' | 'white', HTMLButtonElement>;
  private readonly pageThemeButtons: Map<'normal' | 'dark', HTMLButtonElement>;
  private readonly blankBadge: HTMLDivElement;
  private readonly blankBadgeText: HTMLSpanElement;

  constructor(
    presenter: Presenter,
    private readonly workspace: HTMLElement,
  ) {
    this.startLabel = h('span', {}, 'Präsentieren');
    this.startButton = h(
      'button',
      { type: 'button', class: 'btn btn-tool', title: 'Präsentationsfenster auf dem externen Bildschirm öffnen' },
      icon('present'),
      this.startLabel,
    );
    this.startButton.title = 'Präsentationsfenster auf dem externen Bildschirm öffnen (F5)';
    this.startButton.addEventListener('click', () => void presenter.start());

    this.freezeButton = h('button', { type: 'button', class: 'btn btn-tool btn-freeze' });
    this.freezeButton.addEventListener('click', () => presenter.toggleFreeze());

    this.stopButton = h(
      'button',
      { type: 'button', class: 'icon-btn', title: 'Präsentation beenden', 'aria-label': 'Präsentation beenden' },
      icon('presentStop'),
    );
    this.stopButton.addEventListener('click', () => presenter.stop());

    // Einstellungen als Popover (Einpassen, Randfarbe)
    this.fitButtons = new Map(
      (
        [
          ['page', 'Ganze Seite'],
          ['width', 'Breite'],
          ['view', 'Ausschnitt'],
        ] as const
      ).map(([fit, label]) => {
        const button = h('button', { type: 'button', class: 'segment' }, label);
        button.addEventListener('click', () => presenter.setSettings({ fit }));
        return [fit, button];
      }),
    );
    this.borderButtons = BORDER_COLORS.map(({ value, label }) => {
      const button = h('button', {
        type: 'button',
        class: 'swatch',
        title: label,
        'aria-label': `Rand ${label}`,
        'data-value': value,
        style: `--swatch: ${value}`,
      });
      button.addEventListener('click', () => presenter.setSettings({ border: value }));
      return button;
    });
    // Schwarz- und Weißbild: bis zum erneuten Tippen nur eine schwarze bzw. weiße Fläche
    this.blankButtons = new Map(
      (
        [
          ['black', 'Schwarzbild'],
          ['white', 'Weißbild'],
        ] as const
      ).map(([mode, label]) => {
        const button = h('button', { type: 'button', class: 'segment' }, label);
        button.addEventListener('click', () => presenter.toggleBlank(mode));
        return [mode, button];
      }),
    );
    this.pageThemeButtons = new Map(
      (
        [
          ['normal', 'Normal'],
          ['dark', 'Dunkel'],
        ] as const
      ).map(([pageTheme, label]) => {
        const button = h('button', { type: 'button', class: 'segment' }, label);
        button.addEventListener('click', () => presenter.setSettings({ pageTheme }));
        return [pageTheme, button];
      }),
    );
    this.fullscreenNote = h('p', { class: 'popover-hint' });
    this.fitHint = h('p', { class: 'popover-hint' });
    const panel = h(
      'div',
      { class: 'popover present-panel', id: 'present-settings', popover: 'auto' },
      h('div', { class: 'popover-title' }, 'Einpassen im Präsentationsfenster (Taste A)'),
      h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Einpassen' }, ...this.fitButtons.values()),
      this.fitHint,
      h('div', { class: 'popover-title popover-section' }, 'Freie Ränder'),
      h('div', { class: 'control-group swatches border-swatches', role: 'group', 'aria-label': 'Randfarbe' }, ...this.borderButtons),
      h('div', { class: 'popover-title popover-section' }, 'Seiten im Präsentationsfenster'),
      h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Seitendarstellung der Präsentation' }, ...this.pageThemeButtons.values()),
      h('div', { class: 'popover-title popover-section' }, 'Bild ausblenden'),
      h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Schwarz- oder Weißbild' }, ...this.blankButtons.values()),
      h('p', { class: 'popover-hint' }, 'Zeigt bis zum erneuten Tippen nur eine schwarze bzw. weiße Fläche.'),
      this.fullscreenNote,
    );
    const settingsButton = h(
      'button',
      {
        type: 'button',
        class: 'icon-btn',
        title: 'Präsentation einstellen',
        'aria-label': 'Präsentation einstellen',
        popovertarget: 'present-settings',
      },
      icon('settings'),
    );

    this.element = h('div', { class: 'present-controls' }, this.startButton, this.freezeButton, settingsButton, this.stopButton, panel);
    // Natives Popover: unter dem Knopf ausrichten
    panel.addEventListener('toggle', (event) => {
      if ((event as ToggleEvent).newState !== 'open') return;
      const rect = settingsButton.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(rect.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8))}px`;
      panel.style.top = `${rect.bottom + 6}px`;
    });

    this.badge = h('div', { class: 'freeze-badge', hidden: true, role: 'status' });
    this.blankBadgeText = h('span', {});
    const unblank = h('button', { type: 'button', class: 'badge-action' }, 'Wieder zeigen');
    unblank.addEventListener('click', () => {
      const mode = presenter.state.blank;
      if (mode !== 'none') presenter.toggleBlank(mode);
    });
    this.blankBadge = h('div', { class: 'freeze-badge blank-badge', hidden: true, role: 'status' }, this.blankBadgeText, unblank);
    workspace.append(h('div', { class: 'present-badges' }, this.blankBadge, this.badge));

    presenter.onChange((state) => this.update(state));
    this.update(presenter.state);
  }

  private update(state: PresenterState): void {
    const presenting = state.status === 'on';
    this.startButton.hidden = presenting;
    this.startButton.disabled = state.status === 'starting';
    this.startLabel.textContent = state.status === 'starting' ? 'Öffne …' : 'Präsentieren';
    this.freezeButton.hidden = !presenting;
    this.stopButton.hidden = state.status === 'off';

    this.freezeButton.replaceChildren(
      icon(state.frozen ? 'release' : 'freeze'),
      h('span', {}, state.frozen ? 'Freigeben' : 'Einfrieren'),
    );
    this.freezeButton.classList.toggle('active', state.frozen);
    this.freezeButton.title = state.frozen
      ? 'Präsentation zeigt wieder die aktuelle Ansicht (F)'
      : 'Präsentation hält die aktuelle Seite fest; hier kann frei weitergearbeitet werden (F)';

    for (const [fit, button] of this.fitButtons) button.setAttribute('aria-pressed', String(state.settings.fit === fit));
    this.fitHint.textContent = {
      page: 'Die ganze Seite, so groß wie möglich.',
      width: 'Volle Breite; die Ansicht folgt dem Scrollen.',
      view: 'Zeigt den sichtbaren Bereich der Bedienansicht und zoomt und scrollt mit (Präsentations-Zoom).',
    }[state.settings.fit];
    for (const button of this.borderButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.value === state.settings.border));
    }
    this.fullscreenNote.textContent = !presenting
      ? 'Das Präsentationsfenster öffnet sich auf dem externen Bildschirm.'
      : state.fullscreen
        ? 'Präsentationsfenster im Vollbild.'
        : 'Noch kein Vollbild: im Präsentationsfenster einmal tippen oder klicken (oder F11).';

    for (const [mode, button] of this.blankButtons) {
      button.setAttribute('aria-pressed', String(state.blank === mode));
      button.disabled = !presenting;
    }
    for (const [pageTheme, button] of this.pageThemeButtons) button.setAttribute('aria-pressed', String(state.settings.pageTheme === pageTheme));
    const blank = presenting && state.blank !== 'none';
    this.workspace.classList.toggle('blanked', blank);
    this.blankBadge.hidden = !blank;
    this.blankBadgeText.textContent = state.blank === 'white' ? 'Weißbild – Präsentation zeigt eine weiße Fläche' : 'Schwarzbild – Präsentation zeigt eine schwarze Fläche';

    this.workspace.classList.toggle('frozen', state.frozen);
    this.badge.hidden = !state.frozen;
    this.badge.textContent = state.frozen ? `Eingefroren – Präsentation zeigt: ${state.frozenLabel ?? ''}` : '';
  }
}
