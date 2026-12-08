import { h } from '../app/dom';
import { icon } from '../app/icons';
import type { InkDocument } from './ink-document';
import type { PageHost } from './ink-overlay';
import type { Bounds, StrokeTool } from './stroke';
import { isPageObject, OBJECT_COLORS, type InkElement } from './objects';
import {
  CORNERS,
  arrangeSelection,
  clampMove,
  cornerScale,
  duplicateStrokes,
  recolorStroke,
  selectInLasso,
  selectionBounds,
  strokeAt,
  tapSelection,
  transformElement,
  type ArrangeDirection,
  type Corner,
  type SelectionTransform,
} from './selection';
import type { ToolState } from './tool-state';
import { HIGHLIGHTER_COLORS, PEN_COLORS, type ColorChoice } from './tools';

/** Bis zu dieser Bewegung (CSS-Pixel) gilt ein Aufsetzen als Antippen */
const TAP_PX = 4;
/** Fangradius beim Antippen eines Strichs (CSS-Pixel) */
const TAP_RADIUS_PX = 8;
/** Abstand (CSS-Pixel) zwischen zwei Punkten der Schlinge */
const LASSO_STEP_PX = 3;
/** So viel Rand (CSS-Pixel) um die Auswahl zählt noch als „in der Auswahl“ (zum Verschieben) */
const GRAB_MARGIN_PX = 10;
/** Unterhalb dieses Abstands zum oberen Seitenrand (CSS-Pixel) steht die Leiste unter der Auswahl */
const BAR_FLIP_PX = 64;

interface Point {
  x: number;
  y: number;
}

interface LassoDrag {
  mode: 'lasso';
  page: number;
  slot: HTMLElement;
  start: Point;
  ptPerCss: number;
  /** x, y, x, y, … */
  path: number[];
  svg: SVGSVGElement;
  line: SVGPolylineElement;
}

interface EditDrag {
  mode: 'move' | 'scale';
  page: number;
  start: Point;
  ptPerCss: number;
  corner: Corner | null;
  /** Rahmen, Striche und Objekte zu Beginn (für Rückgängig und als Grundlage jeder Bewegung) */
  bounds: Bounds;
  originals: InkElement[];
  current: InkElement[] | null;
}

type Drag = LassoDrag | EditDrag;

/** Kopieren und Ausschneiden der Auswahl (übernimmt die Bedienansicht, Etappe 17) */
export interface SelectionClipboard {
  copy(): void;
  cut(): void;
}

/** Wofür eine Farbe gilt: Stift (auch Formen), Textmarker oder Objekt; Bilder haben keine Farbe */
function kindOf(element: InkElement): StrokeTool | 'object' | 'image' {
  if (isPageObject(element)) return element.kind === 'image' ? 'image' : 'object';
  return element.tool;
}

/**
 * Werkzeug „Auswahl“ (Lasso) einer Seitenansicht: Schlinge ziehen bzw. Strich antippen, die
 * Auswahl verschieben, an den Ecken skalieren, löschen, duplizieren und umfärben. Jede Aktion
 * ist ein Schritt für Rückgängig.
 *
 * Die Auswahl zeigt sich als Rahmen in der Seite (Lage in Prozent der Seite, damit Zoomen ihn
 * nicht verschiebt) mit einer kleinen Leiste. Während des Ziehens werden die Striche im Dokument
 * ohne Verlaufseintrag laufend ersetzt (wie beim Radieren) – so zeigen auch die
 * Präsentation und die Miniaturen die Bewegung; beim Loslassen wird daraus ein Schritt.
 */
export class LassoSelection {
  private page = -1;
  private ids = new Set<number>();
  private bounds: Bounds | null = null;
  private drag: Drag | null = null;
  private readonly frame: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly colorButton: HTMLButtonElement;
  private readonly colorPanel: HTMLDivElement;
  private refreshFrame = 0;
  private readonly unsubscribe: (() => void)[] = [];
  private clipboard: SelectionClipboard | null = null;
  private readonly changeListeners = new Set<(hasSelection: boolean) => void>();
  private lastNotified = false;

  constructor(
    private readonly host: PageHost,
    private readonly ink: InkDocument,
    private readonly tools: ToolState,
  ) {
    this.frame = h('div', { class: 'selection-frame', hidden: true });
    for (const corner of CORNERS) {
      this.frame.append(h('div', { class: `sel-handle sel-${corner}`, 'data-corner': corner, title: 'Ziehen: vergrößern/verkleinern' }));
    }
    const duplicate = this.button('duplicate', 'Duplizieren', () => this.duplicate());
    const copy = this.button('copy', 'Kopieren (Strg+C) – auf einer anderen Seite oder in einem anderen Tab mit Strg+V einfügen', () => this.clipboard?.copy());
    const cut = this.button('cut', 'Ausschneiden (Strg+X)', () => this.clipboard?.cut());
    this.colorButton = h('button', { type: 'button', class: 'icon-btn sel-color', title: 'Farbe ändern', 'aria-label': 'Farbe ändern', 'aria-expanded': 'false' }, h('span', { class: 'sel-color-dot' }));
    this.colorButton.addEventListener('click', () => this.toggleColors());
    const toFront = this.button('toFront', 'Nach vorne', () => this.arrange('front'));
    const toBack = this.button('toBack', 'Nach hinten', () => this.arrange('back'));
    const remove = this.button('trash', 'Löschen (Entf)', () => this.deleteSelected());
    this.colorPanel = h('div', { class: 'sel-colors', hidden: true });
    this.bar = h('div', { class: 'sel-bar', role: 'toolbar', 'aria-label': 'Auswahl' }, copy, cut, duplicate, toFront, toBack, this.colorButton, remove, this.colorPanel);
    // Die Leiste gehört nicht zur Seite: kein Strich, keine Schlinge, kein Verschieben
    for (const type of ['pointerdown', 'pointermove', 'pointerup'] as const) {
      this.bar.addEventListener(type, (e) => e.stopPropagation());
    }
    this.frame.append(this.bar);

    this.unsubscribe.push(
      ink.onContentChanged((page) => {
        if (page === this.page && this.ids.size > 0) this.scheduleRefresh();
      }),
      ink.onStructureChanged(() => this.clear()),
    );
  }

  get hasSelection(): boolean {
    return this.ids.size > 0;
  }

  /** Meldet, wenn eine Auswahl entsteht bzw. aufgehoben wird (z. B. für den Knopf „Kopieren“). */
  onChange(listener: (hasSelection: boolean) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  private notify(): void {
    const has = this.hasSelection;
    if (has === this.lastNotified) return;
    this.lastNotified = has;
    for (const listener of this.changeListeners) listener(has);
  }

  /** Knöpfe „Kopieren“ und „Ausschneiden“ der Leiste */
  setClipboard(clipboard: SelectionClipboard | null): void {
    this.clipboard = clipboard;
  }

  /** Seite der Auswahl (−1 ohne Auswahl) */
  get selectedPage(): number {
    return this.hasSelection ? this.page : -1;
  }

  /** Die gewählten Striche und Objekte in Zeichenreihenfolge (leer ohne Auswahl bzw. während einer Bewegung) */
  selectedElements(): InkElement[] {
    if (!this.hasSelection || this.drag) return [];
    return this.ink.elementsById(this.page, this.ids);
  }

  /** Gewählte Striche (für Tests und Anzeige) */
  get selectedIds(): ReadonlySet<number> {
    return this.ids;
  }

  /**
   * Aufsetzen auf Seite `page` bei (x, y) in PDF-Punkten: Ecke greifen → skalieren, in die
   * Auswahl → verschieben, sonst neue Schlinge.
   */
  begin(page: number, slot: HTMLElement, at: Point, target: Element | null, ptPerCss: number): void {
    this.cancel();
    const corner = target?.closest<HTMLElement>('.sel-handle')?.dataset.corner as Corner | undefined;
    const margin = GRAB_MARGIN_PX * ptPerCss;
    const b = this.bounds;
    const inside = !!b && page === this.page && at.x >= b.minX - margin && at.x <= b.maxX + margin && at.y >= b.minY - margin && at.y <= b.maxY + margin;
    if (b && page === this.page && (corner || inside)) {
      this.closeColors();
      this.drag = {
        mode: corner ? 'scale' : 'move',
        page,
        start: at,
        ptPerCss,
        corner: corner ?? null,
        bounds: { ...b },
        originals: this.ink.elementsById(page, this.ids),
        current: null,
      };
      this.frame.classList.add('dragging');
      return;
    }
    this.clear();
    const ns = 'http://www.w3.org/2000/svg';
    const size = this.pageSize(page);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'lasso-path');
    svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const line = document.createElementNS(ns, 'polyline');
    svg.append(line);
    slot.append(svg);
    this.drag = { mode: 'lasso', page, slot, start: at, ptPerCss, path: [at.x, at.y], svg, line };
    this.drawPath(this.drag);
  }

  move(at: Point): void {
    const d = this.drag;
    if (!d) return;
    if (d.mode === 'lasso') {
      const n = d.path.length;
      if (Math.hypot(at.x - d.path[n - 2]!, at.y - d.path[n - 1]!) < LASSO_STEP_PX * d.ptPerCss) return;
      d.path.push(at.x, at.y);
      this.drawPath(d);
      return;
    }
    const moved = Math.hypot(at.x - d.start.x, at.y - d.start.y) > TAP_PX * d.ptPerCss;
    if (!d.current && !moved) return;
    let t: SelectionTransform;
    if (d.mode === 'scale' && d.corner) {
      t = cornerScale(d.bounds, d.corner, at);
    } else {
      const { dx, dy } = clampMove(d.bounds, at.x - d.start.x, at.y - d.start.y, this.pageSize(d.page));
      t = { dx, dy, scale: 1, origin: { x: 0, y: 0 } };
    }
    const next = d.originals.map((s) => transformElement(s, t));
    this.ink.replaceNow(d.page, [...this.ids], next);
    d.current = next;
  }

  /** Loslassen: Schlinge auswerten bzw. Verschieben/Skalieren als einen Schritt übernehmen. */
  end(): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (d.mode === 'lasso') {
      d.svg.remove();
      this.finishLasso(d);
      return;
    }
    this.frame.classList.remove('dragging');
    if (d.current) this.ink.commitChange(d.page, d.originals, d.current);
    this.refresh();
  }

  /** Bricht eine laufende Bewegung ab (Striche zurück an ihre Stelle). */
  cancel(): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (d.mode === 'lasso') {
      d.svg.remove();
      return;
    }
    this.frame.classList.remove('dragging');
    if (d.current) this.ink.replaceNow(d.page, d.current.map((s) => s.id), d.originals);
    this.refresh();
  }

  /** Hebt die Auswahl auf. */
  clear(): void {
    this.cancel();
    this.ids.clear();
    this.page = -1;
    this.bounds = null;
    this.closeColors();
    this.frame.hidden = true;
    this.frame.remove();
    this.notify();
  }

  /** Löscht die gewählten Striche (ein Schritt). */
  deleteSelected(): boolean {
    if (!this.hasSelection || this.drag) return false;
    const page = this.page;
    const ids = [...this.ids];
    this.clear();
    return this.ink.replaceStep(page, ids);
  }

  /** Dupliziert die Auswahl leicht versetzt (ein Schritt); danach ist die Kopie gewählt. */
  duplicate(): boolean {
    if (!this.hasSelection || this.drag) return false;
    const copies = duplicateStrokes(this.ink.elementsById(this.page, this.ids), this.pageSize(this.page));
    if (copies.length === 0) return false;
    this.ink.replaceStep(this.page, [], copies);
    this.select(this.page, copies.map((s) => s.id));
    return true;
  }

  /**
   * Legt die Auswahl direkt vor das oberste bzw. hinter das unterste Element, das sie
   * überschneidet (ein Schritt). Gibt zurück, ob sich etwas geändert hat.
   */
  arrange(direction: ArrangeDirection): boolean {
    if (!this.hasSelection || this.drag) return false;
    const changed = arrangeSelection(this.ink.elements(this.page), this.ids, direction);
    if (changed.length === 0) return false;
    return this.ink.replaceStep(this.page, changed.map((s) => s.id), changed);
  }

  /** Färbt die gewählten Striche des Werkzeugs `tool` bzw. die gewählten Objekte um (ein Schritt). */
  recolor(tool: StrokeTool | 'object', color: string): boolean {
    if (!this.hasSelection || this.drag) return false;
    const changed = this.ink
      .elementsById(this.page, this.ids)
      .filter((s) => kindOf(s) === tool)
      .map((s) => recolorStroke(s, color))
      .filter((s): s is InkElement => s !== null);
    if (changed.length === 0) return false;
    this.ink.replaceStep(this.page, changed.map((s) => s.id), changed);
    this.renderColors();
    return true;
  }

  destroy(): void {
    cancelAnimationFrame(this.refreshFrame);
    for (const off of this.unsubscribe) off();
    this.clear();
  }

  // ── intern ────────────────────────────────────────────────────────────────

  private finishLasso(d: LassoDrag): void {
    const strokes = this.ink.elements(d.page);
    const n = d.path.length;
    let travelled = 0;
    for (let i = 2; i < n; i += 2) travelled = Math.max(travelled, Math.hypot(d.path[i]! - d.start.x, d.path[i + 1]! - d.start.y));
    let ids: number[];
    if (travelled <= TAP_PX * d.ptPerCss) {
      // Antippen: den obersten Strich bzw. das oberste Objekt an dieser Stelle wählen – ein Objekt
      // samt der Schrift darauf, ein Bild allein
      ids = tapSelection(strokes, strokeAt(strokes, d.start.x, d.start.y, TAP_RADIUS_PX * d.ptPerCss));
    } else {
      ids = selectInLasso(strokes, d.path);
    }
    if (ids.length > 0) this.select(d.page, ids);
  }

  /** Wählt Elemente der Seite `page` (z. B. ein gerade eingefügtes Bild). */
  selectElements(page: number, ids: number[]): void {
    this.clear();
    if (ids.length > 0) this.select(page, ids);
  }

  private select(page: number, ids: number[]): void {
    this.page = page;
    this.ids = new Set(ids);
    this.refresh();
    this.notify();
  }

  private scheduleRefresh(): void {
    if (this.refreshFrame) return;
    this.refreshFrame = requestAnimationFrame(() => {
      this.refreshFrame = 0;
      this.refresh();
    });
  }

  /** Auswahl an das Dokument anpassen (z. B. nach Rückgängig) und den Rahmen zeichnen. */
  private refresh(): void {
    if (this.ids.size === 0) return;
    const strokes = this.ink.elementsById(this.page, this.ids);
    if (strokes.length === 0) {
      this.clear();
      return;
    }
    if (!this.drag && strokes.length !== this.ids.size) this.ids = new Set(strokes.map((s) => s.id));
    this.bounds = selectionBounds(strokes);
    this.renderFrame();
    if (!this.colorPanel.hidden) this.renderColors();
    this.renderColorButton(strokes);
  }

  private renderFrame(): void {
    const b = this.bounds;
    const slot = this.host.pageElement(this.page);
    if (!b || !slot) {
      this.frame.hidden = true;
      return;
    }
    const size = this.pageSize(this.page);
    const pct = (v: number, total: number): string => `${((v / total) * 100).toFixed(4)}%`;
    const s = this.frame.style;
    s.left = pct(b.minX, size.width);
    s.top = pct(b.minY, size.height);
    s.width = pct(b.maxX - b.minX, size.width);
    s.height = pct(b.maxY - b.minY, size.height);
    this.frame.classList.toggle('bar-below', b.minY * this.host.cssPerPoint(this.page) < BAR_FLIP_PX);
    if (this.frame.parentElement !== slot) slot.append(this.frame);
    this.frame.hidden = false;
  }

  private renderColorButton(strokes: readonly InkElement[]): void {
    const colorable = strokes.filter((s) => kindOf(s) !== 'image');
    // Nur Bilder gewählt: nichts umzufärben
    this.colorButton.hidden = colorable.length === 0;
    if (colorable.length === 0) this.closeColors();
    const colors = new Set(colorable.map((s) => s.color));
    const dot = this.colorButton.firstElementChild as HTMLElement;
    dot.style.background = colors.size === 1 ? [...colors][0]! : 'conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ef4444)';
  }

  private toggleColors(): void {
    if (this.colorPanel.hidden) {
      this.renderColors();
      this.colorPanel.hidden = false;
      this.colorButton.setAttribute('aria-expanded', 'true');
    } else {
      this.closeColors();
    }
  }

  private closeColors(): void {
    this.colorPanel.hidden = true;
    this.colorButton.setAttribute('aria-expanded', 'false');
  }

  /** Farbwahl: Stiftfarben (auch für Formen), Textmarkerfarben bzw. Objektfarben, je nach Auswahl. */
  private renderColors(): void {
    const strokes = this.ink.elementsById(this.page, this.ids);
    const rows: HTMLElement[] = [];
    for (const tool of ['pen', 'highlighter', 'object'] as const) {
      const ofTool = strokes.filter((s) => kindOf(s) === tool);
      if (ofTool.length === 0) continue;
      const choices: readonly ColorChoice[] =
        tool === 'pen'
          ? [...PEN_COLORS, { value: this.tools.settings.customColor, label: 'Eigene Farbe' }]
          : tool === 'highlighter'
            ? HIGHLIGHTER_COLORS
            : OBJECT_COLORS;
      const current = new Set(ofTool.map((s) => s.color));
      const name = { pen: 'Stift', highlighter: 'Textmarker', object: 'Objekt' }[tool];
      const row = h('div', { class: `control-group swatches${tool === 'object' ? ' object-swatches' : ''}`, role: 'group', 'aria-label': `Farbe: ${name}` });
      const seen = new Set<string>();
      for (const choice of choices) {
        if (seen.has(choice.value)) continue;
        seen.add(choice.value);
        const button = h('button', {
          type: 'button',
          class: 'swatch',
          title: choice.label,
          'aria-label': `${name}: ${choice.label}`,
          'aria-pressed': String(current.size === 1 && current.has(choice.value)),
        });
        button.style.setProperty('--swatch', choice.value);
        button.addEventListener('click', () => this.recolor(tool, choice.value));
        row.append(button);
      }
      rows.push(row);
    }
    this.colorPanel.replaceChildren(...rows);
  }

  private drawPath(d: LassoDrag): void {
    const pts: string[] = [];
    for (let i = 0; i + 1 < d.path.length; i += 2) pts.push(`${d.path[i]!.toFixed(2)},${d.path[i + 1]!.toFixed(2)}`);
    // Geschlossen anzeigen, damit man sieht, was hineinfällt
    if (d.path.length >= 6) pts.push(pts[0]!);
    d.line.setAttribute('points', pts.join(' '));
  }

  private pageSize(page: number): { width: number; height: number } {
    const css = this.host.pageCssSize(page);
    const k = this.host.cssPerPoint(page) || 1;
    return { width: css.width / k, height: css.height / k };
  }

  private button(name: Parameters<typeof icon>[0], label: string, onClick: () => void): HTMLButtonElement {
    const button = h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label }, icon(name));
    button.addEventListener('click', onClick);
    return button;
  }
}
