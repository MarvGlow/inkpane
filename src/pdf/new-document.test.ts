import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { blankPdfBytes, newDocumentPlan, nextUntitledNumber, untitledName, NEW_DOCUMENT_FORMATS } from './new-document';
import { writeCopy } from '../save/pdf-writer';
import { encodeInk, serializeInk } from '../save/ink-data';
import { newDocumentFileName } from '../save/persistence';
import { parseNewDocumentChoice } from '../app/new-document-dialog';
import { MM } from './page-source';

describe('Neues Dokument', () => {
  it('erzeugt eine gültige PDF mit einer Seite und korrekter Querverweistabelle', async () => {
    const bytes = blankPdfBytes(595.28, 841.89, 'a1b2c3d4-0000-4000-8000-123456789abc');
    const text = new TextDecoder().decode(bytes);
    // Jeder Eintrag der xref zeigt genau auf „n 0 obj“
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(4);
    offsets.forEach((offset, i) => expect(text.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(text).toContain('/ID [<a1b2c3d4000040008000123456789abc>');

    const doc = await PDFDocument.load(new Uint8Array(bytes)); // jsdom: anderes Realm
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo(595.28, 2);
    expect(height).toBeCloseTo(841.89, 2);
  });

  it('kennt A4 hoch, A4 quer und 16:9', () => {
    const [portrait, landscape, wide] = NEW_DOCUMENT_FORMATS;
    expect(portrait!.width).toBeCloseTo(210 * MM, 5);
    expect(portrait!.height).toBeCloseTo(297 * MM, 5);
    expect(landscape!.width).toBeCloseTo(297 * MM, 5);
    expect(wide!.width / wide!.height).toBeCloseTo(16 / 9, 5);
    expect(newDocumentPlan({ format: 'a4-landscape', background: 'coord1' })).toEqual([
      { kind: 'blank', width: 297 * MM, height: 210 * MM, background: 'coord1' },
    ]);
  });

  it('speichert als neue PDF nur die leeren Seiten (ohne die Grundlage-Seite)', async () => {
    const plan = newDocumentPlan({ format: 'wide', background: 'grid' });
    const twoPages = [...plan, { ...plan[0]!, background: 'lined' as const }];
    const base = new Uint8Array(blankPdfBytes(960, 540, 'ff'));
    const ink = encodeInk(serializeInk(2, new Map()));
    const saved = await PDFDocument.load(await writeCopy(base, [], ink, twoPages));
    expect(saved.getPageCount()).toBe(2);
    expect(saved.getPage(1).getSize()).toEqual({ width: 960, height: 540 });
  });

  it('nummeriert „Unbenannt N“ mit der kleinsten freien Nummer', () => {
    expect(untitledName(1)).toBe('Unbenannt 1.pdf');
    expect(nextUntitledNumber([])).toBe(1);
    expect(nextUntitledNumber(['Unbenannt 1.pdf', 'Unbenannt 3.pdf', 'Skript.pdf'])).toBe(2);
    expect(nextUntitledNumber(['Unbenannt 1.pdf', 'Unbenannt 2'])).toBe(3);
  });

  it('schlägt „<Name>.pdf“ als Dateinamen vor', () => {
    expect(newDocumentFileName('Unbenannt 1.pdf')).toBe('Unbenannt 1.pdf');
    expect(newDocumentFileName('Tafelbild')).toBe('Tafelbild.pdf');
  });

  it('liest die zuletzt gewählte Vorlage tolerant', () => {
    expect(parseNewDocumentChoice(null)).toEqual({ format: 'a4-portrait', background: 'grid' });
    expect(parseNewDocumentChoice({ format: 'wide', background: 'mm' })).toEqual({ format: 'wide', background: 'mm' });
    expect(parseNewDocumentChoice({ format: 'A3', background: 'x' })).toEqual({ format: 'a4-portrait', background: 'grid' });
  });
});
