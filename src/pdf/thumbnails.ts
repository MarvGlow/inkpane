import { h } from '../app/dom';
import type { PdfDocument } from './document';
import { layoutPages, pagesInRange, type PageLayout, type Size } from './layout';
import { LruCache } from './lru';
import { releaseCanvas, renderPageCanvas } from './render-page';
import type { RenderJob, RenderScheduler } from './render-scheduler';

const THUMB_WIDTH = 112;
const MAX_THUMB_HEIGHT = 2 * THUMB_WIDTH;
const LABEL_HEIGHT = 22;
const GAP = 10;
const PADDING = 12;

/** Größe des Miniaturbilds in CSS-Pixeln (ohne Beschriftung). */
export function thumbnailSize(page: Size): Size {
  const scale = Math.min(THUMB_WIDTH / page.width, MAX_THUMB_HEIGHT / page.height);
  return { width: Math.round(page.width * scale), height: Math.round(page.height * scale) };
}

/**
 * Seitenübersicht als Miniaturen. Wie die Seitenansicht werden nur sichtbare Miniaturen
 * gerendert – mit niedriger Priorität, damit die große Ansicht immer vorgeht.
 */
export class ThumbnailStrip {
  readonly element: HTMLDivElement;
  private readonly sizer: HTMLDivElement;
  private readonly items: HTMLButtonElement[];
  private readonly boxes: HTMLDivElement[];
  private layout: PageLayout = { tops: [], lefts: [], widths: [], heights: [], width: 0, height: 0 };
  private thumbSizes: Size[] = [];
  private current = -1;
  private active = false;
  private frame = 0;
  private readonly cache = new LruCache<number, HTMLCanvasElement>(60, (_, canvas) => releaseCanvas(canvas));
  private readonly resizeObserver: ResizeObserver;
  private readonly unsubscribeSizes: () => void;

  constructor(
    private readonly doc: PdfDocument,
    private readonly scheduler: RenderScheduler,
    onSelect: (pageIndex: number) => void,
  ) {
    this.boxes = [];
    this.items = Array.from({ length: doc.pageCount }, (_, i) => {
      const box = h('div', { class: 'thumb-page' });
      this.boxes.push(box);
      const item = h(
        'button',
        { type: 'button', class: 'thumb', 'aria-label': `Seite ${i + 1}` },
        box,
        h('span', { class: 'thumb-label' }, String(i + 1)),
      );
      item.addEventListener('click', () => onSelect(i));
      return item;
    });
    this.sizer = h('div', { class: 'thumbs-sizer' }, ...this.items);
    this.element = h('div', { class: 'thumbs', role: 'navigation', 'aria-label': 'Seitenübersicht' }, this.sizer);

    this.element.addEventListener('scroll', () => this.scheduleUpdate(), { passive: true });
    this.resizeObserver = new ResizeObserver(() => this.update());
    this.resizeObserver.observe(this.element);
    this.unsubscribeSizes = doc.onPageSizesChanged(() => this.relayout());
    this.relayout();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.update();
    else this.scheduler.setJobs('thumbs', []);
  }

  /** Hebt die aktuelle Seite hervor und holt sie bei Bedarf in den sichtbaren Bereich. */
  setCurrent(index: number): void {
    if (index === this.current) return;
    this.items[this.current]?.classList.remove('current');
    this.items[this.current]?.removeAttribute('aria-current');
    this.current = index;
    const item = this.items[index];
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

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.unsubscribeSizes();
    this.scheduler.setJobs('thumbs', []);
    this.cache.clear();
    this.element.remove();
  }

  private relayout(): void {
    this.thumbSizes = this.doc.pageSizes.map(thumbnailSize);
    const layout = layoutPages(
      this.thumbSizes.map((s) => ({ width: THUMB_WIDTH, height: s.height + LABEL_HEIGHT })),
      { gap: GAP, padding: PADDING, minWidth: THUMB_WIDTH + 2 * PADDING },
    );
    this.layout = layout;
    this.sizer.style.height = `${layout.height}px`;
    for (let i = 0; i < this.items.length; i++) {
      const style = this.items[i]!.style;
      style.top = `${layout.tops[i]}px`;
      style.height = `${layout.heights[i]}px`;
      const size = this.thumbSizes[i]!;
      this.boxes[i]!.style.width = `${size.width}px`;
      this.boxes[i]!.style.height = `${size.height}px`;
    }
    // Größen haben sich geändert: alte Miniaturen sind verzerrt
    this.cache.clear();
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
      if (this.cache.get(i)) continue;
      jobs.push(this.renderJob(i));
    }
    this.scheduler.setJobs('thumbs', jobs);
  }

  private renderJob(index: number): RenderJob {
    return {
      key: `thumb-${index}`,
      run: async (signal) => {
        const size = this.thumbSizes[index]!;
        const page = this.doc.pageSizes[index]!;
        const scale = (size.width / page.width) * Math.min(2, window.devicePixelRatio || 1);
        const canvas = await renderPageCanvas(this.doc.proxy, index, scale, signal);
        if (!canvas) return;
        canvas.className = 'thumb-canvas';
        this.boxes[index]!.replaceChildren(canvas);
        this.cache.set(index, canvas);
      },
    };
  }
}
