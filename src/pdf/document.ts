import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Size } from './layout';

/** Herkunft einer geöffneten Datei. Der Handle wird in Etappe 4 zum Speichern der Kopie gebraucht. */
export interface DocumentSource {
  name: string;
  file: File;
  handle?: FileSystemFileHandle;
}

/** Ein geöffnetes PDF mit den Seitengrößen in PDF-Punkten (Drehung bereits berücksichtigt). */
export class PdfDocument {
  readonly id = crypto.randomUUID();
  readonly pageCount: number;
  /** Seitengrößen; bis `loadAllPageSizes` fertig ist, gilt für alle Seiten die Größe von Seite 1. */
  pageSizes: Size[];
  private sizeListeners = new Set<() => void>();
  private destroyed = false;

  private constructor(
    readonly source: DocumentSource,
    readonly proxy: PDFDocumentProxy,
    firstPage: Size,
  ) {
    this.pageCount = proxy.numPages;
    this.pageSizes = Array.from({ length: this.pageCount }, () => ({ ...firstPage }));
  }

  get name(): string {
    return this.source.name;
  }

  static async open(source: DocumentSource): Promise<PdfDocument> {
    const { loadPdf } = await import('./pdfjs');
    const data = new Uint8Array(await source.file.arrayBuffer());
    const proxy = await loadPdf(data);
    const first = await proxy.getPage(1);
    const viewport = first.getViewport({ scale: 1 });
    const doc = new PdfDocument(source, proxy, { width: viewport.width, height: viewport.height });
    void doc.loadAllPageSizes();
    return doc;
  }

  /** Meldet, wenn sich Seitengrößen nach dem Nachladen geändert haben. */
  onPageSizesChanged(listener: () => void): () => void {
    this.sizeListeners.add(listener);
    return () => this.sizeListeners.delete(listener);
  }

  /** Liest die tatsächlichen Größen aller Seiten im Hintergrund (in Blöcken). */
  private async loadAllPageSizes(): Promise<void> {
    const sizes = this.pageSizes.map((s) => ({ ...s }));
    let changed = false;
    const batch = 32;
    for (let start = 2; start <= this.pageCount; start += batch) {
      if (this.destroyed) return;
      const numbers = Array.from({ length: Math.min(batch, this.pageCount - start + 1) }, (_, i) => start + i);
      const pages = await Promise.all(numbers.map((n) => this.proxy.getPage(n)));
      for (const page of pages) {
        const vp = page.getViewport({ scale: 1 });
        const current = sizes[page.pageNumber - 1]!;
        if (Math.abs(current.width - vp.width) > 0.5 || Math.abs(current.height - vp.height) > 0.5) {
          sizes[page.pageNumber - 1] = { width: vp.width, height: vp.height };
          changed = true;
        }
      }
    }
    if (changed && !this.destroyed) {
      this.pageSizes = sizes;
      for (const listener of this.sizeListeners) listener();
    }
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.sizeListeners.clear();
    await this.proxy.loadingTask.destroy();
  }
}
