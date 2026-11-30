import { h } from './dom';
import { detectCapabilities } from './capabilities';
import { offlineStatusText, type OfflineState } from '../pwa/status';

export interface Shell {
  setOfflineState(state: OfflineState): void;
  onUpdateRequested(handler: () => void): void;
}

/** Baut die Bedienansicht auf. Ab Etappe 1 kommen Tabs, Seitenansicht und Miniaturen dazu. */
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

  root.replaceChildren(
    h(
      'header',
      { class: 'toolbar' },
      h('img', { class: 'logo', src: './icons/icon-192.png', alt: '' }),
      h('h1', {}, 'Inkpane'),
      h('div', { class: 'toolbar-spacer' }),
    ),
    h(
      'main',
      { class: 'workspace' },
      h(
        'section',
        { class: 'empty-state' },
        h('h2', {}, 'Noch kein Dokument geöffnet'),
        h('p', {}, 'PDFs öffnen, anzeigen und präsentieren folgt in den nächsten Etappen.'),
        h(
          'details',
          { class: 'system-check' },
          h('summary', {}, 'Systemprüfung'),
          h('p', { class: 'hint' }, 'Diese Browser-Funktionen braucht Inkpane. Ziel ist Microsoft Edge.'),
          capabilityList,
        ),
      ),
    ),
    h('footer', { class: 'statusbar' }, statusDot, statusText, updateButton),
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
  };
}
