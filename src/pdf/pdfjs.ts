import { getDocument, GlobalWorkerOptions, PasswordException, PDFWorker, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Der Worker wird von Vite als eigene Datei gebündelt und vom Service Worker gecacht.
GlobalWorkerOptions.workerSrc = workerUrl;

/** Ressourcen aus public/pdfjs/ (siehe scripts/copy-pdfjs-assets.mjs) – nie aus dem Netz. */
const assetBase = new URL('pdfjs/', document.baseURI).href;

/** Ein gemeinsamer Worker für alle Dokumente spart Speicher; gerendert wird nur der aktive Tab. */
let sharedWorker: PDFWorker | null = null;

export class PdfPasswordError extends Error {
  constructor() {
    super('Das PDF ist passwortgeschützt.');
    // Über den Namen erkennbar, ohne dieses (nachgeladene) Modul statisch zu importieren
    this.name = 'PdfPasswordError';
  }
}

export async function loadPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  sharedWorker ??= new PDFWorker();
  const task = getDocument({
    data,
    worker: sharedWorker,
    cMapUrl: `${assetBase}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assetBase}standard_fonts/`,
    wasmUrl: `${assetBase}wasm/`,
    iccUrl: `${assetBase}iccs/`,
    enableXfa: false,
  });
  try {
    return await task.promise;
  } catch (error) {
    if (error instanceof PasswordException) throw new PdfPasswordError();
    throw error;
  }
}
