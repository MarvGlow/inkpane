/** Einfacher LRU-Cache: Beim Überschreiten der Kapazität fliegt der am längsten ungenutzte Eintrag. */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();

  constructor(
    private capacity: number,
    private readonly onEvict: (key: K, value: V) => void = () => undefined,
  ) {}

  get size(): number {
    return this.map.size;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  /** Liest einen Eintrag und markiert ihn als zuletzt benutzt. */
  get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  /** Liest einen Eintrag, ohne die Reihenfolge zu ändern. */
  peek(key: K): V | undefined {
    return this.map.get(key);
  }

  set(key: K, value: V): void {
    const old = this.map.get(key);
    if (old !== undefined) {
      this.map.delete(key);
      if (old !== value) this.onEvict(key, old);
    }
    this.map.set(key, value);
    this.trim();
  }

  delete(key: K): void {
    const value = this.map.get(key);
    if (value === undefined) return;
    this.map.delete(key);
    this.onEvict(key, value);
  }

  setCapacity(capacity: number): void {
    this.capacity = capacity;
    this.trim();
  }

  clear(): void {
    for (const [key, value] of this.map) this.onEvict(key, value);
    this.map.clear();
  }

  private trim(): void {
    while (this.map.size > this.capacity) {
      const oldest = this.map.keys().next();
      if (oldest.done) break;
      this.delete(oldest.value);
    }
  }
}
