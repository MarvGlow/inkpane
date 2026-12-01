import { h } from './dom';
import { LASER_COLORS, type AppSettings, type AppSettingsStore, type BarrelAction } from './app-settings';
import { MAX_HISTORY_LIMIT, MIN_HISTORY_LIMIT } from '../ink/history';
import { THEMES } from './theme';

/** Tastenkürzel für die Übersicht (Einstellungen und F1) */
export const SHORTCUTS: readonly [string, string][] = [
  ['Strg+O', 'PDF öffnen'],
  ['Strg+S', 'Kopie speichern'],
  ['Strg+Z / Strg+Y', 'Rückgängig / Wiederholen'],
  ['S · T · R · L · H', 'Stift · Textmarker · Radierer · Laserpointer · Hand'],
  ['Bild ↑/↓, ← →', 'Blättern (auch Presenter-Fernbedienung)'],
  ['Pos1 / Ende', 'Erste / letzte Seite'],
  ['Strg + / − / 0', 'Zoom vergrößern / verkleinern / Breite'],
  ['Strg+Bild ↑/↓', 'Tab wechseln'],
  ['F5', 'Präsentieren'],
  ['F · B · .', 'Präsentation einfrieren / freigeben'],
  ['A', 'Einpassen der Präsentation wechseln (Seite, Breite, Ausschnitt)'],
  ['F1', 'Diese Übersicht'],
];

const BARREL: { value: BarrelAction; label: string }[] = [
  { value: 'eraser', label: 'Radierer' },
  { value: 'laser', label: 'Laserpointer' },
  { value: 'none', label: 'Ohne' },
];

/** Dialog „Einstellungen“ mit Tastenkürzel-Übersicht. */
export class SettingsDialog {
  private readonly dialog: HTMLDialogElement;
  private readonly history: HTMLSelectElement;
  private readonly finger: HTMLInputElement;
  private readonly barrelButtons: HTMLButtonElement[];
  private readonly laserButtons: HTMLButtonElement[];
  private readonly themeButtons: HTMLButtonElement[];
  private readonly shortcuts: HTMLElement;

  constructor(store: AppSettingsStore) {
    this.history = h('select', { id: 'setting-history' });
    for (let n = MIN_HISTORY_LIMIT; n <= MAX_HISTORY_LIMIT; n += 10) this.history.append(h('option', { value: String(n) }, `${n} Schritte`));
    this.history.addEventListener('change', () => store.update({ historyLimit: Number(this.history.value) }));

    this.finger = h('input', { type: 'checkbox', id: 'setting-finger' });
    this.finger.addEventListener('change', () => store.update({ fingerDraw: this.finger.checked }));

    this.barrelButtons = BARREL.map(({ value, label }) => {
      const button = h('button', { type: 'button', class: 'segment', 'data-value': value }, label);
      button.addEventListener('click', () => store.update({ barrel: value }));
      return button;
    });
    this.laserButtons = LASER_COLORS.map(({ value, label }) => {
      const button = h('button', { type: 'button', class: 'swatch', title: label, 'aria-label': `Laser ${label}`, 'data-value': value });
      button.style.setProperty('--swatch', value);
      button.addEventListener('click', () => store.update({ laserColor: value }));
      return button;
    });

    this.themeButtons = THEMES.map(({ value, label }) => {
      const button = h('button', { type: 'button', class: 'segment', 'data-value': value }, label);
      button.addEventListener('click', () => store.update({ theme: value }));
      return button;
    });

    this.shortcuts = h(
      'table',
      { class: 'shortcut-table' },
      h('tbody', {}, ...SHORTCUTS.map(([keys, action]) => h('tr', {}, h('th', {}, keys), h('td', {}, action)))),
    );

    const close = h('button', { type: 'button', class: 'btn btn-accent' }, 'Fertig');
    close.addEventListener('click', () => this.dialog.close());

    this.dialog = h(
      'dialog',
      { class: 'dialog settings-dialog', 'aria-label': 'Einstellungen' },
      h('h2', {}, 'Einstellungen'),
      h(
        'div',
        { class: 'settings-grid' },
        h('span', {}, 'Design'),
        h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Design' }, ...this.themeButtons),
        h('label', { for: 'setting-history' }, 'Rückgängig je Dokument'),
        this.history,
        h('span', {}, 'Seitentaste des Stifts'),
        h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Seitentaste' }, ...this.barrelButtons),
        h('span', {}, 'Farbe des Laserpointers'),
        h('div', { class: 'control-group swatches', role: 'group', 'aria-label': 'Laserfarbe' }, ...this.laserButtons),
        h('label', { for: 'setting-finger' }, 'Mit Finger zeichnen'),
        h(
          'div',
          { class: 'setting-check' },
          this.finger,
          h('span', { class: 'hint' }, 'Notfall ohne Stift: Ein Finger zeichnet, zwei Finger verschieben und zoomen.'),
        ),
      ),
      h('h3', {}, 'Tastenkürzel'),
      this.shortcuts,
      h('div', { class: 'dialog-buttons' }, close),
    );
    document.body.append(this.dialog);
    store.onChange((settings) => this.render(settings));
    this.render(store.settings);
  }

  open(section: 'settings' | 'shortcuts' = 'settings'): void {
    if (!this.dialog.open) this.dialog.showModal();
    if (section === 'shortcuts') this.shortcuts.scrollIntoView({ block: 'start' });
  }

  private render(settings: AppSettings): void {
    this.history.value = String(Math.round(settings.historyLimit / 10) * 10);
    this.finger.checked = settings.fingerDraw;
    for (const b of this.barrelButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.barrel));
    for (const b of this.laserButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.laserColor));
    for (const b of this.themeButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.theme));
  }
}
