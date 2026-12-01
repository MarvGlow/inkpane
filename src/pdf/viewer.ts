import { h } from '../app/dom';
import type { PdfDocument } from './document';
import { anchoredScroll, layoutPages, mostVisiblePage, pagesInRange, type PageLayout, type Point } from './layout';
import { LruCache } from './lru';
import { outputScale, releaseCanvas, renderSourceCanvas, renderSourceRegion } from './render-page';
import type { PageSource } from './page-source';
import { covers, detailRegion, needsDetail, type Rect } from './detail';
import type { PageSet } from './pages';
import type { RenderJob, RenderScheduler } from './render-scheduler';
import type { PageHost } from '../ink/ink-overlay';
import { PDF_TO_CSS, clampZoom, fitPageZoom, fitWidthZoom, type ZoomMode } from './zoom';

const GAP = 16;
const PADDING = 16;
/** Seiten vor bzw. nach dem sichtbaren Bereich, die vorab gerendert werden */
const PREFETCH_BEFORE = 1;
const PREFETCH_AFTER = 2;
/** Pause nach Scrollen bzw. Zoomen, bevor der sichtbare Ausschnitt scharf nachgerendert wird */
const DETAIL_DELAY_MS = 140;

const EMPTY_LAYOUT: PageLayout = { tops: [], lefts: [], widths: [], heights: [], width: 0, height: 0 };

interface RenderedPage {
  canvas: HTMLCanvasElement;
  /** Geräte-Pixel pro PDF-Punkt, mit denen gerendert wurde */
  scale: number;
}

export interface ViewState {
  /** aktuelle Seite, 0-basiert */
  page: number;
  pageCount: number;
  zoom: number;
  mode: ZoomMode;
}

/** Scharfer Ausschnitt über einem Grundbild mit verringerter Auflösung (hoher Zoom) */
interface DetailCanvas {
  canvas: HTMLCanvasElement;
  /** Lage auf der Seite in CSS-Pixeln */
  css: Rect;
  scale: number;
}

interface ZoomPreview {
  focus: Point;
  factor: number;
  shift: Point;
}

/**
 * Fortlaufende Seitenansicht eines Dokuments. Alle Seiten sind als leere, absolut positionierte
 * Platzhalter vorhanden; gerendert werden nur sichtbare Seiten (plus wenige im Voraus).
 * Gerenderte Seiten liegen in einem LRU-Cache, verdrängte Canvas werden sofort freigegeben.
 */
export class DocumentViewer implements PageHost {
  readonly element: HTMLDivElement;
  private readonly sizer: HTMLDivElement;
  private readonly pages: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  /** Platzhalter je Seitenschlüssel: Beim Verschieben wandern Seite, Bild und Zeichenebene mit */
  private readonly slotByKey = new Map<number, HTMLDivElement>();
  private layout = EMPTY_LAYOUT;
  private zoom = 1;
  private mode: ZoomMode = 'fit-width';
  private currentPage = 0;
  private active = false;
  private frame = 0;
  private preview: ZoomPreview | null = null;
  private wheelTimer = 0;
  private pinch: { distance: number; mid: Point } | null = null;
  private penNear = false;
  /** Die aktuelle Berührung begann, während der Stift aktiv war (Handballen): kein Zoom */
  private palmTouch = false;
  private lastScrollAt = 0;
  private readonly rangeListeners = new Set<(first: number, last: number) => void>();
  private readonly cache = new LruCache<number, RenderedPage>(12, (_, rendered) => {
    releaseCanvas(rendered.canvas);
  });
  /** Scharfe Ausschnitte je Seitenschlüssel (nur bei hohem Zoom) */
  private readonly details = new Map<number, DetailCanvas>();
  private detailTimer = 0;
  private readonly listeners = new Set<(state: ViewState) => void>();
  private readonly resizeObserver: ResizeObserver;
  private readonly unsubscribeSizes: () => void;

  constructor(
    private readonly doc: PdfDocument,
    private readonly pageSet: PageSet,
    private readonly scheduler: RenderScheduler,
  ) {
    this.pages = h('div', { class: 'viewer-pages' });
    this.syncSlots();
    // Der Sizer hält die Scrollfläche fest, während `pages` beim Zoomen per CSS skaliert wird
    this.sizer = h('div', { class: 'viewer-sizer' }, this.pages);
    this.element = h('div', { class: 'viewer', tabindex: '0', role: 'document', 'aria-label': doc.name }, this.sizer);

    this.element.addEventListener(
      'scroll',
      () => {
        this.lastScrollAt = performance.now();
        this.scheduleUpdate();
      },
      { passive: true },
    );
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.element);
    this.unsubscribeSizes = doc.onPageSizesChanged(() => this.handleResize());
    this.installGestures();
  }

  get state(): ViewState {
    return { page: this.currentPage, pageCount: this.pageSet.count, zoom: this.zoom, mode: this.mode };
  }

  onChange(listener: (state: ViewState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Meldet nach jedem Scrollen bzw. Layout die Seiten im sichtbaren Bereich plus Vorlauf
   * (nur im aktiven Tab und nicht während einer Zoom-Geste).
   */
  onPagesShown(listener: (first: number, last: number) => void): () => void {
    this.rangeListeners.add(listener);
    return () => this.rangeListeners.delete(listener);
  }

  pageElement(index: number): HTMLElement | undefined {
    return this.slots[index];
  }

  cssPerPoint(index: number): number {
    const size = index < this.pageSet.count ? this.pageSet.size(index) : undefined;
    const width = this.layout.widths[index];
    return size && width ? width / size.width : this.zoom * PDF_TO_CSS;
  }

  pageCssSize(index: number): { width: number; height: number } {
    return { width: this.layout.widths[index] ?? 0, height: this.layout.heights[index] ?? 0 };
  }

  /**
   * Handballenerkennung: Berührungen, die beginnen, während der Stift aktiv ist, scrollen und
   * zoomen nicht (CSS `touch-action: none`, Zwei-Finger-Zoom ignoriert). Eine bereits laufende
   * Finger-Geste wird nicht abgebrochen. Kommt der Stift, während die Seite noch nachschwingt,
   * wird der Schwung gestoppt.
   */
  setPenNear(near: boolean): void {
    if (near === this.penNear) return;
    this.penNear = near;
    this.element.classList.toggle('pen-near', near);
    if (near) this.stopMomentum();
  }

  /** Beendet ein Nachschwingen des Finger-Scrollens. */
  private stopMomentum(): void {
    if (performance.now() - this.lastScrollAt > 150 || this.pinch) return;
    const { scrollLeft, scrollTop } = this.element;
    // Kurz `overflow: hidden` bricht die Schwung-Animation in Chromium zuverlässig ab
    this.element.style.overflow = 'hidden';
    void this.element.offsetHeight;
    this.element.style.overflow = '';
    this.element.scrollTo({ left: scrollLeft, top: scrollTop, behavior: 'instant' });
  }

  /** Nur der aktive Tab rendert. */
  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.handleResize();
    } else {
      this.scheduler.setJobs('main', []);
      this.scheduler.setJobs('detail', []);
      clearTimeout(this.detailTimer);
    }
  }

  setZoom(zoom: number, focus?: Point): void {
    const focusPoint = focus ?? { x: this.element.clientWidth / 2, y: this.element.clientHeight / 2 };
    this.mode = 'custom';
    this.zoom = clampZoom(zoom);
    this.relayout(focusPoint);
    this.emit();
  }

  setMode(mode: Exclude<ZoomMode, 'custom'>): void {
    this.mode = mode;
    const page = this.currentPage;
    this.zoom = this.fitZoom();
    this.relayout();
    if (mode === 'fit-page') this.goToPage(page);
    this.emit();
  }

  goToPage(index: number): void {
    const count = this.pageSet.count;
    const target = Math.max(0, Math.min(count - 1, index));
    const top = this.layout.tops[target];
    if (top === undefined) return;
    const offset = this.mode === 'fit-page' ? PADDING : GAP / 2;
    this.element.scrollTo({ top: Math.max(0, top - offset), left: this.element.scrollLeft });
    this.update();
  }

  /** Blättert vor. Steht die aktuelle Seite nur teilweise im Bild, kommt zuerst die nächste Seite. */
  nextPage(): void {
    this.goToPage(this.currentPage + 1);
  }

  /** Blättert zurück. Ist die aktuelle Seite nach oben angeschnitten, springt sie zuerst an ihren Anfang. */
  previousPage(): void {
    const top = this.layout.tops[this.currentPage] ?? 0;
    const cutOff = this.element.scrollTop > top - GAP / 2 + 4;
    this.goToPage(cutOff ? this.currentPage : this.currentPage - 1);
  }

  /**
   * Die Seitenfolge hat sich geändert (Seite eingefügt, gelöscht, verschoben): Platzhalter neu
   * ordnen, Layout neu berechnen und `focus` zeigen. Bereits gerenderte Seiten bleiben erhalten.
   */
  pagesChanged(focus: number): void {
    this.syncSlots();
    if (this.element.clientWidth === 0) return;
    if (this.mode !== 'custom') this.zoom = this.fitZoom();
    this.relayout();
    const target = Math.max(0, Math.min(this.pageSet.count - 1, focus));
    const top = this.layout.tops[target] ?? 0;
    const bottom = top + (this.layout.heights[target] ?? 0);
    const viewTop = this.element.scrollTop;
    const viewBottom = viewTop + this.element.clientHeight;
    // Nur scrollen, wenn die Seite nicht ohnehin überwiegend zu sehen ist
    const visible = Math.min(bottom, viewBottom) - Math.max(top, viewTop);
    if (visible < Math.min(bottom - top, this.element.clientHeight) * 0.6) this.goToPage(target);
    else this.update();
    this.emit();
  }

  /** Platzhalter passend zur Seitenfolge anlegen, wiederverwenden und ordnen. */
  private syncSlots(): void {
    const count = this.pageSet.count;
    const keys = new Set<number>();
    const slots: HTMLDivElement[] = [];
    for (let i = 0; i < count; i++) {
      const key = this.pageSet.key(i);
      keys.add(key);
      let slot = this.slotByKey.get(key);
      if (!slot) {
        slot = h('div', { class: 'page' });
        this.slotByKey.set(key, slot);
      }
      slot.dataset.page = String(i + 1);
      slot.setAttribute('aria-label', `Seite ${i + 1}`);
      slots.push(slot);
    }
    for (const [key, slot] of this.slotByKey) {
      if (keys.has(key)) continue;
      this.cache.delete(key);
      this.dropDetail(key);
      slot.remove();
      this.slotByKey.delete(key);
    }
    this.slots = slots;
    this.pages.replaceChildren(...slots);
    if (this.currentPage >= count) this.currentPage = Math.max(0, count - 1);
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.wheelTimer);
    clearTimeout(this.detailTimer);
    this.resizeObserver.disconnect();
    this.unsubscribeSizes();
    this.scheduler.setJobs('main', []);
    this.scheduler.setJobs('detail', []);
    for (const key of [...this.details.keys()]) this.dropDetail(key);
    this.cache.clear();
    this.listeners.clear();
    this.rangeListeners.clear();
    this.element.remove();
  }

  // ── Layout ────────────────────────────────────────────────────────────────

  private handleResize(): void {
    if (this.element.clientWidth === 0) return; // ausgeblendeter Tab
    if (this.mode !== 'custom') this.zoom = this.fitZoom();
    this.relayout({ x: 0, y: 0 });
    this.emit();
  }

  private fitZoom(): number {
    const width = this.element.clientWidth - 2 * PADDING;
    const height = this.element.clientHeight - 2 * PADDING;
    const sizes = this.allSizes();
    if (this.mode === 'fit-page') {
      const size = sizes[this.currentPage] ?? sizes[0];
      return size ? fitPageZoom(size.width, size.height, width, height) : 1;
    }
    const maxWidth = sizes.reduce((max, s) => Math.max(max, s.width), 0);
    return fitWidthZoom(maxWidth, width);
  }

  /** Berechnet das Layout neu; der Inhalt an `focusBefore` landet danach an `focusAfter`. */
  private relayout(focusBefore: Point = { x: 0, y: 0 }, focusAfter: Point = focusBefore): void {
    const viewportWidth = this.element.clientWidth;
    if (viewportWidth === 0) return;
    const scale = this.zoom * PDF_TO_CSS;
    const before = this.layout;
    const after = layoutPages(
      this.allSizes().map((s) => ({ width: Math.round(s.width * scale), height: Math.round(s.height * scale) })),
      { gap: GAP, padding: PADDING, minWidth: viewportWidth },
    );
    const scroll = { x: this.element.scrollLeft, y: this.element.scrollTop };

    // Neue Seitengrößen: Ausschnitte passen nicht mehr (werden nach der Pause neu gerendert)
    const resized = before.widths.length !== after.widths.length || before.widths.some((w, i) => w !== after.widths[i]);
    if (resized) for (const key of [...this.details.keys()]) this.dropDetail(key);
    this.layout = after;
    this.sizer.style.width = `${after.width}px`;
    this.sizer.style.height = `${after.height}px`;
    for (let i = 0; i < this.slots.length; i++) {
      const style = this.slots[i]!.style;
      style.top = `${after.tops[i]}px`;
      style.left = `${after.lefts[i]}px`;
      style.width = `${after.widths[i]}px`;
      style.height = `${after.heights[i]}px`;
    }
    if (before.tops.length > 0) {
      const next = anchoredScroll(before, after, scroll, focusBefore, focusAfter);
      this.element.scrollTo({ left: next.x, top: next.y });
    }
    this.update();
  }

  // ── Sichtbarkeit und Rendern ──────────────────────────────────────────────

  private scheduleUpdate(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  }

  private update(): void {
    const top = this.element.scrollTop;
    const bottom = top + this.element.clientHeight;
    const page = mostVisiblePage(this.layout, top, bottom);
    if (page !== this.currentPage && page >= 0) {
      this.currentPage = page;
      this.emit();
    }
    if (!this.active || this.preview) return;

    const range = pagesInRange(this.layout, top, bottom);
    if (!range) return;
    const count = this.pageSet.count;
    const order = [this.currentPage];
    for (let i = range[0]; i <= range[1]; i++) if (i !== this.currentPage) order.push(i);
    for (let i = 1; i <= PREFETCH_AFTER; i++) if (range[1] + i < count) order.push(range[1] + i);
    for (let i = 1; i <= PREFETCH_BEFORE; i++) if (range[0] - i >= 0) order.push(range[0] - i);
    const first = Math.max(0, range[0] - PREFETCH_BEFORE);
    const last = Math.min(count - 1, range[1] + PREFETCH_AFTER);
    for (const listener of this.rangeListeners) listener(first, last);

    // Genug Platz im Cache, damit nichts Sichtbares verdrängt wird
    this.cache.setCapacity(Math.max(12, order.length + 4));
    const jobs: RenderJob[] = [];
    for (const index of order) {
      const wanted = this.deviceScale(index);
      const cached = this.cache.get(this.pageSet.key(index));
      if (cached && Math.abs(cached.scale - wanted) / wanted < 0.01) continue;
      jobs.push(this.renderJob(index, wanted));
    }
    this.scheduler.setJobs('main', jobs);
    this.scheduleDetails();
  }

  // ── Scharfe Ausschnitte bei hohem Zoom ────────────────────────────────────

  /**
   * Bei hohem Zoom würde ein Seiten-Canvas die Grenze von 16 MP sprengen; das Grundbild hat dann
   * weniger Auflösung. Nach einer kurzen Pause wird deshalb der sichtbare Teil jeder solchen
   * Seite in voller Auflösung gerendert und über das Grundbild gelegt (unter die Zeichenebene).
   */
  private scheduleDetails(): void {
    clearTimeout(this.detailTimer);
    this.scheduler.setJobs('detail', []);
    this.detailTimer = window.setTimeout(() => this.updateDetails(), DETAIL_DELAY_MS);
  }

  private updateDetails(): void {
    if (!this.active || this.preview) return;
    const view: Rect = {
      left: this.element.scrollLeft,
      top: this.element.scrollTop,
      width: this.element.clientWidth,
      height: this.element.clientHeight,
    };
    const range = pagesInRange(this.layout, view.top, view.top + view.height);
    const dpr = window.devicePixelRatio || 1;
    const wantedKeys = new Set<number>();
    const jobs: RenderJob[] = [];
    if (range) {
      for (let index = range[0]; index <= range[1]; index++) {
        const source = this.pageSet.source(index);
        const width = this.layout.widths[index] ?? 0;
        const height = this.layout.heights[index] ?? 0;
        if (!needsDetail(width, height, dpr)) continue;
        const page: Rect = { left: this.layout.lefts[index] ?? 0, top: this.layout.tops[index] ?? 0, width, height };
        // Sehr große Ansicht: Pixeldichte so weit senken, dass schon der sichtbare Teil passt
        const detailDpr = outputScale(Math.min(width, view.width), Math.min(height, view.height), dpr);
        const region = detailRegion(page, view, detailDpr);
        if (!region) continue;
        const key = this.pageSet.key(index);
        wantedKeys.add(key);
        const scale = (width / this.pageSet.size(index).width) * detailDpr;
        const visible = clipTo({ left: view.left - page.left, top: view.top - page.top, width: view.width, height: view.height }, width, height);
        const existing = this.details.get(key);
        if (existing && Math.abs(existing.scale - scale) / scale < 0.01 && covers(existing.css, visible)) continue;
        jobs.push(this.detailJob(key, source, scale, region.clip, region.css));
      }
    }
    for (const key of [...this.details.keys()]) if (!wantedKeys.has(key)) this.dropDetail(key);
    this.scheduler.setJobs('detail', jobs);
  }

  private detailJob(key: number, source: PageSource, scale: number, clip: Rect, css: Rect): RenderJob {
    return {
      key: `detail ${key}@${scale.toFixed(4)} ${clip.left},${clip.top},${clip.width}x${clip.height}`,
      run: async (signal) => {
        const canvas = document.createElement('canvas');
        const done = await renderSourceRegion(this.doc.proxy, source, scale, clip, canvas, signal);
        const slot = this.slotByKey.get(key);
        if (!done || !slot) {
          releaseCanvas(canvas);
          return;
        }
        canvas.className = 'page-detail';
        Object.assign(canvas.style, {
          left: `${css.left}px`,
          top: `${css.top}px`,
          width: `${css.width}px`,
          height: `${css.height}px`,
        });
        // Über dem Grundbild, unter der Zeichenebene
        const base = [...slot.querySelectorAll('.page-canvas')].pop();
        if (base) base.after(canvas);
        else slot.prepend(canvas);
        this.dropDetail(key);
        this.details.set(key, { canvas, css, scale });
      },
    };
  }

  private dropDetail(key: number): void {
    const detail = this.details.get(key);
    if (!detail) return;
    releaseCanvas(detail.canvas);
    this.details.delete(key);
  }

  private deviceScale(index: number): number {
    const width = this.layout.widths[index] ?? 0;
    const height = this.layout.heights[index] ?? 0;
    if (index >= this.pageSet.count) return 1;
    const size = this.pageSet.size(index);
    return (width / size.width) * outputScale(width, height);
  }

  private allSizes(): { width: number; height: number }[] {
    return Array.from({ length: this.pageSet.count }, (_, i) => this.pageSet.size(i));
  }

  private renderJob(index: number, scale: number): RenderJob {
    const key = this.pageSet.key(index);
    const source = this.pageSet.source(index);
    return {
      key: `${key}@${scale.toFixed(4)}`,
      run: async (signal) => {
        const canvas = await renderSourceCanvas(this.doc.proxy, source, scale, signal);
        if (!canvas) return;
        const slot = this.slotByKey.get(key);
        if (!slot) {
          releaseCanvas(canvas); // Seite inzwischen gelöscht
          return;
        }
        canvas.className = 'page-canvas';
        // Neues Canvas zuerst einhängen, dann das alte freigeben: kein Aufblitzen.
        // Vorne einfügen, damit die Zeichenebene darüber bleibt.
        slot.prepend(canvas);
        this.cache.set(key, { canvas, scale });
      },
    };
  }

  private emit(): void {
    const state = this.state;
    for (const listener of this.listeners) listener(state);
  }

  // ── Zoom-Gesten ───────────────────────────────────────────────────────────

  private installGestures(): void {
    const el = this.element;

    // Strg + Mausrad und Touchpad-Zoom (kommt in Edge ebenfalls als Strg + Rad)
    el.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey) return;
        event.preventDefault();
        const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 40 : event.deltaY;
        this.beginPreview(this.localPoint(event.clientX, event.clientY));
        // ≈ 14 % pro Rastschritt (deltaY 100); Touchpads liefern feinere Werte
        this.updatePreview(this.preview!.factor * Math.exp(-delta * 0.0013), { x: 0, y: 0 });
        clearTimeout(this.wheelTimer);
        this.wheelTimer = window.setTimeout(() => this.commitPreview(), 180);
      },
      { passive: false },
    );

    // Zwei-Finger-Zoom. Touch Events statt Pointer Events, damit das native Scrollen
    // mit einem Finger (touch-action: pan-x pan-y) unangetastet bleibt.
    el.addEventListener(
      'touchstart',
      (event) => {
        if (this.penNear) this.palmTouch = true;
        if (event.touches.length !== 2 || this.palmTouch) return;
        const [a, b] = [event.touches[0]!, event.touches[1]!];
        const mid = this.localPoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        this.pinch = { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), mid };
        clearTimeout(this.wheelTimer);
        this.beginPreview(mid);
      },
      { passive: true },
    );
    el.addEventListener(
      'touchmove',
      (event) => {
        if (!this.pinch || event.touches.length < 2) return;
        if (event.cancelable) event.preventDefault();
        const [a, b] = [event.touches[0]!, event.touches[1]!];
        const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const mid = this.localPoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        this.updatePreview(distance / this.pinch.distance, {
          x: mid.x - this.pinch.mid.x,
          y: mid.y - this.pinch.mid.y,
        });
      },
      { passive: false },
    );
    const endPinch = (event: TouchEvent): void => {
      if (event.touches.length === 0) this.palmTouch = false;
      if (!this.pinch || event.touches.length >= 2) return;
      this.pinch = null;
      this.commitPreview();
    };
    el.addEventListener('touchend', endPinch);
    el.addEventListener('touchcancel', endPinch);
  }

  private localPoint(clientX: number, clientY: number): Point {
    const rect = this.element.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  /** Während der Geste wird nur per CSS skaliert; scharf gerendert wird erst danach. */
  private beginPreview(focus: Point): void {
    if (this.preview) return;
    this.preview = { focus, factor: 1, shift: { x: 0, y: 0 } };
    const originX = this.element.scrollLeft + focus.x;
    const originY = this.element.scrollTop + focus.y;
    this.pages.style.transformOrigin = `${originX}px ${originY}px`;
    this.scheduler.setJobs('main', []);
    this.scheduler.setJobs('detail', []);
    clearTimeout(this.detailTimer);
  }

  private updatePreview(factor: number, shift: Point): void {
    if (!this.preview) return;
    // Faktor so begrenzen, dass der Zoom im erlaubten Bereich bleibt
    const clamped = clampZoom(this.zoom * factor) / this.zoom;
    this.preview.factor = clamped;
    this.preview.shift = shift;
    this.pages.style.transform = `translate(${shift.x}px, ${shift.y}px) scale(${clamped})`;
  }

  private commitPreview(): void {
    const preview = this.preview;
    if (!preview) return;
    this.preview = null;
    this.pages.style.transform = '';
    this.pages.style.transformOrigin = '';
    if (Math.abs(preview.factor - 1) < 0.001) {
      this.update();
      return;
    }
    this.mode = 'custom';
    this.zoom = clampZoom(this.zoom * preview.factor);
    this.relayout(preview.focus, { x: preview.focus.x + preview.shift.x, y: preview.focus.y + preview.shift.y });
    this.emit();
  }
}

/** Sichtbaren Bereich auf die Seite (0…width, 0…height) begrenzen. */
function clipTo(rect: Rect, width: number, height: number): Rect {
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  return {
    left,
    top,
    width: Math.max(0, Math.min(width, rect.left + rect.width) - left),
    height: Math.max(0, Math.min(height, rect.top + rect.height) - top),
  };
}
