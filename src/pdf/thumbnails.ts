import { h } from '../app/dom';
import { LONG_PRESS_MS } from '../app/long-press';
import type { PdfDocument } from './document';
import { layoutPages, pagesInRange, type PageLayout, type Size } from './layout';
import { LruCache } from './lru';
import type { PageSet } from './pages';
import { releaseCanvas, renderSourceCanvas } from './render-page';
import type { RenderJob, RenderScheduler } from './render-scheduler';
import { drawStroke } from '../ink/draw';
import { drawComposite, splitLayers } from '../ink/compose';
import type { InkDocument } from '../ink/ink-document';
import { HIGHLIGHTER_OPACITY } from '../ink/tools';

const THUMB_WIDTH = 112;
const MAX_THUMB_HEIGHT = 2 * THUMB_WIDTH;
const LABEL_HEIGHT = 22;
const GAP = 10;
const PADDING = 12;
/** Bewegung (CSS-Pixel), ab der Stift oder Maus eine Miniatur ziehen */
const DRAG_THRESHOLD = 8;
/** Zeichnungen auf den Miniaturen werden nach dieser Ruhezeit aktualisiert */
const INK_REFRESH_MS = 300;

/** Größe des Miniaturbilds in CSS-Pixeln (ohne Beschriftung). */
export function thumbnailSize(page: Size): Size {
  const scale = Math.min(THUMB_WIDTH / page.width, MAX_THUMB_HEIGHT / page.height);
  return { width: Math.round(page.width * scale), height: Math.round(page.height * scale) };
}

/**
 * Zielposition beim Verschieben: `from` ist die gezogene Seite, `slot` die Lücke, in die sie
 * fallen soll (0 = vor der ersten Seite, `count` = hinter der letzten). Ergebnis ist die neue
 * Position der Seite nach dem Verschieben.
 */
export function dropTarget(from: number, slot: number): number {
  return slot > from ? slot - 1 : slot;
}

export interface ThumbnailEvents {
  select(index: number): void;
  /** Seite von `from` nach `to` verschieben (neue Position) */
  move(from: number, to: number): void;
  /** Seitenmenü für die Seite öffnen (Rechtsklick bzw. langes Drücken) */
  menu(index: number, anchor: DOMRect): void;
}

interface Thumb {
  item: HTMLButtonElement;
  box: HTMLDivElement;
  label: HTMLSpanElement;
}

interface Rendered {
  /** Seite ohne Zeichnungen */
  base: HTMLCanvasElement;
  /** Angezeigt: Seite mit Zeichnungen */
  view: HTMLCanvasElement;
  /** Geräte-Pixel pro PDF-Punkt */
  scale: number;
}

interface Drag {
  pointerId: number;
  index: number;
  startX: number;
  startY: number;
  pointerType: string;
  /** Ziehen hat begonnen */
  active: boolean;
  /** Finger lange genug gehalten (Ziehen erlaubt) */
  armed: boolean;
  /** Lange ruhig gedrückt: Beim Loslassen ohne Ziehen öffnet sich das Seitenmenü */
  held: boolean;
  timer: number;
  /** Lücke, in die die Seite fallen würde */
  slot: number;
  lastY: number;
  ghost: HTMLDivElement | null;
}

/**
 * Seitenübersicht als Miniaturen – mit Zeichnungen. Wie die Seitenansicht werden nur sichtbare
 * Miniaturen gerendert, mit niedriger Priorität. Seiten lassen sich durch Ziehen verschieben
 * (Stift und Maus sofort, Finger nach langem Drücken); Rechtsklick bzw. langes Drücken ohne
 * Ziehen öffnet das Seitenmenü.
 */
export class ThumbnailStrip {
  readonly element: HTMLDivElement;
  private readonly sizer: HTMLDivElement;
  private readonly marker: HTMLDivElement;
  private thumbs: Thumb[] = [];
  private readonly thumbByKey = new Map<number, Thumb>();
  private layout: PageLayout = { tops: [], lefts: [], widths: [], heights: [], width: 0, height: 0 };
  private thumbSizes: Size[] = [];
  private current = -1;
  private active = false;
  private frame = 0;
  private drag: Drag | null = null;
  private suppressClick = false;
  private dragEndedAt = 0;
  /** Zeitpunkt, zu dem langes Drücken das Seitenmenü geöffnet hat (Windows schickt evtl. noch einen Rechtsklick) */
  private heldMenuAt = 0;
  private autoScroll = 0;
  private inkTimer = 0;
  private readonly inkDirty = new Set<number>();
  private readonly cache = new LruCache<number, Rendered>(60, (_, r) => {
    releaseCanvas(r.base);
    releaseCanvas(r.view);
  });
  private readonly resizeObserver: ResizeObserver;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly doc: PdfDocument,
    private readonly pageSet: PageSet,
    private readonly ink: InkDocument,
    private readonly scheduler: RenderScheduler,
    private readonly events: ThumbnailEvents,
  ) {
    this.marker = h('div', { class: 'thumb-drop', hidden: true });
    this.sizer = h('div', { class: 'thumbs-sizer' }, this.marker);
    this.element = h('div', { class: 'thumbs', role: 'navigation', 'aria-label': 'Seitenübersicht' }, this.sizer);

    this.element.addEventListener('scroll', () => this.scheduleUpdate(), { passive: true });
    this.resizeObserver = new ResizeObserver(() => this.update());
    this.resizeObserver.observe(this.element);
    this.cleanup.push(
      doc.onPageSizesChanged(() => this.relayout()),
      ink.onContentChanged((page) => this.markInk(page)),
    );
    this.installDrag();
    this.pagesChanged();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.update();
    else this.scheduler.setJobs('thumbs', []);
  }

  /** Hebt die aktuelle Seite hervor und holt sie bei Bedarf in den sichtbaren Bereich. */
  setCurrent(index: number, force = false): void {
    if (index === this.current && !force) return;
    for (const thumb of this.thumbs) {
      thumb.item.classList.remove('current');
      thumb.item.removeAttribute('aria-current');
    }
    this.current = index;
    const item = this.thumbs[index]?.item;
    if (!item) return;
    item.classList.add('current');
    item.setAttribute('aria-current', 'page');

    const top = this.layout.tops[index] ?? 0;
    const bottom = top + (this.layout.heights[index] ?? 0);
    const viewTop = this.element.scrollTop;
    const viewBottom = viewTop + this.element.clientHeight;
    if (this.element.clientHeight > 0 && (top < viewTop || bottom > viewBottom)) {
      this.element.scrollTo({ top: Math.max(0, top - (this.element.clientHeight - (bottom - top)) / 2) });
    }
  }

  /** Die Seitenfolge hat sich geändert: Miniaturen neu ordnen (gerenderte bleiben erhalten). */
  pagesChanged(): void {
    const keys = new Set<number>();
    const thumbs: Thumb[] = [];
    for (let i = 0; i < this.pageSet.count; i++) {
      const key = this.pageSet.key(i);
      keys.add(key);
      let thumb = this.thumbByKey.get(key);
      if (!thumb) {
        const box = h('div', { class: 'thumb-page' });
        const label = h('span', { class: 'thumb-label' });
        const item = h('button', { type: 'button', class: 'thumb' }, box, label);
        item.addEventListener('click', () => {
          if (this.suppressClick) return;
          const index = this.thumbs.indexOf(thumb!);
          if (index >= 0) this.events.select(index);
        });
        thumb = { item, box, label };
        this.thumbByKey.set(key, thumb);
      }
      thumb.item.dataset.index = String(i);
      thumb.item.setAttribute('aria-label', `Seite ${i + 1}`);
      thumb.item.title = 'Ziehen zum Verschieben, Rechtsklick oder lange drücken für das Seitenmenü';
      thumb.label.textContent = String(i + 1);
      thumbs.push(thumb);
    }
    for (const [key, thumb] of this.thumbByKey) {
      if (keys.has(key)) continue;
      thumb.item.remove();
      this.cache.delete(key);
      this.thumbByKey.delete(key);
    }
    this.thumbs = thumbs;
    this.sizer.replaceChildren(...thumbs.map((t) => t.item), this.marker);
    this.relayout(false);
    if (this.current >= 0) this.setCurrent(Math.min(this.current, thumbs.length - 1), true);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.autoScroll);
    clearTimeout(this.inkTimer);
    this.endDrag(false);
    this.resizeObserver.disconnect();
    for (const fn of this.cleanup) fn();
    this.scheduler.setJobs('thumbs', []);
    this.cache.clear();
    this.element.remove();
  }

  private relayout(clearCache = true): void {
    this.thumbSizes = Array.from({ length: this.pageSet.count }, (_, i) => thumbnailSize(this.pageSet.size(i)));
    const layout = layoutPages(
      this.thumbSizes.map((s) => ({ width: THUMB_WIDTH, height: s.height + LABEL_HEIGHT })),
      { gap: GAP, padding: PADDING, minWidth: THUMB_WIDTH + 2 * PADDING },
    );
    this.layout = layout;
    this.sizer.style.height = `${layout.height}px`;
    for (let i = 0; i < this.thumbs.length; i++) {
      const { item, box } = this.thumbs[i]!;
      item.style.top = `${layout.tops[i]}px`;
      item.style.height = `${layout.heights[i]}px`;
      const size = this.thumbSizes[i]!;
      box.style.width = `${size.width}px`;
      box.style.height = `${size.height}px`;
    }
    // Größen haben sich geändert: alte Miniaturen sind verzerrt
    if (clearCache) this.cache.clear();
    this.update();
  }

  private scheduleUpdate(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  }

  private update(): void {
    const height = this.element.clientHeight;
    if (!this.active || height === 0) {
      this.scheduler.setJobs('thumbs', []);
      return;
    }
    const top = this.element.scrollTop;
    const range = pagesInRange(this.layout, top - height / 2, top + height * 1.5);
    if (!range) return;
    this.cache.setCapacity(Math.max(60, (range[1] - range[0] + 1) * 2));
    const jobs: RenderJob[] = [];
    for (let i = range[0]; i <= range[1]; i++) {
      const key = this.pageSet.key(i);
      const cached = this.cache.get(key);
      if (cached && closeTo(cached.scale, this.deviceScale(i))) {
        // Nach dem Verschieben kann eine Miniatur ihr Bild noch nicht tragen
        const box = this.thumbs[i]!.box;
        if (cached.view.parentElement !== box) box.replaceChildren(cached.view);
        continue;
      }
      jobs.push(this.renderJob(i));
    }
    this.scheduler.setJobs('thumbs', jobs);
  }

  private deviceScale(index: number): number {
    const size = this.thumbSizes[index]!;
    return (size.width / this.pageSet.size(index).width) * Math.min(2, window.devicePixelRatio || 1);
  }

  private renderJob(index: number): RenderJob {
    const key = this.pageSet.key(index);
    const source = this.pageSet.source(index);
    const scale = this.deviceScale(index);
    return {
      key: `thumb-${key}@${scale.toFixed(4)}`,
      run: async (signal) => {
        const base = await renderSourceCanvas(this.doc.proxy, source, scale, signal);
        if (!base) return;
        const thumb = this.thumbByKey.get(key);
        if (!thumb) {
          releaseCanvas(base);
          return;
        }
        base.remove();
        const view = document.createElement('canvas');
        view.className = 'thumb-canvas';
        const rendered = { base, view, scale };
        this.composite(rendered, this.thumbs.indexOf(thumb));
        thumb.box.replaceChildren(view);
        this.cache.set(key, rendered);
      },
    };
  }

  /** Seite plus Zeichnungen (Textmarker multiplizierend und halbtransparent wie in der Ansicht). */
  private composite(rendered: Rendered, index: number): void {
    const { base, view, scale } = rendered;
    if (view.width !== base.width || view.height !== base.height) {
      view.width = base.width;
      view.height = base.height;
    }
    const ctx = view.getContext('2d')!;
    ctx.drawImage(base, 0, 0);
    const { under: highlights, over } = splitLayers(index >= 0 ? this.ink.elements(index) : []);
    if (highlights.length > 0) {
      const layer = document.createElement('canvas');
      layer.width = view.width;
      layer.height = view.height;
      const lctx = layer.getContext('2d')!;
      for (const stroke of highlights) drawStroke(lctx, stroke, scale);
      ctx.save();
      ctx.globalAlpha = HIGHLIGHTER_OPACITY;
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
      releaseCanvas(layer);
    }
    // Stiftstriche und Objekte in Zeichenreihenfolge (Textmarker über Objekten inklusive)
    drawComposite(ctx, over, scale);
  }

  /** Zeichnungen einer Seite haben sich geändert: Miniatur nach kurzer Ruhe neu zusammensetzen. */
  private markInk(page: number): void {
    const key = this.pageSet.key(page);
    if (key < 0) return;
    this.inkDirty.add(key);
    clearTimeout(this.inkTimer);
    this.inkTimer = window.setTimeout(() => {
      for (const dirtyKey of this.inkDirty) {
        const rendered = this.cache.peek(dirtyKey);
        const thumb = this.thumbByKey.get(dirtyKey);
        if (rendered && thumb) this.composite(rendered, this.thumbs.indexOf(thumb));
      }
      this.inkDirty.clear();
    }, INK_REFRESH_MS);
  }

  // ── Verschieben per Ziehen, Seitenmenü ──────────────────────────────────

  private indexAt(target: EventTarget | null): number {
    const item = target instanceof Element ? target.closest<HTMLElement>('.thumb') : null;
    return item ? this.thumbs.findIndex((t) => t.item === item) : -1;
  }

  private installDrag(): void {
    const el = this.element;
    el.addEventListener('contextmenu', (event) => {
      const index = this.indexAt(event.target);
      event.preventDefault();
      // Finger: eigenes langes Drücken (siehe pointerdown); direkt nach dem Ziehen nichts öffnen
      const touch = 'pointerType' in event && (event as PointerEvent).pointerType === 'touch';
      const now = performance.now();
      if (touch || index < 0 || this.drag?.active || this.drag?.held) return;
      if (now - this.dragEndedAt < 500 || now - this.heldMenuAt < 800) return;
      this.endDrag(false);
      this.events.menu(index, this.thumbs[index]!.box.getBoundingClientRect());
    });

    el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      // Seitentaste des Stifts: Kontextmenü statt Ziehen
      if (event.pointerType === 'pen' && (event.buttons & 2) !== 0) return;
      const index = this.indexAt(event.target);
      if (index < 0) return;
      this.endDrag(false);
      const drag: Drag = {
        pointerId: event.pointerId,
        index,
        startX: event.clientX,
        startY: event.clientY,
        pointerType: event.pointerType,
        active: false,
        armed: event.pointerType !== 'touch',
        held: false,
        timer: 0,
        slot: index,
        lastY: event.clientY,
        ghost: null,
      };
      // Langes ruhiges Drücken (Finger und Stift): Seitenmenü beim Loslassen; der Finger darf
      // danach auch ziehen. Windows meldet ein Stift-Langdrücken nicht zuverlässig als Rechtsklick.
      if (event.pointerType !== 'mouse') {
        drag.timer = window.setTimeout(() => {
          if (drag.active) return;
          drag.armed = true;
          drag.held = true;
          this.thumbs[index]?.item.classList.add('lifted');
          navigator.vibrate?.(10);
        }, LONG_PRESS_MS);
      }
      this.drag = drag;
    });

    el.addEventListener('pointermove', (event) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag.lastY = event.clientY;
      const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (!drag.active) {
        if (moved < DRAG_THRESHOLD) return;
        if (!drag.armed) {
          // Finger hat sich vor Ablauf des langen Drückens bewegt: normales Scrollen
          this.endDrag(false);
          return;
        }
        this.beginDrag(drag, event);
      }
      this.moveDrag(drag, event.clientY);
    });

    const finish = (event: PointerEvent, commit: boolean): void => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.active && drag.held && commit) {
        // Lange gedrückt, nicht gezogen: Seitenmenü
        this.suppressNextClick();
        this.endDrag(false);
        this.heldMenuAt = performance.now();
        this.events.menu(drag.index, this.thumbs[drag.index]!.box.getBoundingClientRect());
        return;
      }
      if (drag.active) this.suppressNextClick();
      this.endDrag(commit);
    };
    el.addEventListener('pointerup', (event) => finish(event, true));
    el.addEventListener('pointercancel', (event) => finish(event, false));
    // Während des Ziehens mit dem Finger nicht scrollen
    el.addEventListener(
      'touchmove',
      (event) => {
        if (this.drag?.armed && event.cancelable) event.preventDefault();
      },
      { passive: false },
    );
  }

  private suppressNextClick(): void {
    this.suppressClick = true;
    window.setTimeout(() => (this.suppressClick = false), 0);
  }

  private beginDrag(drag: Drag, event: PointerEvent): void {
    drag.active = true;
    clearTimeout(drag.timer);
    try {
      this.element.setPointerCapture(event.pointerId);
    } catch {
      // Zeiger schon weg
    }
    const thumb = this.thumbs[drag.index]!;
    thumb.item.classList.add('dragging');
    const ghost = h('div', { class: 'thumb-ghost' });
    const rect = thumb.box.getBoundingClientRect();
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.left = `${rect.left}px`;
    const canvas = thumb.box.querySelector('canvas');
    if (canvas) {
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d')?.drawImage(canvas, 0, 0);
      ghost.append(copy);
    }
    document.body.append(ghost);
    drag.ghost = ghost;
    this.element.classList.add('reordering');
    const step = (): void => {
      if (!this.drag?.active) return;
      const r = this.element.getBoundingClientRect();
      const edge = 48;
      const y = this.drag.lastY;
      const speed = y < r.top + edge ? -(r.top + edge - y) / 3 : y > r.bottom - edge ? (y - (r.bottom - edge)) / 3 : 0;
      if (speed !== 0) {
        this.element.scrollTop += speed;
        this.moveDrag(this.drag, y);
      }
      this.autoScroll = requestAnimationFrame(step);
    };
    this.autoScroll = requestAnimationFrame(step);
  }

  private moveDrag(drag: Drag, clientY: number): void {
    const rect = this.element.getBoundingClientRect();
    if (drag.ghost) drag.ghost.style.top = `${clientY - drag.ghost.offsetHeight / 2}px`;
    // Lücke unter dem Zeiger: vor der Miniatur, deren Mitte darunter liegt
    const y = clientY - rect.top + this.element.scrollTop;
    let slot = this.thumbs.length;
    for (let i = 0; i < this.thumbs.length; i++) {
      const mid = (this.layout.tops[i] ?? 0) + (this.layout.heights[i] ?? 0) / 2;
      if (y < mid) {
        slot = i;
        break;
      }
    }
    drag.slot = slot;
    const markerTop =
      slot < this.thumbs.length
        ? (this.layout.tops[slot] ?? 0) - GAP / 2
        : (this.layout.tops[slot - 1] ?? 0) + (this.layout.heights[slot - 1] ?? 0) + GAP / 2;
    this.marker.style.top = `${markerTop - 2}px`;
    this.marker.hidden = dropTarget(drag.index, slot) === drag.index;
  }

  private endDrag(commit: boolean): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (drag.active) this.dragEndedAt = performance.now();
    clearTimeout(drag.timer);
    cancelAnimationFrame(this.autoScroll);
    drag.ghost?.remove();
    this.marker.hidden = true;
    this.element.classList.remove('reordering');
    for (const thumb of this.thumbs) thumb.item.classList.remove('dragging', 'lifted');
    if (!commit || !drag.active) return;
    const to = dropTarget(drag.index, drag.slot);
    if (to !== drag.index) this.events.move(drag.index, to);
  }
}

function closeTo(a: number, b: number): boolean {
  return Math.abs(a - b) / b < 0.01;
}
