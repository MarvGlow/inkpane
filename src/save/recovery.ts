import type { InkData } from './ink-data';
import type { StoredImage } from '../ink/images';
import type { PageSource } from '../pdf/page-source';
import { dbDelete, dbGet, dbGetAll, dbPut } from './app-db';

/**
 * Automatisches Zwischenspeichern in IndexedDB: Ungespeicherte Zeichnungen überstehen so einen
 * Absturz oder ein versehentlich geschlossenes Fenster. Ein Eintrag je Dokument; er wird nach
 * dem Speichern bzw. bewusstem Verwerfen gelöscht.
 */
export interface RecoveryEntry {
  /** `PdfDocument.recoveryKey` */
  key: string;
  name: string;
  /** Zeitpunkt (ms) */
  updated: number;
  ink: InkData;
  /** Seitenfolge, falls Seiten eingefügt, gelöscht oder verschoben wurden (seit Etappe 5) */
  pages?: PageSource[];
  /** Bilddaten der eingefügten Bilder (seit Etappe 12; als Blob, nicht in `ink`) */
  images?: StoredImage[];
  /** Datei-Handle (sofern vorhanden), damit das Dokument direkt wieder geöffnet werden kann */
  handle?: FileSystemFileHandle;
  /**
   * Neues Dokument ohne PDF (seit Etappe 16): die erzeugte Grundlage (wenige hundert Bytes, unter
   * ihrem ursprünglichen Namen – der gehört zum Schlüssel) und die Seitenfolge beim Anlegen
   */
  created?: { name: string; file: File; plan: PageSource[] };
  /** Neues Dokument, das schon einmal gespeichert wurde: seine Datei (Strg+S schreibt dorthin) */
  target?: FileSystemFileHandle;
}

export async function putRecovery(entry: RecoveryEntry): Promise<void> {
  try {
    await dbPut('recovery', entry);
  } catch (error) {
    // Ein Handle lässt sich in seltenen Fällen nicht speichern – dann ohne Handle
    if (entry.handle || entry.target) await dbPut('recovery', { ...entry, handle: undefined, target: undefined });
    else throw error;
  }
}

export function getRecovery(key: string): Promise<RecoveryEntry | undefined> {
  return dbGet<RecoveryEntry>('recovery', key);
}

export function deleteRecovery(key: string): Promise<void> {
  return dbDelete('recovery', key);
}

export async function listRecovery(): Promise<RecoveryEntry[]> {
  const all = await dbGetAll<RecoveryEntry>('recovery');
  return all.sort((a, b) => b.updated - a.updated);
}
