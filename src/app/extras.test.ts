import { describe, expect, it } from 'vitest';
import { AppSettingsStore, DEFAULT_APP_SETTINGS, parseAppSettings } from './app-settings';
import { fitRegion, loadSettings, visibleRegion } from '../present/protocol';
import { LASER_TRAIL_MS, LaserTrail, smoothTrail, trailOutline } from '../ink/laser';
import { appendPoint, createStroke, strokeBounds } from '../ink/stroke';
import { isBarrelButton, isEraserEnd } from '../ink/pen-input';
import { parseToolSettings } from '../ink/tools';

describe('Einstellungen (Etappe 6)', () => {
  it('liest Einstellungen tolerant ein', () => {
    expect(parseAppSettings(null)).toEqual(DEFAULT_APP_SETTINGS);
    expect(parseAppSettings({ historyLimit: 99, fingerDraw: 'ja', barrel: 'zauber', laserColor: '#123456' })).toEqual({
      ...DEFAULT_APP_SETTINGS,
      historyLimit: 50,
    });
    expect(parseAppSettings({ historyLimit: 30, fingerDraw: true, barrel: 'laser', laserColor: '#22e05a' })).toEqual({
      ...DEFAULT_APP_SETTINGS,
      historyLimit: 30,
      fingerDraw: true,
      barrel: 'laser',
      laserColor: '#22e05a',
      theme: 'system',
    });
    expect(parseAppSettings({ theme: 'light' }).theme).toBe('light');
    expect(parseAppSettings({ theme: 'lila' }).theme).toBe('system');
  });

  it('merkt sich Änderungen und meldet sie', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const store = new AppSettingsStore(storage);
    let seen = 0;
    store.onChange(() => seen++);
    store.update({ barrel: 'none', historyLimit: 5 });
    expect(seen).toBe(1);
    expect(new AppSettingsStore(storage).settings).toMatchObject({ barrel: 'none', historyLimit: 10 });
  });

  it('kennt das Werkzeug Laserpointer', () => {
    expect(parseToolSettings({ tool: 'laser' }).tool).toBe('laser');
  });
});

describe('Seitentaste und Radierer-Ende', () => {
  it('unterscheidet Radierer-Ende und Seitentaste', () => {
    expect(isEraserEnd({ pointerType: 'pen', button: 5, buttons: 32 })).toBe(true);
    expect(isBarrelButton({ pointerType: 'pen', button: 5, buttons: 32 })).toBe(false);
    expect(isBarrelButton({ pointerType: 'pen', button: -1, buttons: 2 })).toBe(true);
    expect(isEraserEnd({ pointerType: 'pen', button: -1, buttons: 2 })).toBe(false);
    expect(isBarrelButton({ pointerType: 'touch', button: 2, buttons: 2 })).toBe(false);
  });
});

describe('Präsentations-Zoom „Ausschnitt“', () => {
  it('zeigt den sichtbaren Bereich so groß wie möglich und mittig', () => {
    // A4, sichtbar ist das obere linke Viertel (Bedienansicht im Querformat 4:3 → Seitenverhältnis des Bereichs)
    const region = { x: 0, y: 0, width: 0.5, height: 0.25 };
    const r = fitRegion(600, 800, region, 1600, 900);
    // Bereich 300 × 200 pt, Faktor min(1600/300, 900/200) = 4,5
    expect(r.width).toBeCloseTo(2700);
    expect(r.height).toBeCloseTo(3600);
    // Mitte des Bereichs (150, 100) pt liegt in der Bildschirmmitte
    expect(r.left + 150 * 4.5).toBeCloseTo(800);
    expect(r.top + 100 * 4.5).toBeCloseTo(450);
  });

  it('fällt ohne gültigen Bereich auf „ganze Seite“ zurück', () => {
    const r = fitRegion(600, 800, { x: 0, y: 0, width: 0, height: 0 }, 1600, 900);
    expect(r.height).toBeCloseTo(900);
  });

  it('bestimmt den sichtbaren Bereich in Anteilen der Seite', () => {
    const region = visibleRegion({ left: -100, top: -400, width: 1000, height: 2000 }, { left: 0, top: 0, width: 500, height: 500 });
    expect(region).toEqual({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 });
    expect(visibleRegion({ left: 0, top: 0, width: 0, height: 10 }, { left: 0, top: 0, width: 5, height: 5 })).toBeNull();
  });

  it('merkt sich den Modus', () => {
    expect(loadSettings({ getItem: () => JSON.stringify({ fit: 'view' }) }).fit).toBe('view');
    expect(loadSettings({ getItem: () => JSON.stringify({ fit: 'zoom' }) }).fit).toBe('page');
  });
});

describe('Laserpointer', () => {
  it('lässt die Spur nach kurzer Zeit verblassen', () => {
    const trail = new LaserTrail();
    trail.add(1, 1, 0);
    trail.add(2, 2, 100);
    expect(trail.prune(LASER_TRAIL_MS + 50)).toBe(true);
    expect(trail.all).toHaveLength(1);
    expect(trail.prune(LASER_TRAIL_MS + 200)).toBe(false);
  });
});

describe('Laserspur (0.7.1)', () => {
  it('glättet die Spur mit Zwischenpunkten und endet am letzten Punkt', () => {
    const pts = [
      { x: 0, y: 0, age: 300 },
      { x: 10, y: 0, age: 200 },
      { x: 10, y: 10, age: 100 },
      { x: 0, y: 10, age: 0 },
    ];
    const smooth = smoothTrail(pts, 4);
    expect(smooth).toHaveLength(1 + 3 * 4);
    expect(smooth[smooth.length - 1]).toMatchObject({ x: 0, y: 10, age: 0 });
  });

  it('verjüngt den Umriss zum alten Ende hin', () => {
    const outline = trailOutline(
      [
        { x: 0, y: 0, age: LASER_TRAIL_MS },
        { x: 10, y: 0, age: 0 },
      ],
      4,
    );
    expect(outline).toHaveLength(4);
    // altes Ende: Breite 0; neues Ende: Breite 4
    expect(Math.abs(outline[0]!.y - outline[3]!.y)).toBeCloseTo(0);
    expect(Math.abs(outline[1]!.y - outline[2]!.y)).toBeCloseTo(4);
  });
});

describe('Strichgrenzen (Radieren)', () => {
  it('rechnet nach angehängten Punkten neu', () => {
    const stroke = createStroke('pen', '#000', 2, 0);
    appendPoint(stroke, 0, 0, 0.5, 0);
    appendPoint(stroke, 10, 0, 0.5, 0);
    const first = strokeBounds(stroke);
    expect(strokeBounds(stroke)).toBe(first);
    appendPoint(stroke, 50, 0, 0.5, 0);
    expect(strokeBounds(stroke).maxX).toBeGreaterThan(50);
  });
});
