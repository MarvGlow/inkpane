import { describe, expect, it } from 'vitest';
import { choosePaste, clipHtml, clipTokenFromHtml, newClipToken, pixelsMatch, type ElementClip } from './element-clipboard';
import { createImageObject, createObject, type PageObject } from './objects';
import { copyElements, imageAt, pasteElements, pasteTransform, selectionBounds, strokeAt, tapSelection } from './selection';
import { createStroke, type Stroke } from './stroke';
import { isImageFile } from './images';

const A4 = { width: 595, height: 842 };

function pen(points: [number, number][]): Stroke {
  const s = createStroke('pen', '#1d4ed8', 2);
  s.points = points.flatMap(([x, y]) => [x, y, 0.5]);
  return s;
}

function clip(overrides: Partial<ElementClip> = {}): ElementClip {
  return { token: newClipToken(), elements: [], image: null, marked: true, ...overrides };
}

const storedImage = { id: 'a'.repeat(32), type: 'image/png' as const, width: 10, height: 10, blob: new Blob() };

describe('Kennung in der Zwischenablage', () => {
  it('ist zufällig und 32 Hex-Zeichen lang', () => {
    const a = newClipToken();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(newClipToken()).not.toBe(a);
  });

  it('steht im HTML und lässt sich wieder lesen – auch mit Rahmen wie aus der Windows-Zwischenablage', () => {
    const token = newClipToken();
    expect(clipTokenFromHtml(clipHtml(token))).toBe(token);
    const wrapped = `<html><body><!--StartFragment-->${clipHtml(token)}<!--EndFragment--></body></html>`;
    expect(clipTokenFromHtml(wrapped)).toBe(token);
    expect(clipTokenFromHtml('<p>Hallo</p>')).toBeNull();
    expect(clipTokenFromHtml(null)).toBeNull();
  });
});

describe('Was Strg+V einfügt (zuletzt Kopiertes)', () => {
  const never = (): Promise<boolean> => Promise.reject(new Error('nicht gefragt'));

  it('Kennung passt: die Inkpane-Auswahl', async () => {
    const c = clip();
    expect(await choosePaste(c, { token: c.token, hasImage: false, sameImage: never })).toBe('clip');
  });

  it('danach anderswo ein Bild kopiert: das Bild', async () => {
    const c = clip();
    expect(await choosePaste(c, { token: null, hasImage: true, sameImage: never })).toBe('image');
  });

  it('fremde Kennung (anderes Inkpane-Fenster bzw. nach Neustart): ohne Bild nichts', async () => {
    expect(await choosePaste(clip(), { token: newClipToken(), hasImage: false, sameImage: never })).toBe('none');
    expect(await choosePaste(null, { token: newClipToken(), hasImage: false, sameImage: never })).toBe('none');
  });

  it('nach einem Neustart gilt die Zwischenablage', async () => {
    expect(await choosePaste(null, { token: null, hasImage: true, sameImage: never })).toBe('image');
    expect(await choosePaste(null, { token: null, hasImage: false, sameImage: never })).toBe('none');
  });

  it('kopiertes Bild wird an seinen Bildpunkten erkannt (Strg+V sieht das eigene Format nicht)', async () => {
    const c = clip({ image: storedImage });
    expect(await choosePaste(c, { token: null, hasImage: true, sameImage: () => Promise.resolve(true) })).toBe('clip');
    expect(await choosePaste(c, { token: null, hasImage: true, sameImage: () => Promise.resolve(false) })).toBe('image');
  });

  it('Kennung konnte nicht geschrieben werden: ohne Bild die Inkpane-Auswahl', async () => {
    const c = clip({ marked: false });
    expect(await choosePaste(c, { token: null, hasImage: false, sameImage: never })).toBe('clip');
    expect(await choosePaste(c, { token: null, hasImage: true, sameImage: never })).toBe('image');
  });
});

describe('Bildvergleich', () => {
  it('erlaubt kleine Rundungsabweichungen, keine echten Unterschiede', () => {
    const a = [10, 20, 30, 255, 0, 0, 0, 0];
    expect(pixelsMatch(a, [12, 19, 30, 254, 99, 99, 99, 0])).toBe(true);
    expect(pixelsMatch(a, [40, 20, 30, 255, 0, 0, 0, 0])).toBe(false);
    expect(pixelsMatch(a, [10, 20, 30, 255, 0, 0, 0, 200])).toBe(false);
    expect(pixelsMatch(a, [10, 20, 30, 255])).toBe(false);
  });
});

describe('Einfügen einer kopierten Auswahl', () => {
  it('mittig um die Stelle, Größe wie das Original, neue IDs obenauf in gleicher Reihenfolge', () => {
    const a = pen([[10, 10], [50, 30]]);
    const note = createObject('note', { x: 20, y: 20, w: 60, h: 40 });
    const b = pen([[30, 30], [70, 50]]);
    const before = selectionBounds([a, note, b])!;
    const copies = pasteElements([a, note, b], { x: 300, y: 400 }, A4);
    expect(copies).toHaveLength(3);
    expect(copies.map((c) => c.id)).not.toContain(a.id);
    expect(copies[0]!.z).toBeLessThan(copies[1]!.z);
    expect(copies[1]!.z).toBeLessThan(copies[2]!.z);
    expect(copies[2]!.z).toBeGreaterThan(b.z);
    const after = selectionBounds(copies)!;
    expect(after.maxX - after.minX).toBeCloseTo(before.maxX - before.minX, 6);
    expect((after.minX + after.maxX) / 2).toBeCloseTo(300, 6);
    expect((after.minY + after.maxY) / 2).toBeCloseTo(400, 6);
    expect((copies[1] as PageObject).w).toBe(60);
    // Original unverändert
    expect(a.points[0]).toBe(10);
  });

  it('bleibt auf der Seite (z. B. am Rand eingefügt)', () => {
    const s = pen([[0, 0], [100, 100]]);
    const t = pasteTransform(selectionBounds([s])!, { x: 590, y: 5 }, A4);
    expect(t.scale).toBe(1);
    const copy = copyElements([s], t);
    const b = selectionBounds(copy)!;
    expect(b.maxX).toBeLessThanOrEqual(A4.width + 1e-9);
    expect(b.minY).toBeGreaterThanOrEqual(-1e-9);
  });

  it('wird nur verkleinert, wenn die Auswahl größer als die Seite ist (A4 hoch → 16:9)', () => {
    const tall = pen([[10, 10], [10, 800]]);
    const t = pasteTransform(selectionBounds([tall])!, { x: 480, y: 270 }, { width: 960, height: 540 });
    expect(t.scale).toBeLessThan(1);
    const b = selectionBounds(copyElements([tall], t))!;
    expect(b.maxY - b.minY).toBeLessThanOrEqual(540);
    expect(b.minY).toBeGreaterThanOrEqual(0);
  });

  it('ein Bild behält Kennung, Größe und Drehung', () => {
    const img = { ...createImageObject('b'.repeat(32), { x: 100, y: 100, w: 200, h: 150 }), rotation: 90 as const };
    const [copy] = pasteElements([img], { x: 300, y: 300 }, A4) as PageObject[];
    expect(copy!.image).toBe(img.image);
    expect(copy!.w).toBe(200);
    expect(copy!.h).toBe(150);
    expect(copy!.rotation).toBe(90);
    expect(copy!.id).not.toBe(img.id);
  });
});

describe('Bilder einzeln wählen', () => {
  const image = createImageObject('c'.repeat(32), { x: 100, y: 100, w: 200, h: 200 });
  const note = pen([[150, 150], [250, 160]]);
  const elements = [image, note];

  it('Antippen eines Bilds wählt nur das Bild, nicht die Notizen darauf', () => {
    expect(tapSelection(elements, strokeAt(elements, 120, 280, 4))).toEqual([image.id]);
  });

  it('Antippen eines anderen Objekts wählt es weiterhin samt Schrift', () => {
    const obj = createObject('note', { x: 300, y: 300, w: 100, h: 100 });
    const text = pen([[320, 320], [380, 330]]);
    const all = [obj, text];
    expect(tapSelection(all, strokeAt(all, 310, 390, 4))).toEqual([obj.id, text.id]);
    expect(tapSelection(all, null)).toEqual([]);
  });

  it('Bild unter der Stelle (für Rechtsklick und langes Drücken); Striche zählen nicht', () => {
    expect(imageAt(elements, 200, 155)?.id).toBe(image.id);
    expect(imageAt(elements, 50, 50)).toBeNull();
    // Ein Notizzettel über dem Bild verdeckt es
    const cover = createObject('note', { x: 90, y: 90, w: 50, h: 50 });
    expect(imageAt([...elements, cover], 110, 110)).toBeNull();
  });
});

describe('Bilddateien', () => {
  it('PNG, JPEG, WebP und GIF nach Art oder Endung', () => {
    expect(isImageFile('foto.JPG', '')).toBe(true);
    expect(isImageFile('x', 'image/webp')).toBe(true);
    expect(isImageFile('anim.gif', 'image/gif')).toBe(true);
    expect(isImageFile('dok.pdf', 'application/pdf')).toBe(false);
    expect(isImageFile('bild.svg', 'image/svg+xml')).toBe(false);
  });
});
