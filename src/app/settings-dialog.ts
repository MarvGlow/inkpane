import { h } from './dom';
import { BLACK_KEY_ACTIONS, INKBAR_POSITIONS, LASER_COLORS, PAGE_THEMES, type AppSettings, type AppSettingsStore, type BarrelAction } from './app-settings';
import { MAX_HISTORY_LIMIT, MIN_HISTORY_LIMIT } from '../ink/history';
import { THEMES } from './theme';

/** Tastenkürzel für die Übersicht (Einstellungen und F1) */
export const SHORTCUTS: readonly [string, string][] = [
  ['Strg+O', 'PDF öffnen'],
  ['Strg+S', 'Kopie speichern'],
  ['Strg+Z / Strg+Y', 'Rückgängig / Wiederholen'],
  ['Strg+C / Strg+X', 'Lasso-Auswahl kopieren / ausschneiden (ein einzelnes Bild auch für Word, PowerPoint …)'],
  ['Strg+V', 'Zuletzt Kopiertes einfügen: Inkpane-Auswahl oder Bild aus der Zwischenablage'],
  ['S · T · G · O · E · R · L · H', 'Stift · Textmarker · Form · Objekt · Auswahl (Lasso) · Radierer · Laserpointer · Hand'],
  ['Umschalt (beim Aufziehen)', 'Form einrasten: Kreis, Quadrat, 15°-Schritte (auch Seitentaste)'],
  ['Entf · Esc', 'Auswahl löschen · Auswahl aufheben'],
  ['Bild ↑/↓, ← →', 'Blättern (auch Presenter-Fernbedienung)'],
  ['Strg+G', 'Zu Seite springen (Seitenzahl eintippen, Eingabe)'],
  ['Pos1 / Ende', 'Erste / letzte Seite'],
  ['Strg + / − / 0', 'Zoom vergrößern / verkleinern / Breite'],
  ['Strg+Bild ↑/↓', 'Tab wechseln'],
  ['F5', 'Präsentieren'],
  ['F', 'Präsentation einfrieren / freigeben'],
  ['B · .', 'Schwarzbild ein/aus (Presenter-Fernbedienung; einstellbar: Einfrieren)'],
  ['W', 'Weißbild ein/aus'],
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
  private readonly shapes: HTMLInputElement;
  private readonly barrelButtons: HTMLButtonElement[];
  private readonly laserButtons: HTMLButtonElement[];
  private readonly themeButtons: HTMLButtonElement[];
  private readonly pageThemeButtons: HTMLButtonElement[];
  private readonly inkbarButtons: HTMLButtonElement[];
  private readonly preview: HTMLInputElement;
  private readonly blackKeyButtons: HTMLButtonElement[];
  private readonly shortcuts: HTMLElement;

  constructor(store: AppSettingsStore) {
    this.history = h('select', { id: 'setting-history' });
    for (let n = MIN_HISTORY_LIMIT; n <= MAX_HISTORY_LIMIT; n += 10) this.history.append(h('option', { value: String(n) }, `${n} Schritte`));
    this.history.addEventListener('change', () => store.update({ historyLimit: Number(this.history.value) }));

    this.finger = h('input', { type: 'checkbox', id: 'setting-finger' });
    this.finger.addEventListener('change', () => store.update({ fingerDraw: this.finger.checked }));
    this.shapes = h('input', { type: 'checkbox', id: 'setting-shapes' });
    this.shapes.addEventListener('change', () => store.update({ shapeRecognition: this.shapes.checked }));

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

    const segments = <T extends string>(options: readonly { value: T; label: string }[], apply: (value: T) => void): HTMLButtonElement[] =>
      options.map(({ value, label }) => {
        const button = h('button', { type: 'button', class: 'segment', 'data-value': value }, label);
        button.addEventListener('click', () => apply(value));
        return button;
      });
    this.pageThemeButtons = segments(PAGE_THEMES, (pageTheme) => store.update({ pageTheme }));
    this.inkbarButtons = segments(INKBAR_POSITIONS, (inkbarPosition) => store.update({ inkbarPosition }));
    this.blackKeyButtons = segments(BLACK_KEY_ACTIONS, (blackKey) => store.update({ blackKey }));
    this.preview = h('input', { type: 'checkbox', id: 'setting-preview' });
    this.preview.addEventListener('change', () => store.update({ presentPreview: this.preview.checked }));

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
        h('span', {}, 'Seiten'),
        h(
          'div',
          { class: 'setting-stack' },
          h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Seitendarstellung' }, ...this.pageThemeButtons),
          h('span', { class: 'hint' }, 'Dunkel: Farben der Seiten umgekehrt (nur hier; gespeichert wird immer das normale Aussehen).'),
        ),
        h('span', {}, 'Zeichenleiste'),
        h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Lage der Zeichenleiste' }, ...this.inkbarButtons),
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
        h('label', { for: 'setting-shapes' }, 'Formerkennung'),
        h(
          'div',
          { class: 'setting-check' },
          this.shapes,
          h('span', { class: 'hint' }, 'Stift am Ende eines Strichs kurz stillhalten: Linie, Kreis, Ellipse, Rechteck oder Dreieck werden sauber.'),
        ),
        h('span', {}, 'Tasten B und „.“'),
        h(
          'div',
          { class: 'setting-stack' },
          h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Tasten B und Punkt' }, ...this.blackKeyButtons),
          h('span', { class: 'hint' }, 'Presenter-Fernbedienungen senden diese Tasten für „Bild schwarz“.'),
        ),
        h('label', { for: 'setting-preview' }, 'Vorschau der Präsentation'),
        h(
          'div',
          { class: 'setting-check' },
          this.preview,
          h('span', { class: 'hint' }, 'Kleines Bild in einer Ecke zeigt, was der externe Bildschirm gerade zeigt (verschiebbar).'),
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
    this.shapes.checked = settings.shapeRecognition;
    for (const b of this.barrelButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.barrel));
    for (const b of this.laserButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.laserColor));
    for (const b of this.themeButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.theme));
    for (const b of this.pageThemeButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.pageTheme));
    for (const b of this.inkbarButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.inkbarPosition));
    this.preview.checked = settings.presentPreview;
    for (const b of this.blackKeyButtons) b.setAttribute('aria-pressed', String(b.dataset.value === settings.blackKey));
  }
}
