import { isPageObject, type InkElement } from './objects';
import { POINT_STRIDE } from './stroke';

/** Seitengröße in PDF-Punkten, wie angezeigt */
interface Size {
  width: number;
  height: number;
}

/**
 * Lage eines Punkts, nachdem die Seite (Größe `size`, wie vor dem Drehen angezeigt) um 90°
 * gedreht wurde: `direction` 1 = nach rechts (im Uhrzeigersinn), −1 = nach links.
 */
export function rotatePoint(x: number, y: number, size: Size, direction: 1 | -1): { x: number; y: number } {
  return direction === 1 ? { x: size.height - y, y: x } : { x: y, y: size.width - x };
}

/**
 * Striche, Formen, Objekte und Bilder einer Seite für die um 90° gedrehte Seite (SPEC 3.13):
 * Striche und Formen drehen mit; Objekte und Bilder bleiben aufrecht, nur ihre Mitte dreht sich.
 * Passt ein Objekt danach nicht mehr ganz auf die Seite, wird es – soweit möglich – auf die Seite
 * geschoben. Gibt neue Elemente mit denselben IDs und derselben Zeichenreihenfolge zurück.
 */
export function rotateElements(elements: readonly InkElement[], size: Size, direction: 1 | -1): InkElement[] {
  const rotated: Size = { width: size.height, height: size.width };
  return elements.map((element): InkElement => {
    if (isPageObject(element)) {
      const center = rotatePoint(element.x + element.w / 2, element.y + element.h / 2, size, direction);
      return {
        ...element,
        x: fit(center.x - element.w / 2, element.w, rotated.width),
        y: fit(center.y - element.h / 2, element.h, rotated.height),
      };
    }
    const points = [...element.points];
    for (let i = 0; i + 1 < points.length; i += POINT_STRIDE) {
      const p = rotatePoint(points[i]!, points[i + 1]!, size, direction);
      points[i] = p.x;
      points[i + 1] = p.y;
    }
    return { ...element, points, ...(element.shape ? { shape: { ...element.shape } } : {}) };
  });
}

/** Linke bzw. obere Kante so, dass die Länge `length` in `0…limit` liegt (sofern sie passt). */
function fit(start: number, length: number, limit: number): number {
  if (length >= limit) return (limit - length) / 2;
  return Math.max(0, Math.min(limit - length, start));
}
