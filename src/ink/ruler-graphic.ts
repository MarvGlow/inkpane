import { MM } from '../pdf/page-source';
import { RULER_LENGTH, RULER_SCALE_CM, RULER_WIDTH, TRIANGLE_SCALE_CM, rulerBounds, rulerOutline, type RulerKind, type RulerPose } from './ruler';

const SVG = 'http://www.w3.org/2000/svg';

/** Unter so vielen CSS-Pixeln pro Millimeter entfallen Millimeter- und 1°-Striche bzw. auch die Zahlen */
const FINE_TICKS_MIN_PX_PER_MM = 3.5;
const LABELS_MIN_PX_PER_MM = 1.4;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

function round(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** Pfad aus Strecken [x1, y1, x2, y2] */
function segments(lines: number[][]): string {
  return lines.map(([x1, y1, x2, y2]) => `M${round(x1!)} ${round(y1!)}L${round(x2!)} ${round(y2!)}`).join('');
}

function label(x: number, y: number, text: string, size: number, className = 'ruler-label'): SVGTextElement {
  const el = svg('text', { x: round(x), y: round(y), 'font-size': round(size), class: className, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
  el.textContent = text;
  return el;
}

/** Lineal: Zentimeter-Skala an der oberen Kante, 0 bis RULER_SCALE_CM */
function rulerScale(): { fine: number[][]; coarse: number[][]; labels: SVGTextElement[] } {
  const top = -RULER_WIDTH / 2;
  const x0 = -RULER_LENGTH / 2 + 5 * MM;
  const fine: number[][] = [];
  const coarse: number[][] = [];
  const labels: SVGTextElement[] = [];
  for (let mm = 0; mm <= RULER_SCALE_CM * 10; mm++) {
    const x = x0 + mm * MM;
    if (mm % 10 === 0) {
      coarse.push([x, top, x, top + 6 * MM]);
      labels.push(label(x, top + 9.5 * MM, String(mm / 10), 3.4 * MM));
    } else if (mm % 5 === 0) {
      coarse.push([x, top, x, top + 4.2 * MM]);
    } else {
      fine.push([x, top, x, top + 2.6 * MM]);
    }
  }
  labels.push(label(x0 + (RULER_SCALE_CM * 10 - 5) * MM, top + 20 * MM, 'cm', 2.8 * MM, 'ruler-label ruler-unit'));
  return { fine, coarse, labels };
}

/** Geodreieck: Zentimeter-Skala an der langen Kante (0 in der Mitte) und Winkelskala */
function triangleScale(): { fine: number[][]; coarse: number[][]; labels: SVGTextElement[]; lines: number[][] } {
  const fine: number[][] = [];
  const coarse: number[][] = [];
  const labels: SVGTextElement[] = [];
  const limit = TRIANGLE_SCALE_CM * 10 + 5;
  for (let mm = -limit; mm <= limit; mm++) {
    const x = mm * MM;
    if (mm % 10 === 0) {
      coarse.push([x, 0, x, -5 * MM]);
      labels.push(label(x, -7.4 * MM, String(Math.abs(mm / 10)), 3 * MM));
    } else if (mm % 5 === 0) {
      coarse.push([x, 0, x, -3.5 * MM]);
    } else {
      fine.push([x, 0, x, -2 * MM]);
    }
  }
  // Winkelskala: Striche am Rand des Halbkreises, außen 0°–180° gegen den Uhrzeigersinn, innen umgekehrt
  // Radius so gewählt, dass die Zahlen 4 und 5 der Zentimeter-Skala frei bleiben
  const outer = 48 * MM;
  for (let deg = 0; deg <= 180; deg++) {
    const rad = (deg * Math.PI) / 180;
    const inner = deg % 10 === 0 ? 42 * MM : deg % 5 === 0 ? 44 * MM : 46 * MM;
    const line = [Math.cos(rad) * inner, -Math.sin(rad) * inner, Math.cos(rad) * outer, -Math.sin(rad) * outer];
    (deg % 5 === 0 ? coarse : fine).push(line);
    // 10° und 170° ohne Zahl: Dort stünde sie auf der Zentimeter-Skala
    if (deg % 10 === 0 && deg >= 20 && deg <= 160) {
      labels.push(label(Math.cos(rad) * 38.5 * MM, -Math.sin(rad) * 38.5 * MM, String(deg), 2.7 * MM));
      labels.push(label(Math.cos(rad) * 33.5 * MM, -Math.sin(rad) * 33.5 * MM, String(180 - deg), 2.2 * MM, 'ruler-label ruler-label-inner'));
    }
  }
  // Senkrechte durch den Nullpunkt (90°-Linie)
  const lines = [[0, -3 * MM, 0, -30 * MM]];
  return { fine, coarse, labels, lines };
}

/**
 * Lineal bzw. Geodreieck als Vektorgrafik (SVG): halbtransparent, Skala in Zentimetern der
 * Seite. Wird in der Bedienansicht und im Präsentationsfenster gleich gezeichnet; Lage und
 * Zoom setzt `place` per CSS (die Grafik bleibt bei jedem Zoom scharf).
 */
export class RulerGraphic {
  readonly element: SVGSVGElement;
  /** Die Fläche des Hilfsmittels (nimmt Finger und Maus an) */
  readonly body: SVGPathElement;
  private kind: RulerKind | null = null;

  constructor() {
    this.element = svg('svg', { class: 'ruler', 'aria-hidden': 'true' });
    this.body = svg('path', { class: 'ruler-body' });
  }

  /** Lage `pose` auf einer Seite mit `cssPerPt` CSS-Pixeln pro PDF-Punkt */
  place(pose: RulerPose, cssPerPt: number): void {
    if (pose.kind !== this.kind) this.build(pose.kind);
    const b = rulerBounds(pose.kind);
    const k = cssPerPt;
    const style = this.element.style;
    style.width = `${b.width * k}px`;
    style.height = `${b.height * k}px`;
    style.transform = `translate(${pose.x * k}px, ${pose.y * k}px) rotate(${pose.angle}rad) translate(${b.x * k}px, ${b.y * k}px)`;
    const pxPerMm = k * MM;
    this.element.classList.toggle('ruler-coarse', pxPerMm < FINE_TICKS_MIN_PX_PER_MM);
    this.element.classList.toggle('ruler-tiny', pxPerMm < LABELS_MIN_PX_PER_MM);
  }

  private build(kind: RulerKind): void {
    this.kind = kind;
    const b = rulerBounds(kind);
    this.element.setAttribute('viewBox', `${round(b.x)} ${round(b.y)} ${round(b.width)} ${round(b.height)}`);
    this.element.dataset.kind = kind;
    const outline = rulerOutline(kind);
    this.body.setAttribute('d', `M${outline.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}Z`);
    const scale = kind === 'ruler' ? { ...rulerScale(), lines: [] as number[][] } : triangleScale();
    const parts: SVGElement[] = [this.body];
    if (kind === 'triangle') {
      // Kleiner Halbkreis um den Nullpunkt und die 90°-Linie
      const r = 3 * MM;
      parts.push(svg('path', { class: 'ruler-line', d: `M${round(-r)} 0A${round(r)} ${round(r)} 0 0 1 ${round(r)} 0${segments(scale.lines)}` }));
    }
    parts.push(
      svg('path', { class: 'ruler-ticks ruler-fine', d: segments(scale.fine) }),
      svg('path', { class: 'ruler-ticks', d: segments(scale.coarse) }),
      svg('g', { class: 'ruler-labels' }),
    );
    (parts[parts.length - 1] as SVGGElement).append(...scale.labels);
    this.element.replaceChildren(...parts);
  }
}
