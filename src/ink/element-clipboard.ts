/**
 * Kopieren und Einfügen einer Lasso-Auswahl über Seiten und Tabs (Etappe 17, SPEC 3.13).
 *
 * **Strg+V fügt immer das zuletzt Kopierte ein** (Entscheidung 07.12.2026): Die Auswahl selbst
 * liegt in einem eigenen Speicher des Fensters (`ElementClip`), in die Windows-Zwischenablage
 * kommt nur eine **Kennung**. Findet das Einfügen diese Kennung, kommt die Inkpane-Auswahl; hat
 * man danach anderswo etwas kopiert, ist die Kennung überschrieben, und es gilt die
 * Zwischenablage. Nach einem Neustart ist der Speicher leer – dann gilt immer die Zwischenablage.
 *
 * - Immer zuerst: Kennung als HTML (`data-inkpane-clip`) über das Kopieren-Ereignis des Browsers
 *   (`execCommand('copy')`, braucht keine Erlaubnis). Das sehen das Einfügen-Ereignis (Strg+V)
 *   und das Lesen der Zwischenablage (Knopf „Einfügen“)
 * - Genau ein Bild: danach zusätzlich das Bild in voller Auflösung als PNG (für Word,
 *   PowerPoint …) mit der Kennung im eigenen Format `web application/x-inkpane-clip` (Async
 *   Clipboard API; ersetzt das HTML). Das Einfügen-Ereignis sieht dieses Format nicht; dort wird
 *   das Bild der Zwischenablage mit dem kopierten verglichen (gleiche Bildpunkte = dasselbe Bild)
 */
import type { InkElement } from './objects';
import type { StoredImage } from './images';

/** Eigenes Format neben einem kopierten Bild (Async Clipboard API, „Web Custom Format“) */
export const CLIP_CUSTOM_FORMAT = 'web application/x-inkpane-clip';
/** Attribut mit der Kennung im HTML einer kopierten Auswahl */
export const CLIP_HTML_ATTRIBUTE = 'data-inkpane-clip';

/** Die zuletzt in Inkpane kopierte Auswahl */
export interface ElementClip {
  token: string;
  /** Kopien der Elemente (eigene IDs werden erst beim Einfügen vergeben) */
  elements: InkElement[];
  /** Genau ein Bild gewählt: seine Bilddaten (ins Windows-Clipboard als PNG) */
  image: StoredImage | null;
  /** Die Kennung steht in der Windows-Zwischenablage (Schreiben hat geklappt) */
  marked: boolean;
}

/** Neue zufällige Kennung (32 Hex-Zeichen) */
export function newClipToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** HTML mit der Kennung (wird z. B. in Word zu „Inkpane-Auswahl“) */
export function clipHtml(token: string): string {
  return `<span ${CLIP_HTML_ATTRIBUTE}="${token}">Inkpane-Auswahl</span>`;
}

/** Die Kennung aus HTML der Zwischenablage (oder `null`) */
export function clipTokenFromHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  const match = new RegExp(`${CLIP_HTML_ATTRIBUTE}=["']?([0-9a-f]{32})`).exec(html);
  return match ? match[1]! : null;
}

/** Was beim Einfügen kommt */
export type PasteChoice = 'clip' | 'image' | 'none';

export interface PasteInput {
  /** Kennung aus HTML bzw. eigenem Format */
  token: string | null;
  /** Bild in der Zwischenablage */
  hasImage: boolean;
  /** Ist das Bild der Zwischenablage das kopierte Inkpane-Bild? (wird nur bei Bedarf gefragt) */
  sameImage: () => Promise<boolean>;
}

/**
 * Entscheidet, was Strg+V bzw. „Einfügen“ einfügt: die Inkpane-Auswahl, wenn ihre Kennung in der
 * Zwischenablage steht (bzw. das kopierte Bild dort liegt); sonst ein Bild aus der
 * Zwischenablage. Konnte die Kennung beim Kopieren nicht geschrieben werden, kommt ohne Bild die
 * Inkpane-Auswahl.
 */
export async function choosePaste(clip: ElementClip | null, input: PasteInput): Promise<PasteChoice> {
  if (clip && input.token === clip.token) return 'clip';
  if (input.hasImage) {
    if (clip?.image && (await input.sameImage())) return 'clip';
    return 'image';
  }
  if (clip && !clip.marked && input.token === null) return 'clip';
  return 'none';
}

/**
 * Kennung über das Kopieren-Ereignis in die Zwischenablage schreiben (synchron, ohne Erlaubnis).
 * Muss direkt in der Bedienhandlung (Taste, Klick) aufgerufen werden. Gibt zurück, ob es geklappt hat.
 */
export function writeClipMarker(token: string): boolean {
  let written = false;
  const onCopy = (event: ClipboardEvent): void => {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/html', clipHtml(token));
    event.preventDefault();
    event.stopImmediatePropagation();
    written = true;
  };
  document.addEventListener('copy', onCopy, { capture: true });
  try {
    // Veraltet, aber in Edge der einzige Weg ohne Erlaubnis; löst das Kopieren-Ereignis aus
    document.execCommand('copy');
  } catch {
    written = false;
  } finally {
    document.removeEventListener('copy', onCopy, { capture: true });
  }
  return written;
}

/**
 * Legt ein einzelnes Bild als PNG mit der Kennung im eigenen Format in die Windows-Zwischenablage
 * (Async Clipboard API). Muss direkt in der Bedienhandlung aufgerufen werden. Gibt zurück, ob es
 * geklappt hat; sonst bleibt die Kennung von `writeClipMarker` stehen.
 */
export async function writeClipImage(token: string, image: StoredImage): Promise<boolean> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false;
  try {
    const custom = new Blob([token], { type: CLIP_CUSTOM_FORMAT });
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(image), [CLIP_CUSTOM_FORMAT]: custom })]);
    } catch (error) {
      // Ohne eigenes Format (falls der Browser es nicht kennt): nur das Bild – erkannt wird es dann am Vergleich
      console.warn('Eigenes Format nicht geschrieben', error);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(image) })]);
    }
    return true;
  } catch (error) {
    console.warn('Bild nicht in die Zwischenablage geschrieben', error);
    return false;
  }
}

/** Das Bild als PNG (die Zwischenablage nimmt nur PNG); JPEG-Bilder werden umgewandelt. */
export async function pngBlob(image: StoredImage): Promise<Blob> {
  if (image.type === 'image/png') return image.blob;
  const bitmap = await createImageBitmap(image.blob);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
  }
}

/** Kantenlänge, auf die Bilder für den Vergleich verkleinert werden */
const COMPARE_EDGE = 256;
/** Erlaubte Abweichung je Farbkanal beim Vergleich (Rundung beim Umkodieren) */
const COMPARE_TOLERANCE = 3;

/**
 * Zeigen zwei Bilder dieselben Bildpunkte? Gleiche Größe und – verkleinert verglichen – gleiche
 * Farben (kleine Rundungsabweichungen erlaubt). So wird ein kopiertes Bild wiedererkannt, auch
 * wenn Windows es neu kodiert hat.
 */
export async function sameImagePixels(a: Blob, b: Blob): Promise<boolean> {
  let first: ImageBitmap | null = null;
  let second: ImageBitmap | null = null;
  try {
    [first, second] = await Promise.all([createImageBitmap(a), createImageBitmap(b)]);
    if (first.width !== second.width || first.height !== second.height) return false;
    const s = Math.min(1, COMPARE_EDGE / Math.max(first.width, first.height));
    const w = Math.max(1, Math.round(first.width * s));
    const h = Math.max(1, Math.round(first.height * s));
    const pixels = (bitmap: ImageBitmap): Uint8ClampedArray => {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Kein Canvas verfügbar');
      ctx.drawImage(bitmap, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    return pixelsMatch(pixels(first), pixels(second));
  } catch {
    return false;
  } finally {
    first?.close();
    second?.close();
  }
}

/** Gleiche RGBA-Daten bis auf `tolerance` je Kanal; durchsichtige Bildpunkte zählen nur mit ihrer Deckkraft. */
export function pixelsMatch(a: ArrayLike<number>, b: ArrayLike<number>, tolerance = COMPARE_TOLERANCE): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i + 3 < a.length; i += 4) {
    const alphaA = a[i + 3]!;
    const alphaB = b[i + 3]!;
    if (Math.abs(alphaA - alphaB) > tolerance) return false;
    if (alphaA === 0 && alphaB === 0) continue;
    for (let c = 0; c < 3; c++) if (Math.abs(a[i + c]! - b[i + c]!) > tolerance) return false;
  }
  return true;
}
