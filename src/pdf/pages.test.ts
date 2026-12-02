import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFArray, PDFDict, rgb, StandardFonts } from 'pdf-lib';
import { MM, isIdentityPlan, parsePageSource, patternLines, sourceKey, type PageSource } from './page-source';
import { dropTarget } from './thumbnails';
import { InkDocument } from '../ink/ink-document';
import { createStroke, type Stroke } from '../ink/stroke';
import { applyPagePlan, writeCopy } from '../save/pdf-writer';
import { encodeInk, serializeInk } from '../save/ink-data';

function stroke(x: number, y = x): Stroke {
  const s = createStroke('pen', '#000000', 2);
  s.points = [x, y, 0.5, x + 10, y + 10, 0.5];
  return s;
}

const pdf = (index: number): PageSource => ({ kind: 'pdf', index });

describe('InkDocument: Seiten', () => {
  it('dupliziert eine Seite samt Zeichnungen direkt dahinter', () => {
    const ink = new InkDocument(3);
    const a = stroke(1);
    ink.addStroke(1, a);
    const focus: number[] = [];
    ink.onStructureChanged((c) => focus.push(c.focus));
    expect(ink.duplicatePage(1)).toBe(true);
    expect(ink.pagePlan()).toEqual([pdf(0), pdf(1), pdf(1), pdf(2)]);
    expect(focus).toEqual([2]);
    const copy = ink.strokes(2);
    expect(copy).toHaveLength(1);
    expect(copy[0]!.id).not.toBe(a.id);
    expect(copy[0]!.points).toEqual(a.points);
    // Duplikat unabhängig vom Original
    ink.replaceNow(2, [copy[0]!.id]);
    expect(ink.strokes(1)).toEqual([a]);
    expect(ink.pageId(1)).not.toBe(ink.pageId(2));
    expect(ink.state.strokeCount).toBe(1);
  });

  it('fügt leere Seiten ein und löscht Seiten; Rückgängig stellt alles wieder her', () => {
    const ink = new InkDocument(2);
    const a = stroke(5);
    ink.addStroke(0, a);
    const blank: PageSource = { kind: 'blank', width: 595, height: 842, background: 'grid' };
    ink.insertPage(1, blank);
    expect(ink.pagePlan()).toEqual([pdf(0), blank, pdf(1)]);
    expect(ink.deletePage(0)).toBe(true);
    expect(ink.pagePlan()).toEqual([blank, pdf(1)]);
    expect(ink.isEmpty).toBe(true);
    ink.undo();
    expect(ink.pagePlan()).toEqual([pdf(0), blank, pdf(1)]);
    expect(ink.strokes(0)).toEqual([a]);
    ink.undo();
    expect(ink.pagePlan()).toEqual([pdf(0), pdf(1)]);
    ink.redo();
    ink.redo();
    expect(ink.pagePlan()).toEqual([blank, pdf(1)]);
  });

  it('löscht die letzte Seite nicht', () => {
    const ink = new InkDocument(1);
    expect(ink.deletePage(0)).toBe(false);
    expect(ink.pageCount).toBe(1);
    expect(ink.state.canUndo).toBe(false);
  });

  it('verschiebt Seiten; Striche wandern mit, auch beim späteren Rückgängig eines Strichs', () => {
    const ink = new InkDocument(4);
    const a = stroke(1);
    const b = stroke(2);
    ink.addStroke(0, a);
    ink.addStroke(3, b);
    expect(ink.movePage(0, 2)).toBe(true);
    expect(ink.pagePlan()).toEqual([pdf(1), pdf(2), pdf(0), pdf(3)]);
    expect(ink.strokes(2)).toEqual([a]);
    expect(ink.pagesWithInk()).toEqual([2, 3]);
    ink.undo(); // Verschieben
    expect(ink.pagePlan()).toEqual([pdf(0), pdf(1), pdf(2), pdf(3)]);
    ink.movePage(3, 0);
    expect(ink.strokes(0)).toEqual([b]);
    // Rückgängig: Verschieben, dann Strich b – der Strich verschwindet von seiner Seite
    ink.undo();
    ink.undo();
    expect(ink.strokes(3)).toEqual([]);
    expect(ink.strokes(0)).toEqual([a]);
  });

  it('zählt Seitenänderungen als ungespeichert und lädt eine gespeicherte Seitenfolge', () => {
    const ink = new InkDocument(2);
    ink.markSaved();
    ink.duplicatePage(0);
    expect(ink.dirty).toBe(true);
    expect(ink.hasOriginalPages).toBe(false);
    const plan = [pdf(1), { kind: 'blank', width: 100, height: 100, background: 'plain' } as PageSource];
    ink.load(new Map([[1, [stroke(3)]]]), true, plan);
    expect(ink.pagePlan()).toEqual(plan);
    expect(ink.strokes(1)).toHaveLength(1);
    expect(ink.state.canUndo).toBe(false);
    expect(ink.dirty).toBe(true);
    ink.load(new Map(), false, [pdf(0), pdf(1)]);
    expect(ink.hasOriginalPages).toBe(true);
  });
});

describe('Seitenbeschreibung', () => {
  it('erzeugt Muster für kariert und liniert', () => {
    const w = 210 * MM;
    const h = 297 * MM;
    expect(patternLines(w, h, 'plain')).toEqual([]);
    const grid = patternLines(w, h, 'grid');
    const vertical = grid.filter((l) => l.x1 === l.x2);
    expect(vertical.length).toBeGreaterThan(30);
    // Kästchen 5 mm
    expect(vertical[1]!.x1 - vertical[0]!.x1).toBeCloseTo(5 * MM);
    for (const l of grid) {
      expect(Math.min(l.x1, l.x2)).toBeGreaterThan(0);
      expect(Math.max(l.y1, l.y2)).toBeLessThan(h);
    }
    const lined = patternLines(w, h, 'lined');
    expect(lined.every((l) => l.y1 === l.y2)).toBe(true);
    expect(lined[1]!.y1 - lined[0]!.y1).toBeCloseTo(8 * MM);
    expect(patternLines(5, 5, 'grid')).toEqual([]);
  });

  it('prüft Seitenbeschreibungen aus dem Zwischenspeicher', () => {
    expect(parsePageSource({ kind: 'pdf', index: 2 }, 3)).toEqual(pdf(2));
    expect(parsePageSource({ kind: 'pdf', index: 3 }, 3)).toBeNull();
    expect(parsePageSource({ kind: 'blank', width: 595, height: 842, background: 'lined' }, 1)).toEqual({
      kind: 'blank',
      width: 595,
      height: 842,
      background: 'lined',
    });
    expect(parsePageSource({ kind: 'blank', width: -1, height: 842 }, 1)).toBeNull();
    expect(parsePageSource({ kind: 'blank', width: 100, height: 100, background: '??' }, 1)).toMatchObject({ background: 'plain' });
    expect(parsePageSource('x', 1)).toBeNull();
  });

  it('erkennt die unveränderte Seitenfolge und unterscheidet Darstellungen', () => {
    expect(isIdentityPlan([pdf(0), pdf(1)], 2)).toBe(true);
    expect(isIdentityPlan([pdf(1), pdf(0)], 2)).toBe(false);
    expect(isIdentityPlan([pdf(0)], 2)).toBe(false);
    expect(sourceKey(pdf(1))).not.toBe(sourceKey({ kind: 'blank', width: 1, height: 1, background: 'plain' }));
  });

  it('berechnet die Zielposition beim Ziehen einer Miniatur', () => {
    expect(dropTarget(0, 0)).toBe(0);
    expect(dropTarget(0, 1)).toBe(0); // direkt hinter sich selbst: bleibt
    expect(dropTarget(0, 3)).toBe(2);
    expect(dropTarget(4, 1)).toBe(1);
    expect(dropTarget(4, 5)).toBe(4);
  });
});

/** PDF mit beschrifteten Seiten (Breite = 300 + 10 × Seitennummer, damit sie unterscheidbar sind). */
async function labelledPdf(count: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([300 + 10 * i, 400]);
    page.drawText(`Seite ${i + 1}`, { x: 20, y: 350, size: 20, font, color: rgb(0, 0, 0) });
  }
  return doc.save();
}

const widths = (doc: PDFDocument): number[] => doc.getPages().map((p) => Math.round(p.getWidth()));

describe('Speichern mit neuer Seitenfolge', () => {
  it('ordnet um, dupliziert, fügt leere Seiten ein und lässt gelöschte weg', async () => {
    const doc = await PDFDocument.load(await labelledPdf(3));
    const plan: PageSource[] = [pdf(2), pdf(0), pdf(0), { kind: 'blank', width: 200, height: 250, background: 'lined' }];
    applyPagePlan(doc, plan);
    const saved = await PDFDocument.load(await doc.save());
    expect(widths(saved)).toEqual([320, 300, 300, 200]);
    expect(saved.getPage(3).getHeight()).toBe(250);
    // Duplikat ist ein eigenes Seitenobjekt mit demselben Inhalt
    expect(saved.getPage(1).ref.toString()).not.toBe(saved.getPage(2).ref.toString());
    expect(saved.getPage(2).node.Contents()).toBeDefined();
    // Liniert: Inhalt mit Linien
    expect(saved.getPage(3).node.Contents()).toBeDefined();
  });

  it('entfernt gelöschte Seiten wirklich aus der Datei', async () => {
    const bytes = await labelledPdf(3);
    const doc = await PDFDocument.load(bytes);
    const before = doc.context.enumerateIndirectObjects().length;
    applyPagePlan(doc, [pdf(0)]);
    const after = doc.context.enumerateIndirectObjects().length;
    expect(after).toBeLessThan(before);
    const saved = await doc.save({ useObjectStreams: false });
    const text = new TextDecoder('latin1').decode(saved);
    expect((text.match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(1);
    expect((await PDFDocument.load(saved)).getPageCount()).toBe(1);
  });

  it('übernimmt geerbte Werte (Drehung, Größe) beim Umordnen', async () => {
    const source = await PDFDocument.create();
    source.addPage([300, 400]);
    source.addPage([300, 400]);
    // Drehung am Seitenbaum statt an den Seiten (geerbt)
    const root = source.catalog.lookup(PDFName.of('Pages'), PDFDict);
    root.set(PDFName.of('Rotate'), PDFNumber.of(90));
    const doc = await PDFDocument.load(await source.save());
    applyPagePlan(doc, [pdf(1), pdf(0), pdf(0)]);
    const saved = await PDFDocument.load(await doc.save());
    expect(saved.getPages().map((p) => p.getRotation().angle)).toEqual([90, 90, 90]);
  });

  it('schreibt Anmerkungen auf die Seite an ihrer neuen Position und bettet die Striche passend ein', async () => {
    const plan: PageSource[] = [{ kind: 'blank', width: 300, height: 300, background: 'grid' }, pdf(1)];
    const strokes = new Map([[0, [stroke(50)]]]);
    const bytes = await writeCopy(
      await labelledPdf(2),
      [{ pageIndex: 0, toPdf: [1, 0, 0, -1, 0, 300], elements: strokes.get(0)! }],
      encodeInk(serializeInk(2, strokes)),
      plan,
    );
    const saved = await PDFDocument.load(bytes);
    expect(widths(saved)).toEqual([300, 310]);
    const annots = saved.getPage(0).node.Annots();
    expect(annots?.size()).toBe(1);
    const annot = saved.context.lookup(annots!.get(0), PDFDict);
    const rect = annot.lookup(PDFName.of('Rect'), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber());
    // Strich bei y = 50…60 von oben ⇒ in PDF-Koordinaten 240…250 (plus halbe Breite)
    expect(rect[1]).toBeGreaterThan(230);
    expect(rect[3]).toBeLessThan(260);
    expect(saved.getPage(1).node.Annots()).toBeUndefined();
  });
});
