import { h } from './dom';
import type { AppSettingsStore } from './app-settings';
import type { Presenter, PresenterState } from '../present/presenter';

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const CORNERS: readonly Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const STORAGE_KEY = 'inkpane.previewCorner';

/** Ecke, die dem Mittelpunkt (`x`, `y`) in einer Fläche `width` × `height` am nächsten liegt. */
export function nearestCorner(x: number, y: number, width: number, height: number): Corner {
  const vertical = y < height / 2 ? 'top' : 'bottom';
  const horizontal = x < width / 2 ? 'left' : 'right';
  return `${vertical}-${horizontal}`;
}

function loadCorner(): Corner {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return CORNERS.includes(value as Corner) ? (value as Corner) : 'bottom-right';
  } catch {
    return 'bottom-right';
  }
}

/**
 * Vorschau der Präsentation: kleines Bild in einer Ecke der Arbeitsfläche, das zeigt, was der
 * externe Bildschirm gerade zeigt (auch eingefroren, Schwarz-/Weißbild). Das
 * Präsentationsfenster schickt das Bild nur nach Änderungen und in geringer Auflösung. Ziehen
 * verschiebt die Vorschau in eine andere Ecke. Ein- und ausschaltbar in den Einstellungen.
 */
export class PresentPreview {
  readonly element: HTMLDivElement;
  private readonly image: HTMLImageElement;
  private enabled: boolean;
  private presenting = false;
  private hasImage = false;
  private corner = loadCorner();

  constructor(presenter: Presenter, host: HTMLElement, settings: AppSettingsStore) {
    this.image = h('img', { alt: 'Vorschau der Präsentation', draggable: 'false' });
    this.element = h(
      'div',
      { class: 'present-preview', hidden: true, title: 'Vorschau der Präsentation – zum Verschieben in eine andere Ecke ziehen' },
      this.image,
    );
    host.append(this.element);
    this.enabled = settings.settings.presentPreview;
    presenter.setPreview(this.enabled);
    settings.onChange((s) => {
      if (s.presentPreview === this.enabled) return;
      this.enabled = s.presentPreview;
      presenter.setPreview(this.enabled);
      this.render();
    });
    presenter.onPreview((preview) => {
      this.hasImage = preview !== null;
      if (preview) {
        this.image.src = preview.url;
        this.element.style.aspectRatio = `${preview.width} / ${preview.height}`;
      } else {
        this.image.removeAttribute('src');
      }
      this.render();
    });
    presenter.onChange((state) => this.update(state));
    this.update(presenter.state);
    this.installDrag();
  }

  private update(state: PresenterState): void {
    this.presenting = state.status === 'on';
    this.element.classList.toggle('frozen', state.frozen);
    this.render();
  }

  private render(): void {
    this.element.hidden = !(this.enabled && this.presenting && this.hasImage);
    this.element.dataset.corner = this.corner;
  }

  /** Ziehen mit Stift, Finger oder Maus; beim Loslassen rastet die Vorschau in der nächsten Ecke ein. */
  private installDrag(): void {
    let drag: { id: number; x: number; y: number } | null = null;
    const el = this.element;
    el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // ohne Capture geht es auch, solange der Zeiger über der Vorschau bleibt
      }
      drag ={ id: event.pointerId, x: event.clientX, y: event.clientY };
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      el.style.translate = `${event.clientX - drag.x}px ${event.clientY - drag.y}px`;
    });
    const end = (event: PointerEvent): void => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      el.classList.remove('dragging');
      const host = el.parentElement?.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      el.style.translate = '';
      if (!host) return;
      this.corner = nearestCorner(rect.left + rect.width / 2 - host.left, rect.top + rect.height / 2 - host.top, host.width, host.height);
      try {
        window.localStorage.setItem(STORAGE_KEY, this.corner);
      } catch {
        // nur Komfort
      }
      this.render();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}
