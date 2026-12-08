/**
 * Eingefügte Bilder (Etappe 12, siehe decisions/004-objekte.md). Ein Bild auf
 * der Seite ist ein Objekt der Art `image` (`ink/objects.ts`), das nur die **Kennung** seiner
 * Bilddaten trägt. Die Daten selbst liegen hier, einmal je Fenster: So bleiben die Elementliste,
 * Rückgängig, das Zwischenspeichern und die Nachrichten an das Präsentationsfenster klein, und
 * dasselbe Bild (dupliziert, mehrfach eingefügt) ist nur einmal gespeichert.
 *
 * Die Kennung ist ein Hash der Bilddaten: gleiche Bilder bekommen dieselbe Kennung, auch nach
 * dem Speichern und Wiederöffnen.
 */

export type ImageType = 'image/png' | 'image/jpeg';

export const IMAGE_TYPES: readonly ImageType[] = ['image/png', 'image/jpeg'];

export interface StoredImage {
  id: string;
  type: ImageType;
  /** Größe in Bildpunkten */
  width: number;
  height: number;
  blob: Blob;
}

/** Längste Kante eines eingefügten Bilds (Bildpunkte); größere werden verkleinert */
export const MAX_IMAGE_EDGE = 2048;
/** Ab dieser Größe wird ein Bild ohne Transparenz als JPEG gespeichert, wenn das kleiner ist */
export const JPEG_THRESHOLD_BYTES = 1_000_000;
export const JPEG_QUALITY = 0.9;

/** Gültige Kennung (Hex, Anfang des SHA-256) */
export const IMAGE_ID_PATTERN = /^[0-9a-f]{16,64}$/;

/** Größe nach dem Verkleinern: längste Kante höchstens `maxEdge`, Seitenverhältnis bleibt. */
export function scaledImageSize(width: number, height: number, maxEdge = MAX_IMAGE_EDGE): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const s = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** Kennung der Bilddaten: die ersten 32 Hex-Zeichen des SHA-256. */
export async function imageId(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

type ReadyListener = (id: string) => void;

/**
 * Bilddaten eines Fensters mit den dekodierten Bildern zum Zeichnen. Bilder werden nie
 * entfernt (Rückgängig kann ein gelöschtes Bild jederzeit zurückholen).
 */
export class ImageStore {
  private readonly images = new Map<string, StoredImage>();
  private readonly bitmaps = new Map<string, ImageBitmap>();
  private readonly decoding = new Map<string, Promise<void>>();
  private readonly listeners = new Set<ReadyListener>();

  has(id: string): boolean {
    return this.images.has(id);
  }

  get(id: string): StoredImage | undefined {
    return this.images.get(id);
  }

  /** Die bekannten Bilder zu diesen Kennungen (unbekannte fehlen). */
  list(ids: Iterable<string>): StoredImage[] {
    const out: StoredImage[] = [];
    for (const id of new Set(ids)) {
      const image = this.images.get(id);
      if (image) out.push(image);
    }
    return out;
  }

  /** Nimmt ein Bild auf und dekodiert es; das Versprechen ist erfüllt, sobald es gezeichnet werden kann. */
  add(image: StoredImage): Promise<void> {
    if (!this.images.has(image.id)) this.images.set(image.id, image);
    return this.decode(image.id);
  }

  /** Das dekodierte Bild (oder `undefined`, solange es noch dekodiert wird bzw. fehlt). */
  bitmap(id: string): ImageBitmap | undefined {
    const bitmap = this.bitmaps.get(id);
    if (!bitmap && this.images.has(id)) void this.decode(id);
    return bitmap;
  }

  /** Meldet, wenn ein Bild fertig dekodiert ist (z. B. um die Seite neu zu zeichnen). */
  onReady(listener: ReadyListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private decode(id: string): Promise<void> {
    if (this.bitmaps.has(id)) return Promise.resolve();
    const running = this.decoding.get(id);
    if (running) return running;
    const image = this.images.get(id);
    if (!image || typeof createImageBitmap !== 'function') return Promise.resolve();
    const task = createImageBitmap(image.blob)
      .then((bitmap) => {
        this.bitmaps.set(id, bitmap);
        for (const listener of this.listeners) listener(id);
      })
      .catch((error: unknown) => console.warn('Bild nicht lesbar', error))
      .finally(() => this.decoding.delete(id));
    this.decoding.set(id, task);
    return task;
  }
}

/** Bilddaten dieses Fensters */
export const imageStore = new ImageStore();

/**
 * Bereitet ein Bild aus der Zwischenablage auf: verkleinert auf höchstens `MAX_IMAGE_EDGE`,
 * neu kodiert als PNG (Bildschirmfotos bleiben scharf); große Bilder ohne Transparenz als JPEG,
 * wenn das kleiner ist. Dabei fallen auch Metadaten weg.
 */
export async function prepareImage(source: Blob): Promise<StoredImage> {
  const bitmap = await createImageBitmap(source);
  try {
    const size = scaledImageSize(bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(size.width, size.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kein Canvas verfügbar');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    let blob = await canvas.convertToBlob({ type: 'image/png' });
    let type: ImageType = 'image/png';
    if (blob.size > JPEG_THRESHOLD_BYTES && isOpaque(ctx, size.width, size.height)) {
      const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
      if (jpeg.size < blob.size) {
        blob = jpeg;
        type = 'image/jpeg';
      }
    }
    const id = await imageId(new Uint8Array(await blob.arrayBuffer()));
    return { id, type, width: size.width, height: size.height, blob };
  } finally {
    bitmap.close();
  }
}

function isOpaque(ctx: OffscreenCanvasRenderingContext2D, width: number, height: number): boolean {
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) return false;
  return true;
}

/** Bildarten, die sich einfügen lassen (Zwischenablage, Datei, Ziehen); GIF: das erste Bild */
export const IMAGE_FILE_TYPES: Record<string, string[]> = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'image/gif': ['.gif'],
};

/** Ist die Datei ein Bild, das Inkpane einfügen kann (nach Art oder Endung)? */
export function isImageFile(name: string, type: string): boolean {
  if (type in IMAGE_FILE_TYPES) return true;
  const lower = name.toLowerCase();
  return Object.values(IMAGE_FILE_TYPES).some((exts) => exts.some((ext) => lower.endsWith(ext)));
}

/** Das erste Bild in einem Einfügen-Ereignis (Strg+V) oder `null`. */
export function clipboardImage(data: DataTransfer | null): Blob | null {
  if (!data) return null;
  for (const item of Array.from(data.items)) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
    const file = item.getAsFile();
    if (file) return file;
  }
  return Array.from(data.files).find((f) => f.type.startsWith('image/')) ?? null;
}

/** Was Inkpane aus der Zwischenablage braucht: ein Bild und die Kennung einer kopierten Auswahl */
export interface ClipboardContents {
  image: Blob | null;
  /** HTML (enthält ggf. die Kennung, siehe `ink/element-clipboard.ts`) */
  html: string | null;
  /** Eigenes Format „web application/x-inkpane-clip“ (neben einem kopierten Bild) */
  custom: string | null;
}

/**
 * Liest die Zwischenablage (Knopf „Einfügen“; Edge fragt beim ersten Mal nach der Erlaubnis).
 */
export async function readClipboardContents(customFormat: string): Promise<ClipboardContents> {
  try {
    return await readClipboardOnce(customFormat);
  } catch (error) {
    // Beim ersten Mal zeigt Edge die Erlaubnisabfrage; solange sie offen ist, hat die Seite keinen
    // Fokus, und das Lesen wird abgelehnt (auf dem Surface: erster Druck scheiterte, zweiter
    // klappte). Daher: auf die Antwort und
    // den Fokus warten und einmal erneut lesen.
    const status = await clipboardPermission();
    if (status?.state === 'denied') throw error;
    if (status?.state === 'prompt') await permissionAnswered(status, PERMISSION_WAIT_MS);
    if (status && status.state !== 'granted') throw error;
    await windowFocused(FOCUS_WAIT_MS);
    return readClipboardOnce(customFormat);
  }
}

/** So lange wird auf die Antwort in der Erlaubnisabfrage gewartet */
const PERMISSION_WAIT_MS = 60_000;
/** So lange wird danach auf den Fokus des Fensters gewartet */
const FOCUS_WAIT_MS = 2_000;

async function readClipboardOnce(customFormat: string): Promise<ClipboardContents> {
  const items = await navigator.clipboard.read();
  const out: ClipboardContents = { image: null, html: null, custom: null };
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'));
    if (type && !out.image) out.image = await item.getType(type);
    if (item.types.includes('text/html') && out.html === null) out.html = await (await item.getType('text/html')).text();
    if (item.types.includes(customFormat) && out.custom === null) out.custom = await (await item.getType(customFormat)).text();
  }
  return out;
}

/** Stand der Erlaubnis „Zwischenablage lesen“ (`null`, wenn der Browser es nicht verrät). */
async function clipboardPermission(): Promise<PermissionStatus | null> {
  try {
    return await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
  } catch {
    return null;
  }
}

/** Wartet, bis die Erlaubnisabfrage beantwortet ist (oder höchstens `ms`). */
export function permissionAnswered(status: Pick<PermissionStatus, 'state' | 'addEventListener' | 'removeEventListener'>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (status.state !== 'prompt') {
      resolve();
      return;
    }
    const done = (): void => {
      clearTimeout(timer);
      status.removeEventListener('change', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    status.addEventListener('change', done);
  });
}

/** Wartet, bis das Fenster den Fokus hat (oder höchstens `ms`), plus einen kurzen Moment. */
function windowFocused(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const settle = (): void => {
      clearTimeout(timer);
      window.removeEventListener('focus', settle);
      // Edge braucht nach dem Schließen der Abfrage einen Moment, bis das Lesen erlaubt ist
      setTimeout(resolve, 50);
    };
    const timer = setTimeout(settle, ms);
    if (document.hasFocus()) settle();
    else window.addEventListener('focus', settle);
  });
}

// ── Base64 (Bilddaten in den eingebetteten Inkpane-Daten) ─────────────────

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}
