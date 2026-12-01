import '../styles/present.css';
import { channelName, FORWARDED_KEYS, type FromPresentation, type ToPresentation } from './protocol';
import { PresentationView } from './presentation-view';

/**
 * Einstieg des Präsentationsfensters (present.html). Es zeigt nur die Seite – keine
 * Bedienelemente, keinen Mauszeiger. Gesteuert wird es über einen BroadcastChannel von der
 * Bedienansicht, die es geöffnet hat (Sitzungs-ID im Hash der Adresse).
 */
const stage = document.getElementById('stage')!;
const hint = document.getElementById('hint')!;
const session = decodeURIComponent(window.location.hash.slice(1));

if (!session) {
  hint.textContent = 'Dieses Fenster öffnet Inkpane über den Knopf „Präsentieren“.';
  hint.hidden = false;
} else {
  const channel = new BroadcastChannel(channelName(session));
  const post = (message: FromPresentation): void => channel.postMessage(message);
  const view = new PresentationView(stage, (image, width, height) => post({ type: 'preview', image, width, height }));

  channel.onmessage = (event: MessageEvent<ToPresentation>) => {
    if (event.data.type === 'close') {
      channel.close();
      window.close();
      return;
    }
    view.handle(event.data);
  };

  post({ type: 'hello' });
  window.setInterval(() => post({ type: 'ping' }), 2000);
  window.addEventListener('pagehide', () => post({ type: 'bye' }));

  // ── Vollbild ──────────────────────────────────────────────────────────────
  // Ohne Nutzeraktion in diesem Fenster erlaubt Edge Vollbild nur mit der Einstellung
  // „Automatischer Vollbildmodus“. Sonst genügt ein Tippen/Klicken oder eine Taste hier.
  const isFullscreen = (): boolean => document.fullscreenElement !== null;
  const enterFullscreen = (): void => {
    if (isFullscreen()) return;
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
  };
  let hintTimer = 0;
  const showHint = (ms: number): void => {
    if (isFullscreen()) return;
    hint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => (hint.hidden = true), ms);
  };
  document.addEventListener('fullscreenchange', () => {
    const on = isFullscreen();
    if (on) hint.hidden = true;
    post({ type: 'fullscreen', on });
  });
  window.addEventListener('pointerdown', enterFullscreen);
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') showHint(3000);
  });
  window.addEventListener('keydown', (event) => {
    if (FORWARDED_KEYS.includes(event.key)) {
      event.preventDefault();
      post({ type: 'key', key: event.key });
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') enterFullscreen();
  });
  // Kein Kontextmenü (Seitentaste, langes Drücken) im Präsentationsfenster
  window.addEventListener('contextmenu', (event) => event.preventDefault());
  enterFullscreen();
  showHint(8000);
}
