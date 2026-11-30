/** Ein rückgängig machbarer Schritt. */
export interface HistoryEntry {
  undo(): void;
  redo(): void;
}

export const DEFAULT_HISTORY_LIMIT = 20;
export const MIN_HISTORY_LIMIT = 10;
export const MAX_HISTORY_LIMIT = 50;

/** Rückgängig/Wiederholen mit begrenzter Schrittzahl (älteste Schritte fallen heraus). */
export class History {
  private readonly done: HistoryEntry[] = [];
  private readonly undone: HistoryEntry[] = [];
  private limit: number;

  constructor(limit = DEFAULT_HISTORY_LIMIT) {
    this.limit = History.clampLimit(limit);
  }

  static clampLimit(limit: number): number {
    if (!Number.isFinite(limit)) return DEFAULT_HISTORY_LIMIT;
    return Math.round(Math.min(MAX_HISTORY_LIMIT, Math.max(MIN_HISTORY_LIMIT, limit)));
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  get size(): number {
    return this.done.length;
  }

  setLimit(limit: number): void {
    this.limit = History.clampLimit(limit);
    this.trim();
  }

  clear(): void {
    this.done.length = 0;
    this.undone.length = 0;
  }

  /** Nimmt einen bereits ausgeführten Schritt auf; die Wiederholen-Liste verfällt. */
  push(entry: HistoryEntry): void {
    this.done.push(entry);
    this.undone.length = 0;
    this.trim();
  }

  undo(): boolean {
    const entry = this.done.pop();
    if (!entry) return false;
    entry.undo();
    this.undone.push(entry);
    return true;
  }

  redo(): boolean {
    const entry = this.undone.pop();
    if (!entry) return false;
    entry.redo();
    this.done.push(entry);
    return true;
  }

  private trim(): void {
    if (this.done.length > this.limit) this.done.splice(0, this.done.length - this.limit);
  }
}
