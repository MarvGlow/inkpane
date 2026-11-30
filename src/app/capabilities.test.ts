import { describe, expect, it } from 'vitest';
import { detectCapabilities } from './capabilities';

const byId = (scope: Record<string, unknown>) =>
  Object.fromEntries(detectCapabilities(scope).map((c) => [c.id, c.available]));

describe('detectCapabilities', () => {
  it('meldet alles als fehlend in einer leeren Umgebung', () => {
    const result = byId({});
    expect(Object.values(result).every((v) => v === false)).toBe(true);
  });

  it('erkennt eine Edge-ähnliche Umgebung vollständig', () => {
    class FakePointerEvent {
      getCoalescedEvents() {
        return [];
      }
    }
    const fn = () => undefined;
    const result = byId({
      navigator: { serviceWorker: {} },
      PointerEvent: FakePointerEvent,
      getScreenDetails: fn,
      document: { documentElement: { requestFullscreen: fn } },
      showOpenFilePicker: fn,
      showSaveFilePicker: fn,
      launchQueue: {},
    });
    expect(Object.values(result).every((v) => v === true)).toBe(true);
  });

  it('verlangt zum Speichern sowohl Öffnen- als auch Speichern-Dialog', () => {
    const fn = () => undefined;
    expect(byId({ showOpenFilePicker: fn })['file-system-access']).toBe(false);
  });

  it('ordnet jede Funktion einer Etappe zu', () => {
    for (const c of detectCapabilities({})) {
      expect(c.stage).toBeGreaterThanOrEqual(0);
      expect(c.label.length).toBeGreaterThan(0);
    }
  });
});
