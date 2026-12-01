import { h } from '../app/dom';
import { isEraserButton } from './pen-input';
import { describeSummary, drawProbePoints, FORCED_TOUCH_ACTION, StrokeProbe } from './stroke-probe';

/** Beschreibt `PointerEvent.buttons` in Worten. */
export function describeButtons(event: Pick<PointerEvent, 'pointerType' | 'button' | 'buttons'>): string {
  if (event.pointerType !== 'pen') return event.buttons ? `Taste ${event.buttons}` : '–';
  const parts: string[] = [];
  if (event.buttons & 32 || event.button === 5) parts.push('Radierer-Ende');
  if (event.buttons & 2 || event.button === 2) parts.push('Seitentaste');
  if (event.buttons & 1 && parts.length === 0) parts.push('Spitze');
  return parts.length > 0 ? parts.join(' + ') : 'schwebt';
}

/**
 * „Stifttest“ in der Systemprüfung: zeigt Druck, Neigung, Tasten und Abtastrate des Stifts
 * und protokolliert Tastatur- und Fokus-Ereignisse – damit lässt sich auf dem Surface prüfen,
 * ob die obere Taste des Slim Pen 2 bei Inkpane ankommt.
 */
export function createPenTest(): HTMLElement {
  const canvas = h('canvas', { class: 'pen-test-canvas' });
  const pad = h('div', { class: 'pen-test-pad' }, canvas, h('span', { class: 'pen-test-hint' }, 'Hier mit dem Stift schreiben'));
  if (FORCED_TOUCH_ACTION) pad.style.touchAction = FORCED_TOUCH_ACTION;
  const fields = {
    device: h('dd', {}, '–'),
    pressure: h('dd', {}, '–'),
    tilt: h('dd', {}, '–'),
    twist: h('dd', {}, '–'),
    buttons: h('dd', {}, '–'),
    rate: h('dd', {}, '–'),
    start: h('dd', {}, '–'),
  };
  const log = h('ol', { class: 'pen-test-log' });
  const list = h(
    'dl',
    { class: 'pen-test-values' },
    h('dt', {}, 'Gerät'),
    fields.device,
    h('dt', {}, 'Druck'),
    fields.pressure,
    h('dt', {}, 'Neigung'),
    fields.tilt,
    h('dt', {}, 'Drehung'),
    fields.twist,
    h('dt', {}, 'Tasten'),
    fields.buttons,
    h('dt', {}, 'Abtastrate'),
    fields.rate,
    h('dt', {}, 'Letzter Strich'),
    fields.start,
  );
  const details = h(
    'details',
    { class: 'system-check pen-test' },
    h('summary', {}, 'Stifttest'),
    h(
      'p',
      { class: 'hint' },
      'Mit Spitze, Seitentaste und Radierer-Ende in die Fläche schreiben. Die obere Taste drücken: ' +
        'Kommt sie bei Inkpane an, erscheint unten ein Eintrag. Die Fläche zeigt die rohen Messpunkte ' +
        '(grün = Aufsetzen, rot = erste Bewegung). Doppeltippen leert sie.',
    ),
    pad,
    list,
    h('p', { class: 'hint' }, 'Ereignisse (neueste oben):'),
    log,
  );

  const addLog = (text: string): void => {
    const time = new Date().toLocaleTimeString('de-DE');
    log.prepend(h('li', {}, `${time} – ${text}`));
    while (log.children.length > 8) log.lastElementChild?.remove();
  };

  const ctx = canvas.getContext('2d')!;
  let last: { x: number; y: number } | null = null;
  let samples: number[] = [];
  const probe = new StrokeProbe();

  const show = (e: PointerEvent): void => {
    fields.device.textContent = { pen: 'Stift', mouse: 'Maus', touch: 'Finger' }[e.pointerType] ?? e.pointerType;
    fields.pressure.textContent = e.pointerType === 'pen' ? `${Math.round(e.pressure * 100)} %` : '–';
    fields.tilt.textContent = `${e.tiltX}° / ${e.tiltY}°`;
    fields.twist.textContent = `${e.twist}°`;
    fields.buttons.textContent = describeButtons(e);
  };

  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    last = { x: e.clientX, y: e.clientY };
    probe.down(e, getComputedStyle(pad).touchAction);
    show(e);
    addLog(`${fields.device.textContent}: ${describeButtons(e)} (button ${e.button}, buttons ${e.buttons})`);
  });
  pad.addEventListener('pointermove', (e) => {
    show(e);
    if (!last) return;
    const events = e.getCoalescedEvents?.() ?? [];
    const points = events.length > 0 ? events : [e];
    probe.move(points);
    const now = performance.now();
    samples.push(...points.map(() => now));
    samples = samples.filter((t) => now - t < 1000);
    fields.rate.textContent = `${samples.length} Punkte/s`;

    const rect = canvas.getBoundingClientRect();
    const dpr = canvas.width / rect.width || 1;
    ctx.lineCap = 'round';
    ctx.strokeStyle = isEraserButton(e) ? '#dc2626' : '#1d4ed8';
    for (const p of points) {
      ctx.lineWidth = Math.max(1, (e.pointerType === 'pen' ? p.pressure : 0.5) * 6 * dpr);
      ctx.beginPath();
      ctx.moveTo((last.x - rect.left) * dpr, (last.y - rect.top) * dpr);
      ctx.lineTo((p.clientX - rect.left) * dpr, (p.clientY - rect.top) * dpr);
      ctx.stroke();
      last = { x: p.clientX, y: p.clientY };
    }
  });
  const end = (): void => {
    last = null;
    const summary = probe.up();
    if (!summary) return;
    fields.start.textContent = describeSummary(summary);
    const rect = canvas.getBoundingClientRect();
    drawProbePoints(ctx, summary.points, canvas.width / rect.width || 1, rect.left, rect.top);
  };
  pad.addEventListener('pointerrawupdate', () => probe.rawUpdate());
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  pad.addEventListener('dblclick', () => ctx.clearRect(0, 0, canvas.width, canvas.height));

  // Obere Taste: Windows schickt sie nicht als Pointer-Ereignis. Falls sie als Tastenkürzel
  // ankommt oder ein anderes Programm öffnet, zeigt das Protokoll Taste bzw. Fokusverlust.
  window.addEventListener('keydown', (e) => {
    if (details.open) addLog(`Taste: key „${e.key}“, code „${e.code}“`);
  });
  window.addEventListener('blur', () => {
    if (details.open) addLog('Fenster hat den Fokus verloren (anderes Programm geöffnet?)');
  });
  window.addEventListener('focus', () => {
    if (details.open) addLog('Fenster hat den Fokus zurück');
  });

  return details;
}
