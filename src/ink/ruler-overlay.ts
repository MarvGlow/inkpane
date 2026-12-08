import { h } from '../app/dom';
import { angleDegrees, guideEdgeAt, movedPose, rulerBounds, toPage, type GuideEdge, type Point, type RulerKind, type RulerPose } from './ruler';
import { RulerGraphic } from './ruler-graphic';
import type { RulerSettings, RulerState } from './ruler-state';

/** Die Seitenansicht, über der das Hilfsmittel liegt */
export interface RulerHost {
  readonly element: HTMLElement;
  readonly state: { page: number; pageCount: number };
  pageElement(index: number): HTMLElement | undefined;
  cssPerPoint(index: number): number;
  pageCssSize(index: number): { width: number; height: number };
}

/** Lage des Hilfsmittels: Seite (Position im Dokument) und Lage auf ihr */
export interface RulerPlacement {
  page: number;
  pose: RulerPose;
}

/** So lange (ms) bleibt die Gradanzeige nach dem Drehen stehen */
const ANGLE_LABEL_MS = 700;

/**
 * Lineal bzw. Geodreieck über einer Seite der Bedienansicht (je Tab). Die Grafik hängt im
 * Platzhalter der Seite und scrollt und zoomt so von selbst mit. Finger und Maus verschieben
 * es (ein Finger) bzw. drehen es (zwei Finger, der zweite darf auch neben dem Hilfsmittel
 * liegen); der Stift zeichnet – `PenInput` fragt dafür `guideAt`.
 */
export class RulerOverlay {
  private readonly graphic = new RulerGraphic();
  private readonly angleLabel: HTMLDivElement;
  private placement: RulerPlacement | null = null;
  /** Beim nächsten Sichtbarwerden auf die aktuelle Seite legen */
  private needsPlace = false;
  private visible = false;
  /** Finger bzw. Maus auf dem Hilfsmittel (Bildschirmpunkte) */
  private readonly pointers = new Map<number, Point>();
  /** Zeiger, die Finger sind (ein zweiter Finger dreht nur zusammen mit einem Finger) */
  private readonly touchIds = new Set<number>();
  /** Bezug der laufenden Bewegung: Lage und Zeigerpunkte (PDF-Punkte der Seite) zu Beginn */
  private gesture: { pose: RulerPose; points: Point[] } | null = null;
  private labelTimer = 0;
  private readonly listeners = new Set<() => void>();
  private readonly abort = new AbortController();

  constructor(
    private readonly host: RulerHost,
    private readonly state: RulerState,
  ) {
    this.angleLabel = h('div', { class: 'ruler-angle', hidden: true, 'aria-hidden': 'true' });
    host.element.append(this.angleLabel);
    const options = { signal: this.abort.signal };
    const body = this.graphic.body;
    body.addEventListener('pointerdown', (e) => this.handleDown(e), options);
    body.addEventListener('pointermove', (e) => this.handleMove(e), options);
    body.addEventListener('pointerup', (e) => this.handleUp(e), options);
    body.addEventListener('pointercancel', (e) => this.handleUp(e), options);
    body.addEventListener('lostpointercapture', (e) => this.handleUp(e), options);
    body.addEventListener('contextmenu', (e) => e.preventDefault(), options);
    // Zweiter Finger neben dem Hilfsmittel: dreht mit, statt zu zoomen bzw. zu zeichnen
    host.element.addEventListener('pointerdown', (e) => this.handleSecondFinger(e), { capture: true, signal: this.abort.signal });
    host.element.addEventListener(
      'touchstart',
      (e) => {
        if (this.pointers.size > 0) e.stopPropagation(); // keine Zwei-Finger-Zoom-Geste der Seitenansicht
      },
      { capture: true, passive: true, signal: this.abort.signal },
    );
    const unsubscribe = state.onChange((settings) => this.apply(settings));
    this.abort.signal.addEventListener('abort', unsubscribe);
    this.apply(state.settings);
  }

  destroy(): void {
    clearTimeout(this.labelTimer);
    this.abort.abort();
    this.graphic.element.remove();
    this.angleLabel.remove();
    this.listeners.clear();
  }

  /** Lage, solange eingeblendet (sonst `null`) */
  get current(): RulerPlacement | null {
    return this.visible && this.placement && !this.needsPlace ? this.placement : null;
  }

  /** Meldet jede Änderung von Lage oder Sichtbarkeit */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Kante, an der ein Strich ab `p` (PDF-Punkte der Seite `page`) entlanglaufen soll, oder `null`.
   * `maxDistance`: Fangbereich außerhalb des Hilfsmittels in PDF-Punkten.
   */
  guideAt(page: number, p: Point, maxDistance: number): GuideEdge | null {
    const placed = this.current;
    if (!placed || placed.page !== page) return null;
    return guideEdgeAt(placed.pose, p, maxDistance);
  }

  /**
   * Lage nach Zoom, Scrollen, Tabwechsel oder geänderter Seitenfolge neu setzen. Ein frisch
   * eingeblendetes Hilfsmittel kommt auf die aktuelle Seite, sobald die Ansicht zu sehen ist.
   */
  refresh(): void {
    if (!this.visible) return;
    if (this.needsPlace && !this.placeOnCurrentPage()) return;
    const placed = this.placement;
    if (!placed) return;
    const count = this.host.state.pageCount;
    if (placed.page >= count) placed.page = Math.max(0, count - 1);
    const slot = this.host.pageElement(placed.page);
    if (!slot) {
      this.graphic.element.remove();
      return;
    }
    if (this.graphic.element.parentElement !== slot) slot.append(this.graphic.element);
    this.graphic.place(placed.pose, this.host.cssPerPoint(placed.page));
  }

  private apply(settings: RulerSettings): void {
    const wasVisible = this.visible;
    this.visible = settings.visible;
    if (!settings.visible) {
      this.endGesture();
      this.graphic.element.remove();
      if (wasVisible) this.emit();
      return;
    }
    const placed = this.placement;
    // Andere Art (auch wenn sie im ausgeblendeten Zustand gewählt wurde): an derselben Stelle
    if (placed && placed.pose.kind !== settings.kind) placed.pose = withKind(placed.pose, settings.kind);
    if (!wasVisible) {
      // Eingeblendet: über der aktuellen Seite (an der alten Stelle, wenn es dieselbe Seite ist)
      this.needsPlace = !placed || placed.page !== this.host.state.page;
    }
    this.refresh();
    this.emit();
  }

  /** Mittig in den sichtbaren Teil der aktuellen Seite legen; `false`, wenn die Ansicht nicht zu sehen ist. */
  private placeOnCurrentPage(): boolean {
    const page = this.host.state.page;
    const slot = this.host.pageElement(page);
    const view = this.host.element.getBoundingClientRect();
    if (!slot || view.width === 0 || view.height === 0) return false;
    const rect = slot.getBoundingClientRect();
    const left = Math.max(rect.left, view.left);
    const right = Math.min(rect.right, view.right);
    const top = Math.max(rect.top, view.top);
    const bottom = Math.min(rect.bottom, view.bottom);
    const cx = right > left ? (left + right) / 2 : rect.left + rect.width / 2;
    const cy = bottom > top ? (top + bottom) / 2 : rect.top + rect.height / 2;
    const ptPerCss = this.ptPerCss(page, rect);
    const center = { x: (cx - rect.left) * ptPerCss, y: (cy - rect.top) * ptPerCss };
    const angle = this.placement?.pose.angle ?? 0;
    this.placement = { page, pose: centeredAt({ kind: this.state.settings.kind, x: 0, y: 0, angle }, center) };
    this.needsPlace = false;
    return true;
  }

  private ptPerCss(page: number, rect: DOMRect): number {
    const widthPt = this.host.pageCssSize(page).width / (this.host.cssPerPoint(page) || 1);
    return rect.width > 0 && widthPt > 0 ? widthPt / rect.width : 1;
  }

  /** Bildschirmpunkte der Zeiger → PDF-Punkte der Seite (berücksichtigt auch die Zoom-Geste) */
  private pagePoints(): Point[] {
    const placed = this.placement;
    const slot = placed ? this.host.pageElement(placed.page) : undefined;
    if (!placed || !slot) return [];
    const rect = slot.getBoundingClientRect();
    const k = this.ptPerCss(placed.page, rect);
    return [...this.pointers.values()].slice(0, 2).map((p) => ({ x: (p.x - rect.left) * k, y: (p.y - rect.top) * k }));
  }

  private handleDown(event: PointerEvent): void {
    // Der Stift zeichnet an der Kante entlang (PenInput); Finger und Maus bewegen das Hilfsmittel.
    // Mit dem Hand-Werkzeug zeichnet der Stift nicht – dann bewegt auch er es (statt die Ansicht)
    if (event.pointerType === 'pen' && this.host.element.dataset.tool !== 'hand') return;
    event.stopPropagation();
    event.preventDefault();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Handballen beim Schreiben: liegen lassen, nichts bewegen
    if (event.pointerType === 'touch' && this.pointers.size === 0 && this.host.element.classList.contains('pen-near')) return;
    this.addPointer(event);
  }

  private handleSecondFinger(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || this.pointers.size !== 1 || this.graphic.body.contains(event.target as Node)) return;
    if (![...this.pointers.keys()].every((id) => this.touchIds.has(id))) return;
    event.stopPropagation();
    event.preventDefault();
    this.addPointer(event);
  }

  private addPointer(event: PointerEvent): void {
    if (this.pointers.size >= 2) return;
    try {
      this.graphic.body.setPointerCapture(event.pointerId);
    } catch {
      // Zeiger schon wieder weg
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (event.pointerType === 'touch') this.touchIds.add(event.pointerId);
    this.graphic.element.classList.add('ruler-moving');
    this.rebase();
  }

  private handleMove(event: PointerEvent): void {
    if (!this.pointers.has(event.pointerId)) return;
    event.stopPropagation();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const placed = this.placement;
    const gesture = this.gesture;
    if (!placed || !gesture) return;
    placed.pose = movedPose(gesture.pose, gesture.points, this.pagePoints());
    this.refresh();
    if (this.pointers.size >= 2) this.showAngle();
    this.emit();
  }

  private handleUp(event: PointerEvent): void {
    if (!this.pointers.delete(event.pointerId)) return;
    event.stopPropagation();
    this.touchIds.delete(event.pointerId);
    if (this.pointers.size > 0) {
      this.rebase();
      return;
    }
    this.endGesture();
    this.emit();
  }

  /** Neuer Bezug, wenn ein Finger dazukommt oder geht (sonst spränge das Hilfsmittel) */
  private rebase(): void {
    const placed = this.placement;
    this.gesture = placed ? { pose: { ...placed.pose }, points: this.pagePoints() } : null;
  }

  private endGesture(): void {
    for (const id of this.pointers.keys()) {
      try {
        this.graphic.body.releasePointerCapture(id);
      } catch {
        // schon freigegeben
      }
    }
    this.pointers.clear();
    this.touchIds.clear();
    this.gesture = null;
    this.graphic.element.classList.remove('ruler-moving');
    clearTimeout(this.labelTimer);
    this.labelTimer = window.setTimeout(() => (this.angleLabel.hidden = true), ANGLE_LABEL_MS);
  }

  /** Gradanzeige über den Fingern */
  private showAngle(): void {
    const placed = this.placement;
    if (!placed) return;
    const points = [...this.pointers.values()];
    const x = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const y = Math.min(...points.map((p) => p.y));
    this.angleLabel.textContent = `${angleDegrees(placed.pose.angle)}°`;
    this.angleLabel.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - 56)}px) translateX(-50%)`;
    this.angleLabel.hidden = false;
    clearTimeout(this.labelTimer);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

/** Lage so, dass die Mitte des umgebenden Rechtecks bei `center` liegt */
function centeredAt(pose: RulerPose, center: Point): RulerPose {
  const b = rulerBounds(pose.kind);
  const mid = toPage({ ...pose, x: 0, y: 0 }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  return { ...pose, x: center.x - mid.x, y: center.y - mid.y };
}

/** Anderes Hilfsmittel an derselben Stelle (Mitte bleibt, Drehung bleibt) */
export function withKind(pose: RulerPose, kind: RulerKind): RulerPose {
  const b = rulerBounds(pose.kind);
  const center = toPage(pose, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  return centeredAt({ ...pose, kind }, center);
}
