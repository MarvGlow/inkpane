import type { ImagePayload, PageInk } from './pdf-writer';
import type { SaveRequest, SaveResponse } from './save-worker';
import type { PageSource } from '../pdf/page-source';

/** Fehler aus dem Save-Worker mit dem ursprünglichen Namen (z. B. `EncryptedPdfError`). */
export class SaveWorkerError extends Error {
  constructor(name: string, message: string) {
    super(message);
    this.name = name;
  }
}

type Pending = { resolve: (bytes: Uint8Array | null) => void; reject: (error: Error) => void };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./save-worker.ts', import.meta.url), { type: 'module', name: 'inkpane-save' });
  worker.addEventListener('message', (event: MessageEvent<SaveResponse>) => {
    const response = event.data;
    const entry = pending.get(response.id);
    if (!entry) return;
    pending.delete(response.id);
    if (response.ok) entry.resolve(response.bytes);
    else entry.reject(new SaveWorkerError(response.name, response.message));
  });
  worker.addEventListener('error', (event) => {
    const error = new Error(event.message || 'Save-Worker fehlgeschlagen');
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
    worker?.terminate();
    worker = null;
  });
  return worker;
}

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

function request(message: WithoutId<SaveRequest>, transfer: Transferable[]): Promise<Uint8Array | null> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...message, id } as SaveRequest, transfer);
  });
}

/** Entfernt Inkpane-Anmerkungen und -Anhang. `null`: nichts gefunden. Übernimmt `bytes` (Transfer). */
export function stripInkpaneInWorker(bytes: Uint8Array): Promise<Uint8Array | null> {
  return request({ type: 'strip', bytes }, [bytes.buffer as ArrayBuffer]);
}

/**
 * Baut die Kopie mit Anmerkungen und eingebetteten Strichdaten, ggf. mit neuer Seitenfolge
 * (`plan`, `null` = unverändert) und eingefügten Bildern. Übernimmt `base` und die Bilddaten (Transfer).
 */
export async function writeCopyInWorker(
  base: Uint8Array,
  pages: PageInk[],
  ink: Uint8Array,
  plan: PageSource[] | null = null,
  images: ImagePayload[] = [],
): Promise<Uint8Array> {
  const transfer = [base.buffer as ArrayBuffer, ink.buffer as ArrayBuffer, ...images.map((i) => i.bytes.buffer as ArrayBuffer)];
  const bytes = await request({ type: 'write', base, pages, ink, plan, images }, transfer);
  if (!bytes) throw new Error('Keine Daten vom Save-Worker');
  return bytes;
}
