import { isPageObject, type InkElement, type ObjectRotation, type PageObject } from './objects';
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
 * Alles dreht mit, wie bei einem gedrehten Blatt Papier. Striche Punkt für Punkt; Objekte und
 * Bilder bekommen ihre Drehung (`rotation`) und ihr gedrehtes Rechteck. Gibt neue Elemente mit
 * denselben IDs und derselben Zeichenreihenfolge zurück.
 */
export function rotateElements(elements: readonly InkElement[], size: Size, direction: 1 | -1): InkElement[] {
  return elements.map((element): InkElement => {
    if (isPageObject(element)) return rotateObject(element, size, direction);
    const points = [...element.points];
    for (let i = 0; i + 1 < points.length; i += POINT_STRIDE) {
      const p = rotatePoint(points[i]!, points[i + 1]!, size, direction);
      points[i] = p.x;
      points[i + 1] = p.y;
    }
    return { ...element, points, ...(element.shape ? { shape: { ...element.shape } } : {}) };
  });
}

function rotateObject(obj: PageObject, size: Size, direction: 1 | -1): PageObject {
  const a = rotatePoint(obj.x, obj.y, size, direction);
  const b = rotatePoint(obj.x + obj.w, obj.y + obj.h, size, direction);
  const angle = ((((obj.rotation ?? 0) + direction * 90) % 360) + 360) % 360;
  const rotated: PageObject = { ...obj, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: obj.h, h: obj.w };
  if (angle === 0) delete rotated.rotation;
  else rotated.rotation = angle as ObjectRotation;
  return rotated;
}
