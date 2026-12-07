import { History } from './history';
import { compareStrokes, createStroke, type Bounds, type Stroke } from './stroke';
import { cloneObjectFresh, elementBounds, isPageObject, isStroke, type InkElement, type PageObject } from './objects';
import { rotateSource, type PageSource } from '../pdf/page-source';
import { rotateElements } from './rotate';

export interface InkState {
  canUndo: boolean;
  canRedo: boolean;
  strokeCount: number;
  /** Änderungen (Striche oder Seiten) seit dem letzten Speichern bzw. Laden */
  dirty: boolean;
}

/** Eine Seite des Dokuments, wie Inkpane sie zeigt. */
interface PageEntry {
  /** Bleibt beim Verschieben gleich (Schlüssel für Caches und den Verlauf) */
  readonly id: number;
  /** Schlüssel für Render-Caches: wie `id`, aber neu nach jedem Drehen */
  viewKey: number;
  source: PageSource;
  /** Striche und Objekte in Zeichenreihenfolge */
  items: InkElement[];
  /** Zwischengespeicherte Teillisten (bei jeder Änderung von `items` verworfen) */
  strokeCache?: Stroke[];
  objectCache?: PageObject[];
}

/** Kopierte Seiten („Seite kopieren“): Herkunft und Striche, unabhängig von der Seitenfolge. */
export interface PageClip {
  readonly pages: readonly { readonly source: PageSource; readonly items: readonly InkElement[] }[];
}

/** Meldung nach einer Änderung der Seitenfolge: `focus` ist die Seite, die gezeigt werden soll. */
export interface StructureChange {
  focus: number;
}

/** `region`: nur dieser Bereich (PDF-Punkte) hat sich geändert; fehlt er, die ganze Seite */
type PageListener = (page: number, region?: Bounds) => void;
type StateListener = (state: InkState) => void;
type StructureListener = (change: StructureChange) => void;

let nextPageId = 1;

function newEntry(source: PageSource, items: InkElement[]): PageEntry {
  const id = nextPageId++;
  return { id, viewKey: id, source, items };
}

/** Kopie eines Strichs bzw. Objekts mit neuer ID (Seite duplizieren); die Zeichenreihenfolge bleibt. */
function cloneElement(element: InkElement): InkElement {
  if (isPageObject(element)) return { ...cloneObjectFresh(element), z: element.z };
  const copy: Stroke = { ...createStroke(element.tool, element.color, element.width, element.spread), z: element.z, points: [...element.points] };
  if (element.shape) copy.shape = { ...element.shape };
  return copy;
}

function changed(entry: PageEntry): void {
  entry.strokeCache = undefined;
  entry.objectCache = undefined;
}

/**
 * Inhalt eines Dokuments, wie Inkpane ihn zeigt: die Seitenfolge (PDF-Seiten, Duplikate, leere
 * Seiten), die Striche je Seite (in Zeichenreihenfolge) und der Verlauf für
 * Rückgängig/Wiederholen. Ohne DOM; die Zeichenebenen hören auf `onPageChanged`.
 *
 * Seiten werden nach außen über ihre **Position** (0-basiert) angesprochen. Intern hängen die
 * Striche an der Seite selbst (`id`), damit sie beim Verschieben, Einfügen und Löschen von Seiten
 * mitwandern; Verlaufsschritte merken sich ebenfalls die Seite, nicht die Position.
 */
export class InkDocument {
  private entries: PageEntry[];
  private readonly history: History;
  private readonly pageListeners = new Set<PageListener>();
  private readonly stateListeners = new Set<StateListener>();
  private readonly contentListeners = new Set<PageListener>();
  private readonly structureListeners = new Set<StructureListener>();
  private count = 0;
  /** Zählt jede Änderung; `savedRevision` ist der Stand beim Speichern/Laden */
  private revision = 0;
  private savedRevision = 0;

  /** `pdfPageCount`: Seiten des geöffneten PDFs (Ausgangsfolge 1, 2, 3, …) */
  constructor(
    readonly pdfPageCount = 1,
    historyLimit?: number,
  ) {
    this.entries = InkDocument.identityEntries(pdfPageCount);
    this.history = new History(historyLimit);
  }

  private static identityEntries(count: number): PageEntry[] {
    return Array.from({ length: count }, (_, index) => newEntry({ kind: 'pdf', index }, []));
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

  // ── Seiten ────────────────────────────────────────────────────────────────

  get pageCount(): number {
    return this.entries.length;
  }

  /** Woher die Seite an Position `index` stammt. */
  pageSource(index: number): PageSource | undefined {
    return this.entries[index]?.source;
  }

  /** Dauerhafte Kennung der Seite an Position `index` (ändert sich beim Verschieben nicht). */
  pageId(index: number): number {
    return this.entries[index]?.id ?? -1;
  }

  /**
   * Schlüssel für Render-Caches der Seite an Position `index`: bleibt beim Verschieben gleich,
   * ändert sich aber beim Drehen (das gerenderte Bild passt dann nicht mehr).
   */
  pageKey(index: number): number {
    return this.entries[index]?.viewKey ?? -1;
  }

  /** Die Seitenfolge (für Speichern und Zwischenspeichern). */
  pagePlan(): PageSource[] {
    return this.entries.map((e) => e.source);
  }

  /** Seitenfolge unverändert gegenüber dem PDF? */
  get hasOriginalPages(): boolean {
    return this.entries.length === this.pdfPageCount && this.entries.every((e, i) => e.source.kind === 'pdf' && e.source.index === i && !e.source.rotation);
  }

  /** Meldet Änderungen der Seitenfolge (Einfügen, Löschen, Verschieben, Laden). */
  onStructureChanged(listener: StructureListener): () => void {
    this.structureListeners.add(listener);
    return () => this.structureListeners.delete(listener);
  }

  /** Dupliziert die Seite samt Zeichnungen; das Duplikat folgt direkt dahinter (ein Schritt). */
  duplicatePage(index: number): boolean {
    const entry = this.entries[index];
    if (!entry) return false;
    const copy = newEntry(entry.source, entry.items.map(cloneElement));
    this.insertEntryStep(index + 1, copy);
    return true;
  }

  /** Fügt eine leere Seite an Position `index` ein (ein Schritt). */
  insertPage(index: number, source: PageSource): boolean {
    if (index < 0 || index > this.entries.length) return false;
    this.insertEntryStep(index, newEntry(source, []));
    return true;
  }

  /**
   * Kopiert die Seiten `from`…`to` (Positionen, beide eingeschlossen) samt Zeichnungen. Die Kopie
   * ist ein fester Stand: Spätere Änderungen an den Seiten ändern sie nicht.
   */
  copyPages(from: number, to: number): PageClip | null {
    const first = Math.max(0, Math.min(from, to));
    const last = Math.min(this.entries.length - 1, Math.max(from, to));
    if (first > last) return null;
    return {
      pages: this.entries.slice(first, last + 1).map((e) => ({ source: e.source, items: e.items.map(cloneElement) })),
    };
  }

  /**
   * Fügt kopierte Seiten an Position `index` ein (ein Schritt für Rückgängig, auch bei mehreren
   * Seiten). Jedes Einfügen erzeugt neue Seiten und Striche; dieselbe Kopie lässt sich mehrfach
   * einfügen.
   */
  insertPages(index: number, clip: PageClip): boolean {
    if (index < 0 || index > this.entries.length || clip.pages.length === 0) return false;
    const added: PageEntry[] = clip.pages.map((p) => newEntry(p.source, p.items.map(cloneElement)));
    const ids = new Set(added.map((e) => e.id));
    const insert = (): void => {
      const at = Math.max(0, Math.min(this.entries.length, index));
      this.entries.splice(at, 0, ...added);
      for (const entry of added) this.count += entry.items.length;
      this.structureChanged(at);
    };
    const remove = (): void => {
      const before = this.entries.length;
      this.entries = this.entries.filter((e) => !ids.has(e.id));
      if (this.entries.length === before) return;
      for (const entry of added) this.count -= entry.items.length;
      this.structureChanged(Math.max(0, Math.min(index, this.entries.length - 1)));
    };
    insert();
    this.history.push({ undo: remove, redo: insert });
    this.emitState();
    return true;
  }

  /** Löscht eine Seite samt Zeichnungen (ein Schritt). Die letzte verbleibende Seite bleibt. */
  deletePage(index: number): boolean {
    const entry = this.entries[index];
    if (!entry || this.entries.length <= 1) return false;
    const id = entry.id;
    this.removeEntry(index);
    this.history.push({
      undo: () => this.insertEntry(index, entry),
      redo: () => {
        const at = this.indexOf(id);
        if (at >= 0) this.removeEntry(at);
      },
    });
    this.emitState();
    return true;
  }

  /** Verschiebt eine Seite; `to` ist ihre neue Position (ein Schritt). */
  movePage(from: number, to: number): boolean {
    const count = this.entries.length;
    if (from < 0 || from >= count || to < 0 || to >= count || from === to) return false;
    const id = this.entries[from]!.id;
    const move = (target: number): void => {
      const at = this.indexOf(id);
      if (at < 0) return;
      const [entry] = this.entries.splice(at, 1);
      this.entries.splice(target, 0, entry!);
      this.structureChanged(target);
    };
    move(to);
    this.history.push({ undo: () => move(from), redo: () => move(to) });
    this.emitState();
    return true;
  }

  /**
   * Dreht die Seite um 90° (`direction` 1 = nach rechts, −1 = nach links) samt Zeichnungen
   * (ein Schritt). `size`: Größe der Seite wie bisher angezeigt (PDF-Punkte). Leere Seiten
   * bekommen das andere Format, PDF-Seiten eine zusätzliche Drehung.
   */
  rotatePage(index: number, direction: 1 | -1, size: { width: number; height: number }): boolean {
    const entry = this.entries[index];
    if (!entry || !(size.width > 0 && size.height > 0)) return false;
    const before = { source: entry.source, items: entry.items };
    const after = { source: rotateSource(entry.source, direction), items: rotateElements(entry.items, size, direction) };
    const apply = (state: { source: PageSource; items: readonly InkElement[] }): void => {
      const at = this.indexOf(entry.id);
      if (at < 0) return;
      entry.source = state.source;
      entry.items = [...state.items];
      entry.viewKey = nextPageId++;
      changed(entry);
      this.structureChanged(at);
      this.emitContent(at, false);
      this.emitPage(at);
    };
    apply(after);
    this.history.push({ undo: () => apply(before), redo: () => apply(after) });
    this.emitState();
    return true;
  }

  private insertEntryStep(index: number, entry: PageEntry): void {
    this.insertEntry(index, entry);
    this.history.push({
      undo: () => {
        const at = this.indexOf(entry.id);
        if (at >= 0) this.removeEntry(at);
      },
      redo: () => this.insertEntry(index, entry),
    });
    this.emitState();
  }

  private insertEntry(index: number, entry: PageEntry): void {
    const at = Math.max(0, Math.min(this.entries.length, index));
    this.entries.splice(at, 0, entry);
    this.count += entry.items.length;
    this.structureChanged(at);
  }

  private removeEntry(index: number): void {
    const [entry] = this.entries.splice(index, 1);
    if (!entry) return;
    this.count -= entry.items.length;
    this.structureChanged(Math.min(index, this.entries.length - 1));
  }

  private indexOf(id: number): number {
    return this.entries.findIndex((e) => e.id === id);
  }

  private structureChanged(focus: number): void {
    this.revision++;
    for (const listener of this.structureListeners) listener({ focus });
  }

  // ── Striche und Objekte ───────────────────────────────────────────────────

  /** Alle Seiten mit Inhalt (Striche und Objekte), nach Position (für Speichern und Zwischenspeichern). */
  allPages(): ReadonlyMap<number, readonly InkElement[]> {
    const out = new Map<number, readonly InkElement[]>();
    this.entries.forEach((e, i) => {
      if (e.items.length > 0) out.set(i, e.items);
    });
    return out;
  }

  /**
   * Ersetzt alle Striche und Objekte und ggf. die Seitenfolge (Wiederöffnen einer Kopie,
   * Wiederherstellen). Der Verlauf beginnt neu. `dirty`: Der geladene Stand ist noch nicht
   * gespeichert (wiederhergestellte Zeichnungen). Inhalte von Seiten, die es nicht gibt, fallen weg.
   */
  load(pages: ReadonlyMap<number, readonly InkElement[]>, dirty = false, plan?: readonly PageSource[]): void {
    const structure = plan && plan.length > 0;
    if (structure) {
      this.entries = plan.map((source) => newEntry(source, []));
    } else {
      for (const entry of this.entries) {
        entry.items = [];
        changed(entry);
      }
    }
    this.count = 0;
    for (const [page, items] of pages) {
      const entry = this.entries[page];
      if (!entry || items.length === 0) continue;
      entry.items = [...items].sort(compareStrokes);
      changed(entry);
      this.count += items.length;
    }
    this.history.clear();
    this.revision++;
    if (!dirty) this.savedRevision = this.revision;
    if (structure) {
      for (const listener of this.structureListeners) listener({ focus: 0 });
    }
    for (let page = 0; page < this.entries.length; page++) {
      this.emitContent(page, false);
      this.emitPage(page);
    }
    this.emitState();
  }

  get isEmpty(): boolean {
    return this.count === 0;
  }

  /** Striche und Objekte der Seite in Zeichenreihenfolge. */
  elements(page: number): readonly InkElement[] {
    return this.entries[page]?.items ?? [];
  }

  /** Nur die Striche der Seite (in Zeichenreihenfolge). */
  strokes(page: number): readonly Stroke[] {
    const entry = this.entries[page];
    if (!entry) return [];
    entry.strokeCache ??= entry.items.filter(isStroke);
    return entry.strokeCache;
  }

  /** Nur die Objekte der Seite (in Zeichenreihenfolge). */
  objects(page: number): readonly PageObject[] {
    const entry = this.entries[page];
    if (!entry) return [];
    entry.objectCache ??= entry.items.filter(isPageObject);
    return entry.objectCache;
  }

  /** Seiten, auf denen etwas gezeichnet ist (aufsteigend). */
  pagesWithInk(): number[] {
    const out: number[] = [];
    this.entries.forEach((e, i) => {
      if (e.items.length > 0) out.push(i);
    });
    return out;
  }

  onPageChanged(listener: PageListener): () => void {
    this.pageListeners.add(listener);
    return () => this.pageListeners.delete(listener);
  }

  /**
   * Meldet **jede** Änderung der Striche einer Seite – auch stille, die die Zeichenebene schon
   * selbst gezeichnet hat (für das Präsentationsfenster und die Miniaturen).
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
   * Fügt einen fertigen Strich bzw. ein Objekt hinzu (ein Schritt). `silent`: Die Zeichenebene
   * hat es schon selbst gezeichnet, ein Neuzeichnen der Seite ist nicht nötig.
   */
  addStroke(page: number, element: InkElement, silent = false): void {
    const id = this.pageId(page);
    if (id < 0) return;
    this.insert(id, element, silent);
    this.history.push({
      undo: () => this.remove(id, [element.id]),
      redo: () => this.insert(id, element, false),
    });
    this.emitState();
  }

  /**
   * Ersetzt Striche bzw. Objekte sofort, ohne Verlaufseintrag (Teilradieren: Strich raus,
   * Teilstücke rein; ganzes Radieren: `add` leer; Lasso: verschobene Kopien). Am Ende fasst
   * `commitChange` die Geste zu einem Schritt zusammen. Gibt die entfernten Elemente zurück.
   */
  replaceNow(page: number, removeIds: number[], add: readonly InkElement[] = []): InkElement[] {
    const id = this.pageId(page);
    if (id < 0) return [];
    const removed = this.remove(id, removeIds, true);
    for (const element of add) this.insert(id, element, true);
    if (removed.length > 0 || add.length > 0) {
      // Nur der Bereich der betroffenen Elemente muss neu gezeichnet werden
      let region: Bounds | undefined;
      for (const element of [...removed, ...add]) {
        const b = elementBounds(element);
        region = region
          ? { minX: Math.min(region.minX, b.minX), minY: Math.min(region.minY, b.minY), maxX: Math.max(region.maxX, b.maxX), maxY: Math.max(region.maxY, b.maxY) }
          : b;
      }
      this.emitPage(page, region);
      this.emitState();
    }
    return removed;
  }

  /**
   * Ein Schritt für eine abgeschlossene Geste (Radieren, Verschieben): `removed` sind Elemente,
   * die vorher da waren, `added` die, die danach da sind.
   */
  commitChange(page: number, removed: readonly InkElement[], added: readonly InkElement[] = []): void {
    if (removed.length === 0 && added.length === 0) return;
    const id = this.pageId(page);
    if (id < 0) return;
    const before = [...removed];
    const after = [...added];
    const swap = (out: InkElement[], into: InkElement[]): void => {
      this.remove(id, out.map((s) => s.id), true);
      for (const element of into) this.insert(id, element, true);
      const at = this.indexOf(id);
      if (at >= 0) this.emitPage(at);
    };
    this.history.push({ undo: () => swap(after, before), redo: () => swap(before, after) });
    this.emitState();
  }

  /**
   * Ersetzt Elemente als **ein** Schritt (Lasso: löschen, duplizieren, umfärben). Ersatzelemente
   * dürfen die IDs der entfernten tragen (umgefärbt), dann gilt der Schritt für dieselben Elemente.
   * Gibt zurück, ob sich etwas geändert hat.
   */
  replaceStep(page: number, removeIds: number[], add: readonly InkElement[] = []): boolean {
    const removed = this.replaceNow(page, removeIds, add);
    if (removed.length === 0 && add.length === 0) return false;
    this.commitChange(page, removed, add);
    return true;
  }

  /** Die Striche der Seite mit diesen IDs (in Zeichenreihenfolge). */
  strokesById(page: number, ids: Iterable<number>): Stroke[] {
    const wanted = new Set(ids);
    return this.strokes(page).filter((s) => wanted.has(s.id));
  }

  /** Striche und Objekte der Seite mit diesen IDs (in Zeichenreihenfolge). */
  elementsById(page: number, ids: Iterable<number>): InkElement[] {
    const wanted = new Set(ids);
    return this.elements(page).filter((s) => wanted.has(s.id));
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
  private insert(pageId: number, element: InkElement, silent: boolean): void {
    const page = this.indexOf(pageId);
    const entry = this.entries[page];
    if (!entry) return;
    const list = entry.items;
    let index = list.length;
    while (index > 0 && compareStrokes(list[index - 1]!, element) > 0) index--;
    list.splice(index, 0, element);
    changed(entry);
    this.count++;
    this.emitContent(page);
    if (!silent) this.emitPage(page);
  }

  private remove(pageId: number, ids: number[], silent = false): InkElement[] {
    const page = this.indexOf(pageId);
    const entry = this.entries[page];
    if (!entry) return [];
    const wanted = new Set(ids);
    const removed = entry.items.filter((s) => wanted.has(s.id));
    if (removed.length === 0) return removed;
    entry.items = entry.items.filter((s) => !wanted.has(s.id));
    changed(entry);
    this.count -= removed.length;
    this.emitContent(page);
    if (!silent) this.emitPage(page);
    return removed;
  }

  private emitPage(page: number, region?: Bounds): void {
    for (const listener of this.pageListeners) listener(page, region);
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
