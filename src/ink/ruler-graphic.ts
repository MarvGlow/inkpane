import { MM } from '../pdf/page-source';
import { RULER_LENGTH, RULER_SCALE_CM, RULER_WIDTH, TRIANGLE_HALF, TRIANGLE_SCALE_CM, compassRadius, poseBounds, rulerOutline, type RulerPose, type StraightKind } from './ruler';
import { HANDLE_LENGTH, HANDLE_WIDTH, LEAD_RING, LEG_WIDTH, NEEDLE_RING, compassHinge } from './compass';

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

/** Zahl mit Mitte bei (x, y), um `rotate` Grad im Uhrzeigersinn gedreht */
function label(x: number, y: number, text: string, size: number, className = 'ruler-label', rotate = 0): SVGTextElement {
  const el = svg('text', { x: round(x), y: round(y), 'font-size': round(size), class: className, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
  if (rotate % 360 !== 0) el.setAttribute('transform', `rotate(${round(rotate)} ${round(x)} ${round(y)})`);
  el.textContent = text;
  return el;
}

interface Scale {
  fine: number[][];
  coarse: number[][];
  lines: number[][];
  labels: SVGTextElement[];
  /** Farbige Flächen (gelbes Band des Geodreiecks) unter den Strichen */
  bands: SVGElement[];
}

/** Lineal: Zentimeter-Skala an der oberen Kante, 0 bis RULER_SCALE_CM */
function rulerScale(): Scale {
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
  labels.push(label(x0 + (RULER_SCALE_CM * 10 - 5) * MM, top + 16 * MM, 'cm', 2.8 * MM, 'ruler-label ruler-unit'));
  return { fine, coarse, lines: [], labels, bands: [] };
}

/** Abschnitte von [a, b] ohne die Lücken `gaps` */
function without(a: number, b: number, gaps: [number, number][]): [number, number][] {
  let parts: [number, number][] = [[a, b]];
  for (const [g0, g1] of gaps) {
    parts = parts.flatMap(([p0, p1]): [number, number][] => {
      if (g1 <= p0 || g0 >= p1) return [[p0, p1]];
      const left: [number, number] = [p0, Math.min(p1, g0)];
      const right: [number, number] = [Math.max(p0, g1), p1];
      return [left, right].filter(([s, e]) => e - s > 0.01);
    });
  }
  return parts;
}

/** Punkt (PDF-Punkte) im Abstand `r` mm vom Nullpunkt unter `deg` Grad (gegen den Uhrzeigersinn, 0° rechts) */
function polar(r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [Math.cos(rad) * r * MM, -Math.sin(rad) * r * MM];
}

/** Strecke auf dem Strahl unter `deg` Grad von `r0` bis `r1` mm */
function ray(deg: number, r0: number, r1: number): number[] {
  return [...polar(r0, deg), ...polar(r1, deg)];
}

/** Kreisring zwischen `r0` und `r1` mm um den Nullpunkt, unten waagrecht in der Höhe `cut` mm abgeschnitten */
function ringPath(r0: number, r1: number, cut: number): string {
  const p = (r: number, a: number): string => `${round(Math.cos(a) * r * MM)} ${round(-Math.sin(a) * r * MM)}`;
  const a1 = Math.asin(cut / r1);
  const a0 = Math.asin(cut / r0);
  return (
    `M${p(r1, a1)}A${round(r1 * MM)} ${round(r1 * MM)} 0 0 0 ${p(r1, Math.PI - a1)}` +
    `L${p(r0, Math.PI - a0)}A${round(r0 * MM)} ${round(r0 * MM)} 0 0 1 ${p(r0, a0)}Z`
  );
}

/**
 * Geodreieck nach dem Vorbild eines üblichen Schul-Geodreiecks (Maße in mm ab dem Nullpunkt):
 * Millimeter-Skala −7…7 cm an der langen Kante; Gradstriche an den kurzen Kanten, radial zum
 * Nullpunkt; gelbes Band mit der äußeren Winkelskala (10…170, 90 im Kreis); innere Winkelskala
 * (umgekehrt); Parallelen zur langen Kante alle 5 mm; Hilfsskalen bei ±2,5 cm; gestrichelte
 * 45°-Linien. Alle Zahlen stehen wie auf dem Vorbild auf dem Kopf (Spitze zum Betrachter).
 */
function triangleScale(): Scale {
  const fine: number[][] = [];
  const coarse: number[][] = [];
  const lines: number[][] = [];
  const labels: SVGTextElement[] = [];
  const text = ([x, y]: [number, number], value: string, size: number, rotate: number): void => {
    labels.push(label(x, y, value, size * MM, 'ruler-label', rotate));
  };
  const at = (x: number, y: number): [number, number] => [x * MM, -y * MM];

  // Lange Kante: Millimeter-Skala −7…7 cm, Zahlen ohne Vorzeichen
  for (let mm = -TRIANGLE_SCALE_CM * 10; mm <= TRIANGLE_SCALE_CM * 10; mm++) {
    if (mm % 10 === 0) {
      coarse.push([...at(mm, 0), ...at(mm, 3.3)]);
      text(at(mm, 4.4), String(Math.abs(mm / 10)), 2.6, 180);
    } else {
      (mm % 5 === 0 ? coarse : fine).push([...at(mm, 0), ...at(mm, mm % 5 === 0 ? 2.8 : 2)]);
    }
  }

  // Kurze Kanten: Gradstriche radial zum Nullpunkt, gleich tief (senkrecht zur Kante 2,8 bzw.
  // 4 mm); die 10°-Striche reichen bis an das gelbe Band
  const half = TRIANGLE_HALF / MM;
  for (let deg = 1; deg < 180; deg++) {
    const rad = (deg * Math.PI) / 180;
    const edge = half / (Math.sin(rad) + Math.abs(Math.cos(rad)));
    const tilt = Math.cos((((deg < 90 ? deg - 45 : deg - 135) * Math.PI) / 180));
    if (deg % 10 === 0) coarse.push(ray(deg, deg === 90 ? 52.5 : 52, edge));
    else if (deg % 5 === 0) coarse.push(ray(deg, edge - 4 / tilt, edge));
    else fine.push(ray(deg, edge - 2.8 / tilt, edge));
  }

  // Innere Gradstriche 5°–175°
  for (let deg = 5; deg <= 175; deg++) {
    const outer = deg % 10 === 0 ? 45.2 : deg % 5 === 0 ? 44.8 : 43.9;
    (deg % 5 === 0 ? coarse : fine).push(ray(deg, 42.9, outer));
  }
  // Zahlen: im gelben Band der Winkel, darunter 180° minus Winkel; 90 groß im Kreis
  for (let deg = 10; deg <= 170; deg += 10) {
    if (deg === 90) continue;
    text(polar(49.4, deg), String(deg), 2.7, 270 - deg);
    text(polar(46.05, deg), String(180 - deg), 2.7, 270 - deg);
  }
  text(at(0, 49.4), '90', 4.4, 180);
  const bands: SVGElement[] = [
    svg('path', { class: 'ruler-band', d: ringPath(48, 50.8, 5.5) }),
    svg('circle', { class: 'ruler-band', cx: 0, cy: round(-49.4 * MM), r: round(3.1 * MM) }),
  ];

  // Parallelen alle 5 mm bis an die inneren Gradstriche, mit Lücke für die Hilfsskalen
  const reach = 41.9;
  const scaleGap: [number, number] = [19.9, 26.9];
  for (let h = 5; h <= 40; h += 5) {
    const gaps: [number, number][] = [scaleGap];
    // Unterste Linie: Lücken für die Zahlen der Zentimeter-Skala
    if (h === 5) for (let cm = 1; cm <= 4; cm++) gaps.push([cm * 10 - 1.05, cm * 10 + 1.05]);
    for (const [a, b] of without(0.9, Math.sqrt(reach * reach - h * h), gaps)) {
      lines.push([...at(a, h), ...at(b, h)], [...at(-a, h), ...at(-b, h)]);
    }
  }
  // Senkrechte durch den Nullpunkt
  lines.push([...at(0, 6), ...at(0, reach)]);
  // Gestrichelte 45°-Linien: Striche 4 mm, Abstand 3 mm, Lücke für die Hilfsskalen
  for (let start = 8.6; start < reach; start += 7) {
    for (const [a, b] of without(start, Math.min(start + 4, reach), [[scaleGap[0] * Math.SQRT2, scaleGap[1] * Math.SQRT2]])) {
      lines.push(ray(45, a, b), ray(135, a, b));
    }
  }
  // Hilfsskalen bei ±2,5 cm: Millimeter-Striche 5–34 mm über der Kante, Zahlen 1–3 cm
  for (let h = 5; h <= 34; h++) {
    for (const s of [1, -1]) {
      if (h % 5 === 0) coarse.push([...at(s * 22.8, h), ...at(s * 25.9, h)]);
      else fine.push([...at(s * 23.9, h), ...at(s * 25.7, h)]);
    }
  }
  for (let cm = 1; cm <= 3; cm++) {
    for (const s of [1, -1]) text(at(s * 21.2, cm * 10), String(cm), 2.6, 180);
  }

  return { fine, coarse, lines, labels, bands };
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
  /** Zirkel: breiter, unsichtbarer Fangbereich um Spitze, Schenkel, Griff und Mine (in Bildschirmpixeln) */
  readonly hit: SVGPathElement;
  /** Gebaute Form: Art und beim Zirkel der Radius */
  private built = '';

  constructor() {
    this.element = svg('svg', { class: 'ruler', 'aria-hidden': 'true' });
    this.body = svg('path', { class: 'ruler-body' });
    this.hit = svg('path', { class: 'compass-hit' });
  }

  /** Lage `pose` auf einer Seite mit `cssPerPt` CSS-Pixeln pro PDF-Punkt */
  place(pose: RulerPose, cssPerPt: number): void {
    const key = pose.kind === 'compass' ? `compass:${compassRadius(pose)}` : pose.kind;
    if (key !== this.built) {
      this.built = key;
      if (pose.kind === 'compass') this.buildCompass(compassRadius(pose));
      else this.build(pose.kind);
    }
    const b = poseBounds(pose);
    const k = cssPerPt;
    const style = this.element.style;
    style.width = `${b.width * k}px`;
    style.height = `${b.height * k}px`;
    style.transform = `translate(${pose.x * k}px, ${pose.y * k}px) rotate(${pose.angle}rad) translate(${b.x * k}px, ${b.y * k}px)`;
    const pxPerMm = k * MM;
    this.element.classList.toggle('ruler-coarse', pxPerMm < FINE_TICKS_MIN_PX_PER_MM);
    this.element.classList.toggle('ruler-tiny', pxPerMm < LABELS_MIN_PX_PER_MM);
  }

  private build(kind: StraightKind): void {
    const b = poseBounds({ kind, x: 0, y: 0, angle: 0 });
    this.element.setAttribute('viewBox', `${round(b.x)} ${round(b.y)} ${round(b.width)} ${round(b.height)}`);
    this.element.dataset.kind = kind;
    const outline = rulerOutline(kind);
    this.body.setAttribute('d', `M${outline.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}Z`);
    const scale = kind === 'ruler' ? rulerScale() : triangleScale();
    const labels = svg('g', { class: 'ruler-labels' });
    labels.append(...scale.labels);
    const parts: SVGElement[] = [this.body, ...scale.bands];
    if (scale.lines.length > 0) parts.push(svg('path', { class: 'ruler-line', d: segments(scale.lines) }));
    parts.push(
      svg('path', { class: 'ruler-ticks ruler-fine', d: segments(scale.fine) }),
      svg('path', { class: 'ruler-ticks', d: segments(scale.coarse) }),
      labels,
    );
    this.element.replaceChildren(...parts);
  }

  /**
   * Zirkel (Etappe 18) von der Seite gesehen: Spitze im Ursprung, Mine bei (radius, 0), Gelenk
   * mit Griff darüber. Dazu der Kreis, den die Mine beschreibt, als feine gestrichelte Linie.
   */
  private buildCompass(radius: number): void {
    const b = poseBounds({ kind: 'compass', x: 0, y: 0, angle: 0, radius });
    this.element.setAttribute('viewBox', `${round(b.x)} ${round(b.y)} ${round(b.width)} ${round(b.height)}`);
    this.element.dataset.kind = 'compass';
    const hinge = compassHinge(radius);
    const p = (x: number, y: number): string => `${round(x)} ${round(y)}`;
    // Schenkel als schmales Trapez vom Gelenk zur Spitze bzw. Mine
    const leg = (tip: { x: number; y: number }, tipWidth: number): string => {
      const dx = tip.x - hinge.x;
      const dy = tip.y - hinge.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length;
      const ny = dx / length;
      const w0 = LEG_WIDTH / 2;
      const w1 = tipWidth / 2;
      return `M${p(hinge.x + nx * w0, hinge.y + ny * w0)}L${p(tip.x + nx * w1, tip.y + ny * w1)}L${p(tip.x - nx * w1, tip.y - ny * w1)}L${p(hinge.x - nx * w0, hinge.y - ny * w0)}Z`;
    };
    const ring = (cx: number, r: number): string => `M${p(cx - r, 0)}a${round(r)} ${round(r)} 0 1 0 ${round(2 * r)} 0a${round(r)} ${round(r)} 0 1 0 ${round(-2 * r)} 0Z`;
    const handle = `M${p(hinge.x - HANDLE_WIDTH / 2, hinge.y)}h${round(HANDLE_WIDTH)}v${round(-HANDLE_LENGTH)}h${round(-HANDLE_WIDTH)}Z`;
    // Die Schenkel enden kurz vor Spitze bzw. Mine; den Rest zeichnen Nadel und Mine
    const toward = (from: { x: number; y: number }, to: { x: number; y: number }, distance: number): { x: number; y: number } => {
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      return { x: from.x + ((to.x - from.x) * distance) / length, y: from.y + ((to.y - from.y) * distance) / length };
    };
    const needleEnd = toward({ x: 0, y: 0 }, hinge, 2.4 * MM);
    const leadEnd = toward({ x: radius, y: 0 }, hinge, 2.4 * MM);
    this.body.setAttribute('d', [leg(needleEnd, 1.6 * MM), leg(leadEnd, 2.4 * MM), handle, ring(radius, LEAD_RING), ring(0, NEEDLE_RING)].join(''));
    const guide = svg('circle', { class: 'compass-circle', cx: 0, cy: 0, r: round(radius) });
    const needle = svg('path', { class: 'compass-needle', d: `M${p(needleEnd.x, needleEnd.y)}L0 0` });
    const lead = svg('path', { class: 'compass-lead', d: `M${p(leadEnd.x, leadEnd.y)}L${round(radius)} 0` });
    const hingeDot = svg('circle', { class: 'compass-hinge', cx: round(hinge.x), cy: round(hinge.y), r: round(1.6 * MM) });
    const center = svg('path', { class: 'compass-center', d: `M${round(-1.4 * MM)} 0h${round(2.8 * MM)}M0 ${round(-1.4 * MM)}v${round(2.8 * MM)}` });
    const top = { x: hinge.x, y: hinge.y - HANDLE_LENGTH };
    this.hit.setAttribute('d', `M0 0L${p(hinge.x, hinge.y)}L${round(radius)} 0M${p(hinge.x, hinge.y)}L${p(top.x, top.y)}`);
    this.element.replaceChildren(guide, this.hit, this.body, needle, lead, hingeDot, center);
  }
}
