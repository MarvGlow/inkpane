import { describe, expect, it } from 'vitest';
import { offlineStatusText, type OfflineState } from './status';

describe('offlineStatusText', () => {
  it('liefert für jeden Zustand einen deutschen Text', () => {
    const states: OfflineState[] = ['unsupported', 'dev', 'installing', 'ready', 'update', 'error'];
    const texts = states.map(offlineStatusText);
    expect(new Set(texts).size).toBe(states.length);
    expect(offlineStatusText('ready')).toBe('Offline bereit');
  });
});
