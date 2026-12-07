import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName, PDFStream } from 'pdf-lib';
import { base64ToBytes, bytesToBase64, IMAGE_ID_PATTERN, imageId, MAX_IMAGE_EDGE, scaledImageSize } from './images';
import { createImageObject, createObject, elementBounds, IMAGE_MAX_PAGE_SHARE, isImageObject, MIN_OBJECT_SIZE, placeImageRect } from './objects';
import { duplicateStrokes, selectInLasso, strokeAt, strokesOnObject, transformElement } from './selection';
import { createStroke, type Stroke } from './stroke';
import { InkDocument } from './ink-document';
import { coveredByObject } from './objects';
import { encodeInk, INK_DATA_VERSION, readInk, serializeInk, usedImageIds } from '../save/ink-data';
import { applyMatrix, imageToAnnotation, invertMatrix, type Matrix } from '../save/appearance';
import { stripInkpane, writeCopy, type ImagePayload, type PageInk } from '../save/pdf-writer';

/** 1 × 1 Bildpunkt, PNG mit Transparenz */
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const IMAGE = 'a'.repeat(32);
const A4 = { width: 595, height: 842 };

function pen(points: [number, number][]): Stroke {
  const s = createStroke('pen', '#1d4ed8', 2);
  s.points = points.flatMap(([x, y]) => [x, y, 0.5]);
  return s;
}

function imageCount(doc: PDFDocument): number {
  let n = 0;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFStream && object.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image')) n++;
  }
  return n;
}

function stamps(doc: PDFDocument, page: number): PDFDict[] {
  const annots = doc.getPage(page).node.Annots();
  if (!annots) return [];
  return annots
    .asArray()
    .map((ref) => doc.context.lookup(ref))
    .filter((d): d is PDFDict => d instanceof PDFDict && d.get(PDFName.of('Subtype')) === PDFName.of('Stamp'));
}

describe('Bilder: Größe und Lage', () => {
  it('verkleinert große Bilder auf die längste Kante', () => {
    expect(scaledImageSize(4000, 2000)).toEqual({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE / 2 });
    expect(scaledImageSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(scaledImageSize(0, 10)).toEqual({ width: 1, height: 10 });
  });

  it('setzt ein Bild in natürlicher Größe mittig, höchstens 70 % der Seite', () => {
    const small = placeImageRect(200, 100, { x: 300, y: 400 }, A4);
    expect(small).toEqual({ x: 225, y: 362.5, w: 150, h: 75 });
    const big = placeImageRect(3000, 1500, { x: 300, y: 400 }, A4);
    expect(big.w).toBeCloseTo(A4.width * IMAGE_MAX_PAGE_SHARE);
    expect(big.w / big.h).toBeCloseTo(2);
  });

  it('bleibt ganz auf der Seite und wird nicht winzig', () => {
    const edge = placeImageRect(400, 400, { x: 590, y: 5 }, A4);
    expect(edge.x + edge.w).toBeLessThanOrEqual(A4.width);
    expect(edge.y).toBe(0);
    const icon = placeImageRect(8, 16, { x: 100, y: 100 }, A4);
    expect(Math.min(icon.w, icon.h)).toBeCloseTo(MIN_OBJECT_SIZE);
    expect(icon.h / icon.w).toBeCloseTo(2);
  });

  it('hat keinen Rand; Grenzen sind das Rechteck', () => {
    const img = createImageObject(IMAGE, { x: 10, y: 20, w: 100, h: 50 });
    expect(isImageObject(img)).toBe(true);
    expect(isImageObject(createObject('note', { x: 0, y: 0, w: 10, h: 10 }))).toBe(false);
    expect(elementBounds(img)).toEqual({ minX: 9.5, minY: 19.5, maxX: 110.5, maxY: 70.5 });
  });
});

describe('Bilder: Kennung und Base64', () => {
  it('bildet eine feste Kennung aus den Daten', async () => {
    const bytes = base64ToBytes(PNG_BASE64)!;
    const id = await imageId(bytes);
    expect(id).toMatch(IMAGE_ID_PATTERN);
    expect(await imageId(new Uint8Array(bytes))).toBe(id);
    expect(await imageId(new Uint8Array([1, 2, 3]))).not.toBe(id);
  });

  it('übersteht Base64 hin und zurück', () => {
    const bytes = new Uint8Array(70_000).map((_, i) => (i * 7) & 255);
    expect([...base64ToBytes(bytesToBase64(bytes))!]).toEqual([...bytes]);
    expect(base64ToBytes('%%%')).toBeNull();
  });
});

describe('Bilder mit dem Lasso', () => {
  it('wird gewählt, verschoben, skaliert und dupliziert – mit derselben Bildkennung', () => {
    const img = createImageObject(IMAGE, { x: 100, y: 100, w: 200, h: 100 });
    const onTop = pen([
      [150, 150],
      [200, 160],
    ]);
    const elements = [img, onTop];
    expect(selectInLasso(elements, [90, 90, 310, 90, 310, 210, 90, 210])).toEqual([img.id, onTop.id]);
    expect(strokeAt([img], 120, 120, 2)).toBe(img);
    expect(strokesOnObject(elements, img)).toEqual([onTop.id]);
    const scaled = transformElement(img, { dx: 0, dy: 0, scale: 0.5, origin: { x: 100, y: 100 } });
    expect(scaled).toMatchObject({ id: img.id, image: IMAGE, w: 100, h: 50 });
    const [copy] = duplicateStrokes([img], A4);
    expect(copy).toMatchObject({ kind: 'image', image: IMAGE });
    expect(copy!.id).not.toBe(img.id);
  });

  it('deckt Striche darunter ab (Radierer)', () => {
    const below = pen([[150, 150]]);
    const img = createImageObject(IMAGE, { x: 100, y: 100, w: 200, h: 100 });
    expect(coveredByObject([img], below.z, below.id, 150, 150)).toBe(true);
  });

  it('übersteht Seite duplizieren und Rückgängig', () => {
    const ink = new InkDocument(1);
    const img = createImageObject(IMAGE, { x: 10, y: 10, w: 50, h: 50 });
    ink.addStroke(0, img);
    ink.duplicatePage(0);
    expect(ink.objects(1)[0]).toMatchObject({ kind: 'image', image: IMAGE });
    ink.undo();
    ink.undo();
    expect(ink.isEmpty).toBe(true);
    ink.redo();
    expect(ink.objects(0)[0]).toBe(img);
  });
});

describe('Bilder im Datenformat', () => {
  it('stehen als Verweis bei den Objekten, die Daten in der Liste images', () => {
    const a = pen([[1, 1]]);
    const img = createImageObject(IMAGE, { x: 10, y: 20, w: 30, h: 40 });
    const b = pen([[2, 2]]);
    const pages = new Map([[0, [a, img, b]]]);
    expect(usedImageIds(pages)).toEqual([IMAGE]);
    const data = serializeInk(1, pages);
    expect(data.version).toBe(INK_DATA_VERSION);
    expect(INK_DATA_VERSION).toBe(5);
    expect(data.pages[0]!.objects).toEqual([{ kind: 'image', x: 10, y: 20, w: 30, h: 40, image: IMAGE, z: img.z }]);
    data.images = [{ id: IMAGE, type: 'image/png', width: 1, height: 1, data: PNG_BASE64 }];
    const read = readInk(encodeInk(data))!;
    const [first, second, third] = read.pages.get(0)!;
    expect(first!.id).not.toBe(second!.id);
    expect(second).toMatchObject({ type: 'object', kind: 'image', image: IMAGE, x: 10, y: 20, w: 30, h: 40 });
    expect(first!.z < second!.z && second!.z < third!.z).toBe(true);
    expect(read.images).toHaveLength(1);
    expect(read.images[0]).toMatchObject({ id: IMAGE, type: 'image/png', width: 1, height: 1 });
    expect([...read.images[0]!.bytes]).toEqual([...base64ToBytes(PNG_BASE64)!]);
  });

  it('überspringt kaputte Bilder und Verweise', () => {
    const data = {
      format: 'inkpane-ink',
      version: 4,
      pageCount: 1,
      pages: [{ page: 0, strokes: [], objects: [{ kind: 'image', x: 0, y: 0, w: 10, h: 10, image: '../evil', z: 1 }, { kind: 'image', x: 0, y: 0, w: 10, h: 10, z: 2 }] }],
      images: [
        { id: 'xyz', type: 'image/png', width: 1, height: 1, data: PNG_BASE64 },
        { id: IMAGE, type: 'image/gif', width: 1, height: 1, data: PNG_BASE64 },
        { id: IMAGE, type: 'image/png', width: 0, height: 1, data: PNG_BASE64 },
      ],
    };
    const read = readInk(JSON.stringify(data))!;
    expect(read.pages.size).toBe(0);
    expect(read.images).toEqual([]);
  });
});

describe('Bilder im PDF', () => {
  it('bildet das Bild auf sein Rechteck ab, auch auf gedrehten Seiten', () => {
    const img = createImageObject(IMAGE, { x: 100, y: 200, w: 50, h: 20 });
    for (const toPdf of [invertMatrix([1, 0, 0, -1, 0, 842]), invertMatrix([0, 1, 1, 0, 0, 0])] as Matrix[]) {
      const { content, rect } = imageToAnnotation(img, toPdf);
      const cm = content.split('\n')[1]!.split(' ').slice(0, 6).map(Number) as unknown as Matrix;
      // Bild-Ecke (0, 1) = oben links der Anzeige, (1, 0) = unten rechts
      expect(applyMatrix(cm, 0, 1).map((v) => Math.round(v))).toEqual(applyMatrix(toPdf, 100, 200).map((v) => Math.round(v)));
      expect(applyMatrix(cm, 1, 0).map((v) => Math.round(v))).toEqual(applyMatrix(toPdf, 150, 220).map((v) => Math.round(v)));
      expect(content).toContain('/Im0 Do');
      expect(rect[2] - rect[0]).toBeGreaterThan(0);
    }
  });

  it('schreibt jedes Bild einmal als Stempel-Anmerkung und räumt beim erneuten Speichern auf', async () => {
    const base = await (async () => {
      const doc = await PDFDocument.create();
      doc.addPage([595, 842]);
      return doc.save();
    })();
    const a = createImageObject(IMAGE, { x: 10, y: 10, w: 100, h: 100 });
    const b = createImageObject(IMAGE, { x: 200, y: 200, w: 50, h: 50 });
    const pages: PageInk[] = [{ pageIndex: 0, toPdf: invertMatrix([1, 0, 0, -1, 0, 842]), elements: [a, b] }];
    const payload = (): ImagePayload[] => [{ id: IMAGE, type: 'image/png', bytes: base64ToBytes(PNG_BASE64)! }];
    const json = encodeInk(serializeInk(1, new Map([[0, [a, b]]])));

    const first = await writeCopy(base, pages, json, null, payload());
    let doc = await PDFDocument.load(first);
    expect(stamps(doc, 0)).toHaveLength(2);
    // Bild und Transparenzmaske (SMask), nur einmal, obwohl zwei Anmerkungen es zeigen
    expect(imageCount(doc)).toBe(2);

    const second = await writeCopy(first, pages, json, null, payload());
    doc = await PDFDocument.load(second);
    expect(stamps(doc, 0)).toHaveLength(2);
    expect(imageCount(doc)).toBe(2);

    const stripped = (await stripInkpane(second))!;
    doc = await PDFDocument.load(stripped);
    expect(stamps(doc, 0)).toHaveLength(0);
    expect(imageCount(doc)).toBe(0);
  });

  it('lässt ein Bild ohne Daten weg, statt zu scheitern', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const base = await doc.save();
    const img = createImageObject(IMAGE, { x: 10, y: 10, w: 100, h: 100 });
    const out = await writeCopy(base, [{ pageIndex: 0, toPdf: invertMatrix([1, 0, 0, -1, 0, 842]), elements: [img] }], encodeInk(serializeInk(1, new Map())));
    expect(stamps(await PDFDocument.load(out), 0)).toHaveLength(0);
  });
});
