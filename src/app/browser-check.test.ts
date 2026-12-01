import { afterEach, describe, expect, it } from 'vitest';
import { createBrowserNotice, detectBrowser } from './browser-check';

const EDGE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0';
const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0';

describe('Browser-Hinweis', () => {
  afterEach(() => sessionStorage.clear());

  it('erkennt Edge, andere Chromium-Browser und Firefox', () => {
    const brands = (...names: string[]) => ({ brands: names.map((brand) => ({ brand })) });
    expect(detectBrowser({ userAgent: EDGE_UA, userAgentData: brands('Microsoft Edge', 'Chromium', 'Not_A Brand') })).toBe('edge');
    expect(detectBrowser({ userAgent: EDGE_UA, userAgentData: brands('Google Chrome', 'Chromium') })).toBe('chromium');
    expect(detectBrowser({ userAgent: FIREFOX_UA })).toBe('firefox');
    expect(detectBrowser({ userAgent: 'Safari' })).toBe('other');
  });

  it('zeigt den Hinweis nur außerhalb von Chromium und lässt ihn für die Sitzung ausblenden', () => {
    expect(createBrowserNotice('edge')).toBeNull();
    expect(createBrowserNotice('chromium')).toBeNull();
    const notice = createBrowserNotice('firefox')!;
    expect(notice.textContent).toContain('In Firefox');
    expect(notice.textContent).toContain('Microsoft Edge');
    document.body.append(notice);
    notice.querySelector('button')!.click();
    expect(notice.isConnected).toBe(false);
    expect(createBrowserNotice('firefox')).toBeNull();
  });
});
