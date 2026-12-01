import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_SETTINGS, parseAppSettings } from './app-settings';
import { placeBesideAnchor } from './ink-controls';
import { nearestCorner } from './present-preview';
import { formatOpened } from './recent-list';
import { InkDocument } from '../ink/ink-document';
import { darkInkColor } from '../ink/page-theme';
import { createStroke, type Stroke } from '../ink/stroke';
import {
  DEFAULT_PRESETS,
  DEFAULT_TOOL_SETTINGS,
  applyPreset,
  parseToolSettings,
  presetActive,
  presetFromSettings,
  type ToolSettings,
} from '../ink/tools';
import { mergeRecent, type RecentEntry } from '../save/recent';
import { FORWARDED_KEYS, presentKeyAction } from '../present/protocol';
import { patternLineWidth, snapLine } from '../pdf/render-page';

function stroke(x: number): Stroke {
  const s = createStroke('pen', '#000000', 2);
  s.points = [x, x, 0.5, x + 10, x + 10, 0.5];
  return s;
}

describe('Seiten kopieren und einfügen (Etappe 8)', () => {
  it('fügt eine kopierte Seite samt Zeichnungen an anderer Stelle ein – ein Schritt', () => {
    const ink = new InkDocument(5);
    ink.addStroke(1, stroke(1));
    const clip = ink.copyPages(1, 1)!;
    expect(clip.pages).toHaveLength(1);
    // Spätere Änderungen an der Seite ändern die Kopie nicht
    ink.addStroke(1, stroke(2));
    expect(ink.insertPages(5, clip)).toBe(true);
    expect(ink.pageCount).toBe(6);
    expect(ink.pageSource(5)).toEqual({ kind: 'pdf', index: 1 });
    expect(ink.strokes(5)).toHaveLength(1);
    expect(ink.strokes(5)[0]!.id).not.toBe(ink.strokes(1)[0]!.id);
    expect(ink.state.strokeCount).toBe(3);
    expect(ink.undo()).toBe(true);
    expect(ink.pageCount).toBe(5);
    expect(ink.state.strokeCount).toBe(2);
    expect(ink.redo()).toBe(true);
    expect(ink.pageCount).toBe(6);
    expect(ink.strokes(5)).toHaveLength(1);
  });

  it('kopiert mehrere Seiten (auch rückwärts angegeben) und fügt sie davor ein', () => {
    const ink = new InkDocument(4);
    const clip = ink.copyPages(3, 2)!;
    expect(clip.pages.map((p) => p.source)).toEqual([
      { kind: 'pdf', index: 2 },
      { kind: 'pdf', index: 3 },
    ]);
    const focus: number[] = [];
    ink.onStructureChanged((c) => focus.push(c.focus));
    ink.insertPages(0, clip);
    expect(ink.pagePlan().map((s) => (s.kind === 'pdf' ? s.index : -1))).toEqual([2, 3, 0, 1, 2, 3]);
    expect(focus).toEqual([0]);
    // Dieselbe Kopie lässt sich erneut einfügen, mit neuen Seiten
    ink.insertPages(6, clip);
    expect(ink.pageCount).toBe(8);
    expect(new Set(Array.from({ length: 8 }, (_, i) => ink.pageId(i))).size).toBe(8);
    expect(ink.undo()).toBe(true);
    expect(ink.pageCount).toBe(6);
  });

  it('„Ausschneiden“: kopieren, einfügen, Original löschen – Zeichnung wandert mit', () => {
    const ink = new InkDocument(100);
    ink.addStroke(2, stroke(5));
    const clip = ink.copyPages(2, 2)!;
    ink.insertPages(100, clip); // hinter Seite 100
    ink.deletePage(2);
    expect(ink.pageCount).toBe(100);
    expect(ink.pageSource(99)).toEqual({ kind: 'pdf', index: 2 });
    expect(ink.strokes(99)).toHaveLength(1);
    expect(ink.strokes(2)).toHaveLength(0);
  });

  it('lehnt ungültige Bereiche ab', () => {
    const ink = new InkDocument(2);
    expect(ink.copyPages(5, 7)).toBeNull();
    expect(ink.insertPages(9, { pages: [{ source: { kind: 'pdf', index: 0 }, strokes: [] }] })).toBe(false);
    expect(ink.insertPages(0, { pages: [] })).toBe(false);
  });
});

describe('Stift-Speicherplätze (Etappe 8)', () => {
  const settings = (patch: Partial<ToolSettings>): ToolSettings => parseToolSettings({ ...DEFAULT_TOOL_SETTINGS, ...patch });

  it('hat drei vorbelegte Plätze und liest gespeicherte tolerant ein', () => {
    expect(DEFAULT_TOOL_SETTINGS.presets).toEqual(DEFAULT_PRESETS);
    const parsed = parseToolSettings({
      presets: [{ tool: 'pen', color: '#123ABC', size: 3, pressure: 'strong' }, { tool: 'laser' }, null],
    });
    expect(parsed.presets).toEqual([{ tool: 'pen', color: '#123abc', size: 3, pressure: 'strong' }, DEFAULT_PRESETS[1], DEFAULT_PRESETS[2]]);
    // Stärke, die es nicht gibt, fällt auf den Standard zurück
    expect(parseToolSettings({ presets: [{ tool: 'pen', color: '#000000', size: 7, pressure: 'light' }] }).presets[0]).toEqual(DEFAULT_PRESETS[0]);
  });

  it('übernimmt die aktuelle Einstellung (nur Stift oder Textmarker)', () => {
    const pen = settings({ tool: 'pen', penColor: '#dc2626', penSizes: [1, 2, 4], penSize: 2, pressure: 'light' });
    expect(presetFromSettings(pen)).toEqual({ tool: 'pen', color: '#dc2626', size: 4, pressure: 'light' });
    expect(presetFromSettings(settings({ tool: 'eraser' }))).toBeNull();
    const marker = settings({ tool: 'highlighter', highlighterColor: '#2fa8ff', highlighterSizes: [8, 14, 20], highlighterSize: 0 });
    expect(presetFromSettings(marker)).toMatchObject({ tool: 'highlighter', color: '#2fa8ff', size: 8 });
  });

  it('wählt einen Platz; fremde Stärke ersetzt die gewählte Schnellwahl-Stärke', () => {
    const base = settings({ tool: 'eraser', penSizes: [1, 2, 4], penSize: 0 });
    const preset = { tool: 'pen', color: '#7c3aed', size: 6, pressure: 'strong' } as const;
    const next = parseToolSettings({ ...base, ...applyPreset(base, preset) });
    expect(next).toMatchObject({ tool: 'pen', penColor: '#7c3aed', customColor: '#7c3aed', penSizes: [6, 2, 4], penSize: 0, pressure: 'strong' });
    expect(presetActive(next, preset)).toBe(true);
    expect(presetActive(parseToolSettings({ ...next, pressure: 'none' }), preset)).toBe(false);

    const known = parseToolSettings({ ...base, ...applyPreset(base, { tool: 'pen', color: '#1d4ed8', size: 4, pressure: 'medium' }) });
    expect(known).toMatchObject({ penSizes: [1, 2, 4], penSize: 2, penColor: '#1d4ed8' });
    expect(known.customColor).toBe(base.customColor); // Grundfarbe: eigene Farbe bleibt

    const marker = parseToolSettings({ ...base, ...applyPreset(base, DEFAULT_PRESETS[2]!) });
    expect(marker).toMatchObject({ tool: 'highlighter', highlighterColor: '#ffd400' });
    expect(presetActive(marker, DEFAULT_PRESETS[2]!)).toBe(true);
  });
});

describe('Zuletzt geöffnet (Etappe 8)', () => {
  const handle = (name: string) => ({ name }) as unknown as FileSystemFileHandle;
  const entry = (key: string, opened: number, h = handle(key)): RecentEntry => ({ key, name: `${key}.pdf`, opened, copy: false, handle: h });
  const same = (a: FileSystemFileHandle, b: FileSystemFileHandle) => Promise.resolve(a.name === b.name);

  it('neueste oben, dieselbe Datei nur einmal, höchstens 10', async () => {
    const list = Array.from({ length: 10 }, (_, i) => entry(`d${i}`, i));
    const fresh = entry('neu', 100, handle('d3'));
    const { list: next, removed } = await mergeRecent(list, fresh, same);
    expect(next[0]).toBe(fresh);
    expect(next).toHaveLength(10);
    expect(next.map((e) => e.key)).not.toContain('d3');
    expect(removed).toEqual(['d3']);

    const { list: full, removed: dropped } = await mergeRecent(list, entry('x', 200), same);
    expect(full).toHaveLength(10);
    expect(dropped).toEqual(['d0']); // ältester fällt heraus
  });

  it('zeigt das Datum lesbar', () => {
    const now = new Date(2026, 11, 1, 15, 0).getTime();
    expect(formatOpened(new Date(2026, 11, 1, 9, 5).getTime(), now)).toBe('heute 09:05');
    expect(formatOpened(new Date(2026, 10, 30, 18, 30).getTime(), now)).toBe('gestern 18:30');
    expect(formatOpened(new Date(2026, 10, 20, 8, 0).getTime(), now)).toBe('20.11.26');
  });
});

describe('Bedienkomfort: Einstellungen und Lage (Etappe 8)', () => {
  it('liest neue Einstellungen tolerant ein', () => {
    expect(DEFAULT_APP_SETTINGS).toMatchObject({ presentPreview: false, inkbarPosition: 'top', pageTheme: 'light' });
    expect(parseAppSettings({ presentPreview: true, inkbarPosition: 'left', pageTheme: 'theme' })).toMatchObject({
      presentPreview: true,
      inkbarPosition: 'left',
      pageTheme: 'theme',
    });
    expect(parseAppSettings({ presentPreview: 'ja', inkbarPosition: 'mitte', pageTheme: 'lila' })).toMatchObject({
      presentPreview: false,
      inkbarPosition: 'top',
      pageTheme: 'light',
    });
  });

  it('legt Popover der Zeichenleiste passend zu ihrer Lage an', () => {
    const anchor = { left: 100, top: 200, right: 140, bottom: 240 };
    const size = { width: 300, height: 150 };
    const viewport = { width: 1368, height: 912 };
    expect(placeBesideAnchor(anchor, size, 'top', viewport)).toEqual({ left: 100, top: 246 });
    expect(placeBesideAnchor(anchor, size, 'bottom', viewport)).toEqual({ left: 100, top: 44 });
    expect(placeBesideAnchor(anchor, size, 'left', viewport)).toEqual({ left: 146, top: 200 });
    // Rechts: links daneben, aber nie aus dem Fenster
    expect(placeBesideAnchor(anchor, size, 'right', viewport)).toEqual({ left: 8, top: 200 });
  });

  it('rastet die Vorschau in der nächsten Ecke ein', () => {
    expect(nearestCorner(10, 10, 800, 600)).toBe('top-left');
    expect(nearestCorner(700, 50, 800, 600)).toBe('top-right');
    expect(nearestCorner(100, 500, 800, 600)).toBe('bottom-left');
    expect(nearestCorner(790, 590, 800, 600)).toBe('bottom-right');
  });
});

describe('Dunkle Seitendarstellung (Etappe 8)', () => {
  it('kehrt die Helligkeit um und erhält den Farbton', () => {
    expect(darkInkColor('#000000')).toBe('#e5e5e5');
    expect(darkInkColor('#ffffff')).toBe('#191919');
    const red = darkInkColor('#dc2626');
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(red.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(200); // bleibt rot, wird heller
    expect(r!).toBeGreaterThan(g! + 60);
    expect(g).toBe(b);
    expect(darkInkColor('rot')).toBe('rot');
  });
});

describe('Rückmeldung zu 0.9.0', () => {
  it('B und „.“ schalten standardmäßig das Schwarzbild, W das Weißbild, F friert ein', () => {
    expect(DEFAULT_APP_SETTINGS.blackKey).toBe('black');
    expect(presentKeyAction('b', 'black')).toBe('black');
    expect(presentKeyAction('.', 'black')).toBe('black');
    expect(presentKeyAction('B', 'freeze')).toBe('freeze');
    expect(presentKeyAction('W', 'black')).toBe('white');
    expect(presentKeyAction('f', 'black')).toBe('freeze');
    expect(presentKeyAction('x', 'black')).toBeNull();
    expect(parseAppSettings({ blackKey: 'freeze' }).blackKey).toBe('freeze');
    expect(parseAppSettings({ blackKey: 'quatsch' }).blackKey).toBe('black');
    expect(FORWARDED_KEYS).toContain('w');
  });

  it('legt Musterlinien leerer Seiten aufs Pixelraster', () => {
    expect(patternLineWidth(1)).toBe(1); // 0,5 pt bei kleinem Maßstab: mindestens 1 Pixel
    expect(patternLineWidth(4)).toBe(2);
    expect(snapLine(10.3, 1)).toBe(10.5);
    expect(snapLine(10.7, 1)).toBe(10.5);
    expect(snapLine(10.3, 2)).toBe(10);
    expect(snapLine(10.7, 2)).toBe(11);
  });
});
