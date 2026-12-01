import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, fitPage, loadSettings, presentationUrl, saveSettings, scrollFocus } from './protocol';
import { pickPresentationScreen, windowFeatures } from './screens';
import { InkDocument } from '../ink/ink-document';
import { createStroke } from '../ink/stroke';

describe('fitPage', () => {
  it('passt A4 hochkant auf 16:9 ein (Höhe begrenzt, waagerecht mittig)', () => {
    const r = fitPage(595, 842, 1920, 1080, 'page');
    expect(r.height).toBeCloseTo(1080);
    expect(r.width).toBeCloseTo((595 / 842) * 1080);
    expect(r.top).toBeCloseTo(0);
    expect(r.left).toBeCloseTo((1920 - r.width) / 2);
  });

  it('passt eine 4:3-Folie auf 16:9 ein (Ränder links und rechts)', () => {
    const r = fitPage(720, 540, 1920, 1080, 'page');
    expect(r.width).toBeCloseTo(1440);
    expect(r.left).toBeCloseTo(240);
  });

  it('passt eine 16:9-Folie auf 4:3 ein (Ränder oben und unten)', () => {
    const r = fitPage(960, 540, 1024, 768, 'page');
    expect(r.width).toBeCloseTo(1024);
    expect(r.top).toBeCloseTo((768 - 576) / 2);
  });

  it('Breite einpassen: hohe Seite folgt dem Scrollstand', () => {
    const top = fitPage(595, 842, 1920, 1080, 'width', 0);
    const bottom = fitPage(595, 842, 1920, 1080, 'width', 1);
    expect(top.width).toBeCloseTo(1920);
    expect(top.top).toBeCloseTo(0);
    expect(bottom.top + bottom.height).toBeCloseTo(1080);
  });

  it('Breite einpassen: niedrige Seite steht senkrecht mittig', () => {
    const r = fitPage(960, 540, 1920, 1200, 'width', 0.5);
    expect(r.top).toBeCloseTo((1200 - 1080) / 2);
  });

  it('liefert für leere Größen ein leeres Rechteck', () => {
    expect(fitPage(0, 0, 100, 100, 'page').width).toBe(0);
  });
});

describe('scrollFocus', () => {
  it('0 am Seitenanfang, 1 am Seitenende, linear dazwischen', () => {
    expect(scrollFocus(0, 2000, 0, 1000)).toBe(0);
    expect(scrollFocus(0, 2000, 1000, 1000)).toBe(1);
    expect(scrollFocus(0, 2000, 500, 1000)).toBeCloseTo(0.5);
  });

  it('wird begrenzt und ist 0, wenn die Seite ganz ins Bild passt', () => {
    expect(scrollFocus(100, 2000, 0, 1000)).toBe(0);
    expect(scrollFocus(-5000, 2000, 0, 1000)).toBe(1);
    expect(scrollFocus(0, 800, 300, 1000)).toBe(0);
  });
});

describe('Einstellungen', () => {
  it('liest gespeicherte Werte und ignoriert unbekannte', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    saveSettings({ fit: 'width', border: '#ffffff', pageTheme: 'dark' }, storage);
    expect(loadSettings(storage)).toEqual({ fit: 'width', border: '#ffffff', pageTheme: 'dark' });
    // Ältere gespeicherte Einstellungen (vor Etappe 8) ohne Seitendarstellung: normal
    store.set('inkpane.present', JSON.stringify({ fit: 'view', border: '#000000' }));
    expect(loadSettings(storage)).toEqual({ fit: 'view', border: '#000000', pageTheme: 'normal' });
    store.set('inkpane.present', JSON.stringify({ fit: 'quer', border: 'red' }));
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    store.set('inkpane.present', '{kaputt');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('Sitzungs-ID steht im Hash, nicht in der Query (Offline-Cache)', () => {
    const url = new URL(presentationUrl('abc-123', 'https://example.org/inkpane/'));
    expect(url.pathname).toBe('/inkpane/present.html');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#abc-123');
  });
});

describe('Bildschirmwahl', () => {
  const surface = { isInternal: true, name: 'surface' };
  const board = { isInternal: false, name: 'board' };
  const beamer = { isInternal: false, name: 'beamer' };

  it('wählt einen anderen, bevorzugt externen Bildschirm', () => {
    expect(pickPresentationScreen([surface, board], surface)).toBe(board);
    expect(pickPresentationScreen([board, surface, beamer], board)).toBe(beamer);
  });

  it('nimmt notfalls einen internen anderen Bildschirm, sonst keinen', () => {
    const other = { isInternal: true, name: 'zweiter' };
    expect(pickPresentationScreen([board, other], board)).toBe(other);
    expect(pickPresentationScreen([surface], surface)).toBeNull();
  });

  it('Fenster füllt den externen Bildschirm und läuft in eigenem Prozess', () => {
    const features = windowFeatures({ kind: 'external', area: { left: 2880, top: 0, width: 1920, height: 1080, label: '' } });
    expect(features).toContain('noopener');
    expect(features).toContain('left=2880');
    expect(features).toContain('width=1920');
    expect(windowFeatures({ kind: 'single' })).toContain('noopener');
  });
});

describe('InkDocument.onContentChanged', () => {
  it('meldet auch stille Änderungen (für das Präsentationsfenster)', () => {
    const ink = new InkDocument(5);
    const content: number[] = [];
    const pages: number[] = [];
    ink.onContentChanged((p) => content.push(p));
    ink.onPageChanged((p) => pages.push(p));
    const stroke = createStroke('pen', '#000000', 2);
    stroke.points.push(1, 1, 0.5, 5, 5, 0.5);
    ink.addStroke(3, stroke, true);
    expect(content).toEqual([3]);
    expect(pages).toEqual([]);
    ink.undo();
    expect(content).toEqual([3, 3]);
  });
});
