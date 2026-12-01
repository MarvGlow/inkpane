import { h } from './dom';

export type BrowserKind = 'edge' | 'chromium' | 'firefox' | 'other';

interface NavigatorLike {
  userAgent?: string;
  userAgentData?: { brands?: { brand: string }[] };
}

/**
 * Welcher Browser? Edge und andere Chromium-Browser melden sich über `userAgentData`
 * (Firefox und Safari kennen das nicht), Firefox zusätzlich über den User-Agent.
 */
export function detectBrowser(nav: NavigatorLike = navigator as NavigatorLike): BrowserKind {
  const brands = nav.userAgentData?.brands?.map((b) => b.brand) ?? [];
  if (brands.some((b) => b === 'Microsoft Edge')) return 'edge';
  if (brands.some((b) => b === 'Chromium')) return 'chromium';
  if (/Firefox\//.test(nav.userAgent ?? '')) return 'firefox';
  return 'other';
}

const DISMISS_KEY = 'inkpane.browserNoticeDismissed';

/**
 * Hinweis oben in der App, wenn Inkpane nicht in einem Chromium-Browser läuft (Firefox, Safari):
 * Dort fehlen Stiftpunkte am Strichanfang (kleine Buchstaben verzerren), der Speichern-Dialog
 * und die Fensterwahl für den Beamer. Lässt sich für die Sitzung ausblenden.
 * `null`, wenn kein Hinweis nötig ist.
 */
export function createBrowserNotice(kind: BrowserKind = detectBrowser()): HTMLElement | null {
  if (kind === 'edge' || kind === 'chromium') return null;
  try {
    if (sessionStorage.getItem(DISMISS_KEY) === '1') return null;
  } catch {
    // Speicher gesperrt: Hinweis trotzdem zeigen
  }
  const name = kind === 'firefox' ? 'Firefox' : 'diesem Browser';
  const close = h('button', { type: 'button', class: 'btn browser-notice-close', 'aria-label': 'Hinweis ausblenden' }, '×');
  const notice = h(
    'div',
    { class: 'browser-notice', role: 'alert' },
    h(
      'p',
      {},
      h('strong', {}, 'Inkpane ist für Microsoft Edge gebaut. '),
      `In ${name} fehlen beim Schreiben die ersten Millimeter jedes Strichs (kleine Buchstaben wie o, a, e verzerren), ` +
        'außerdem Speichern neben dem Original und die Wahl des Beamer-Bildschirms. ' +
        'Bitte diese Adresse in Edge öffnen bzw. Inkpane als Edge-App installieren.',
    ),
    close,
  );
  close.addEventListener('click', () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // egal
    }
    notice.remove();
    document.getElementById('app')?.classList.remove('has-browser-notice');
  });
  return notice;
}
