import type { DocumentSource } from '../pdf/document';
import { IMAGE_FILE_TYPES, isImageFile } from '../ink/images';

export interface PickResult {
  sources: DocumentSource[];
  /** Namen von Dateien, die keine PDFs sind */
  rejected: string[];
}

export function isPdfFile(name: string, type: string): boolean {
  return type === 'application/pdf' || /\.pdf$/i.test(name);
}

const PICKER_TYPES = [{ description: 'PDF-Dokumente', accept: { 'application/pdf': ['.pdf'] } }];

/** Dateidialog. Bevorzugt die File System Access API, damit später neben dem Original gespeichert werden kann. */
export async function pickPdfFiles(): Promise<PickResult> {
  if (typeof window.showOpenFilePicker === 'function') {
    let handles: FileSystemFileHandle[];
    try {
      handles = await window.showOpenFilePicker({ id: 'inkpane-open', multiple: true, types: PICKER_TYPES });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return { sources: [], rejected: [] };
      throw error;
    }
    const files = await Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
    return partition(files);
  }
  return partition((await pickWithInput()).map((file) => ({ file })));
}

function pickWithInput(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.multiple = true;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

function partition(entries: { file: File; handle?: FileSystemFileHandle }[]): PickResult {
  const result: PickResult = { sources: [], rejected: [] };
  for (const { file, handle } of entries) {
    if (isPdfFile(file.name, file.type)) result.sources.push({ name: file.name, file, handle });
    else result.rejected.push(file.name);
  }
  return result;
}

/** Bilddateien wählen (Knopf „Bild aus Datei“); leer bei Abbruch. */
export async function pickImageFiles(): Promise<File[]> {
  if (typeof window.showOpenFilePicker === 'function') {
    try {
      const handles = await window.showOpenFilePicker({
        id: 'inkpane-image',
        multiple: true,
        types: [{ description: 'Bilder', accept: IMAGE_FILE_TYPES }],
      });
      return await Promise.all(handles.map((handle) => handle.getFile()));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return [];
      throw error;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = Object.entries(IMAGE_FILE_TYPES).flatMap(([type, exts]) => [type, ...exts]).join(',');
    input.multiple = true;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

/** Bilddateien, die auf das Fenster gezogen wurden, und wo sie losgelassen wurden */
export interface ImageDrop {
  files: File[];
  clientX: number;
  clientY: number;
  /** Element unter der Stelle des Loslassens */
  target: Element | null;
}

/** Zieht der Nutzer nur Bilder? (Art der Dateien ist beim Ziehen schon bekannt) */
function onlyImages(event: DragEvent): boolean {
  const items = [...(event.dataTransfer?.items ?? [])].filter((item) => item.kind === 'file');
  return items.length > 0 && items.every((item) => item.type in IMAGE_FILE_TYPES);
}

/**
 * Drag & Drop von PDFs auf das ganze Fenster. Während des Ziehens wird `overlay` angezeigt.
 * In Edge liefert `getAsFileSystemHandle` zusätzlich einen Datei-Handle. Bilddateien gehen an
 * `onImages` (Einfügen auf der Seite an der Stelle des Loslassens, Etappe 17).
 */
export function installFileDrop(
  overlay: HTMLElement,
  onDrop: (result: Promise<PickResult>) => void,
  onImages?: (drop: ImageDrop) => void,
): void {
  let depth = 0;
  const carriesFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false;
  const hide = (): void => {
    depth = 0;
    overlay.hidden = true;
    overlay.classList.remove('images');
  };
  const label = overlay.firstElementChild as HTMLElement | null;
  const pdfLabel = label?.textContent ?? '';

  window.addEventListener('dragenter', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth++;
    // Bilder: Hinweis schmal oben, damit man sieht, wohin das Bild kommt
    const images = !!onImages && onlyImages(event);
    overlay.classList.toggle('images', images);
    if (label) label.textContent = images ? 'Bild auf der Seite ablegen' : pdfLabel;
    overlay.hidden = false;
  });
  window.addEventListener('dragover', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (event) => {
    if (!carriesFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) overlay.hidden = true;
  });
  window.addEventListener('drop', (event) => {
    if (!carriesFiles(event) || !event.dataTransfer) return;
    event.preventDefault();
    hide();
    // Alles synchron abgreifen: Nach dem ersten await ist dataTransfer geleert
    let items = [...event.dataTransfer.items].filter((item) => item.kind === 'file');
    if (onImages) {
      const images = items.map((item) => item.getAsFile()).filter((file): file is File => !!file && isImageFile(file.name, file.type));
      if (images.length > 0) {
        onImages({ files: images, clientX: event.clientX, clientY: event.clientY, target: document.elementFromPoint(event.clientX, event.clientY) });
        items = items.filter((item) => {
          const file = item.getAsFile();
          return !!file && !isImageFile(file.name, file.type);
        });
        if (items.length === 0) return;
      }
    }
    const pending = items.map((item) => ({
      file: item.getAsFile(),
      handle: item.getAsFileSystemHandle?.() ?? Promise.resolve(null),
    }));
    onDrop(
      (async () => {
        const entries: { file: File; handle?: FileSystemFileHandle }[] = [];
        for (const { file, handle } of pending) {
          if (!file) continue;
          const resolved = await handle.catch(() => null);
          entries.push({ file, handle: resolved?.kind === 'file' ? (resolved as FileSystemFileHandle) : undefined });
        }
        return partition(entries);
      })(),
    );
  });
}

/**
 * „Öffnen mit → Inkpane“ im Explorer (File Handling API). Edge reiht die Dateien in die
 * `launchQueue` ein; wegen `launch_type: single-client` landen weitere Dateien im laufenden
 * Fenster. Die Handles erlauben später das Speichern neben dem Original.
 */
export function installLaunchHandler(onLaunch: (result: Promise<PickResult>) => void): boolean {
  const queue = window.launchQueue;
  if (!queue) return false;
  queue.setConsumer((params) => {
    if (!params.files || params.files.length === 0) return;
    onLaunch(launchFiles(params.files));
  });
  return true;
}

/** Datei-Handles aus einem Start in Dateien umsetzen; Ordner und Unlesbares werden übergangen. */
export async function launchFiles(handles: readonly FileSystemHandle[]): Promise<PickResult> {
  const entries: { file: File; handle?: FileSystemFileHandle }[] = [];
  const unreadable: string[] = [];
  for (const handle of handles) {
    if (handle.kind !== 'file') continue;
    const fileHandle = handle as FileSystemFileHandle;
    try {
      entries.push({ file: await fileHandle.getFile(), handle: fileHandle });
    } catch {
      unreadable.push(handle.name);
    }
  }
  const result = partition(entries);
  result.rejected.push(...unreadable);
  return result;
}
