// Kopiert die Laufzeit-Ressourcen von PDF.js (CMaps, Standardschriften, WASM-Decoder,
// Farbprofile) nach public/pdfjs/. Vite übernimmt sie von dort in dist/, und der
// Service Worker legt sie in den Precache – PDF.js lädt dann nichts aus dem Netz.
// Läuft automatisch vor `npm run dev` und `npm run build`.
import { cpSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', 'pdfjs-dist');
const target = join(root, 'public', 'pdfjs');

if (!existsSync(source)) {
  console.error('pdfjs-dist fehlt – bitte zuerst `npm install` ausführen.');
  process.exit(1);
}

// quickjs dient nur JavaScript in PDF-Formularen; das führt Inkpane bewusst nicht aus.
const skip = (path) => basename(path).startsWith('quickjs');

rmSync(target, { recursive: true, force: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(source, dir), join(target, dir), { recursive: true, filter: (p) => !skip(p) });
}
console.log('PDF.js-Ressourcen nach public/pdfjs/ kopiert.');
