import { MAX_CANVAS_PIXELS } from './render-page';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Nachgeschärfter Ausschnitt einer Seite */
export interface DetailRegion {
  /** Ausschnitt in Geräte-Pixeln der mit `scale` gerenderten Seite (ganzzahlig) */
  clip: Rect;
  /** Lage des Ausschnitts in CSS-Pixeln relativ zur linken oberen Ecke der Seite */
  css: Rect;
}

/**
 * Ob eine Seite dieser CSS-Größe nur mit verringerter Auflösung gerendert wird (Canvas-Grenze
 * `MAX_CANVAS_PIXELS`) und deshalb einen scharfen Ausschnitt braucht.
 */
export function needsDetail(cssWidth: number, cssHeight: number, devicePixelRatio: number): boolean {
  return cssWidth * cssHeight * devicePixelRatio * devicePixelRatio > MAX_CANVAS_PIXELS * 1.02;
}

/**
 * Sichtbarer Teil einer Seite (plus `margin` × Ansichtsgröße Vorrat in jede Richtung, damit
 * kleines Scrollen scharf bleibt) als Ausschnitt in Geräte-Pixeln. `page` und `view` in
 * CSS-Pixeln im selben Koordinatensystem (Scrollfläche). Der Vorrat wird verkleinert, falls der
 * Ausschnitt sonst die Canvas-Grenze überschreitet. `null`, wenn die Seite nicht sichtbar ist.
 */
export function detailRegion(page: Rect, view: Rect, devicePixelRatio: number, margin = 0.15): DetailRegion | null {
  const visible = intersect(page, view);
  if (!visible) return null;
  let m = margin;
  for (;;) {
    const grown = intersect(page, {
      left: visible.left - view.width * m,
      top: visible.top - view.height * m,
      width: visible.width + 2 * view.width * m,
      height: visible.height + 2 * view.height * m,
    })!;
    const left = Math.floor((grown.left - page.left) * devicePixelRatio);
    const top = Math.floor((grown.top - page.top) * devicePixelRatio);
    const right = Math.ceil((grown.left + grown.width - page.left) * devicePixelRatio);
    const bottom = Math.ceil((grown.top + grown.height - page.top) * devicePixelRatio);
    const clip = { left, top, width: right - left, height: bottom - top };
    if (clip.width * clip.height <= MAX_CANVAS_PIXELS || m === 0) {
      return {
        clip,
        css: {
          left: left / devicePixelRatio,
          top: top / devicePixelRatio,
          width: clip.width / devicePixelRatio,
          height: clip.height / devicePixelRatio,
        },
      };
    }
    m = m > 0.01 ? m / 2 : 0;
  }
}

/** Ob `outer` den Bereich `inner` ganz enthält (CSS-Pixel, kleine Rundungstoleranz). */
export function covers(outer: Rect, inner: Rect): boolean {
  const e = 0.5;
  return (
    outer.left <= inner.left + e &&
    outer.top <= inner.top + e &&
    outer.left + outer.width >= inner.left + inner.width - e &&
    outer.top + outer.height >= inner.top + inner.height - e
  );
}

export function intersect(a: Rect, b: Rect): Rect | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}
