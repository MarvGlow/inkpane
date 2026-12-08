/**
 * Neues Dokument ohne PDF (Etappe 16): Inkpane erzeugt im Speicher eine winzige PDF mit einer
 * Seite als Grundlage und zeigt darauf eine leere Seite mit Vorlage (Seitenfolge). So laufen
 * Anzeige, Präsentation, Zwischenspeicher und Speichern über dieselben Wege wie bei PDFs.
 * Beim Speichern fällt die Grundlage-Seite weg; die Datei enthält nur die leeren Seiten.
 */
import { MM, type BlankBackground, type PageSource } from './page-source';

export type NewDocumentFormat = 'a4-portrait' | 'a4-landscape' | 'wide';

export const NEW_DOCUMENT_FORMATS: readonly { value: NewDocumentFormat; label: string; width: number; height: number }[] = [
  { value: 'a4-portrait', label: 'A4 hoch', width: 210 * MM, height: 297 * MM },
  { value: 'a4-landscape', label: 'A4 quer', width: 297 * MM, height: 210 * MM },
  // Wie eine 16:9-Folie (PowerPoint „Breitbild“): 33,867 × 19,05 cm
  { value: 'wide', label: '16:9', width: 960, height: 540 },
];

export interface NewDocumentChoice {
  format: NewDocumentFormat;
  background: BlankBackground;
}

/** Seitenfolge eines neuen Dokuments: eine leere Seite im gewählten Format mit Vorlage. */
export function newDocumentPlan(choice: NewDocumentChoice): PageSource[] {
  const format = NEW_DOCUMENT_FORMATS.find((f) => f.value === choice.format) ?? NEW_DOCUMENT_FORMATS[0]!;
  return [{ kind: 'blank', width: format.width, height: format.height, background: choice.background }];
}

/** Dateiname „Unbenannt N.pdf“ (im Tab ohne „.pdf“). */
export function untitledName(n: number): string {
  return `Unbenannt ${n}.pdf`;
}

/** Kleinste Nummer N ≥ 1, für die „Unbenannt N“ noch nicht vergeben ist. */
export function nextUntitledNumber(names: readonly string[]): number {
  const used = new Set<number>();
  for (const name of names) {
    const match = /^Unbenannt (\d+)(\.pdf)?$/i.exec(name);
    if (match) used.add(Number(match[1]));
  }
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/**
 * Minimale PDF mit einer leeren Seite (`width` × `height` PDF-Punkte). `id` (Hex) landet in
 * /ID – daraus bildet PDF.js den Fingerabdruck, damit jedes neue Dokument einen eigenen
 * Zwischenspeicher-Schlüssel hat.
 */
export function blankPdfBytes(width: number, height: number, id: string): Uint8Array {
  const hex = id.replace(/[^0-9a-f]/gi, '').toLowerCase() || '0';
  const n = (v: number): string => String(Math.round(v * 100) / 100);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(width)} ${n(height)}] /Resources << >> >>`,
    '<< /Producer (Inkpane) >>',
  ];
  let out = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R /ID [<${hex}> <${hex}>] >>\nstartxref\n${xref}\n%%EOF\n`;
  // Nur ASCII: Zeichen = Bytes
  return new TextEncoder().encode(out);
}

/** Datei der Grundlage eines neuen Dokuments (mit zufälliger Kennung). */
export function newDocumentFile(name: string, plan: readonly PageSource[]): File {
  const first = plan[0];
  const size = first?.kind === 'blank' ? first : { width: 595, height: 842 };
  const bytes = blankPdfBytes(size.width, size.height, crypto.randomUUID());
  return new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' });
}
