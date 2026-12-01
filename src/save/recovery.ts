import type { InkData } from './ink-data';
import type { PageSource } from '../pdf/page-source';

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
  /** Datei-Handle (sofern vorhanden), damit das Dokument direkt wieder geöffnet werden kann */
  handle?: FileSystemFileHandle;
}

const DB_NAME = 'inkpane';
const STORE = 'recovery';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('IndexedDB nicht verfügbar'));
    };
  });
  return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? request.error ?? new Error('IndexedDB-Fehler'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB abgebrochen'));
  });
}

export async function putRecovery(entry: RecoveryEntry): Promise<void> {
  try {
    await run('readwrite', (store) => store.put(entry));
  } catch (error) {
    // Ein Handle lässt sich in seltenen Fällen nicht speichern – dann ohne Handle
    if (entry.handle) await run('readwrite', (store) => store.put({ ...entry, handle: undefined }));
    else throw error;
  }
}

export async function getRecovery(key: string): Promise<RecoveryEntry | undefined> {
  return run<RecoveryEntry | undefined>('readonly', (store) => store.get(key) as IDBRequest<RecoveryEntry | undefined>);
}

export async function deleteRecovery(key: string): Promise<void> {
  await run('readwrite', (store) => store.delete(key));
}

export async function listRecovery(): Promise<RecoveryEntry[]> {
  const all = await run<RecoveryEntry[]>('readonly', (store) => store.getAll() as IDBRequest<RecoveryEntry[]>);
  return all.sort((a, b) => b.updated - a.updated);
}
