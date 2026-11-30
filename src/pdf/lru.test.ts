import { describe, expect, it } from 'vitest';
import { LruCache } from './lru';

describe('LruCache', () => {
  it('verdrängt den am längsten ungenutzten Eintrag', () => {
    const evicted: number[] = [];
    const cache = new LruCache<number, string>(2, (key) => evicted.push(key));
    cache.set(1, 'a');
    cache.set(2, 'b');
    cache.get(1); // 1 ist jetzt zuletzt benutzt
    cache.set(3, 'c');
    expect(evicted).toEqual([2]);
    expect(cache.has(1)).toBe(true);
    expect(cache.has(3)).toBe(true);
  });

  it('meldet ersetzte Werte als verdrängt', () => {
    const evicted: string[] = [];
    const cache = new LruCache<number, string>(5, (_, value) => evicted.push(value));
    cache.set(1, 'alt');
    cache.set(1, 'neu');
    expect(evicted).toEqual(['alt']);
    expect(cache.peek(1)).toBe('neu');
  });

  it('verkleinert sich und leert sich vollständig', () => {
    const evicted: number[] = [];
    const cache = new LruCache<number, number>(4, (key) => evicted.push(key));
    for (let i = 0; i < 4; i++) cache.set(i, i);
    cache.setCapacity(2);
    expect(evicted).toEqual([0, 1]);
    cache.clear();
    expect(evicted).toEqual([0, 1, 2, 3]);
    expect(cache.size).toBe(0);
  });
});
