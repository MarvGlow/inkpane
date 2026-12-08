/**
 * Lokale App-Datenbank (IndexedDB `inkpane`). Enthält nur Verwaltungsdaten, keine geöffneten PDFs:
 * - `recovery`: ungespeicherte Zeichnungen je Dokument (Zwischenspeicher, Etappe 4); bei neuen
 *   Dokumenten (Etappe 16) auch deren winzige, von Inkpane erzeugte Grundlage-PDF
 * - `recent`: zuletzt geöffnete Dateien als Datei-Handles (Etappe 8)
 * - `copies`: welche gespeicherte Kopie zu welchem Original gehört (Etappe 8)
 */
export type StoreName = 'recovery' | 'recent' | 'copies';

const DB_NAME = 'inkpane';
const DB_VERSION = 2;
const STORES: readonly StoreName[] = ['recovery', 'recent', 'copies'];

/**
 * So lange wird höchstens auf die Datenbank gewartet. Hält ein anderes Fenster mit einer älteren
 * Inkpane-Version die Datenbank offen, kann das Erweitern auf die neue Version warten, bis jenes
 * Fenster geschlossen ist. Öffnen von PDFs darf daran nie hängen bleiben – die Verwaltungsdaten
 * (Zwischenspeicher, zuletzt geöffnet) fehlen dann nur vorübergehend.
 */
const OPEN_TIMEOUT_MS = 2500;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      dbPromise = null;
      reject(error);
    };
    const timer = window.setTimeout(
      () => fail(new Error('IndexedDB antwortet nicht (ist noch ein Inkpane-Fenster mit älterer Version offen?)')),
      OPEN_TIMEOUT_MS,
    );
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      // Eine neuere Inkpane-Version in einem anderen Fenster will die Datenbank erweitern
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      if (settled) {
        // Kam doch noch (nach dem Warten): für die nächsten Zugriffe verwenden
        dbPromise ??= Promise.resolve(db);
        return;
      }
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      clearTimeout(timer);
      fail(request.error ?? new Error('IndexedDB nicht verfügbar'));
    };
  });
  return dbPromise;
}

/** Ein Zugriff auf einen Speicher in einer eigenen Transaktion. */
export async function dbRun<T>(storeName: StoreName, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? request.error ?? new Error('IndexedDB-Fehler'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB abgebrochen'));
  });
}

export function dbGetAll<T>(storeName: StoreName): Promise<T[]> {
  return dbRun<T[]>(storeName, 'readonly', (store) => store.getAll() as IDBRequest<T[]>);
}

export function dbGet<T>(storeName: StoreName, key: string): Promise<T | undefined> {
  return dbRun<T | undefined>(storeName, 'readonly', (store) => store.get(key) as IDBRequest<T | undefined>);
}

export async function dbPut(storeName: StoreName, value: unknown): Promise<void> {
  await dbRun(storeName, 'readwrite', (store) => store.put(value));
}

export async function dbDelete(storeName: StoreName, key: string): Promise<void> {
  await dbRun(storeName, 'readwrite', (store) => store.delete(key));
}
