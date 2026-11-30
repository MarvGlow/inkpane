export interface TabItem {
  id: string;
}

/** Reihenfolge der geöffneten Dokumente und der aktive Tab – ohne DOM, damit testbar. */
export class TabList<T extends TabItem> {
  private readonly items: T[] = [];
  private activeId: string | null = null;

  get all(): readonly T[] {
    return this.items;
  }

  get active(): T | null {
    return this.items.find((t) => t.id === this.activeId) ?? null;
  }

  get(id: string): T | undefined {
    return this.items.find((t) => t.id === id);
  }

  /** Fügt einen Tab rechts vom aktiven ein und aktiviert ihn. */
  add(item: T): void {
    const activeIndex = this.items.findIndex((t) => t.id === this.activeId);
    this.items.splice(activeIndex < 0 ? this.items.length : activeIndex + 1, 0, item);
    this.activeId = item.id;
  }

  activate(id: string): boolean {
    if (!this.get(id)) return false;
    this.activeId = id;
    return true;
  }

  /**
   * Entfernt einen Tab. War er aktiv, wird der rechte Nachbar aktiv, sonst der linke.
   * Gibt den entfernten Tab zurück.
   */
  remove(id: string): T | undefined {
    const index = this.items.findIndex((t) => t.id === id);
    if (index < 0) return undefined;
    const [removed] = this.items.splice(index, 1);
    if (this.activeId === id) {
      const next = this.items[index] ?? this.items[index - 1];
      this.activeId = next?.id ?? null;
    }
    return removed;
  }

  /** Aktiviert den Tab `offset` Positionen weiter (zyklisch). */
  cycle(offset: number): T | null {
    if (this.items.length === 0) return null;
    const index = Math.max(0, this.items.findIndex((t) => t.id === this.activeId));
    const next = this.items[(index + offset + this.items.length * 10) % this.items.length]!;
    this.activeId = next.id;
    return next;
  }
}
