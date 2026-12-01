/** So lange (ms) muss Stift oder Finger ruhig gedrückt bleiben */
export const LONG_PRESS_MS = 450;
/** Weiter (CSS-Pixel) darf er sich dabei nicht bewegen */
export const LONG_PRESS_SLOP = 8;

/**
 * Langes Drücken mit Stift oder Finger auf ein Element, z. B. einen Knopf. Windows meldet ein
 * Stift-Langdrücken nicht zuverlässig als Rechtsklick, daher eine eigene Erkennung: Nach
 * `LONG_PRESS_MS` ohne Bewegung wird das Element markiert (`.held`); beim Loslassen läuft
 * `handler`, und der folgende Klick bzw. das Kontextmenü entfallen. Geöffnet wird erst beim
 * Loslassen – sonst schlösse das Loslassen ein gerade geöffnetes Popover gleich wieder.
 * Ein Rechtsklick mit der Maus löst `handler` ebenfalls aus.
 */
export function onLongPress(element: HTMLElement, handler: () => void, signal?: AbortSignal): void {
  let press: { id: number; x: number; y: number; timer: number; held: boolean } | null = null;
  let suppressUntil = 0;
  const cancel = (): void => {
    if (!press) return;
    clearTimeout(press.timer);
    element.classList.remove('held');
    press = null;
  };
  const options = { signal };

  element.addEventListener(
    'pointerdown',
    (event) => {
      cancel();
      if (event.pointerType === 'mouse' || (event.buttons & 2) !== 0) return;
      const current = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: 0, held: false };
      current.timer = window.setTimeout(() => {
        current.held = true;
        element.classList.add('held');
      }, LONG_PRESS_MS);
      press = current;
    },
    options,
  );
  element.addEventListener(
    'pointermove',
    (event) => {
      if (press && event.pointerId === press.id && !press.held) {
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP) cancel();
      }
    },
    options,
  );
  element.addEventListener(
    'pointerup',
    (event) => {
      if (!press || event.pointerId !== press.id) return;
      const held = press.held;
      cancel();
      if (!held) return;
      suppressUntil = performance.now() + 600;
      handler();
    },
    options,
  );
  element.addEventListener('pointercancel', cancel, options);
  element.addEventListener(
    'click',
    (event) => {
      if (performance.now() < suppressUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { capture: true, signal },
  );
  element.addEventListener(
    'contextmenu',
    (event) => {
      event.preventDefault();
      if (performance.now() < suppressUntil || press?.held) return;
      handler();
    },
    options,
  );
}
