import { stripInkpane, writeCopy, type ImagePayload, type PageInk } from './pdf-writer';
import type { PageSource } from '../pdf/page-source';

/**
 * Save-Worker: pdf-lib liest und schreibt das ganze PDF. Das kann bei großen Dateien eine
 * Sekunde dauern – im Worker blockiert das weder Stift noch Rendern.
 */

export type SaveRequest =
  | { id: number; type: 'strip'; bytes: Uint8Array }
  | { id: number; type: 'write'; base: Uint8Array; pages: PageInk[]; ink: Uint8Array; plan: PageSource[] | null; images: ImagePayload[] };

export type SaveResponse =
  | { id: number; ok: true; bytes: Uint8Array | null }
  | { id: number; ok: false; name: string; message: string };

// Im Worker ist `self` der Worker-Bereich; die Fenster-Typen genügen hier (postMessage mit Transfer-Liste)
self.addEventListener('message', (event: MessageEvent<SaveRequest>) => {
  const request = event.data;
  void (async () => {
    try {
      const bytes =
        request.type === 'strip'
          ? await stripInkpane(request.bytes)
          : await writeCopy(request.base, request.pages, request.ink, request.plan, request.images);
      const response: SaveResponse = { id: request.id, ok: true, bytes };
      self.postMessage(response, { transfer: bytes ? [bytes.buffer as ArrayBuffer] : [] });
    } catch (error) {
      const response: SaveResponse = {
        id: request.id,
        ok: false,
        name: error instanceof Error ? error.name : 'Error',
        message: error instanceof Error ? error.message : String(error),
      };
      self.postMessage(response, { transfer: [] });
    }
  })();
});
