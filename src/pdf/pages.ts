import type { InkDocument } from '../ink/ink-document';
import type { PdfDocument } from './document';
import type { Size } from './layout';
import type { PageSource } from './page-source';

/**
 * Die Seiten, wie Seitenansicht und Miniaturen sie zeigen: Position → Herkunft, Größe und
 * dauerhafter Schlüssel. Verbindet die Seitenfolge (`InkDocument`) mit den Seitengrößen des PDFs.
 */
export interface PageSet {
  readonly count: number;
  source(index: number): PageSource;
  /** Bleibt beim Verschieben gleich, ändert sich beim Drehen (Cache-Schlüssel) */
  key(index: number): number;
  /** Größe in PDF-Punkten, wie angezeigt (Drehung berücksichtigt) */
  size(index: number): Size;
}

export function sourceSize(doc: Pick<PdfDocument, 'pageSizes'>, source: PageSource): Size {
  if (source.kind === 'blank') return { width: source.width, height: source.height };
  const size = doc.pageSizes[source.index] ?? doc.pageSizes[0] ?? { width: 595, height: 842 };
  return source.rotation === 90 || source.rotation === 270 ? { width: size.height, height: size.width } : size;
}

export function documentPages(doc: PdfDocument, ink: InkDocument): PageSet {
  return {
    get count() {
      return ink.pageCount;
    },
    source: (index) => ink.pageSource(index) ?? { kind: 'pdf', index: 0 },
    key: (index) => ink.pageKey(index),
    size: (index) => sourceSize(doc, ink.pageSource(index) ?? { kind: 'pdf', index: 0 }),
  };
}
