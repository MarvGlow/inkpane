/** Größe in beliebiger Einheit (PDF-Punkte oder CSS-Pixel, je nach Verwendung). */
export interface Size {
  width: number;
  height: number;
}

/** Positionen aller Seiten in CSS-Pixeln, untereinander und horizontal zentriert. */
export interface PageLayout {
  tops: number[];
  lefts: number[];
  widths: number[];
  heights: number[];
  /** Gesamtbreite und -höhe des scrollbaren Inhalts */
  width: number;
  height: number;
}

export interface LayoutOptions {
  gap: number;
  padding: number;
  /** Mindestbreite des Inhalts (in der Regel die sichtbare Breite) */
  minWidth: number;
}

/** Legt Seiten der Größe `sizes` (bereits in CSS-Pixeln) untereinander an. */
export function layoutPages(sizes: readonly Size[], options: LayoutOptions): PageLayout {
  const { gap, padding, minWidth } = options;
  const widths = sizes.map((s) => s.width);
  const heights = sizes.map((s) => s.height);
  const maxWidth = widths.reduce((max, w) => Math.max(max, w), 0);
  const width = Math.max(minWidth, maxWidth + 2 * padding);

  const tops: number[] = [];
  const lefts: number[] = [];
  let y = padding;
  for (let i = 0; i < sizes.length; i++) {
    tops.push(y);
    lefts.push(Math.round((width - widths[i]!) / 2));
    y += heights[i]! + (i < sizes.length - 1 ? gap : 0);
  }
  return { tops, lefts, widths, heights, width, height: y + padding };
}

/** Index der letzten Seite, deren Oberkante bei oder oberhalb von `y` liegt (binäre Suche). */
export function pageIndexAt(layout: PageLayout, y: number): number {
  const { tops } = layout;
  if (tops.length === 0) return -1;
  let lo = 0;
  let hi = tops.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tops[mid]! <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Erste und letzte Seite, die den Bereich `[top, bottom]` berühren, oder `null`. */
export function pagesInRange(layout: PageLayout, top: number, bottom: number): [number, number] | null {
  const count = layout.tops.length;
  if (count === 0 || bottom < top) return null;
  let first = pageIndexAt(layout, top);
  // Liegt `top` in der Lücke unterhalb einer Seite, beginnt der Bereich mit der nächsten
  if (layout.tops[first]! + layout.heights[first]! < top) first++;
  const last = pageIndexAt(layout, bottom);
  if (first > last || first >= count) return null;
  return [first, last];
}

/** Die Seite mit dem größten sichtbaren Anteil im Bereich `[top, bottom]`. */
export function mostVisiblePage(layout: PageLayout, top: number, bottom: number): number {
  const range = pagesInRange(layout, top, bottom);
  if (!range) return Math.max(0, Math.min(layout.tops.length - 1, pageIndexAt(layout, top)));
  let best = range[0];
  let bestVisible = -1;
  for (let i = range[0]; i <= range[1]; i++) {
    const pageTop = layout.tops[i]!;
    const visible = Math.min(bottom, pageTop + layout.heights[i]!) - Math.max(top, pageTop);
    if (visible > bestVisible + 0.5) {
      best = i;
      bestVisible = visible;
    }
  }
  return best;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Neue Scrollposition nach einem Layoutwechsel (z. B. Zoom): Der Inhaltspunkt, der vorher an
 * der Stelle `focusBefore` im sichtbaren Bereich lag, liegt danach an `focusAfter`.
 * Verankert wird an der Seite unter dem Punkt, damit feste Abstände nicht verfälschen.
 */
export function anchoredScroll(
  before: PageLayout,
  after: PageLayout,
  scroll: Point,
  focusBefore: Point,
  focusAfter: Point = focusBefore,
): Point {
  const contentX = scroll.x + focusBefore.x;
  const contentY = scroll.y + focusBefore.y;
  const page = pageIndexAt(before, contentY);
  if (page < 0 || page >= after.tops.length) return { x: scroll.x, y: scroll.y };

  const newX = mapAxis(contentX, before.lefts[page]!, before.widths[page]!, after.lefts[page]!, after.widths[page]!);
  const newY = mapAxis(contentY, before.tops[page]!, before.heights[page]!, after.tops[page]!, after.heights[page]!);
  return { x: Math.max(0, newX - focusAfter.x), y: Math.max(0, newY - focusAfter.y) };
}

/** Innerhalb der Seite proportional, im Rand daneben mit festem Pixelabstand zur Seitenkante. */
function mapAxis(value: number, start: number, length: number, newStart: number, newLength: number): number {
  if (value < start) return newStart - (start - value);
  if (value > start + length) return newStart + newLength + (value - start - length);
  return newStart + ((value - start) / length) * newLength;
}
