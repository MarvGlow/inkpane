import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Size } from './layout';
import { INK_ATTACHMENT_NAME } from '../save/ink-data';
import type { PageSource } from './page-source';

/** Herkunft einer geöffneten Datei. Über den Handle wird beim Speichern der Ordner des Originals vorgeschlagen bzw. eine Kopie direkt aktualisiert. */
export interface DocumentSource {
  name: string;
  file: File;
  handle?: FileSystemFileHandle;
  /**
   * Neues Dokument ohne PDF (Etappe 16): `file` ist nur die erzeugte Grundlage, gezeigt wird
   * `plan` (leere Seiten). Es gibt kein Original; gespeichert wird eine neue PDF.
   */
  created?: { plan: PageSource[] };
}

async function findEmbeddedInk(proxy: PDFDocumentProxy): Promise<Uint8Array | null> {
  const attachments = await proxy.getAttachments();
  if (!attachments) return null;
  for (const [id, attachment] of attachments) {
    if (attachment.filename !== INK_ATTACHMENT_NAME) continue;
    const content = attachment.content ?? (await proxy.getAttachmentContent(id));
    if (content && content.length > 0) return content;
  }
  return null;
}

/** Ein geöffnetes PDF mit den Seitengrößen in PDF-Punkten (Drehung bereits berücksichtigt). */
export class PdfDocument {
  readonly id = crypto.randomUUID();
  readonly pageCount: number;
  /** Seitengrößen; bis `loadAllPageSizes` fertig ist, gilt für alle Seiten die Größe von Seite 1. */
  pageSizes: Size[];
  /** Kennung für das Zwischenspeichern (PDF.js-Fingerabdruck, Name beim Öffnen, Größe) */
  readonly recoveryKey: string;
  /** Angezeigter Name; ein neues Dokument heißt nach dem ersten Speichern wie seine Datei */
  private displayName: string;
  private sizeListeners = new Set<() => void>();
  private destroyed = false;

  private constructor(
    readonly source: DocumentSource,
    readonly proxy: PDFDocumentProxy,
    firstPage: Size,
    /** Was angezeigt wird (bei einer Inkpane-Kopie ohne deren Anmerkungen) */
    readonly displayFile: File,
    /** Eingebettete Inkpane-Strichdaten (JSON) oder `null` */
    readonly embeddedInk: Uint8Array | null,
  ) {
    this.pageCount = proxy.numPages;
    this.pageSizes = Array.from({ length: this.pageCount }, () => ({ ...firstPage }));
    this.recoveryKey = `${proxy.fingerprints[0] ?? 'ohne'}|${source.name}|${source.file.size}`;
    this.displayName = source.name;
  }

  get name(): string {
    return this.displayName;
  }

  /** Neuer Name (nur für neue Dokumente nach dem ersten Speichern). */
  rename(name: string): void {
    this.displayName = name;
  }

  /** Neues Dokument ohne PDF (Etappe 16)? */
  get isNew(): boolean {
    return this.source.created !== undefined;
  }

  /**
   * Öffnet ein PDF. Ist es eine von Inkpane gespeicherte Kopie (eingebettete Strichdaten), werden
   * die Inkpane-Anmerkungen vor der Anzeige entfernt – sonst erschienen die Striche doppelt, einmal
   * im PDF und einmal als bearbeitbare Zeichnung. Die Strichdaten liegen dann in `embeddedInk`.
   */
  static async open(source: DocumentSource): Promise<PdfDocument> {
    const { loadPdf } = await import('./pdfjs');
    const data = new Uint8Array(await source.file.arrayBuffer());
    let proxy = await loadPdf(data);
    let displayFile: File = source.file;
    let embeddedInk: Uint8Array | null = null;

    try {
      embeddedInk = await findEmbeddedInk(proxy);
    } catch (error) {
      console.warn('Anhänge konnten nicht gelesen werden', error);
    }
    if (embeddedInk) {
      const { stripInkpaneInWorker } = await import('../save/save-client');
      const stripped = await stripInkpaneInWorker(await proxy.getData());
      if (stripped) {
        // Für das Präsentationsfenster und als Grundlage beim Speichern (die Datei selbst wird
        // beim Speichern überschrieben und ist danach nicht mehr lesbar)
        displayFile = new File([stripped.slice()], source.name, { type: 'application/pdf' });
        await proxy.loadingTask.destroy();
        proxy = await loadPdf(stripped);
      }
    }

    const first = await proxy.getPage(1);
    const viewport = first.getViewport({ scale: 1 });
    const doc = new PdfDocument(source, proxy, { width: viewport.width, height: viewport.height }, displayFile, embeddedInk);
    void doc.loadAllPageSizes();
    return doc;
  }

  /** Von Inkpane gespeicherte Kopie (enthält eingebettete Strichdaten)? */
  get isInkpaneCopy(): boolean {
    return this.embeddedInk !== null;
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
