import { History } from './history';
import { compareStrokes, type Stroke } from './stroke';

export interface InkState {
  canUndo: boolean;
  canRedo: boolean;
  strokeCount: number;
  /** Änderungen seit dem letzten Speichern bzw. Laden */
  dirty: boolean;
}

type PageListener = (page: number) => void;
type StateListener = (state: InkState) => void;

/**
 * Zeichnungen eines Dokuments: Striche je Seite (in Zeichenreihenfolge) und der Verlauf für
 * Rückgängig/Wiederholen. Ohne DOM; die Zeichenebenen hören auf `onPageChanged`.
 */
export class InkDocument {
  private readonly pages = new Map<number, Stroke[]>();
  private readonly history: History;
  private readonly pageListeners = new Set<PageListener>();
  private readonly stateListeners = new Set<StateListener>();
  private readonly contentListeners = new Set<PageListener>();
  private count = 0;
  /** Zählt jede Änderung der Striche; `savedRevision` ist der Stand beim Speichern/Laden */
  private revision = 0;
  private savedRevision = 0;

  constructor(historyLimit?: number) {
    this.history = new History(historyLimit);
  }

  get state(): InkState {
    return {
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      strokeCount: this.count,
      dirty: this.dirty,
    };
  }

  get dirty(): boolean {
    return this.revision !== this.savedRevision;
  }

  /** Änderungszähler, z. B. um nach dem Speichern zu prüfen, ob inzwischen gezeichnet wurde. */
  get currentRevision(): number {
    return this.revision;
  }

  /** Stand beim Speichern merken (`revision`: Zählerstand zu Beginn des Speicherns). */
  markSaved(revision = this.revision): void {
    this.savedRevision = revision;
    this.emitState();
  }

  /** Alle Seiten mit Strichen (für Speichern und Zwischenspeichern). */
  allPages(): ReadonlyMap<number, readonly Stroke[]> {
    return new Map([...this.pages].filter(([, strokes]) => strokes.length > 0));
  }

  /**
   * Ersetzt alle Striche (Wiederöffnen einer Kopie, Wiederherstellen). Der Verlauf beginnt neu.
   * `dirty`: Der geladene Stand ist noch nicht gespeichert (wiederhergestellte Zeichnungen).
   */
  load(pages: ReadonlyMap<number, readonly Stroke[]>, dirty = false): void {
    const touched = new Set([...this.pages.keys(), ...pages.keys()]);
    this.pages.clear();
    this.count = 0;
    for (const [page, strokes] of pages) {
      if (strokes.length === 0) continue;
      this.pages.set(page, [...strokes].sort(compareStrokes));
      this.count += strokes.length;
    }
    this.history.clear();
    this.revision++;
    if (!dirty) this.savedRevision = this.revision;
    for (const page of touched) {
      this.emitContent(page, false);
      this.emitPage(page);
    }
    this.emitState();
  }

  get isEmpty(): boolean {
    return this.count === 0;
  }

  strokes(page: number): readonly Stroke[] {
    return this.pages.get(page) ?? [];
  }

  /** Seiten, auf denen etwas gezeichnet ist (aufsteigend). */
  pagesWithInk(): number[] {
    return [...this.pages.entries()]
      .filter(([, strokes]) => strokes.length > 0)
      .map(([page]) => page)
      .sort((a, b) => a - b);
  }

  onPageChanged(listener: PageListener): () => void {
    this.pageListeners.add(listener);
    return () => this.pageListeners.delete(listener);
  }

  /**
   * Meldet **jede** Änderung der Striche einer Seite – auch stille, die die Zeichenebene schon
   * selbst gezeichnet hat (für das Präsentationsfenster).
   */
  onContentChanged(listener: PageListener): () => void {
    this.contentListeners.add(listener);
    return () => this.contentListeners.delete(listener);
  }

  onStateChanged(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  setHistoryLimit(limit: number): void {
    this.history.setLimit(limit);
    this.emitState();
  }

  /**
   * Fügt einen fertigen Strich hinzu (ein Schritt). `silent`: Die Zeichenebene hat ihn schon
   * selbst gezeichnet, ein Neuzeichnen der Seite ist nicht nötig.
   */
  addStroke(page: number, stroke: Stroke, silent = false): void {
    this.insert(page, stroke, silent);
    this.history.push({
      undo: () => this.remove(page, [stroke.id]),
      redo: () => this.insert(page, stroke, false),
    });
    this.emitState();
  }

  /**
   * Ersetzt Striche sofort, ohne Verlaufseintrag (Teilradieren: Strich raus, Teilstücke rein;
   * ganzes Radieren: `add` leer). Am Ende fasst `commitChange` die Geste zu einem Schritt zusammen.
   * Gibt die entfernten Striche zurück.
   */
  replaceNow(page: number, removeIds: number[], add: readonly Stroke[] = []): Stroke[] {
    const removed = this.remove(page, removeIds, true);
    for (const stroke of add) this.insert(page, stroke, true);
    if (removed.length > 0 || add.length > 0) {
      this.emitPage(page);
      this.emitState();
    }
    return removed;
  }

  /**
   * Ein Schritt für eine abgeschlossene Radiergeste: `removed` sind Striche, die vorher da waren,
   * `added` die Teilstücke, die danach übrig sind.
   */
  commitChange(page: number, removed: readonly Stroke[], added: readonly Stroke[] = []): void {
    if (removed.length === 0 && added.length === 0) return;
    const before = [...removed];
    const after = [...added];
    const swap = (out: Stroke[], into: Stroke[]): void => {
      this.remove(page, out.map((s) => s.id), true);
      for (const stroke of into) this.insert(page, stroke, true);
      this.emitPage(page);
    };
    this.history.push({ undo: () => swap(after, before), redo: () => swap(before, after) });
    this.emitState();
  }

  undo(): boolean {
    const done = this.history.undo();
    this.emitState();
    return done;
  }

  redo(): boolean {
    const done = this.history.redo();
    this.emitState();
    return done;
  }

  /**
   * Fügt nach Zeichenreihenfolge (`z`, dann ID) ein – so kommen radierte Striche und
   * Teilstücke an ihre alte Stelle.
   */
  private insert(page: number, stroke: Stroke, silent: boolean): void {
    let list = this.pages.get(page);
    if (!list) {
      list = [];
      this.pages.set(page, list);
    }
    let index = list.length;
    while (index > 0 && compareStrokes(list[index - 1]!, stroke) > 0) index--;
    list.splice(index, 0, stroke);
    this.count++;
    this.emitContent(page);
    if (!silent) this.emitPage(page);
  }

  private remove(page: number, ids: number[], silent = false): Stroke[] {
    const list = this.pages.get(page);
    if (!list) return [];
    const wanted = new Set(ids);
    const removed = list.filter((s) => wanted.has(s.id));
    if (removed.length === 0) return removed;
    this.pages.set(
      page,
      list.filter((s) => !wanted.has(s.id)),
    );
    this.count -= removed.length;
    this.emitContent(page);
    if (!silent) this.emitPage(page);
    return removed;
  }

  private emitPage(page: number): void {
    for (const listener of this.pageListeners) listener(page);
  }

  private emitContent(page: number, count = true): void {
    if (count) this.revision++;
    for (const listener of this.contentListeners) listener(page);
  }

  private emitState(): void {
    const state = this.state;
    for (const listener of this.stateListeners) listener(state);
  }
}
