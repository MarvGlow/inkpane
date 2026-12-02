import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFStream, PDFString, type PDFObject } from 'pdf-lib';
import { applyMatrix, invertMatrix, num, strokeToAnnotation, type Matrix } from './appearance';
import { encodeInk, INK_ATTACHMENT_NAME, parseInk, serializeInk } from './ink-data';
import { copyName } from './persistence';
import { stripInkpane, writeCopy, type PageInk } from './pdf-writer';
import { createStroke, type Stroke } from '../ink/stroke';
import { InkDocument } from '../ink/ink-document';

function stroke(tool: Stroke['tool'], points: number[], color = '#1d4ed8', width = 2): Stroke {
  const s = createStroke(tool, color, width);
  s.points = points;
  return s;
}

/** Viewport-Matrix von PDF.js bei Maßstab 1 ohne Drehung: y nach unten, Ursprung oben links. */
function viewportTransform(height: number): Matrix {
  return [1, 0, 0, -1, 0, height];
}

async function blankPdf(pages: [number, number][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const size of pages) doc.addPage(size);
  return doc.save();
}

function text(value: PDFObject | undefined): string | null {
  return value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : null;
}

function inkAnnots(doc: PDFDocument, pageIndex: number): PDFDict[] {
  const annots = doc.getPage(pageIndex).node.Annots();
  if (!annots) return [];
  return annots
    .asArray()
    .map((ref) => doc.context.lookup(ref))
    .filter((d): d is PDFDict => d instanceof PDFDict && d.get(PDFName.of('Subtype')) === PDFName.of('Ink'));
}

function attachmentNames(doc: PDFDocument): string[] {
  const names = doc.catalog.lookup(PDFName.of('Names'));
  if (!(names instanceof PDFDict)) return [];
  const files = names.lookup(PDFName.of('EmbeddedFiles'));
  if (!(files instanceof PDFDict)) return [];
  const arr = files.lookup(PDFName.of('Names'));
  if (!(arr instanceof PDFArray)) return [];
  const out: string[] = [];
  for (let i = 0; i < arr.size(); i += 2) out.push(text(arr.get(i)) ?? '?');
  return out;
}

describe('copyName', () => {
  it('hängt _inkpane an und lässt Kopien gleich', () => {
    expect(copyName('Mathe 7b.pdf')).toBe('Mathe 7b_inkpane.pdf');
    expect(copyName('Folien.PDF')).toBe('Folien_inkpane.pdf');
    expect(copyName('Folien_inkpane.pdf')).toBe('Folien_inkpane.pdf');
    expect(copyName('ohne-endung')).toBe('ohne-endung_inkpane.pdf');
  });
});

describe('Strichdaten', () => {
  it('überstehen Hin- und Rückweg mit Reihenfolge, Farbe, Breite und Druck', () => {
    const a = stroke('pen', [10, 20, 0.5, 30.123, 40.456, 0.81234]);
    const b = stroke('highlighter', [1, 2, 0.5, 3, 4, 0.5], '#facc15', 12);
    b.z = 0; // liegt unter a
    const data = serializeInk(5, new Map([[2, [b, a]], [4, []]]));
    expect(data.pages).toHaveLength(1);
    const parsed = parseInk(encodeInk(data))!;
    expect([...parsed.keys()]).toEqual([2]);
    const [first, second] = parsed.get(2)! as Stroke[];
    expect(first!.tool).toBe('highlighter');
    expect(first!.spread).toBe(0);
    expect(second!.color).toBe('#1d4ed8');
    expect(second!.points).toEqual([10, 20, 0.5, 30.12, 40.46, 0.812]);
    // neue IDs, Reihenfolge über z erhalten
    expect(first!.z).toBeLessThan(second!.z);
  });

  it('verwirft fremde und kaputte Daten', () => {
    expect(parseInk('kein json')).toBeNull();
    expect(parseInk(JSON.stringify({ format: 'anders', version: 1, pages: [] }))).toBeNull();
    const parsed = parseInk(
      JSON.stringify({
        format: 'inkpane-ink',
        version: 1,
        pageCount: 1,
        pages: [
          { page: 0, strokes: [{ tool: 'pen', color: 'red', width: 2, spread: 0.6, z: 1, points: [1, 2, 0.5] }] },
          { page: -1, strokes: [] },
          { page: 1, strokes: [{ tool: 'pen', color: '#000000', width: 2, spread: 0.6, z: 1, points: [1, 2] }] },
          { page: 2, strokes: [{ tool: 'pen', color: '#000000', width: 2, spread: 7, z: 1, points: [1, 2, 3] }] },
        ],
      }),
    )!;
    expect([...parsed.keys()]).toEqual([2]);
    expect((parsed.get(2)![0] as Stroke).spread).toBe(1);
    expect((parsed.get(2)![0] as Stroke).points[2]).toBe(1);
  });
});

describe('Erscheinungsbild', () => {
  it('invertiert Matrizen (auch gedrehte Seiten)', () => {
    // PDF.js-Viewport einer um 90° gedrehten A4-Seite
    const m: Matrix = [0, 1, 1, 0, 0, 0];
    const inv = invertMatrix(m);
    const [x, y] = applyMatrix(m, ...applyMatrix(inv, 100, 50));
    expect(x).toBeCloseTo(100);
    expect(y).toBeCloseTo(50);
  });

  it('rechnet Striche in Nutzerkoordinaten um (y nach oben)', () => {
    const toPdf = invertMatrix(viewportTransform(800));
    const data = strokeToAnnotation(stroke('pen', [100, 100, 0.5, 200, 100, 0.5]), toPdf)!;
    expect(data.inkList).toEqual([100, 700, 200, 700]);
    // Rechteck umschließt den Strich samt halber Breite
    expect(data.rect[0]).toBeLessThan(100);
    expect(data.rect[1]).toBeLessThan(699);
    expect(data.rect[3]).toBeGreaterThan(701);
    expect(data.content).toContain(' rg');
    expect(data.content.trim().endsWith('f')).toBe(true);
  });

  it('zeichnet Textmarker mit eigener Transparenz als Linie', () => {
    const data = strokeToAnnotation(stroke('highlighter', [10, 10, 0.5, 50, 10, 0.5], '#facc15', 12), invertMatrix(viewportTransform(100)))!;
    expect(data.content.startsWith('/GS0 gs')).toBe(true);
    expect(data.content).toContain('12 w 1 J 1 j');
    expect(data.content.trim().endsWith('S')).toBe(true);
  });

  it('formatiert Zahlen kompakt', () => {
    expect(num(1.23456)).toBe('1.235');
    expect(num(-0.0001)).toBe('0');
    expect(num(42)).toBe('42');
  });
});

describe('PDF-Kopie', () => {
  const pages = (strokes: Stroke[]): PageInk[] => [{ pageIndex: 1, toPdf: invertMatrix(viewportTransform(842)), elements: strokes }];

  it('schreibt Ink-Anmerkungen mit Erscheinungsbild und hängt die Strichdaten an', async () => {
    const base = await blankPdf([[595, 842], [595, 842]]);
    const s = [stroke('pen', [100, 100, 0.3, 150, 120, 0.9, 200, 100, 0.5]), stroke('highlighter', [50, 50, 0.5, 300, 50, 0.5], '#facc15', 12)];
    const json = encodeInk(serializeInk(2, new Map([[1, s]])));
    const out = await writeCopy(base, pages(s), json);
    const doc = await PDFDocument.load(out);
    expect(inkAnnots(doc, 0)).toHaveLength(0);
    const annots = inkAnnots(doc, 1);
    expect(annots).toHaveLength(2);
    const ap = annots[0]!.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'));
    expect(ap).toBeInstanceOf(PDFStream);
    expect(text(annots[0]!.get(PDFName.of('NM')))).toMatch(/^inkpane-/);
    expect(attachmentNames(doc)).toEqual([INK_ATTACHMENT_NAME]);
  });

  it('ersetzt beim erneuten Speichern statt zu verdoppeln und lässt fremde Anmerkungen stehen', async () => {
    const baseDoc = await PDFDocument.create();
    const page = baseDoc.addPage([595, 842]);
    baseDoc.addPage([595, 842]);
    // fremde Anmerkung des Originals
    const foreign = baseDoc.context.register(baseDoc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30] }));
    page.node.addAnnot(foreign);
    const base = await baseDoc.save();

    const s1 = [stroke('pen', [10, 10, 0.5, 20, 20, 0.5])];
    const first = await writeCopy(base, pages(s1), encodeInk(serializeInk(2, new Map([[1, s1]]))));
    const s2 = [stroke('pen', [10, 10, 0.5, 20, 20, 0.5]), stroke('pen', [30, 30, 0.5, 40, 40, 0.5])];
    const second = await writeCopy(first, pages(s2), encodeInk(serializeInk(2, new Map([[1, s2]]))));
    const doc = await PDFDocument.load(second);
    expect(inkAnnots(doc, 1)).toHaveLength(2);
    expect(doc.getPage(0).node.Annots()!.size()).toBe(1);
    expect(attachmentNames(doc)).toEqual([INK_ATTACHMENT_NAME]);
    // keine verwaisten Objekte: zweite Speicherung ist nicht viel größer als eine frische
    const fresh = await writeCopy(base, pages(s2), encodeInk(serializeInk(2, new Map([[1, s2]]))));
    expect(Math.abs(second.length - fresh.length)).toBeLessThan(200);
  });

  it('entfernt beim Wiederöffnen alle Inkpane-Spuren', async () => {
    const base = await blankPdf([[595, 842], [595, 842]]);
    expect(await stripInkpane(base)).toBeNull();
    const s = [stroke('pen', [10, 10, 0.5, 20, 20, 0.5])];
    const copy = await writeCopy(base, pages(s), encodeInk(serializeInk(2, new Map([[1, s]]))));
    const stripped = await stripInkpane(copy);
    expect(stripped).not.toBeNull();
    const doc = await PDFDocument.load(stripped!);
    expect(inkAnnots(doc, 1)).toHaveLength(0);
    expect(attachmentNames(doc)).toEqual([]);
  });
});

describe('InkDocument: ungespeichert', () => {
  it('merkt Änderungen seit dem Speichern und lädt ohne Verlauf', () => {
    const ink = new InkDocument(5);
    expect(ink.dirty).toBe(false);
    ink.addStroke(0, stroke('pen', [1, 1, 0.5]));
    expect(ink.dirty).toBe(true);
    const revision = ink.currentRevision;
    ink.addStroke(0, stroke('pen', [2, 2, 0.5]));
    ink.markSaved(revision);
    expect(ink.dirty).toBe(true); // nach Beginn des Speicherns gezeichnet
    ink.markSaved();
    expect(ink.dirty).toBe(false);
    ink.undo();
    expect(ink.dirty).toBe(true);

    ink.load(new Map([[3, [stroke('pen', [5, 5, 0.5])]]]));
    expect(ink.dirty).toBe(false);
    expect(ink.state.canUndo).toBe(false);
    expect(ink.pagesWithInk()).toEqual([3]);
    ink.load(new Map(), true);
    expect(ink.dirty).toBe(true);
    expect(ink.isEmpty).toBe(true);
  });
});
