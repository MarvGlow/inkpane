import { dbDelete, dbGet, dbGetAll, dbPut } from './app-db';

/**
 * Zuordnung Original → gespeicherte Kopie. Wird beim Speichern gemerkt; öffnet man später das
 * Original, bietet Inkpane die Kopie an. Es wird nicht auf dem Rechner gesucht – erkannt werden
 * nur Kopien, die mit dieser Inkpane-Installation gespeichert wurden.
 */
export interface CopyEntry {
  /** `PdfDocument.recoveryKey` des Originals (Fingerabdruck, Name, Größe) */
  key: string;
  /** Name des Originals */
  name: string;
  copy: FileSystemFileHandle;
  /** Zeitpunkt des letzten Speicherns (ms) */
  saved: number;
}

export async function rememberCopy(key: string, name: string, copy: FileSystemFileHandle): Promise<void> {
  await dbPut('copies', { key, name, copy, saved: Date.now() } satisfies CopyEntry);
}

export function findCopy(key: string): Promise<CopyEntry | undefined> {
  return dbGet<CopyEntry>('copies', key);
}

export function forgetCopy(key: string): Promise<void> {
  return dbDelete('copies', key);
}

/** Eine geöffnete Kopie wurde erneut gespeichert: Datum im Hinweis aktualisieren. */
export async function touchCopy(copy: FileSystemFileHandle): Promise<void> {
  for (const entry of await dbGetAll<CopyEntry>('copies')) {
    if (await entry.copy.isSameEntry(copy).catch(() => false)) await dbPut('copies', { ...entry, saved: Date.now() });
  }
}

export type CopyState = 'available' | 'missing' | 'unknown';

/**
 * Gibt es die Kopie noch? Ohne Leseberechtigung (nach einem Neustart) lässt sich das nicht
 * prüfen, ohne Edge nachfragen zu lassen – dann `unknown`, geprüft wird beim Öffnen.
 */
export async function copyState(handle: FileSystemFileHandle): Promise<CopyState> {
  try {
    if (handle.queryPermission && (await handle.queryPermission({ mode: 'read' })) !== 'granted') return 'unknown';
    await handle.getFile();
    return 'available';
  } catch (error) {
    return error instanceof DOMException && error.name === 'NotFoundError' ? 'missing' : 'unknown';
  }
}
