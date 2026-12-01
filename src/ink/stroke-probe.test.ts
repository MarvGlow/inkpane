import { describe, expect, it } from 'vitest';
import { describeSummary, forcedTouchAction, summarize, type ProbePoint } from './stroke-probe';

describe('Stift-Diagnose', () => {
  it('misst Verzögerung und Sprung bis zur ersten Bewegung', () => {
    const points: ProbePoint[] = [
      { x: 100, y: 100, t: 0 },
      { x: 106, y: 108, t: 40 }, // erst nach 40 ms und 10 px
      { x: 107, y: 109, t: 44 },
      { x: 108, y: 110, t: 48 },
    ];
    const s = summarize(points, 0, points[1]!, 3, 'none');
    expect(s.firstDelayMs).toBe(40);
    expect(s.firstJumpPx).toBeCloseTo(10);
    expect(s.maxEarlyGapPx).toBeCloseTo(10);
    expect(s.count).toBe(4);
    expect(s.rate).toBe(83);
    expect(describeSummary(s)).toContain('3 Roh-Ereignisse');
  });

  it('versteht den Testschalter für touch-action', () => {
    expect(forcedTouchAction('pan')).toBe('pan-x pan-y');
    expect(forcedTouchAction('none')).toBe('none');
    expect(forcedTouchAction('auto')).toBe('auto');
    expect(forcedTouchAction('x; color: red')).toBeNull();
    expect(forcedTouchAction(null)).toBeNull();
  });

  it('kommt mit einem Strich ohne Bewegung zurecht', () => {
    const s = summarize([{ x: 1, y: 1, t: 5 }], 5, null, 0, 'pan-x pan-y');
    expect(Number.isNaN(s.firstDelayMs)).toBe(true);
    expect(describeSummary(s)).toContain('erste Bewegung nach –');
  });
});
