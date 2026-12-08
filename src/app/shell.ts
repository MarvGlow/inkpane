import { h } from './dom';
import { icon } from './icons';
import { detectCapabilities } from './capabilities';
import { createBrowserNotice } from './browser-check';
import { createPenTest } from '../ink/pen-test';
import { offlineStatusText, type OfflineState } from '../pwa/status';

/** Feste Bereiche der Bedienansicht, die der Workspace befüllt. */
export interface Shell {
  setOfflineState(state: OfflineState): void;
  onUpdateRequested(handler: () => void): void;
  /** Knöpfe „PDF öffnen“ (Werkzeugleiste und leere Ansicht) */
  readonly openButtons: HTMLButtonElement[];
  /** Knöpfe „Neues Dokument“ ohne PDF (Werkzeugleiste und leere Ansicht) */
  readonly newButtons: HTMLButtonElement[];
  /** Knopf „Speichern“ (Kopie mit Zeichnungen) */
  readonly saveButton: HTMLButtonElement;
  /** Knopf „Schließen“ (aktives Dokument) */
  readonly closeButton: HTMLButtonElement;
  /** Knöpfe „Einstellungen“ und „Alle Fenster schließen“ ganz rechts */
  readonly settingsButton: HTMLButtonElement;
  readonly quitButton: HTMLButtonElement;
  /** In der leeren Ansicht: zuletzt geöffnete PDFs */
  readonly recentHost: HTMLElement;
  /** In der leeren Ansicht: Liste nicht gespeicherter Zeichnungen */
  readonly recoveryHost: HTMLElement;
  readonly controlsHost: HTMLElement;
  /** rechts in der Werkzeugleiste: Präsentieren, Einfrieren */
  readonly presentHost: HTMLElement;
  /** Arbeitsfläche (für die Anzeige „eingefroren“) */
  readonly workspace: HTMLElement;
  /** Zeile für die Zeichenleiste */
  readonly inkbarHost: HTMLElement;
  readonly tabbarHost: HTMLElement;
  readonly sidebar: HTMLElement;
  readonly viewerHost: HTMLElement;
  readonly emptyState: HTMLElement;
  readonly dropOverlay: HTMLElement;
}

/** Baut die Bedienansicht auf: Werkzeugleiste, Tab-Leiste, Arbeitsfläche, Statusleiste. */
export function createShell(root: HTMLElement): Shell {
  const statusText = h('span', { class: 'status-text' });
  const statusDot = h('span', { class: 'status-dot', 'aria-hidden': 'true' });
  const updateButton = h('button', { type: 'button', class: 'btn btn-accent', hidden: true }, 'Jetzt aktualisieren');

  const capabilityList = h(
    'ul',
    { class: 'capabilities' },
    ...detectCapabilities().map((c) =>
      h(
        'li',
        { class: c.available ? 'ok' : 'missing' },
        h('span', { class: 'cap-mark', 'aria-hidden': 'true' }, c.available ? '✓' : '✗'),
        h('span', {}, c.label),
        h('span', { class: 'cap-stage' }, `Etappe ${c.stage}`),
      ),
    ),
  );

  // Datei-Knöpfe nur als Symbol (Bedeutung bekannt, Titel als Tooltip): spart Platz, v. a. hochkant
  const toolbarNew = h(
    'button',
    { type: 'button', class: 'icon-btn', title: 'Neues Dokument (leere Seiten mit Vorlage, ohne PDF)', 'aria-label': 'Neues Dokument' },
    icon('newDoc'),
  );
  const toolbarOpen = h('button', { type: 'button', class: 'icon-btn', title: 'PDF öffnen (Strg+O)', 'aria-label': 'PDF öffnen' }, icon('open'));
  const saveButton = h(
    'button',
    { type: 'button', class: 'icon-btn', title: 'Kopie mit Zeichnungen speichern (Strg+S)', 'aria-label': 'Speichern', disabled: true },
    icon('save'),
  );
  const closeButton = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      title: 'Dokument schließen (fragt bei ungespeicherten Änderungen)',
      'aria-label': 'Dokument schließen',
      disabled: true,
    },
    icon('closeDoc'),
  );
  const settingsButton = h(
    'button',
    { type: 'button', class: 'icon-btn', title: 'Einstellungen und Tastenkürzel (F1)', 'aria-label': 'Einstellungen' },
    icon('gear'),
  );
  const quitButton = h(
    'button',
    { type: 'button', class: 'icon-btn', title: 'Alle Fenster schließen: Dokumente, Präsentation und Inkpane (fragt bei ungespeicherten Änderungen)', 'aria-label': 'Alle Fenster schließen' },
    icon('power'),
  );
  const recentHost = h('div', { class: 'recent-host' });
  const recoveryHost = h('div', { class: 'recovery-host' });
  const emptyOpen = h('button', { type: 'button', class: 'btn btn-accent btn-large' }, icon('open'), h('span', {}, 'PDF öffnen'));
  const emptyNew = h('button', { type: 'button', class: 'btn btn-large' }, icon('newDoc'), h('span', {}, 'Neues Dokument'));
  const controlsHost = h('div', { class: 'toolbar-controls' });
  const presentHost = h('div', { class: 'toolbar-present' });
  const tabbarHost = h('div', { class: 'tabbar-host' });
  const inkbarHost = h('div', { class: 'inkbar-host' });
  const sidebar = h('aside', { class: 'sidebar', hidden: true });
  const viewerHost = h('div', { class: 'viewer-host' });
  const dropOverlay = h('div', { class: 'drop-overlay', hidden: true }, h('div', {}, 'PDF hier ablegen'));

  const emptyState = h(
    'section',
    { class: 'empty-state' },
    h('h2', {}, 'Noch kein Dokument geöffnet'),
    h('p', {}, 'PDF über den Knopf öffnen oder einfach in dieses Fenster ziehen – oder ein neues Dokument (Tafelbild) anlegen.'),
    h('div', { class: 'empty-actions' }, emptyOpen, emptyNew),
    recentHost,
    recoveryHost,
    h(
      'details',
      { class: 'system-check' },
      h('summary', {}, 'Systemprüfung'),
      h('p', { class: 'hint' }, 'Diese Browser-Funktionen braucht Inkpane. Ziel ist Microsoft Edge.'),
      capabilityList,
    ),
    createPenTest(),
  );

  const workspace = h('main', { class: 'workspace' }, sidebar, viewerHost, emptyState);

  // Hinweis, wenn Inkpane nicht in Edge (bzw. Chromium) läuft – eigene Zeile unter der Werkzeugleiste
  const browserNotice = createBrowserNotice();
  root.classList.toggle('has-browser-notice', browserNotice !== null);
  root.replaceChildren(
    h(
      'header',
      { class: 'toolbar' },
      h('img', { class: 'logo', src: './icons/icon-192.png', alt: '', title: `Inkpane v${__APP_VERSION__}` }),
      h('h1', {}, 'Inkpane'),
      h('span', { class: 'app-version', title: 'Installierte Version von Inkpane' }, `v${__APP_VERSION__}`),
      h('div', { class: 'control-group file-group', role: 'group', 'aria-label': 'Datei' }, toolbarNew, toolbarOpen, saveButton, closeButton),
      controlsHost,
      h('div', { class: 'toolbar-spacer' }),
      // Rechte Gruppe bricht nur gemeinsam in eine zweite Zeile um (sehr schmale Fenster)
      h('div', { class: 'toolbar-end' }, presentHost, h('span', { class: 'separator', 'aria-hidden': 'true' }), settingsButton, quitButton),
    ),
    ...(browserNotice ? [browserNotice] : []),
    inkbarHost,
    tabbarHost,
    workspace,
    h('footer', { class: 'statusbar' }, statusDot, statusText, updateButton),
    dropOverlay,
  );

  return {
    setOfflineState(state) {
      statusText.textContent = offlineStatusText(state);
      statusDot.dataset.state = state;
      updateButton.hidden = state !== 'update';
    },
    onUpdateRequested(handler) {
      updateButton.addEventListener('click', handler);
    },
    openButtons: [toolbarOpen, emptyOpen],
    newButtons: [toolbarNew, emptyNew],
    saveButton,
    closeButton,
    settingsButton,
    quitButton,
    recentHost,
    recoveryHost,
    controlsHost,
    presentHost,
    workspace,
    inkbarHost,
    tabbarHost,
    sidebar,
    viewerHost,
    emptyState,
    dropOverlay,
  };
}
