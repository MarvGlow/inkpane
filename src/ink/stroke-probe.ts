import { h } from '../app/dom';

/**
 * Stift-Diagnose: misst, was beim Aufsetzen ankommt. Verzerrte kleine Buchstaben (o, a, e, 2, z)
 * deuten darauf hin, dass zwischen dem Aufsetzen und den ersten Bewegungen Messpunkte fehlen.
 * Gemessen auf dem Surface: Firefox liefert die ersten ca. 10 px eines Strichs nicht aus, Edge
 * schon (erste Bewegung nach 0–10 ms, unter 2 px vom Aufsetzpunkt).
 *
 * In der Seitenansicht nur aktiv mit `?pendebug=1` in der Adresse; im Stifttest immer.
 */
export const PEN_DEBUG = flag('pendebug');

/**
 * Testschalter `?touchaction=…`: legt CSS `touch-action` der Seitenansicht und der
 * Stifttest-Fläche fest, statt sie mit der Handballen-Sperre umzuschalten.
 * - `none`: Scrollen immer gesperrt (Finger scrollen nicht)
 * - `pan`: `pan-x pan-y`, Sperre nie aktiv (der Handballen kann scrollen)
 * - `auto`: Standard des Browsers
 * Zum Vergleich, ob der Browser die ersten Stiftpunkte je nach `touch-action` zurückhält
 * (Ergebnis: nein; mit `pan`/`auto` verschiebt der Stift aber die Seite).
 */
export const FORCED_TOUCH_ACTION = forcedTouchAction(param('touchaction'));

export function forcedTouchAction(value: string | null): string | null {
  switch (value) {
    case 'none':
      return 'none';
    case 'pan':
      return 'pan-x pan-y';
    case 'auto':
      return 'auto';
    default:
      return null;
  }
}

function param(name: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

function flag(name: string): boolean {
  return param(name) === '1';
}

export interface ProbePoint {
  x: number;
  y: number;
  t: number;
}

export interface ProbeSummary {
  /** Messpunkte im Strich (Aufsetzen + alle Bewegungen inkl. zusammengefasster) */
  count: number;
  /** Zeit (ms) vom Aufsetzen bis zum ersten Bewegungspunkt */
  firstDelayMs: number;
  /** Abstand (CSS-Pixel) des ersten Bewegungspunkts vom Aufsetzpunkt */
  firstJumpPx: number;
  /** größter Abstand zweier aufeinanderfolgender Punkte in den ersten 150 ms */
  maxEarlyGapPx: number;
  /** pointerrawupdate-Ereignisse vor dem ersten pointermove */
  rawBeforeMove: number;
  /** CSS `touch-action` beim Aufsetzen */
  touchAction: string;
  /** Messpunkte pro Sekunde im Strich */
  rate: number;
  points: ProbePoint[];
}

/** Sammelt die Punkte eines Strichs (Bildschirmkoordinaten). */
export class StrokeProbe {
  private points: ProbePoint[] = [];
  private downAt = 0;
  private firstMove: ProbePoint | null = null;
  private raw = 0;
  private touchAction = '';
  private active = false;

  down(event: PointerEvent, touchAction: string): void {
    this.points = [{ x: event.clientX, y: event.clientY, t: event.timeStamp }];
    this.downAt = event.timeStamp;
    this.firstMove = null;
    this.raw = 0;
    this.touchAction = touchAction;
    this.active = true;
  }

  rawUpdate(): void {
    if (this.active && !this.firstMove) this.raw++;
  }

  move(events: readonly PointerEvent[]): void {
    if (!this.active) return;
    for (const e of events) {
      const p = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      this.firstMove ??= p;
      this.points.push(p);
    }
  }

  up(): ProbeSummary | null {
    if (!this.active) return null;
    this.active = false;
    return summarize(this.points, this.downAt, this.firstMove, this.raw, this.touchAction);
  }
}

export function summarize(
  points: ProbePoint[],
  downAt: number,
  firstMove: ProbePoint | null,
  rawBeforeMove: number,
  touchAction: string,
): ProbeSummary {
  const start = points[0]!;
  let maxEarlyGapPx = 0;
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (p.t - downAt > 150) break;
    const q = points[i - 1]!;
    maxEarlyGapPx = Math.max(maxEarlyGapPx, Math.hypot(p.x - q.x, p.y - q.y));
  }
  const duration = (points.at(-1)!.t - downAt) / 1000;
  return {
    count: points.length,
    firstDelayMs: firstMove ? firstMove.t - downAt : NaN,
    firstJumpPx: firstMove ? Math.hypot(firstMove.x - start.x, firstMove.y - start.y) : NaN,
    maxEarlyGapPx,
    rawBeforeMove,
    touchAction,
    rate: duration > 0 ? Math.round(points.length / duration) : 0,
    points,
  };
}

export function describeSummary(s: ProbeSummary): string {
  const ms = Number.isFinite(s.firstDelayMs) ? `${Math.round(s.firstDelayMs)} ms` : '–';
  const px = Number.isFinite(s.firstJumpPx) ? `${s.firstJumpPx.toFixed(1)} px` : '–';
  return (
    `${s.count} Punkte (${s.rate}/s) · erste Bewegung nach ${ms}, ${px} vom Aufsetzpunkt · ` +
    `größte Lücke am Anfang ${s.maxEarlyGapPx.toFixed(1)} px · touch-action ${s.touchAction || '?'}` +
    (s.rawBeforeMove > 0 ? ` · ${s.rawBeforeMove} Roh-Ereignisse vorher` : '')
  );
}

/**
 * Anzeige für die Seitenansicht (`?pendebug=1`): Messpunkte des letzten Strichs als Punkte
 * (grün = Aufsetzen) und eine Liste der letzten Striche unten rechts.
 */
export class PenDebugView {
  private readonly canvas: HTMLCanvasElement;
  private readonly list: HTMLOListElement;

  constructor() {
    this.canvas = h('canvas', { class: 'pen-debug-canvas', 'aria-hidden': 'true' });
    this.list = h('ol', { class: 'pen-debug-list' });
    const panel = h('div', { class: 'pen-debug-panel' }, h('strong', {}, 'Stift-Diagnose (letzte Striche)'), this.list);
    document.body.append(this.canvas, panel);
  }

  show(summary: ProbeSummary): void {
    const dpr = window.devicePixelRatio || 1;
    const c = this.canvas;
    if (c.width !== Math.round(innerWidth * dpr) || c.height !== Math.round(innerHeight * dpr)) {
      c.width = Math.round(innerWidth * dpr);
      c.height = Math.round(innerHeight * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    drawProbePoints(ctx, summary.points, dpr, 0, 0);
    this.list.prepend(h('li', {}, describeSummary(summary)));
    while (this.list.children.length > 5) this.list.lastElementChild?.remove();
  }
}

/** Zeichnet Messpunkte als kleine Punkte; der Aufsetzpunkt grün, der erste Bewegungspunkt rot. */
export function drawProbePoints(ctx: CanvasRenderingContext2D, points: readonly ProbePoint[], dpr: number, left: number, top: number): void {
  points.forEach((p, i) => {
    ctx.fillStyle = i === 0 ? '#16a34a' : i === 1 ? '#dc2626' : 'rgba(234, 88, 12, 0.85)';
    const r = (i <= 1 ? 2.5 : 1.3) * dpr;
    ctx.beginPath();
    ctx.arc((p.x - left) * dpr, (p.y - top) * dpr, r, 0, Math.PI * 2);
    ctx.fill();
  });
}
