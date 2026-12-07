/**
 * Zeichnen von Seiteninhalten mit Objekten (Etappe 11). Ohne Objekte bleibt alles wie bisher:
 * Textmarker auf eigener Ebene (multiplizierend, halbtransparent), Stift darüber.
 *
 * Objekte müssen ältere Striche abdecken – auch Textmarker – und neuere Striche liegen auf ihnen.
 * Deshalb kommen Textmarker-Striche, die **unter** dem untersten Objekt liegen, wie bisher auf die
 * Textmarker-Ebene (das Objekt auf der Stift-Ebene deckt sie ab). Alles ab dem untersten Objekt wird
 * in Zeichenreihenfolge auf die Stift-Ebene gezeichnet; aufeinanderfolgende Textmarker-Striche
 * dort werden erst deckend auf eine Hilfsfläche gemalt und dann halbtransparent multiplizierend
 * (dunkle Seiten: aufhellend) übertragen – so sehen sie aus wie auf der Textmarker-Ebene.
 */
import { drawStroke } from './draw';
import { isPageObject, objectFrame, objectGeometry, type InkElement, type PageObject, type PathCmd } from './objects';
import { DARK_PAGE_FILTER, darkInkColor } from './page-theme';
import { imageStore } from './images';
import { strokeBounds, type Stroke } from './stroke';
import { HIGHLIGHTER_OPACITY } from './tools';

export interface LayerSplit {
  /** Textmarker-Striche unter dem untersten Objekt (bzw. alle, wenn es keine Objekte gibt) */
  under: Stroke[];
  /** Alles andere in Zeichenreihenfolge: Stiftstriche, Objekte, Textmarker über einem Objekt */
  over: InkElement[];
  hasObjects: boolean;
}

/** Verteilt die Elemente einer Seite (in Zeichenreihenfolge) auf Textmarker- und Stift-Ebene. */
export function splitLayers(elements: readonly InkElement[]): LayerSplit {
  const first = elements.findIndex(isPageObject);
  const under: Stroke[] = [];
  const over: InkElement[] = [];
  elements.forEach((element, index) => {
    if (!isPageObject(element) && element.tool === 'highlighter' && (first < 0 || index < first)) under.push(element);
    else over.push(element);
  });
  return { under, over, hasObjects: first >= 0 };
}

function toPath2D(path: readonly PathCmd[], scale: number): Path2D {
  const out = new Path2D();
  for (const cmd of path) {
    if (cmd.op === 'M') out.moveTo(cmd.x * scale, cmd.y * scale);
    else if (cmd.op === 'L') out.lineTo(cmd.x * scale, cmd.y * scale);
    else if (cmd.op === 'C') out.bezierCurveTo(cmd.x1 * scale, cmd.y1 * scale, cmd.x2 * scale, cmd.y2 * scale, cmd.x * scale, cmd.y * scale);
    else out.closePath();
  }
  return out;
}

/** Zeichnet ein Objekt. `dark`: Farben wie auf einer dunkel dargestellten Seite. */
export function drawObject(ctx: CanvasRenderingContext2D, obj: PageObject, scale: number, dark = false): void {
  const frame = objectFrame(obj);
  if (frame) {
    // Gedreht (Seite gedreht): aufrecht im eigenen Rahmen zeichnen, dann auf die Seite abbilden
    const [a, b, c, d, e, f] = frame.matrix;
    ctx.save();
    ctx.transform(a, b, c, d, e * scale, f * scale);
    drawObject(ctx, frame.local, scale, dark);
    ctx.restore();
    return;
  }
  if (obj.kind === 'image') {
    drawImageObject(ctx, obj, scale, dark);
    return;
  }
  const color = (c: string): string => (dark ? darkInkColor(c) : c);
  const geometry = objectGeometry(obj);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const part of geometry.parts) {
    const path = toPath2D(part.path, scale);
    if (part.fill) {
      ctx.fillStyle = color(part.fill);
      ctx.fill(path);
    }
    if (part.stroke) {
      ctx.strokeStyle = color(part.stroke);
      ctx.lineWidth = Math.max(0.5, (part.lineWidth ?? 1) * scale);
      ctx.stroke(path);
    }
  }
  const text = geometry.text;
  if (text) {
    ctx.fillStyle = color(text.color);
    ctx.font = `bold ${text.size * scale}px "Segoe UI", Arial, Helvetica, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(text.text, text.x * scale, text.y * scale);
  }
  ctx.restore();
}

/**
 * Zeichnet ein eingefügtes Bild. Auf dunklen Seiten wird es wie die Bilder im PDF umgekehrt
 * (gleicher Filter wie die Seite). Solange es noch dekodiert wird, steht eine helle Fläche da.
 */
function drawImageObject(ctx: CanvasRenderingContext2D, obj: PageObject, scale: number, dark: boolean): void {
  const x = obj.x * scale;
  const y = obj.y * scale;
  const w = obj.w * scale;
  const h = obj.h * scale;
  const bitmap = obj.image ? imageStore.bitmap(obj.image) : undefined;
  ctx.save();
  if (bitmap) {
    if (dark) ctx.filter = DARK_PAGE_FILTER;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, x, y, w, h);
  } else {
    ctx.fillStyle = dark ? '#2a2f36' : '#eef1f4';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = dark ? '#59616b' : '#b8c0ca';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
  }
  ctx.restore();
}

let scratch: HTMLCanvasElement | null = null;

/**
 * Zeichnet Elemente in Zeichenreihenfolge auf `ctx` (Transformation: Einheit). Stiftstriche und
 * Objekte direkt, Folgen von Textmarker-Strichen über eine Hilfsfläche (siehe oben).
 */
export function drawComposite(ctx: CanvasRenderingContext2D, elements: readonly InkElement[], scale: number, dark = false): void {
  let run: Stroke[] = [];
  const flush = (): void => {
    if (run.length > 0) drawHighlightRun(ctx, run, scale, dark);
    run = [];
  };
  for (const element of elements) {
    if (isPageObject(element)) {
      flush();
      drawObject(ctx, element, scale, dark);
    } else if (element.tool === 'highlighter') {
      run.push(element);
    } else {
      flush();
      drawStroke(ctx, element, scale, dark ? darkInkColor(element.color) : element.color);
    }
  }
  flush();
  if (scratch) {
    // Hilfsfläche freigeben (kann so groß wie die Seite sein)
    scratch.width = 0;
    scratch.height = 0;
  }
}

function drawHighlightRun(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], scale: number, dark: boolean): void {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    const b = strokeBounds(stroke);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  const x = Math.max(0, Math.floor(minX * scale) - 2);
  const y = Math.max(0, Math.floor(minY * scale) - 2);
  const right = Math.min(ctx.canvas.width, Math.ceil(maxX * scale) + 2);
  const bottom = Math.min(ctx.canvas.height, Math.ceil(maxY * scale) + 2);
  const w = right - x;
  const h = bottom - y;
  if (w <= 0 || h <= 0) return;
  scratch ??= document.createElement('canvas');
  scratch.width = w;
  scratch.height = h;
  const sctx = scratch.getContext('2d');
  if (!sctx) return;
  sctx.setTransform(1, 0, 0, 1, -x, -y);
  for (const stroke of strokes) drawStroke(sctx, stroke, scale);
  ctx.save();
  ctx.globalAlpha = HIGHLIGHTER_OPACITY;
  ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
  ctx.drawImage(scratch, 0, 0, w, h, x, y, w, h);
  ctx.restore();
}
