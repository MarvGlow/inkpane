import { describe, expect, it } from 'vitest';
import { isPdfFile, launchFiles } from './open-files';

describe('isPdfFile', () => {
  it('erkennt PDFs an Typ oder Endung', () => {
    expect(isPdfFile('Skript.pdf', '')).toBe(true);
    expect(isPdfFile('SKRIPT.PDF', '')).toBe(true);
    expect(isPdfFile('download', 'application/pdf')).toBe(true);
    expect(isPdfFile('Bild.png', 'image/png')).toBe(false);
    expect(isPdfFile('pdf.txt', 'text/plain')).toBe(false);
  });
});

function fileHandle(name: string, type = 'application/pdf', fail = false): FileSystemFileHandle {
  return {
    kind: 'file',
    name,
    getFile: () => (fail ? Promise.reject(new Error('weg')) : Promise.resolve(new File(['%PDF'], name, { type }))),
  } as unknown as FileSystemFileHandle;
}

describe('launchFiles („Öffnen mit“)', () => {
  it('übernimmt PDFs samt Handle und meldet Fremdes und Unlesbares', async () => {
    const pdf = fileHandle('Skript.pdf');
    const folder = { kind: 'directory', name: 'Ordner' } as unknown as FileSystemHandle;
    const result = await launchFiles([pdf, fileHandle('Bild.png', 'image/png'), folder, fileHandle('Weg.pdf', 'application/pdf', true)]);
    expect(result.sources.map((s) => s.name)).toEqual(['Skript.pdf']);
    expect(result.sources[0]!.handle).toBe(pdf);
    expect(result.rejected).toEqual(['Bild.png', 'Weg.pdf']);
  });
});
