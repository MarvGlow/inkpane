import type { PdfDocument } from '../pdf/document';
import type { InkDocument } from '../ink/ink-document';
import { invertMatrix, type Matrix } from './appearance';
import { isPageObject } from '../ink/objects';
import { encodeInk, readInk, serializeInk, usedImageIds, type InkDataImage, type ParsedImage } from './ink-data';
import type { ImagePayload, PageInk } from './pdf-writer';
import { bytesToBase64, imageStore, type StoredImage } from '../ink/images';
import { deleteRecovery, getRecovery, putRecovery } from './recovery';
import { rememberCopy, touchCopy } from './copies';
import { rememberRecent } from './recent';
import { parsePageSource, sourceRotation, viewRotation, type PageSource } from '../pdf/page-source';

/** Ergebnis eines Speicherversuchs */
export type SaveOutcome = { status: 'saved'; fileName: string } | { status: 'cancelled' } | { status: 'failed'; message: string };

/** Hinweise an die Oberfläche (Toast), optional mit Knopf */
export type Notify = (message: string, kind: 'info' | 'error', action?: { label: string; run: () => void }) => void;

/** Dateiname eines neuen Dokuments: sein Name mit „.pdf“ */
export function newDocumentFileName(name: string): string {
  return /.pdf$/i.test(name) ? name : `${name}.pdf`;
}

/** Name der Kopie: `<Original>_inkpane.pdf` (aus einer Kopie wird nicht `_inkpane_inkpane`). */
export function copyName(name: string): string {
  const base = name.replace(/\.pdf$/i, '');
  return /_inkpane$/i.test(base) ? `${base}.pdf` : `${base}_inkpane.pdf`;
}

const PICKER_TYPES = [{ description: 'PDF-Dokument', accept: { 'application/pdf': ['.pdf'] } }];
/** Wartezeit nach der letzten Änderung, bis lokal zwischengespeichert wird */
const AUTOSAVE_DELAY_MS = 1500;

/**
 * Speichern und Zwischenspeichern eines geöffneten Dokuments:
 * - lädt beim Öffnen eingebettete Strichdaten bzw. wiederhergestellte Zeichnungen,
 * - schreibt die Kopie `<Original>_inkpane.pdf` (nie das Original) bzw. bei einem neuen
 *   Dokument eine neue PDF (Ort und Name beim ersten Speichern im Dialog),
 * - speichert ungespeicherte Zeichnungen laufend lokal (IndexedDB).
 */
export class DocumentPersistence {
  /** Ziel der Kopie, sobald einmal gespeichert wurde (bzw. die geöffnete Kopie selbst) */
  private target: FileSystemFileHandle | null = null;
  private saving: Promise<SaveOutcome> | null = null;
  private autosaveTimer = 0;
  /** Reihenfolge der IndexedDB-Zugriffe sicherstellen */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly unsubscribe: () => void;
  private destroyed = false;

  constructor(
    private readonly doc: PdfDocument,
    private readonly ink: InkDocument,
    private readonly notify: Notify,
  ) {
    this.unsubscribe = ink.onContentChanged(() => this.scheduleAutosave());
  }

  /** Datei, in die gespeichert wird (sobald einmal gespeichert wurde) */
  get targetHandle(): FileSystemFileHandle | null {
    return this.target;
  }

  /** Name, unter dem zuletzt gespeichert wurde (für die Statusanzeige) */
  get targetName(): string | null {
    return this.target?.name ?? null;
  }

  /**
   * Beim Öffnen: eingebettete Strichdaten laden, danach ggf. ungespeicherte Zeichnungen aus dem
   * lokalen Zwischenspeicher wiederherstellen (mit Knopf zum Verwerfen).
   */
  async restore(): Promise<void> {
    let entry;
    try {
      entry = await getRecovery(this.doc.recoveryKey);
    } catch (error) {
      console.warn('Zwischenspeicher nicht lesbar', error);
    }
    if (this.destroyed) return;
    await this.loadEmbedded();
    if (!entry || this.destroyed) return;
    const pages = readInk(entry.ink)?.pages ?? null;
    const plan = this.parsePlan(entry.pages);
    if (!pages || (pages.size === 0 && !plan)) {
      void this.enqueue(() => deleteRecovery(this.doc.recoveryKey));
      return;
    }
    // Bilder zuerst dekodieren, damit die Seiten gleich vollständig erscheinen
    await addImages(Array.isArray(entry.images) ? entry.images : []);
    if (this.destroyed) return;
    this.ink.load(pages, true, plan ?? this.identityPlan());
    // Neues Dokument, das schon gespeichert war: Name und Datei wieder übernehmen
    if (this.doc.isNew && entry.target) {
      this.target = entry.target;
      this.doc.rename(entry.target.name);
    }
    const time = new Date(entry.updated).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    this.notify(`Nicht gespeicherte Änderungen in „${this.doc.name}“ wiederhergestellt (Stand ${time}).`, 'info', {
      label: 'Verwerfen',
      run: () => {
        void this.loadEmbedded();
        void this.enqueue(() => deleteRecovery(this.doc.recoveryKey));
      },
    });
  }

  /** Seitenfolge aus dem Zwischenspeicher; `null`, wenn keine (gültige) gespeichert ist. */
  private parsePlan(raw: unknown): PageSource[] | null {
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const plan = raw.map((s) => parsePageSource(s, this.doc.pageCount));
    return plan.every((s): s is PageSource => s !== null) ? plan : null;
  }

  private identityPlan(): PageSource[] | undefined {
    // Neues Dokument: der Stand beim Anlegen (leere Seite mit Vorlage)
    const created = this.doc.source.created;
    if (created) return created.plan.map((s) => ({ ...s }));
    if (this.ink.hasOriginalPages) return undefined;
    return Array.from({ length: this.doc.pageCount }, (_, index) => ({ kind: 'pdf' as const, index }));
  }

  /** Lädt den Stand der Datei selbst: eingebettete Striche (samt Bildern) oder leer (Seitenfolge des PDFs). */
  private async loadEmbedded(): Promise<void> {
    if (!this.doc.embeddedInk) {
      if (!this.ink.isEmpty || !this.ink.hasOriginalPages || this.doc.isNew) this.ink.load(new Map(), false, this.identityPlan());
      return;
    }
    const data = readInk(this.doc.embeddedInk);
    if (!data) {
      this.notify(`Die Zeichnungen in „${this.doc.name}“ konnten nicht gelesen werden.`, 'error');
      return;
    }
    await addImages(data.images.map(toStoredImage));
    if (this.destroyed) return;
    const pages = data.pages;
    for (const page of [...pages.keys()]) if (page >= this.doc.pageCount) pages.delete(page);
    this.ink.load(pages, false, this.identityPlan());
  }

  /** Speichert die Kopie. Mehrfaches Auslösen während des Speicherns wartet auf denselben Vorgang. */
  save(): Promise<SaveOutcome> {
    this.saving ??= this.runSave().finally(() => {
      this.saving = null;
    });
    return this.saving;
  }

  get isSaving(): boolean {
    return this.saving !== null;
  }

  private async runSave(): Promise<SaveOutcome> {
    // Zuerst das Ziel klären: Dateidialog und Berechtigungsabfrage brauchen die Nutzeraktion
    let target: FileSystemFileHandle | null | undefined;
    try {
      target = await this.resolveTarget();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return { status: 'cancelled' };
      if (error instanceof OriginalTargetError) return { status: 'failed', message: error.message };
      console.error(error);
      return { status: 'failed', message: 'Kein Speicherort verfügbar.' };
    }
    if (target === undefined) return { status: 'cancelled' };

    const revision = this.ink.currentRevision;
    let bytes: Uint8Array;
    try {
      bytes = await this.buildCopy();
    } catch (error) {
      console.error(error);
      const encrypted = error instanceof Error && error.name === 'EncryptedPdfError';
      return {
        status: 'failed',
        message: encrypted
          ? 'Dieses PDF ist geschützt (verschlüsselt) und kann nicht als Kopie gespeichert werden.'
          : 'Die Kopie konnte nicht erstellt werden.',
      };
    }

    const fileName = target?.name ?? this.suggestedName();
    try {
      if (target) {
        const writable = await target.createWritable();
        await writable.write(bytes as Uint8Array<ArrayBuffer>);
        await writable.close();
        this.target = target;
        // Für den Hinweis „Es gibt eine Kopie mit Zeichnungen“ beim nächsten Öffnen des Originals
        // Neues Dokument: heißt ab jetzt wie seine Datei und steht unter „Zuletzt geöffnet“
        const remembered = this.doc.isNew
          ? rememberRecent(target.name, target, true)
          : this.doc.isInkpaneCopy
            ? touchCopy(target)
            : rememberCopy(this.doc.recoveryKey, this.doc.name, target);
        if (this.doc.isNew) this.doc.rename(target.name);
        remembered.catch((error: unknown) => console.warn('Zuordnung der Kopie nicht gespeichert', error));
      } else {
        download(bytes, fileName);
      }
    } catch (error) {
      console.error(error);
      return { status: 'failed', message: `„${fileName}“ konnte nicht geschrieben werden.` };
    }

    this.ink.markSaved(revision);
    if (!this.ink.dirty) {
      window.clearTimeout(this.autosaveTimer);
      void this.enqueue(() => deleteRecovery(this.doc.recoveryKey));
    }
    return { status: 'saved', fileName };
  }

  /**
   * Ziel der Kopie: bereits gewähltes Ziel, die geöffnete Inkpane-Kopie selbst oder der
   * Speichern-Dialog (im Ordner des Originals, Name vorgeschlagen). `null`: kein Dateizugriff
   * möglich, es wird heruntergeladen. `undefined`: abgebrochen.
   */
  private async resolveTarget(): Promise<FileSystemFileHandle | null | undefined> {
    const own = this.doc.isInkpaneCopy ? this.doc.source.handle : undefined;
    const known = this.target ?? own;
    if (known) {
      if (await ensureWritePermission(known)) return known;
      if (this.target) return undefined;
      // Kopie darf nicht beschrieben werden: neues Ziel wählen lassen
    }

    if (typeof window.showSaveFilePicker !== 'function') return null;
    const handle = await window.showSaveFilePicker({
      id: 'inkpane-save',
      suggestedName: this.suggestedName(),
      startIn: this.doc.source.handle ?? 'documents',
      types: PICKER_TYPES,
    });
    // Das Original nie überschreiben – auch nicht, wenn es im Dialog ausgewählt wird
    const original = this.doc.source.handle;
    if (original && !this.doc.isInkpaneCopy && (await handle.isSameEntry(original).catch(() => false))) {
      throw new OriginalTargetError();
    }
    return handle;
  }

  /** Vorgeschlagener Dateiname: Kopie `<Original>_inkpane.pdf` bzw. „Unbenannt 1.pdf“ (neues Dokument) */
  private suggestedName(): string {
    return this.doc.isNew ? newDocumentFileName(this.doc.name) : copyName(this.doc.name);
  }

  /** Erzeugt die Bytes der Kopie im Save-Worker. */
  private async buildCopy(): Promise<Uint8Array> {
    const plan = this.ink.pagePlan();
    const pages: PageInk[] = [];
    for (const [pageIndex, elements] of this.ink.allPages()) {
      const source = plan[pageIndex];
      if (!source) continue;
      let toPdf: Matrix;
      if (source.kind === 'pdf') {
        // Duplikate haben dieselbe Lage (CropBox) wie ihre Vorlage; die Drehung ist die im PDF
        // plus „Seite drehen“ (so steht sie danach auch in der Kopie)
        const page = await this.doc.proxy.getPage(source.index + 1);
        toPdf = invertMatrix(page.getViewport({ scale: 1, rotation: viewRotation(page, sourceRotation(source)) }).transform as unknown as Matrix);
      } else {
        // Leere Seite: Ursprung unten links, keine Drehung
        toPdf = [1, 0, 0, -1, 0, source.height];
      }
      // Kopien: An den Worker geht ein fester Stand, auch wenn währenddessen weitergezeichnet wird
      pages.push({ pageIndex, toPdf, elements: elements.map((e) => (isPageObject(e) ? { ...e } : { ...e, points: [...e.points] })) });
    }
    const all = this.ink.allPages();
    const data = serializeInk(plan.length, all);
    // Bilder: einmal als Bild im PDF, einmal (Base64) in den Inkpane-Daten zum Wiederöffnen
    const images: ImagePayload[] = [];
    const embedded: InkDataImage[] = [];
    for (const image of imageStore.list(usedImageIds(all))) {
      const bytes = new Uint8Array(await image.blob.arrayBuffer());
      embedded.push({ id: image.id, type: image.type, width: image.width, height: image.height, data: bytesToBase64(bytes) });
      images.push({ id: image.id, type: image.type, bytes });
    }
    if (embedded.length > 0) data.images = embedded;
    const base = await this.doc.proxy.getData();
    const { writeCopyInWorker } = await import('./save-client');
    return writeCopyInWorker(base, pages, encodeInk(data), this.ink.hasOriginalPages ? null : plan, images);
  }

  private scheduleAutosave(): void {
    window.clearTimeout(this.autosaveTimer);
    this.autosaveTimer = window.setTimeout(() => this.flush(), AUTOSAVE_DELAY_MS);
  }

  /** Schreibt den Zwischenspeicher sofort (z. B. vor dem Schließen des Fensters). */
  flush(): void {
    window.clearTimeout(this.autosaveTimer);
    if (this.destroyed) return;
    const key = this.doc.recoveryKey;
    if (!this.ink.dirty) {
      void this.enqueue(() => deleteRecovery(key));
      return;
    }
    const all = this.ink.allPages();
    const images = imageStore.list(usedImageIds(all));
    const entry = {
      key,
      name: this.doc.name,
      updated: Date.now(),
      ink: serializeInk(this.ink.pageCount, all),
      images: images.length > 0 ? images : undefined,
      pages: this.ink.hasOriginalPages ? undefined : this.ink.pagePlan(),
      handle: this.doc.source.handle,
      created: this.doc.source.created ? { name: this.doc.source.name, file: this.doc.source.file, plan: this.doc.source.created.plan } : undefined,
      target: this.doc.isNew ? (this.target ?? undefined) : undefined,
    };
    void this.enqueue(() => putRecovery(entry));
  }

  /** Zeichnungen bewusst verwerfen (Tab ohne Speichern geschlossen). */
  discard(): Promise<unknown> {
    window.clearTimeout(this.autosaveTimer);
    const key = this.doc.recoveryKey;
    return this.enqueue(() => deleteRecovery(key));
  }

  destroy(): void {
    this.destroyed = true;
    window.clearTimeout(this.autosaveTimer);
    this.unsubscribe();
  }

  private enqueue(task: () => Promise<unknown>): Promise<unknown> {
    this.queue = this.queue.then(task).catch((error: unknown) => console.warn('Zwischenspeicher', error));
    return this.queue;
  }
}

function toStoredImage(image: ParsedImage): StoredImage {
  return { id: image.id, type: image.type, width: image.width, height: image.height, blob: new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.type }) };
}

/** Bilder aufnehmen und dekodieren (kaputte Einträge werden übersprungen). */
async function addImages(images: readonly StoredImage[]): Promise<void> {
  await Promise.all(images.filter((i) => i && typeof i.id === 'string' && i.blob instanceof Blob).map((i) => imageStore.add(i)));
}

class OriginalTargetError extends Error {
  constructor() {
    super('Das Original wird nie überschrieben – bitte einen anderen Dateinamen wählen.');
  }
}

async function ensureWritePermission(handle: FileSystemFileHandle): Promise<boolean> {
  const descriptor = { mode: 'readwrite' } as const;
  if (!handle.queryPermission || !handle.requestPermission) return true;
  if ((await handle.queryPermission(descriptor)) === 'granted') return true;
  try {
    return (await handle.requestPermission(descriptor)) === 'granted';
  } catch {
    return false;
  }
}

/** Rückfall ohne File System Access API: als Download speichern. */
function download(bytes: Uint8Array, fileName: string): void {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
