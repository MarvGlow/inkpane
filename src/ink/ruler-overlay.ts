import { h } from '../app/dom';
import { MM } from '../pdf/page-source';
import { angleDegrees, compassRadius, guideEdgeAt, movedPose, poseCenter, toPage, type GuideEdge, type Point, type RulerKind, type RulerPose } from './ruler';
import { CENTER_SNAP_PX, compassPartAt, formatRadius, LEAD_RING, leadPoint, snapCenter, snapRadius, sweepDegrees, type CompassPose } from './compass';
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

/** Zirkel: Mittelpunkt, Radius und Lage der Mine, um die ein Strich als Bogen läuft */
export interface ArcGuide {
  center: Point;
  radius: number;
  /** Winkel der Mine beim Aufsetzen (Bogenmaß, im Uhrzeigersinn, 0 = rechts) */
  angle: number;
}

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
  /** Zirkel: Finger bzw. Maus verschiebt ihn (`move`) oder stellt an der Mine den Radius ein (`radius`) */
  private compassDrag: 'move' | 'radius' | null = null;
  /** Rastpunkte für die Zirkelspitze (Strichenden, Ecken) auf einer Seite */
  private snapTargets: ((page: number) => Point[]) | null = null;
  private snapCache: { page: number; points: Point[] } | null = null;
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

  /** Rastpunkte für die Zirkelspitze liefern (Strichenden und Ecken der Seite) */
  setSnapTargets(targets: ((page: number) => Point[]) | null): void {
    this.snapTargets = targets;
  }

  /**
   * Zirkel: Bogen, den ein Strich ab `p` (PDF-Punkte der Seite `page`) zeichnen soll – wenn der
   * Stift auf dem Zirkel aufsetzt oder höchstens `maxDistance` neben der Mine. Sonst `null`.
   */
  arcAt(page: number, p: Point, maxDistance: number): ArcGuide | null {
    const placed = this.current;
    if (!placed || placed.page !== page || placed.pose.kind !== 'compass') return null;
    const pose = compassPose(placed.pose);
    const lead = leadPoint(pose);
    if (compassPartAt(pose, p) === null && Math.hypot(p.x - lead.x, p.y - lead.y) > LEAD_RING + maxDistance) return null;
    return { center: { x: pose.x, y: pose.y }, radius: pose.radius, angle: pose.angle };
  }

  /** Zirkel folgt dem gezeichneten Bogen: Mine bei `angle`, Gradanzeige mit dem überstrichenen Winkel */
  followArc(angle: number, sweep: number): void {
    const placed = this.placement;
    if (!placed || placed.pose.kind !== 'compass') return;
    placed.pose = { ...placed.pose, angle };
    this.refresh();
    const slot = this.host.pageElement(placed.page);
    if (slot) {
      const rect = slot.getBoundingClientRect();
      const k = 1 / this.ptPerCss(placed.page, rect);
      const center = { x: rect.left + placed.pose.x * k, y: rect.top + placed.pose.y * k };
      this.showLabel(`${sweepDegrees(sweep)}°`, center.x, center.y - 16);
    }
    this.emit();
  }

  /** Bogen fertig: Gradanzeige ausblenden */
  endArc(): void {
    this.hideLabelSoon();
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
    const radius = settings.compassRadiusMm * MM;
    // Andere Art (auch wenn sie im ausgeblendeten Zustand gewählt wurde): an derselben Stelle
    if (placed && placed.pose.kind !== settings.kind) placed.pose = withKind(placed.pose, settings.kind, radius);
    // Zirkel: Radius aus der Einstellung (Menü oder Ziehen an der Mine, gilt für alle Tabs)
    if (placed && placed.pose.kind === 'compass' && placed.pose.radius !== radius) placed.pose = { ...placed.pose, radius };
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
    const { kind, compassRadiusMm } = this.state.settings;
    const previous = this.placement?.pose;
    const angle = previous && previous.kind !== 'compass' && kind !== 'compass' ? previous.angle : 0;
    const pose: RulerPose = { kind, x: 0, y: 0, angle };
    if (kind === 'compass') pose.radius = compassRadiusMm * MM;
    this.placement = { page, pose: centeredAt(pose, center) };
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
    const placed = this.placement;
    if (placed?.pose.kind === 'compass') {
      // Zirkel: nur ein Zeiger; an der Mine den Radius einstellen, sonst verschieben
      if (this.pointers.size > 0) return;
      const at = this.clientToPage(event.clientX, event.clientY);
      this.compassDrag = at && compassPartAt(compassPose(placed.pose), at) === 'lead' ? 'radius' : 'move';
      this.snapCache = null;
    }
    this.addPointer(event);
  }

  private handleSecondFinger(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || this.pointers.size !== 1 || this.graphic.body.contains(event.target as Node)) return;
    if (this.placement?.pose.kind === 'compass') return; // Zirkel dreht nicht mit zwei Fingern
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
    if (placed.pose.kind === 'compass') {
      this.moveCompass(placed, gesture, event);
      return;
    }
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
    const placed = this.placement;
    if (this.compassDrag === 'radius' && placed?.pose.kind === 'compass') {
      // Radius merken (gilt dann für alle Tabs und das Menü)
      this.state.update({ compassRadiusMm: compassRadius(placed.pose) / MM });
    }
    this.endGesture();
    this.emit();
  }

  /** Zirkel verschieben (Spitze rastet auf Strichenden und Ecken ein) bzw. Radius an der Mine einstellen */
  private moveCompass(placed: RulerPlacement, gesture: { pose: RulerPose; points: Point[] }, event: PointerEvent): void {
    const at = this.clientToPage(event.clientX, event.clientY);
    if (!at) return;
    const slot = this.host.pageElement(placed.page);
    const ptPerCss = slot ? this.ptPerCss(placed.page, slot.getBoundingClientRect()) : 1;
    if (this.compassDrag === 'radius') {
      const dx = at.x - placed.pose.x;
      const dy = at.y - placed.pose.y;
      if (Math.hypot(dx, dy) < 1e-3) return;
      const radius = snapRadius(Math.hypot(dx, dy));
      placed.pose = { ...placed.pose, angle: Math.atan2(dy, dx), radius };
      this.showLabel(`r = ${formatRadius(radius)}`, event.clientX, event.clientY - 40);
    } else {
      const from = gesture.points[0];
      if (!from) return;
      const moved = { x: gesture.pose.x + at.x - from.x, y: gesture.pose.y + at.y - from.y };
      const center = snapCenter(moved, this.snapPoints(placed.page), CENTER_SNAP_PX * ptPerCss);
      placed.pose = { ...placed.pose, x: center.x, y: center.y };
    }
    this.refresh();
    this.emit();
  }

  private snapPoints(page: number): Point[] {
    if (!this.snapTargets) return [];
    if (this.snapCache?.page !== page) this.snapCache = { page, points: this.snapTargets(page) };
    return this.snapCache.points;
  }

  /** Bildschirmpunkt → PDF-Punkte der Seite, auf der das Hilfsmittel liegt */
  private clientToPage(clientX: number, clientY: number): Point | null {
    const placed = this.placement;
    const slot = placed ? this.host.pageElement(placed.page) : undefined;
    if (!placed || !slot) return null;
    const rect = slot.getBoundingClientRect();
    const k = this.ptPerCss(placed.page, rect);
    return { x: (clientX - rect.left) * k, y: (clientY - rect.top) * k };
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
    this.compassDrag = null;
    this.graphic.element.classList.remove('ruler-moving');
    this.hideLabelSoon();
  }

  private hideLabelSoon(): void {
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
    this.showLabel(`${angleDegrees(placed.pose.angle)}°`, x, y - 40);
  }

  /** Anzeige (Grad bzw. Radius) mittig über dem Bildschirmpunkt (`x`, `y`) */
  private showLabel(text: string, x: number, y: number): void {
    this.angleLabel.textContent = text;
    this.angleLabel.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    this.angleLabel.hidden = false;
    clearTimeout(this.labelTimer);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

/** Lage so, dass die Mitte des Hilfsmittels (beim Zirkel: zwischen Spitze und Mine) bei `center` liegt */
function centeredAt(pose: RulerPose, center: Point): RulerPose {
  const mid = toPage({ ...pose, x: 0, y: 0 }, poseCenter(pose));
  return { ...pose, x: center.x - mid.x, y: center.y - mid.y };
}

/**
 * Anderes Hilfsmittel an derselben Stelle (Mitte bleibt). Lineal und Geodreieck behalten die
 * Drehung; der Zirkel steht aufrecht (Mine rechts) mit dem Radius `radius`.
 */
export function withKind(pose: RulerPose, kind: RulerKind, radius = compassRadius(pose)): RulerPose {
  const center = toPage(pose, poseCenter(pose));
  const keepAngle = pose.kind !== 'compass' && kind !== 'compass';
  const next: RulerPose = { kind, x: 0, y: 0, angle: keepAngle ? pose.angle : 0 };
  if (kind === 'compass') next.radius = radius;
  return centeredAt(next, center);
}

/** Lage des Zirkels mit Radius */
function compassPose(pose: RulerPose): CompassPose {
  return { x: pose.x, y: pose.y, angle: pose.angle, radius: compassRadius(pose) };
}
