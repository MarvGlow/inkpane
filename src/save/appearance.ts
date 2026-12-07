import { renderPoints, tangentQuad, type RenderPoint } from '../ink/draw';
import { POINT_STRIDE, widthAt, type Stroke } from '../ink/stroke';
import { objectBounds, objectFrame, objectGeometry, objectLineWidth, objectPalette, type PageObject, type PathCmd } from '../ink/objects';

/**
 * Umrechnung der Striche in PDF-Anmerkungen: Geometrie und Inhalt des Erscheinungsbilds
 * (Appearance Stream). Ohne pdf-lib, damit es testbar bleibt und im Worker wie im Test läuft.
 */

/** Affine Matrix [a, b, c, d, e, f] wie in PDF: x' = a·x + c·y + e, y' = b·x + d·y + f */
export type Matrix = readonly [number, number, number, number, number, number];

export function invertMatrix(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0) throw new Error('Matrix nicht invertierbar');
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export function applyMatrix(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Erst `inner`, dann `outer` anwenden. */
export function multiplyMatrix(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [p, q, r, s, t, u] = inner;
  return [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f];
}

/**
 * Geometrie eines Objekts und die Abbildung dafür ins PDF: bei gedrehten Objekten der aufrechte
 * Rahmen samt Drehung, sonst das Objekt selbst mit `toPdf`.
 */
function objectSpace(obj: PageObject, toPdf: Matrix): { local: PageObject; m: Matrix } {
  const frame = objectFrame(obj);
  return frame ? { local: frame.local, m: multiplyMatrix(toPdf, frame.matrix) } : { local: obj, m: toPdf };
}

/** Längenfaktor der Matrix (Seiten werden nur gedreht und gleichmäßig skaliert). */
export function matrixScale(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

/** Eine fertig umgerechnete Anmerkung: alles in PDF-Nutzerkoordinaten der Seite. */
export interface InkAnnotationData {
  tool: Stroke['tool'];
  /** Farbe 0–1 */
  rgb: [number, number, number];
  /** Grundbreite in Nutzerkoordinaten */
  width: number;
  /** [x1, y1, x2, y2] */
  rect: [number, number, number, number];
  /** Punktfolge für /InkList */
  inkList: number[];
  /** Inhalt des Erscheinungsbilds (Koordinaten = Nutzerkoordinaten) */
  content: string;
  /** Gefüllte Form: Das Erscheinungsbild braucht den Grafikzustand /GS1 (Deckkraft der Füllung) */
  fill: boolean;
}

/** Feinheit der geglätteten Mittellinie: Punktabstand höchstens 2 / OVERSAMPLE PDF-Punkte */
const OVERSAMPLE = 4;
/** Kreis aus vier Bézierkurven */
const KAPPA = 0.5522847498;
/** Mindestabstand (PDF-Punkte) der Umrisspunkte im Erscheinungsbild */
const MIN_SPACING = 0.8;
/** Ab diesem Knick (Bogenmaß, ≈ 6°) bekommt ein Punkt einen Kreis */
const MAX_TURN = 0.1;

export function hexToRgb(color: string): [number, number, number] {
  const n = Number.parseInt(color.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Zahl für den Inhaltsstrom: höchstens drei Nachkommastellen, ohne überflüssige Nullen. */
export function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Baut die Anmerkung für einen Strich. `toPdf` rechnet Seitenkoordinaten der Anzeige
 * (PDF-Punkte, Ursprung oben links, Drehung angewandt) in Nutzerkoordinaten um – die Umkehrung
 * der PDF.js-Viewport-Matrix bei Maßstab 1.
 */
export function strokeToAnnotation(stroke: Stroke, toPdf: Matrix): InkAnnotationData | null {
  if (stroke.points.length < POINT_STRIDE) return null;
  const scale = matrixScale(toPdf);
  const rgb = hexToRgb(stroke.color);
  const color = rgb.map(num).join(' ');

  // Geglättete Mittellinie wie auf dem Bildschirm (in Anzeige-Punkten)
  const points = renderPoints(stroke, OVERSAMPLE).map((p) => ({ x: p.x / OVERSAMPLE, y: p.y / OVERSAMPLE, r: p.r / OVERSAMPLE }));
  const constantWidth = stroke.tool === 'highlighter' || stroke.spread === 0;

  let body: string;
  if (constantWidth) {
    const lineWidth = widthAt(stroke, 0.5) * scale;
    if (points.length === 1) {
      body = `${color} rg\n${circle(points[0]!.x, points[0]!.y, lineWidth / scale / 2, toPdf)}f\n`;
    } else {
      const path = points
        .map((p, i) => {
          const [x, y] = applyMatrix(toPdf, p.x, p.y);
          return `${num(x)} ${num(y)} ${i === 0 ? 'm' : 'l'}`;
        })
        .join('\n');
      body = `${color} RG\n${num(lineWidth)} w 1 J 1 j\n${path}\nS\n`;
    }
  } else {
    body = `${color} rg\n${outline(points, toPdf)}f\n`;
  }

  // Grenzen aus der tatsächlichen Form (inklusive halber Breite)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const halfConstant = constantWidth ? widthAt(stroke, 0.5) / 2 : 0;
  for (const p of points) {
    const [x, y] = applyMatrix(toPdf, p.x, p.y);
    const r = (constantWidth ? halfConstant : p.r) * scale;
    minX = Math.min(minX, x - r);
    minY = Math.min(minY, y - r);
    maxX = Math.max(maxX, x + r);
    maxY = Math.max(maxY, y + r);
  }
  const pad = 1;
  const rect: [number, number, number, number] = [minX - pad, minY - pad, maxX + pad, maxY + pad];

  const inkList: number[] = [];
  for (let i = 0; i < stroke.points.length; i += POINT_STRIDE) {
    const [x, y] = applyMatrix(toPdf, stroke.points[i]!, stroke.points[i + 1]!);
    inkList.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
  }

  // Gefüllte Form: Fläche halbtransparent (/GS1) unter der Kontur
  const fill = stroke.shape?.fill === true && points.length > 2;
  if (fill) {
    const area = points
      .map((p, i) => {
        const [x, y] = applyMatrix(toPdf, p.x, p.y);
        return `${num(x)} ${num(y)} ${i === 0 ? 'm' : 'l'}`;
      })
      .join('\n');
    body = `q /GS1 gs\n${color} rg\n${area}\nh f\nQ\n${body}`;
  }

  const content = stroke.tool === 'highlighter' ? `/GS0 gs\n${body}` : body;
  return { tool: stroke.tool, rgb, width: widthAt(stroke, 0.5) * scale, rect, inkList, content, fill };
}

/** Kreis als Pfad (Anzeige-Koordinaten → Nutzerkoordinaten), im Umlaufsinn von `arc` auf dem Bildschirm. */
function circle(cx: number, cy: number, r: number, m: Matrix): string {
  const k = KAPPA * r;
  const pt = (x: number, y: number): string => {
    const [px, py] = applyMatrix(m, x, y);
    return `${num(px)} ${num(py)}`;
  };
  return (
    `${pt(cx + r, cy)} m\n` +
    `${pt(cx + r, cy + k)} ${pt(cx + k, cy + r)} ${pt(cx, cy + r)} c\n` +
    `${pt(cx - k, cy + r)} ${pt(cx - r, cy + k)} ${pt(cx - r, cy)} c\n` +
    `${pt(cx - r, cy - k)} ${pt(cx - k, cy - r)} ${pt(cx, cy - r)} c\n` +
    `${pt(cx + k, cy - r)} ${pt(cx + r, cy - k)} ${pt(cx + r, cy)} c\nh\n`
  );
}

/**
 * Umriss mit wechselnder Breite wie `outlinePath` auf dem Bildschirm: Kreise an allen Punkten
 * plus Trapeze entlang der äußeren Tangenten, alle im selben Umlaufsinn (Füllregel nonzero).
 * Punkte, die fast auf dem vorigen liegen, werden ausgelassen, um die Datei klein zu halten.
 */
export function outline(points: readonly RenderPoint[], m: Matrix): string {
  const kept: RenderPoint[] = [];
  for (const p of points) {
    const last = kept[kept.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN_SPACING && Math.abs(p.r - last.r) < 0.05) continue;
    kept.push(p);
  }
  const lastPoint = points[points.length - 1];
  if (lastPoint && kept[kept.length - 1] !== lastPoint) {
    if (kept.length > 1 && Math.hypot(lastPoint.x - kept[kept.length - 1]!.x, lastPoint.y - kept[kept.length - 1]!.y) < MIN_SPACING / 2) kept.pop();
    kept.push(lastPoint);
  }

  // Kreise nur an den Enden und dort, wo zwischen den Trapezen sichtbare Lücken entstünden
  // (Knick oder Breitenwechsel); auf geraden Stücken schließen die Trapeze lückenlos aneinander.
  let out = '';
  for (let i = 0; i < kept.length; i++) {
    const p = kept[i]!;
    const prev = kept[i - 1];
    const next = kept[i + 1];
    let needed = !prev || !next;
    if (!needed && prev && next) {
      const a1 = Math.atan2(p.y - prev.y, p.x - prev.x);
      const a2 = Math.atan2(next.y - p.y, next.x - p.x);
      let turn = Math.abs(a2 - a1);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      needed = turn > MAX_TURN || Math.abs(p.r - prev.r) > 0.03 || Math.abs(next.r - p.r) > 0.03;
    }
    if (needed) out += circle(p.x, p.y, p.r, m);
  }
  for (let i = 1; i < kept.length; i++) {
    const quad = tangentQuad(kept[i - 1]!, kept[i]!);
    if (!quad) continue;
    for (let k = 0; k < 8; k += 2) {
      const [x, y] = applyMatrix(m, quad[k]!, quad[k + 1]!);
      out += `${num(x)} ${num(y)} ${k === 0 ? 'm' : 'l'}\n`;
    }
    out += 'h\n';
  }
  return out;
}

/** Ein Standardobjekt als PDF-Anmerkung (Quadrat-Anmerkung mit eigenem Erscheinungsbild). */
export interface ObjectAnnotationData {
  /** [x1, y1, x2, y2] in Nutzerkoordinaten */
  rect: [number, number, number, number];
  /** Randfarbe bzw. Flächenfarbe (0–1) für /C und /IC */
  line: [number, number, number];
  interior: [number, number, number];
  lineWidth: number;
  /** Inhalt des Erscheinungsbilds; Schrift (falls nötig) heißt /F1 (Helvetica-Bold) */
  content: string;
  hasText: boolean;
}

/** Pfad eines Objekts für den Inhaltsstrom (Anzeige-Koordinaten → Nutzerkoordinaten). */
function objectPath(path: readonly PathCmd[], m: Matrix): string {
  let out = '';
  const pt = (x: number, y: number): string => {
    const [px, py] = applyMatrix(m, x, y);
    return `${num(px)} ${num(py)}`;
  };
  for (const cmd of path) {
    if (cmd.op === 'M') out += `${pt(cmd.x, cmd.y)} m\n`;
    else if (cmd.op === 'L') out += `${pt(cmd.x, cmd.y)} l\n`;
    else if (cmd.op === 'C') out += `${pt(cmd.x1, cmd.y1)} ${pt(cmd.x2, cmd.y2)} ${pt(cmd.x, cmd.y)} c\n`;
    else out += 'h\n';
  }
  return out;
}

/** Text für einen PDF-String (Klammern und Backslash maskiert, nur WinAnsi-Zeichen). */
function pdfText(text: string): string {
  return text.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?');
}

/**
 * Baut die Anmerkung für ein Standardobjekt aus derselben Geometrie wie auf dem Bildschirm.
 * Ränder werden mit runden Ecken gezeichnet; der Kopf der Aufgabe bekommt Text in Helvetica-Bold
 * (Standardschrift, nicht eingebettet).
 */
export function objectToAnnotation(obj: PageObject, toPdf: Matrix): ObjectAnnotationData {
  const scale = matrixScale(toPdf);
  const { local, m } = objectSpace(obj, toPdf);
  const geometry = objectGeometry(local);
  let content = '1 J 1 j\n';
  for (const part of geometry.parts) {
    const path = objectPath(part.path, m);
    if (part.fill) content += `${hexToRgb(part.fill).map(num).join(' ')} rg\n`;
    if (part.stroke) content += `${hexToRgb(part.stroke).map(num).join(' ')} RG\n${num((part.lineWidth ?? 1) * scale)} w\n`;
    // Fläche und Rand, nur Fläche oder nur Rand
    const op = part.fill && part.stroke ? 'B' : part.fill ? 'f' : 'S';
    content += `${path}${op}\n`;
  }
  const text = geometry.text;
  if (text) {
    // Textrichtung (x nach rechts, Glyphen nach oben) wie im Objekt auf der angezeigten Seite
    const [ox, oy] = applyMatrix(m, 0, 0);
    const [ax, ay] = applyMatrix(m, 1, 0);
    const [bx, by] = applyMatrix(m, 0, -1);
    const [ex, ey] = applyMatrix(m, text.x, text.y);
    const tm = [ax - ox, ay - oy, bx - ox, by - oy, ex, ey].map(num).join(' ');
    content += `BT\n${hexToRgb(text.color).map(num).join(' ')} rg\n/F1 ${num(text.size)} Tf\n${tm} Tm\n(${pdfText(text.text)}) Tj\nET\n`;
  }
  const b = objectBounds(obj);
  const corners = [
    applyMatrix(toPdf, b.minX, b.minY),
    applyMatrix(toPdf, b.maxX, b.minY),
    applyMatrix(toPdf, b.minX, b.maxY),
    applyMatrix(toPdf, b.maxX, b.maxY),
  ];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const palette = objectPalette(obj.color);
  return {
    rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    line: hexToRgb(palette.line),
    interior: hexToRgb(palette.value),
    lineWidth: objectLineWidth(obj) * scale,
    content,
    hasText: text !== null,
  };
}

/** Ein eingefügtes Bild als Anmerkung: Rechteck und Inhalt des Erscheinungsbilds (Bild `/Im0`). */
export interface ImageAnnotationData {
  rect: [number, number, number, number];
  content: string;
}

/**
 * Erscheinungsbild eines eingefügten Bilds: Das Bild (Einheitsquadrat, Ursprung unten links)
 * wird auf sein Rechteck der angezeigten Seite abgebildet – auch auf gedrehten Seiten. Ein
 * gedrehtes Bild steht aufrecht in seinem Rahmen; die Drehung steckt in der Matrix.
 */
export function imageToAnnotation(obj: PageObject, toPdf: Matrix): ImageAnnotationData {
  const { local, m } = objectSpace(obj, toPdf);
  const cm = unitSquareTo(m, local);
  const { x, y, w, h } = obj;
  const corners = [applyMatrix(toPdf, x, y), applyMatrix(toPdf, x + w, y), applyMatrix(toPdf, x, y + h), applyMatrix(toPdf, x + w, y + h)];
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  return {
    rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    content: `q\n${cm.map(num).join(' ')} cm\n/Im0 Do\nQ\n`,
  };
}

/** Matrix, die das Einheitsquadrat (Ursprung unten links) auf das Rechteck `r` abbildet, dann `m`. */
function unitSquareTo(m: Matrix, r: { x: number; y: number; w: number; h: number }): number[] {
  const [a, b, c, d, e, f] = m;
  const { x, y, w, h } = r;
  // (u, v) → Anzeige (x + u·w, y + h − v·h) → PDF
  return [a * w, b * w, -c * h, -d * h, a * x + c * (y + h) + e, b * x + d * (y + h) + f];
}
