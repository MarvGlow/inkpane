// Erzeugt Test-PDFs für die Seitenansicht (große Dokumente, gemischte Formate).
// Aufruf: node scripts/make-test-pdf.mjs <Zielordner>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const outDir = process.argv[2] ?? 'test-pdfs';
mkdirSync(outDir, { recursive: true });

const A4 = [595.28, 841.89];
const WIDE = [960, 540]; // 16:9-Folie
const SLIDE_4_3 = [720, 540];

async function build(name, count, sizeFor, title) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= count; i++) {
    const [width, height] = sizeFor(i);
    const page = doc.addPage([width, height]);
    // Feines Raster, um die Schärfe beim Zoomen zu prüfen
    for (let x = 40; x < width - 20; x += 20) {
      page.drawLine({ start: { x, y: 40 }, end: { x, y: height - 40 }, thickness: 0.25, color: rgb(0.8, 0.85, 0.9) });
    }
    page.drawRectangle({ x: 30, y: 30, width: width - 60, height: height - 60, borderColor: rgb(0.2, 0.3, 0.6), borderWidth: 2 });
    page.drawText(`${title}`, { x: 50, y: height - 80, size: 18, font: bold, color: rgb(0.2, 0.3, 0.6) });
    page.drawText(`Seite ${i} von ${count}`, { x: 50, y: height / 2, size: Math.min(width, height) / 8, font: bold });
    page.drawText('Kleiner Text zur Schärfeprüfung: Der schnelle braune Fuchs springt über den faulen Hund. 0123456789', {
      x: 50,
      y: 60,
      size: 6,
      font,
    });
    if (i % 7 === 0) {
      page.drawText('gedreht', { x: width - 80, y: 100, size: 14, font, rotate: degrees(90), color: rgb(0.7, 0.1, 0.1) });
    }
  }
  const bytes = await doc.save();
  writeFileSync(join(outDir, name), bytes);
  console.log(`${name}: ${count} Seiten, ${(bytes.length / 1024).toFixed(0)} KB`);
}

await build('gross-320-seiten.pdf', 320, (i) => (i % 50 === 0 ? WIDE : A4), 'Inkpane-Testdokument (A4, jede 50. Seite 16:9)');
await build('folien-4zu3.pdf', 12, () => SLIDE_4_3, 'Folien 4:3');
