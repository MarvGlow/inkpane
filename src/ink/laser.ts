/**
 * Laserpointer: leuchtender Punkt mit kurzer Nachleuchtspur. Wird nie gespeichert und landet
 * nicht im Verlauf. Die Punkte liegen in PDF-Punkten der Seite, damit Bedienansicht und
 * Präsentationsfenster (anderer Maßstab, ggf. Ausschnitt) dieselbe Stelle zeigen.
 */

/** So lange leuchtet die Spur nach (ms) */
export const LASER_TRAIL_MS = 420;
/** Radius des Leuchtpunkts in CSS-Pixeln (Präsentationsfenster: abhängig von der Bildschirmgröße) */
export const LASER_DOT_PX = 7;

export interface LaserPoint {
  x: number;
  y: number;
  /** Zeitpunkt (performance.now) */
  t: number;
}

/** Spur eines Laserpointers: Punkte der letzten LASER_TRAIL_MS. */
export class LaserTrail {
  private points: LaserPoint[] = [];

  get all(): readonly LaserPoint[] {
    return this.points;
  }

  add(x: number, y: number, t: number): void {
    this.points.push({ x, y, t });
  }

  /** Entfernt verblasste Punkte; gibt zurück, ob noch etwas zu sehen ist. */
  prune(now: number): boolean {
    let drop = 0;
    while (drop < this.points.length && now - this.points[drop]!.t > LASER_TRAIL_MS) drop++;
    if (drop > 0) this.points.splice(0, drop);
    return this.points.length > 0;
  }

  clear(): void {
    this.points = [];
  }
}

/**
 * Zeichnet Spur und Punkt. `points` sind bereits in Canvas-Pixel umgerechnet; `dot` ist der
 * aktuelle Punkt (oder `null`, wenn der Zeiger weg ist und nur die Spur verblasst).
 */
export function drawLaser(
  ctx: CanvasRenderingContext2D,
  points: readonly { x: number; y: number; age: number }[],
  dot: { x: number; y: number } | null,
  color: string,
  radius: number,
): void {
  ctx.save();
  // Spur als eine einzige, geglättete Fläche, die zum Ende hin schmaler wird: keine Überlappungen
  // (die als Punkte sichtbar wären) und keine Ecken
  const smooth = smoothTrail(dot ? [...points, { ...dot, age: 0 }] : points);
  const ribbon = trailOutline(smooth, radius * 1.1);
  if (ribbon.length > 0) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ribbon[0]!.x, ribbon[0]!.y);
    for (const p of ribbon) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
  }
  if (dot) {
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(dot.x, dot.y, 0, dot.x, dot.y, radius * 2.6);
    glow.addColorStop(0, color);
    glow.addColorStop(0.35, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, radius * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, radius * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

type AgedPoint = { x: number; y: number; age: number };

/** Glättet die Spur (Catmull-Rom, mehrere Zwischenpunkte je Abschnitt). */
export function smoothTrail(points: readonly AgedPoint[], steps = 4): AgedPoint[] {
  if (points.length < 3) return [...points];
  const out: AgedPoint[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), age: p1.age + (p2.age - p1.age) * t });
    }
  }
  return out;
}

/**
 * Umriss der Spur: links hin, rechts zurück. Die Breite nimmt mit dem Alter ab (vorne `width`,
 * am Ende 0), dadurch verblasst die Spur sichtbar.
 */
export function trailOutline(points: readonly AgedPoint[], width: number): { x: number; y: number }[] {
  const n = points.length;
  if (n < 2) return [];
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;
    const p = points[i]!;
    const half = (width / 2) * Math.max(0, 1 - p.age / LASER_TRAIL_MS);
    left.push({ x: p.x - dy * half, y: p.y + dx * half });
    right.push({ x: p.x + dy * half, y: p.y - dx * half });
  }
  return [...left, ...right.reverse()];
}

/**
 * Canvas über einer Fläche, auf der der Laserpointer einer Seite gezeichnet wird. `toScreen`
 * rechnet PDF-Punkte der Seite in CSS-Pixel relativ zum Canvas um (`null`: Seite nicht sichtbar).
 * Gezeichnet wird nur, solange Punkt oder Spur zu sehen sind.
 */
export class LaserLayer {
  readonly canvas: HTMLCanvasElement;
  private readonly trail = new LaserTrail();
  private current: { x: number; y: number } | null = null;
  private frame = 0;
  private color = '#ff2a2a';

  constructor(
    private readonly toScreen: (x: number, y: number) => { x: number; y: number } | null,
    className: string,
    private readonly radius: () => number = () => LASER_DOT_PX,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = className;
    this.canvas.setAttribute('aria-hidden', 'true');
  }

  setColor(color: string): void {
    this.color = color;
    this.request();
  }

  /**
   * Neue Punkte (PDF-Punkte der Seite, ältester zuerst). Mehrere Punkte auf einmal (Zwischenpunkte
   * des Stifts, gebündelte Übertragung) werden zeitlich seit dem letzten Punkt verteilt, damit die
   * Spur gleichmäßig verblasst.
   */
  move(points: readonly { x: number; y: number }[]): void {
    const last = points[points.length - 1];
    if (!last) return;
    const now = performance.now();
    const previous = this.trail.all[this.trail.all.length - 1]?.t ?? now;
    const span = Math.min(50, Math.max(0, now - previous));
    points.forEach((p, i) => this.trail.add(p.x, p.y, now - span * (1 - (i + 1) / points.length)));
    this.current = { x: last.x, y: last.y };
    this.request();
  }

  /** Zeiger weg: Der Punkt verschwindet, die Spur verblasst. */
  hide(): void {
    if (!this.current) return;
    this.current = null;
    this.request();
  }

  /** Sofort alles weg (z. B. andere Seite). */
  clear(): void {
    this.current = null;
    this.trail.clear();
    this.request();
  }

  /** Neu zeichnen, z. B. nach Scrollen oder Zoomen. */
  refresh(): void {
    if (this.current || this.trail.all.length > 0) this.request();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.canvas.remove();
  }

  private request(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private draw(): void {
    const canvas = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * dpr);
    const height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const now = performance.now();
    const trailVisible = this.trail.prune(now);
    if (!trailVisible && !this.current) return;
    const points: { x: number; y: number; age: number }[] = [];
    for (const p of this.trail.all) {
      const s = this.toScreen(p.x, p.y);
      if (s) points.push({ x: s.x * dpr, y: s.y * dpr, age: now - p.t });
    }
    const c = this.current ? this.toScreen(this.current.x, this.current.y) : null;
    drawLaser(ctx, points, c ? { x: c.x * dpr, y: c.y * dpr } : null, this.color, this.radius() * dpr);
    // Weiterzeichnen, solange die Spur verblasst
    if (trailVisible) this.request();
  }
}
