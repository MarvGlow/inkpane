import { describe, expect, it } from 'vitest';
import { isPdfFile } from './open-files';

describe('isPdfFile', () => {
  it('erkennt PDFs an Typ oder Endung', () => {
    expect(isPdfFile('Skript.pdf', '')).toBe(true);
    expect(isPdfFile('SKRIPT.PDF', '')).toBe(true);
    expect(isPdfFile('download', 'application/pdf')).toBe(true);
    expect(isPdfFile('Bild.png', 'image/png')).toBe(false);
    expect(isPdfFile('pdf.txt', 'text/plain')).toBe(false);
  });
});
