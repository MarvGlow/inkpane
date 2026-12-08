import { h } from '../app/dom';
import type { InkDocument } from './ink-document';
import type { InkOverlay, PageHost } from './ink-overlay';
import { appendPoint, createStroke, hitsStroke, pointCount, splitStroke, type ShapeKind, type Stroke } from './stroke';
import { createShapeStroke, dragShapePoints, recognizeShape, setShapePoints, shapeLargeEnough } from './shapes';
import type { ToolState } from './tool-state';
import { eraserRadius, MIN_POINT_DISTANCE_PX, strokeStyle, type EraserMode } from './tools';
import { FORCED_TOUCH_ACTION, PEN_DEBUG, PenDebugView, StrokeProbe } from './stroke-probe';
import type { AppSettingsStore } from '../app/app-settings';
import { LassoSelection } from './lasso';
import { coveredByObject, createObject, isPageObject, placeObjectRect, type InkElement, type ObjectKind, type PageObject } from './objects';
import { imageAt } from './selection';
import { LONG_PRESS_MS, LONG_PRESS_SLOP } from '../app/long-press';
import { EDGE_SNAP_PX, projectToEdge, type GuideEdge } from './ruler';
import { ArcTracker, LEAD_SNAP_PX } from './compass';
import type { ArcGuide, ArcPointer } from './ruler-overlay';

/** Empfänger für den Laserpointer (Bedienansicht und Präsentationsfenster) */
export interface LaserSink {
  /** Neue Punkte (ältester zuerst) auf Seite `page` in PDF-Punkten */
  move(page: number, points: readonly { x: number; y: number }[]): void;
  hide(): void;
}

/**
 * Handballen-Sperre: Sie gilt, solange der Stift aktiv ist, und endet
 * - PEN_IDLE_MS nach dem letzten Stift-Ereignis (Schweben ohne Bewegung zählt nicht als aktiv),
 * - bzw. PEN_LEAVE_MS, nachdem der Stift den Erkennungsbereich verlassen hat.
 * Während eines Strichs bleibt sie bestehen.
 */
const PEN_IDLE_MS = 500;
const PEN_LEAVE_MS = 150;
/**
 * Verlässt der Stift den Erfassungsbereich kurz nach einem Kontakt (das Radierer-Ende hebt beim
 * Radieren leicht ab), gilt die Sperre noch `PEN_IDLE_MS` statt `PEN_LEAVE_MS`. Sonst setzt der
 * Stift wieder auf, während der Browser scrollen darf – und verschiebt die Seite (auf dem Surface
 * beim Radieren mit dem Radierer-Ende beobachtet).
 */
const RECENT_CONTACT_MS = 1000;
/**
 * Bricht der Browser einen Strich bzw. das Radieren ab (`pointercancel`, z. B. weil er die Geste
 * als Scrollen deutet), bleibt die Ansicht so lange fest – bzw. bis der Stift wieder schwebt.
 */
const SCROLL_HOLD_AFTER_CANCEL_MS = 3000;

/**
 * Formerkennung: Bleibt der Stift während eines Strichs so lange (ms) innerhalb von
 * HOLD_TOLERANCE_PX (CSS-Pixel), wird der Strich zur erkannten Form.
 */
const SHAPE_HOLD_MS = 500;
const HOLD_TOLERANCE_PX = 3;
/** Kleinere aufgezogene Formen (CSS-Pixel) gelten als Antippen und werden verworfen */
const MIN_SHAPE_PX = 4;

/** Pointer-Tasten (`PointerEvent.buttons`) */
const BUTTON_BARREL = 2;
const BUTTON_ERASER = 32;

/** Lineal, Geodreieck bzw. Zirkel, an dem Stift und Textmarker entlangzeichnen */
export interface GuideProvider {
  /** Lineal bzw. Geodreieck: Kante, an der ein Strich ab `p` entlanglaufen soll (oder `null`) */
  guideAt(page: number, p: { x: number; y: number }, maxDistance: number): GuideEdge | null;
  /** Zirkel: Bogen, den ein Strich ab `p` zeichnen soll (oder `null`) */
  arcAt(page: number, p: { x: number; y: number }, maxDistance: number, ptPerCss: number): ArcGuide | null;
  /** Zirkel folgt dem Bogen (Mine bei `angle`, überstrichener Winkel `sweep`) */
  followArc(angle: number, sweep: number): void;
  endArc(): void;
}

/** Die Seitenansicht, auf der gezeichnet wird. */
export interface DrawingSurface extends PageHost {
  readonly element: HTMLElement;
  setPenNear(near: boolean): void;
  focus(): void;
}

interface PageGesture {
  pointerId: number;
  page: number;
  slot: HTMLElement;
  /**
   * Lage der Seite auf dem Bildschirm und PDF-Punkte pro CSS-Pixel. Wird bei jeder Bewegung
   * neu bestimmt, damit ein gleichzeitiger Zoom (Geste, Strg+Rad, Knopf) den Strich nicht
   * versetzt.
   */
  left: number;
  top: number;
  ptPerCss: number;
}

interface DrawGesture extends PageGesture {
  kind: 'draw';
  stroke: Stroke;
  /** Punktzahl beim letzten Zeichnen */
  drawn: number;
  /** Formerkennung: Stelle, an der der Stift gerade verweilt, und der Zeitgeber dazu */
  hold: { x: number; y: number } | null;
  holdTimer: number;
  /** Der Strich wurde zur Form; weitere Bewegungen ändern ihn nicht mehr */
  shaped: boolean;
  /** Am Lineal bzw. Geodreieck: Kante und Abstand der Strichmitte von ihr (PDF-Punkte) */
  guide: { edge: GuideEdge; offset: number } | null;
  /** Am Zirkel: der Bogen, der der Drehung des Stifts um den Mittelpunkt folgt */
  arc: ArcTracker | null;
}

/** Werkzeug „Form“: Form von `from` bis zur aktuellen Stelle aufziehen */
interface ShapeGesture extends PageGesture {
  kind: 'shape';
  shapeKind: ShapeKind;
  from: { x: number; y: number };
  stroke: Stroke;
}

/** Werkzeug „Objekt“: antippen (Standardgröße) oder Rechteck aufziehen */
interface ObjectGesture extends PageGesture {
  kind: 'object';
  objectKind: ObjectKind;
  from: { x: number; y: number };
  /** Aufgezogen (nicht nur angetippt): aktuelle Gegenecke */
  to: { x: number; y: number } | null;
}

interface EraseGesture extends PageGesture {
  kind: 'erase';
  mode: EraserMode;
  /** Striche, die vor der Geste da waren und entfernt wurden */
  removed: Map<number, Stroke>;
  /** Teilstücke, die in der Geste entstanden sind (und noch existieren) */
  added: Map<number, Stroke>;
  /** letzter Radierpunkt (PDF-Punkte) */
  last: { x: number; y: number } | null;
}

/** Werkzeug „Auswahl“: Schlinge ziehen, Auswahl verschieben oder skalieren (siehe LassoSelection) */
interface SelectGesture extends PageGesture {
  kind: 'select';
}

interface PanGesture {
  kind: 'pan';
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
}

type Gesture = DrawGesture | ShapeGesture | ObjectGesture | EraseGesture | SelectGesture | PanGesture;

/** Langes Drücken auf ein Bild (Stift, Finger): öffnet beim Loslassen das Bildmenü */
interface ImagePress {
  pointerId: number;
  x: number;
  y: number;
  timer: number;
  /** Zeit abgelaufen: Die Geste ist abgebrochen, beim Loslassen kommt das Menü */
  held: boolean;
  page: number;
  image: PageObject;
  slot: HTMLElement;
}

/** Empfänger für das Bildmenü (Rechtsklick bzw. langes Drücken auf ein Bild) */
export type ImageMenuHandler = (page: number, image: PageObject, at: { clientX: number; clientY: number }) => void;

/**
 * Stift- und Mauseingabe auf der Seitenansicht. Finger (`pointerType === 'touch'`) werden
 * nicht angefasst: Sie scrollen nativ bzw. zoomen über die Gesten der Seitenansicht.
 *
 * Für geringe Latenz wird jeder Punkt direkt im Event-Handler gezeichnet (nur die neue
 * Teilstrecke); `getCoalescedEvents()` liefert die volle Abtastrate des Stifts.
 */
export class PenInput {
  private gesture: Gesture | null = null;
  private leaveTimer = 0;
  /**
   * Scrollstand, der während eines Strichs, Radierens oder einer Auswahl mit Stift bzw. Maus gilt
   * (auf dem Surface verschob sich beim längeren Radieren die Ansicht). `null`: frei.
   */
  private scrollHold: { left: number; top: number } | null = null;
  private scrollHoldTimer = 0;
  /** Beginn der laufenden Geste (nur für `?pendebug=1`) */
  private gestureStart = 0;
  /** Ende des letzten Stiftkontakts (`performance.now()`) */
  private penContactEnd = 0;
  private readonly abort = new AbortController();
  /** Kreis, der Lage und Wirkradius des Radierers zeigt */
  private readonly eraserCursor: HTMLDivElement;
  /** Stift-Diagnose (nur mit `?pendebug=1`) */
  private readonly probe = PEN_DEBUG ? { probe: new StrokeProbe(), view: new PenDebugView() } : null;
  /** Stift aktiv (Handballen-Sperre); Finger zeichnen dann auch mit „Mit Finger zeichnen“ nicht */
  private penNear = false;
  /** Laserpointer ist gerade zu sehen */
  private laserShown = false;
  /** Finger, der gerade den Laserpointer führt */
  private touchLaser: number | null = null;
  /** Die laufende Geste stammt von einem Finger */
  private touchGesture = false;
  /** Lasso-Auswahl dieser Seitenansicht */
  readonly selection: LassoSelection;
  /** Zuletzt gewähltes Schreibwerkzeug (nach dem Einfügen eines Objekts wieder aktiv) */
  private lastDrawTool: 'pen' | 'highlighter' = 'pen';
  /** Lineal bzw. Geodreieck dieser Seitenansicht */
  private guides: GuideProvider | null = null;
  /** Laufendes langes Drücken auf ein Bild */
  private imagePress: ImagePress | null = null;
  /** Bildmenü (setzt die Bedienansicht) */
  private imageMenu: ImageMenuHandler | null = null;

  constructor(
    private readonly surface: DrawingSurface,
    private readonly overlay: InkOverlay,
    private readonly ink: InkDocument,
    private readonly tools: ToolState,
    private readonly app: AppSettingsStore,
    private readonly laser: LaserSink,
  ) {
    const el = surface.element;
    this.selection = new LassoSelection(surface, ink, tools);
    this.eraserCursor = h('div', { class: 'eraser-cursor', hidden: true, 'aria-hidden': 'true' });
    el.append(this.eraserCursor);
    // Testschalter (Inline-Stil schlägt die Klasse der Handballen-Sperre)
    if (FORCED_TOUCH_ACTION) el.style.touchAction = FORCED_TOUCH_ACTION;

    const options = { signal: this.abort.signal };
    el.addEventListener('pointerdown', (e) => this.handleDown(e), options);
    el.addEventListener('pointermove', (e) => this.handleMove(e), options);
    el.addEventListener('pointerup', (e) => this.handleUp(e), options);
    el.addEventListener('pointercancel', (e) => this.handleUp(e), options);
    el.addEventListener('lostpointercapture', (e) => this.handleUp(e), options);
    el.addEventListener('pointerleave', (e) => this.handleLeave(e), options);
    el.addEventListener('scroll', () => this.keepScroll(), options);
    if (this.probe) el.addEventListener('pointerrawupdate', () => this.probe?.probe.rawUpdate(), options);
    // Seitentaste löst unter Windows einen Rechtsklick aus – kein Kontextmenü auf der Seite
    el.addEventListener('contextmenu', (e) => e.preventDefault(), options);
    this.applyTool();
    const unsubscribe = tools.onChange(() => this.applyTool());
    const unsubscribeApp = app.onChange(() => this.applyTool());
    this.abort.signal.addEventListener('abort', () => {
      unsubscribe();
      unsubscribeApp();
    });
  }

  /** Langes Drücken mit Stift oder Finger auf ein Bild öffnet dieses Menü (Etappe 17) */
  setImageMenu(handler: ImageMenuHandler | null): void {
    this.imageMenu = handler;
  }

  /**
   * Bogen am Zirkel, mit Finger bzw. Maus begonnen (der Zirkel hat das Aufsetzen abgefangen):
   * Farbe und Stärke von Stift bzw. Textmarker (bei anderen Werkzeugen das zuletzt gewählte),
   * sonst wie ein Stiftstrich am Zirkel. Die weiteren Ereignisse des Zeigers kommen über die
   * Seitenansicht. `false`, wenn gerade eine andere Geste läuft.
   */
  startArc(page: number, guide: ArcGuide, start: ArcPointer): boolean {
    if (this.gesture) return false;
    const slot = this.surface.pageElement(page);
    if (!slot) return false;
    const settings = this.tools.settings;
    const strokeTool = settings.tool === 'pen' || settings.tool === 'highlighter' ? settings.tool : this.lastDrawTool;
    const style = strokeStyle(settings, strokeTool);
    const base: PageGesture = { pointerId: start.pointerId, page, slot, left: 0, top: 0, ptPerCss: 1 };
    this.locate(base);
    this.surface.focus();
    if (start.pointerType !== 'touch') this.holdScroll();
    this.gestureStart = performance.now();
    const at = { x: (start.clientX - base.left) * base.ptPerCss, y: (start.clientY - base.top) * base.ptPerCss };
    const arc = new ArcTracker(guide.center, guide.radius, guide.angle, at);
    const stroke = createStroke(strokeTool, style.color, style.width, style.spread);
    const g: DrawGesture = { ...base, kind: 'draw', stroke, drawn: 0, hold: null, holdTimer: 0, shaped: false, guide: null, arc };
    this.gesture = g;
    this.touchGesture = start.pointerType === 'touch';
    this.addStrokePoints(g, [start as unknown as PointerEvent]);
    return true;
  }

  /** Lineal bzw. Geodreieck, an dessen Kanten Stift und Textmarker entlangzeichnen */
  setGuides(guides: GuideProvider | null): void {
    this.guides = guides;
  }

  destroy(): void {
    this.endImagePress();
    clearTimeout(this.leaveTimer);
    clearTimeout(this.scrollHoldTimer);
    this.abort.abort();
    this.selection.destroy();
    this.eraserCursor.remove();
  }

  private applyTool(): void {
    const tool = this.tools.settings.tool;
    if (tool === 'pen' || tool === 'highlighter') this.lastDrawTool = tool;
    this.surface.element.dataset.tool = tool;
    if (tool !== 'eraser') this.eraserCursor.hidden = true;
    if (tool !== 'laser') this.hideLaser();
    if (tool !== 'lasso') this.selection.clear();
    // „Mit Finger zeichnen“: Ein Finger scrollt dann nicht mehr (zwei Finger zoomen und verschieben)
    this.surface.element.classList.toggle('finger-draw', this.fingerDraws());
  }

  /** Zeichnet ein Finger (Einstellung „Mit Finger zeichnen“, nicht beim Hand-Werkzeug)? */
  private fingerDraws(): boolean {
    return this.app.settings.fingerDraw && this.tools.settings.tool !== 'hand';
  }

  /** Was dieser Zeiger tut: Radierer-Ende und Seitentaste haben Vorrang vor dem Werkzeug. */
  private actionFor(event: PointerEvent): 'erase' | 'laser' | 'tool' {
    if (isEraserEnd(event)) return 'erase';
    if (isBarrelButton(event)) {
      const barrel = this.app.settings.barrel;
      if (barrel === 'eraser') return 'erase';
      if (barrel === 'laser') return 'laser';
    }
    const tool = this.tools.settings.tool;
    return tool === 'eraser' ? 'erase' : tool === 'laser' ? 'laser' : 'tool';
  }

  /** Laserpointer an die Stelle des Zeigers (ausblenden, wenn er nicht über einer Seite ist). */
  private moveLaser(event: PointerEvent): void {
    const slot = (event.target as Element | null)?.closest<HTMLElement>('.page');
    const page = slot ? Number(slot.dataset.page) - 1 : -1;
    if (!slot || page < 0) {
      this.hideLaser();
      return;
    }
    const g: PageGesture = { pointerId: event.pointerId, page, slot, left: 0, top: 0, ptPerCss: 1 };
    this.locate(g);
    // Alle Zwischenpunkte des Stifts nutzen: Die Spur wird dadurch rund statt eckig
    const coalesced = event.type === 'pointermove' && typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    const events = coalesced.length > 0 ? coalesced : [event];
    this.laser.move(
      page,
      events.map((e) => ({ x: (e.clientX - g.left) * g.ptPerCss, y: (e.clientY - g.top) * g.ptPerCss })),
    );
    this.laserShown = true;
  }

  private hideLaser(): void {
    if (!this.laserShown) return;
    this.laserShown = false;
    this.laser.hide();
  }

  /** Stift ist aktiv (schwebt in Bewegung oder berührt). */
  private markPenNear(): void {
    this.penNear = true;
    this.surface.setPenNear(true);
    this.releasePenNearAfter(PEN_IDLE_MS);
  }

  /** Hebt die Handballen-Sperre nach `ms` auf, sofern dann kein Strich läuft. */
  private releasePenNearAfter(ms: number): void {
    clearTimeout(this.leaveTimer);
    this.leaveTimer = window.setTimeout(() => {
      if (this.gesture && this.gesture.kind !== 'pan') this.releasePenNearAfter(PEN_IDLE_MS);
      else {
        this.penNear = false;
        this.surface.setPenNear(false);
      }
    }, ms);
  }

  private handleLeave(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    this.hideLaser();
    if (this.gesture) return;
    this.eraserCursor.hidden = true;
    if (event.pointerType === 'pen') {
      const recent = performance.now() - this.penContactEnd < RECENT_CONTACT_MS;
      this.releasePenNearAfter(recent ? PEN_IDLE_MS : PEN_LEAVE_MS);
    }
  }

  /** Zeigt den Radierkreis, wenn dieser Zeiger gerade radiert bzw. radieren würde. */
  private updateEraserCursor(event: PointerEvent): void {
    const erasing =
      event.pointerType !== 'touch' && (this.gesture?.kind === 'erase' || (!this.gesture && this.actionFor(event) === 'erase'));
    const onPage = !!(event.target as Element | null)?.closest('.page') || this.gesture?.kind === 'erase';
    this.eraserCursor.hidden = !(erasing && onPage);
    if (!this.eraserCursor.hidden) {
      // Der Kreis zeigt die gewählte Größe
      const radius = eraserRadius(this.tools.settings.eraserSize);
      const diameter = `${2 * radius}px`;
      if (this.eraserCursor.style.width !== diameter) this.eraserCursor.style.width = this.eraserCursor.style.height = diameter;
      this.eraserCursor.style.transform = `translate(${event.clientX - radius}px, ${event.clientY - radius}px)`;
    }
  }

  private handleDown(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      this.handleTouchDown(event);
      return;
    }
    // Diagnose: Zustand der Scroll-Sperre, bevor dieses Aufsetzen sie setzt
    const touchActionBefore = this.probe ? getComputedStyle(this.surface.element).touchAction : '';
    if (event.pointerType === 'pen') this.markPenNear();
    // „Mit Finger zeichnen“: Ein Fingerstrich, der beim Aufsetzen des Stifts läuft, war der Handballen
    if (this.gesture && this.touchGesture && event.pointerType === 'pen') this.cancel();
    if (this.gesture) {
      // Ein zweiter Zeiger stört den laufenden Strich nicht. Ist der alte Zeiger aber verloren
      // gegangen (kein pointerup), wird sein Strich abgeschlossen statt hängen zu bleiben.
      const stale = event.pointerId === this.gesture.pointerId || !this.surface.element.hasPointerCapture(this.gesture.pointerId);
      if (!stale) return;
      this.finish();
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const action = this.actionFor(event);
    if (action === 'laser') {
      // Laserpointer: kein Strich, kein Verschieben
      event.preventDefault();
      this.moveLaser(event);
      return;
    }
    const erasing = action === 'erase';
    if (!erasing && this.tools.settings.tool === 'hand') {
      this.startPan(event);
      return;
    }
    this.startPageGesture(event, erasing, touchActionBefore);
  }

  /**
   * Finger: nur mit „Mit Finger zeichnen“. Ein zweiter Finger bricht den Strich ab (dann zoomt
   * bzw. verschiebt die Zwei-Finger-Geste der Seitenansicht); bei aktivem Stift zählt ein Finger
   * als Handballen.
   */
  private handleTouchDown(event: PointerEvent): void {
    // Ein Finger darf wieder scrollen
    this.releaseScroll();
    if (!this.fingerDraws() || this.penNear) return;
    if (this.touchLaser !== null && this.touchLaser !== event.pointerId) {
      this.touchLaser = null;
      this.hideLaser();
      return;
    }
    if (this.gesture) {
      if (this.touchGesture && this.gesture.pointerId !== event.pointerId) this.cancel();
      return;
    }
    const action = this.actionFor(event);
    if (action === 'laser') {
      this.moveLaser(event);
      this.touchLaser = event.pointerId;
      return;
    }
    this.startPageGesture(event, action === 'erase');
    this.touchGesture = this.gesture !== null;
  }

  /** Strich oder Radieren auf der Seite unter dem Zeiger beginnen. */
  private startPageGesture(event: PointerEvent, erasing: boolean, touchActionBefore: string | null = null): void {
    const settings = this.tools.settings;

    const slot = (event.target as Element | null)?.closest<HTMLElement>('.page');
    const page = slot ? Number(slot.dataset.page) - 1 : -1;
    if (!slot || page < 0) {
      // Neben die Seite getippt: Auswahl aufheben
      if (!erasing && settings.tool === 'lasso') this.selection.clear();
      return;
    }

    event.preventDefault();
    this.surface.focus();
    this.capture(event.pointerId);
    // Stift und Maus: Die Ansicht bleibt stehen, bis die Geste zu Ende ist
    if (event.pointerType !== 'touch') this.holdScroll();
    this.gestureStart = performance.now();

    const base: PageGesture = { pointerId: event.pointerId, page, slot, left: 0, top: 0, ptPerCss: 1 };
    this.locate(base);
    if (!erasing && event.pointerType !== 'mouse') this.startImagePress(event, base);

    if (!erasing && settings.tool === 'lasso') {
      this.gesture = { ...base, kind: 'select' };
      const at = { x: (event.clientX - base.left) * base.ptPerCss, y: (event.clientY - base.top) * base.ptPerCss };
      this.selection.begin(page, slot, at, event.target as Element | null, base.ptPerCss);
      return;
    }
    if (erasing) {
      this.gesture = { ...base, kind: 'erase', mode: settings.eraserMode, removed: new Map(), added: new Map(), last: null };
    } else if (settings.tool === 'object') {
      const from = { x: (event.clientX - base.left) * base.ptPerCss, y: (event.clientY - base.top) * base.ptPerCss };
      this.gesture = { ...base, kind: 'object', objectKind: settings.objectKind, from, to: null };
      return;
    } else if (settings.tool === 'shape') {
      const style = strokeStyle(settings, 'pen');
      const from = { x: (event.clientX - base.left) * base.ptPerCss, y: (event.clientY - base.top) * base.ptPerCss };
      const stroke = createShapeStroke(settings.shapeKind, [from, from], { color: style.color, width: style.width, fill: settings.shapeFill });
      this.gesture = { ...base, kind: 'shape', shapeKind: settings.shapeKind, from, stroke };
      this.updateEraserCursor(event);
      return;
    } else {
      const strokeTool = settings.tool === 'highlighter' ? 'highlighter' : 'pen';
      const style = strokeStyle(settings, strokeTool);
      // Am Lineal: Strich genau an der Kante (seine Mitte um die halbe Breite nach außen)
      const at = { x: (event.clientX - base.left) * base.ptPerCss, y: (event.clientY - base.top) * base.ptPerCss };
      const edge = this.guides?.guideAt(page, at, EDGE_SNAP_PX * base.ptPerCss) ?? null;
      const guide = edge ? { edge, offset: style.width / 2 } : null;
      // Am Zirkel: Bogen ab der Mine (die Strichmitte liegt genau auf dem Kreis)
      const arcGuide = this.guides?.arcAt(page, at, LEAD_SNAP_PX * base.ptPerCss, base.ptPerCss) ?? null;
      const arc = arcGuide ? new ArcTracker(arcGuide.center, arcGuide.radius, arcGuide.angle, at) : null;
      this.gesture = { ...base, kind: 'draw', stroke: createStroke(strokeTool, style.color, style.width, style.spread), drawn: 0, hold: null, holdTimer: 0, shaped: false, guide, arc };
      if (touchActionBefore !== null) this.probe?.probe.down(event, touchActionBefore);
    }
    this.updateEraserCursor(event);
    this.addPoints([event]);
  }

  private handleMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (event.pointerType === 'touch' && this.touchLaser === event.pointerId) {
      this.moveLaser(event);
      return;
    }
    if (!gesture) {
      if (event.pointerType === 'pen') this.markPenNear();
      // Stift schwebt wieder bzw. Maus ohne Taste: eine Sperre nach einem Abbruch endet
      if (event.pointerType !== 'touch' && event.buttons === 0 && this.scrollHold) this.releaseScroll();
      this.updateEraserCursor(event);
      // Laserpointer folgt dem schwebenden Stift bzw. der Maus
      if (event.pointerType !== 'touch' && this.actionFor(event) === 'laser') this.moveLaser(event);
      else this.hideLaser();
      return;
    }
    if (event.pointerId !== gesture.pointerId) return;
    const press = this.imagePress;
    if (press && press.pointerId === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP) {
      this.endImagePress();
    }
    if (gesture.kind === 'pan') {
      this.surface.element.scrollTo({
        left: gesture.scrollLeft - (event.clientX - gesture.startX),
        top: gesture.scrollTop - (event.clientY - gesture.startY),
      });
      return;
    }
    this.updateEraserCursor(event);
    this.locate(gesture);
    const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    const events = coalesced.length > 0 ? coalesced : [event];
    if (gesture.kind === 'draw') this.probe?.probe.move(events);
    this.addPoints(events);
  }

  private handleUp(event: PointerEvent): void {
    if (event.pointerType === 'pen') {
      // Sperre ab dem Abheben noch die volle Zeit halten (kurzes Absetzen beim Radieren)
      this.penContactEnd = performance.now();
      this.markPenNear();
    }
    if (event.pointerType === 'touch' && this.touchLaser === event.pointerId) {
      this.touchLaser = null;
      this.hideLaser();
      return;
    }
    const press = this.imagePress;
    if (press && press.pointerId === event.pointerId) {
      this.endImagePress();
      if (press.held) {
        // Langes Drücken auf ein Bild: Die Geste ist schon abgebrochen, jetzt das Menü
        if (event.type === 'pointerup') this.imageMenu?.(press.page, press.image, { clientX: event.clientX, clientY: event.clientY });
        return;
      }
    }
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (event.type === 'pointerup') {
      if (gesture.kind !== 'pan') this.locate(gesture);
      this.addPoints([event]);
    }
    const hold = this.scrollHold;
    this.finish();
    if (event.type !== 'pointerup' && hold && event.pointerType !== 'touch') {
      // Vom Browser abgebrochen: Er will die Ansicht verschieben – das unterbinden
      if (PEN_DEBUG) console.info(`[pen] ${event.type} nach ${Math.round(performance.now() - this.gestureStart)} ms (${gesture.kind})`);
      this.holdScroll(hold, SCROLL_HOLD_AFTER_CANCEL_MS);
    }
    this.updateEraserCursor(event);
  }

  /**
   * Stift bzw. Finger setzt auf ein Bild auf: Bleibt er `LONG_PRESS_MS` ruhig, wird die Geste
   * (Strich, Schlinge …) verworfen und beim Loslassen das Bildmenü geöffnet.
   */
  private startImagePress(event: PointerEvent, g: PageGesture): void {
    this.endImagePress();
    if (!this.imageMenu) return;
    const image = imageAt(this.ink.elements(g.page), (event.clientX - g.left) * g.ptPerCss, (event.clientY - g.top) * g.ptPerCss);
    if (!image) return;
    const press: ImagePress = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: 0, held: false, page: g.page, image, slot: g.slot };
    press.timer = window.setTimeout(() => {
      if (this.imagePress !== press) return;
      if (this.gesture && this.gesture.pointerId === press.pointerId) this.cancel();
      press.held = true;
      press.slot.classList.add('image-held');
    }, LONG_PRESS_MS);
    this.imagePress = press;
  }

  private endImagePress(): void {
    const press = this.imagePress;
    if (!press) return;
    clearTimeout(press.timer);
    press.slot.classList.remove('image-held');
    this.imagePress = null;
  }

  /** Ansicht festhalten (aktueller bzw. gegebener Stand); `ms`: nur so lange. */
  private holdScroll(at?: { left: number; top: number }, ms = 0): void {
    const el = this.surface.element;
    this.scrollHold = at ?? { left: el.scrollLeft, top: el.scrollTop };
    clearTimeout(this.scrollHoldTimer);
    if (ms > 0) this.scrollHoldTimer = window.setTimeout(() => this.releaseScroll(), ms);
  }

  private releaseScroll(): void {
    this.scrollHold = null;
    clearTimeout(this.scrollHoldTimer);
  }

  /** Scrollt die Ansicht während einer Geste, wird sie zurückgesetzt. */
  private keepScroll(): void {
    const hold = this.scrollHold;
    if (!hold) return;
    const el = this.surface.element;
    if (Math.abs(el.scrollLeft - hold.left) < 1 && Math.abs(el.scrollTop - hold.top) < 1) return;
    if (PEN_DEBUG) console.info(`[pen] Scrollen während der Geste zurückgesetzt (${Math.round(performance.now() - this.gestureStart)} ms)`);
    el.scrollTo({ left: hold.left, top: hold.top, behavior: 'instant' });
  }

  /** Aktuelle Lage und Skalierung der Seite (berücksichtigt auch die CSS-Skalierung beim Zoomen). */
  private locate(g: PageGesture): void {
    const rect = g.slot.getBoundingClientRect();
    const pageWidthPt = this.surface.pageCssSize(g.page).width / this.surface.cssPerPoint(g.page);
    g.left = rect.left;
    g.top = rect.top;
    g.ptPerCss = rect.width > 0 && pageWidthPt > 0 ? pageWidthPt / rect.width : g.ptPerCss;
  }

  private capture(pointerId: number): void {
    try {
      this.surface.element.setPointerCapture(pointerId);
    } catch {
      // Zeiger schon wieder weg; dann ohne Capture weiter
    }
  }

  /** Hand-Werkzeug: Stift bzw. Maus verschieben den Ausschnitt (Finger scrollen ohnehin nativ). */
  private startPan(event: PointerEvent): void {
    event.preventDefault();
    this.surface.focus();
    this.capture(event.pointerId);
    const el = this.surface.element;
    this.gesture = {
      kind: 'pan',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
    el.classList.add('panning');
  }

  /** Schließt die laufende Geste ab: Strich übernehmen bzw. Radieren als einen Schritt merken. */
  /** Bricht die laufende Geste ab: Ein entstehender Strich verschwindet, Radiertes bleibt radiert. */
  private cancel(): void {
    this.releaseScroll();
    const gesture = this.gesture;
    if (gesture?.kind === 'draw' || gesture?.kind === 'shape') {
      if (gesture.kind === 'draw') {
        clearTimeout(gesture.holdTimer);
        if (gesture.arc) this.guides?.endArc();
      }
      this.gesture = null;
      this.touchGesture = false;
      this.overlay.cancelLive(gesture.page);
      return;
    }
    if (gesture?.kind === 'select') {
      this.gesture = null;
      this.touchGesture = false;
      this.selection.cancel();
      return;
    }
    if (gesture?.kind === 'object') {
      this.gesture = null;
      this.touchGesture = false;
      this.overlay.previewObject(gesture.page, null);
      return;
    }
    this.finish();
  }

  private finish(): void {
    const gesture = this.gesture;
    if (!gesture) return;
    this.gesture = null;
    this.releaseScroll();
    this.touchGesture = false;
    switch (gesture.kind) {
      case 'pan':
        this.surface.element.classList.remove('panning');
        break;
      case 'shape':
        if (shapeLargeEnough(pairs(gesture.stroke.points), MIN_SHAPE_PX * gesture.ptPerCss)) {
          this.overlay.endLive(gesture.page);
          this.ink.addStroke(gesture.page, gesture.stroke, true);
        } else {
          this.overlay.cancelLive(gesture.page);
        }
        break;
      case 'draw':
        clearTimeout(gesture.holdTimer);
        // Der Strich ist schon gezeichnet; nur noch ins Dokument übernehmen
        if (gesture.arc) {
          this.guides?.endArc();
          // Nur auf den Zirkel getippt (kein Bogen): nichts zeichnen
          if (pointCount(gesture.stroke) < 2) {
            this.overlay.cancelLive(gesture.page);
            break;
          }
        }
        this.overlay.endLive(gesture.page);
        if (gesture.stroke.points.length > 0) this.ink.addStroke(gesture.page, gesture.stroke, true);
        if (this.probe) {
          const summary = this.probe.probe.up();
          if (summary) this.probe.view.show(summary);
        }
        break;
      case 'select':
        this.selection.end();
        break;
      case 'object':
        this.placeObject(gesture);
        break;
      case 'erase':
        this.ink.commitChange(gesture.page, [...gesture.removed.values()], [...gesture.added.values()]);
        break;
    }
  }

  private addPoints(events: PointerEvent[]): void {
    const g = this.gesture;
    if (g?.kind === 'draw') this.addStrokePoints(g, events);
    else if (g?.kind === 'shape') this.dragShape(g, events);
    else if (g?.kind === 'object') this.dragObject(g, events);
    else if (g?.kind === 'erase') this.erase(g, events);
    else if (g?.kind === 'select') {
      const e = events[events.length - 1];
      if (e) this.selection.move({ x: (e.clientX - g.left) * g.ptPerCss, y: (e.clientY - g.top) * g.ptPerCss });
    }
  }

  /** Form aufziehen; Umschalt bzw. Seitentaste rasten ein (Kreis, Quadrat, 15°). */
  private dragShape(g: ShapeGesture, events: PointerEvent[]): void {
    const e = events[events.length - 1];
    if (!e) return;
    const to = { x: (e.clientX - g.left) * g.ptPerCss, y: (e.clientY - g.top) * g.ptPerCss };
    const constrain = e.shiftKey || isBarrelButton(e);
    setShapePoints(g.stroke, dragShapePoints(g.shapeKind, g.from, to, constrain, g.stroke.width));
    this.overlay.drawLive(g.page, g.stroke);
  }

  /** Objekt aufziehen: Vorschau auf der Live-Ebene, sobald sich der Zeiger merklich bewegt hat. */
  private dragObject(g: ObjectGesture, events: PointerEvent[]): void {
    const e = events[events.length - 1];
    if (!e) return;
    const to = { x: (e.clientX - g.left) * g.ptPerCss, y: (e.clientY - g.top) * g.ptPerCss };
    if (!g.to && Math.hypot(to.x - g.from.x, to.y - g.from.y) <= MIN_SHAPE_PX * g.ptPerCss) return;
    g.to = to;
    this.overlay.previewObject(g.page, createObject(g.objectKind, placeObjectRect(g.objectKind, g.from, to, this.pageSize(g.page))));
  }

  /**
   * Objekt einfügen (ein Schritt): aufgezogen oder – beim Antippen – in Standardgröße um die
   * Stelle. Danach ist wieder Stift bzw. Textmarker gewählt, damit man gleich darauf schreibt.
   */
  private placeObject(g: ObjectGesture): void {
    this.overlay.previewObject(g.page, null);
    const rect = placeObjectRect(g.objectKind, g.from, g.to, this.pageSize(g.page));
    this.ink.addStroke(g.page, createObject(g.objectKind, rect));
    this.tools.update({ tool: this.lastDrawTool });
  }

  private pageSize(page: number): { width: number; height: number } {
    const css = this.surface.pageCssSize(page);
    const k = this.surface.cssPerPoint(page) || 1;
    return { width: css.width / k, height: css.height / k };
  }

  /** Formerkennung: merkt sich, wo der Stift verweilt; nach SHAPE_HOLD_MS wird erkannt. */
  private trackHold(g: DrawGesture, x: number, y: number): void {
    if (g.hold && Math.hypot(x - g.hold.x, y - g.hold.y) <= HOLD_TOLERANCE_PX * g.ptPerCss) return;
    g.hold = { x, y };
    clearTimeout(g.holdTimer);
    g.holdTimer = window.setTimeout(() => this.recognizeHeld(g), SHAPE_HOLD_MS);
  }

  private recognizeHeld(g: DrawGesture): void {
    if (this.gesture !== g || g.shaped) return;
    const result = recognizeShape(g.stroke.points);
    if (!result) return;
    setShapePoints(g.stroke, result.points);
    g.stroke.spread = 0;
    g.stroke.shape = { kind: result.kind, fill: false };
    g.shaped = true;
    this.overlay.drawLive(g.page, g.stroke);
  }

  private addStrokePoints(g: DrawGesture, events: PointerEvent[]): void {
    if (g.shaped) return;
    const minDistance = MIN_POINT_DISTANCE_PX * g.ptPerCss;
    for (const e of events) {
      const pressure = e.pointerType === 'pen' ? e.pressure : 0.5;
      let x = (e.clientX - g.left) * g.ptPerCss;
      let y = (e.clientY - g.top) * g.ptPerCss;
      if (g.arc) {
        const arc = g.arc;
        // Erster Punkt: an der Mine; danach die überstrichenen Punkte des Bogens
        if (g.stroke.points.length === 0) {
          const start = arc.pointAt(arc.angle);
          appendPoint(g.stroke, start.x, start.y, pressure, 0);
        }
        for (const q of arc.follow({ x, y })) appendPoint(g.stroke, q.x, q.y, pressure, minDistance);
        continue;
      }
      if (g.guide) ({ x, y } = projectToEdge(g.guide.edge, { x, y }, g.guide.offset));
      appendPoint(g.stroke, x, y, pressure, minDistance);
    }
    const count = pointCount(g.stroke);
    if (count > g.drawn) {
      this.overlay.drawLive(g.page, g.stroke);
      g.drawn = count;
    }
    if (g.arc) {
      this.guides?.followArc(g.arc.angle, g.arc.sweep);
      return; // Bogen am Zirkel: keine Formerkennung
    }
    const last = events[events.length - 1];
    // Am Lineal ist der Strich ohnehin gerade: keine Formerkennung
    if (last && this.app.settings.shapeRecognition && !g.guide) {
      this.trackHold(g, (last.clientX - g.left) * g.ptPerCss, (last.clientY - g.top) * g.ptPerCss);
    }
  }

  private erase(g: EraseGesture, events: PointerEvent[]): void {
    const radius = eraserRadius(this.tools.settings.eraserSize) * g.ptPerCss;
    const forget = (element: InkElement): void => {
      if (isPageObject(element)) return; // Objekte radiert der Radierer nicht
      // Ein in dieser Geste entstandenes Teilstück verschwindet einfach wieder
      if (!g.added.delete(element.id)) g.removed.set(element.id, element);
    };
    // Was ein Objekt verdeckt, bleibt stehen (Objekt als Abdeckung; Schrift darauf radieren)
    const objects = this.ink.objects(g.page);
    const hidden = (stroke: Stroke, px: number, py: number): boolean =>
      objects.length > 0 && coveredByObject(objects, stroke.z, stroke.id, px, py);

    for (const e of events) {
      const x = (e.clientX - g.left) * g.ptPerCss;
      const y = (e.clientY - g.top) * g.ptPerCss;
      // Schnelle Bewegungen: auch zwischen zwei Ereignissen im Abstand des halben Radius prüfen
      for (const [px, py] of eraserSamples(g.last ?? { x, y }, { x, y }, radius / 2)) {
        if (g.mode === 'stroke') {
          const ids = this.ink.strokes(g.page).filter((s) => hitsStroke(s, px, py, radius) && !hidden(s, px, py)).map((s) => s.id);
          if (ids.length > 0) this.ink.replaceNow(g.page, ids).forEach(forget);
          continue;
        }
        for (const stroke of [...this.ink.strokes(g.page)]) {
          if (!hitsStroke(stroke, px, py, radius) || hidden(stroke, px, py)) continue;
          const pieces = splitStroke(stroke, px, py, radius);
          if (!pieces) continue;
          this.ink.replaceNow(g.page, [stroke.id], pieces).forEach(forget);
          for (const piece of pieces) g.added.set(piece.id, piece);
        }
      }
      g.last = { x, y };
    }
  }
}

/** Strichpunkte (x, y, Druck, …) als Punktliste */
function pairs(points: readonly number[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < points.length; i += 3) out.push({ x: points[i]!, y: points[i + 1]! });
  return out;
}

/** Prüfpunkte auf der Strecke von `from` nach `to` (ohne `from`, mit `to`) im Abstand ≤ `step`. */
export function eraserSamples(from: { x: number; y: number }, to: { x: number; y: number }, step: number): [number, number][] {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const n = Math.max(1, Math.ceil(distance / Math.max(step, 1e-6)));
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n;
    return [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t];
  });
}

type ButtonInfo = Pick<PointerEvent, 'pointerType' | 'button' | 'buttons'>;

/** Radierer-Ende des Stifts (radiert immer). */
export function isEraserEnd(event: ButtonInfo): boolean {
  if (event.pointerType !== 'pen') return false;
  return (event.buttons & BUTTON_ERASER) !== 0 || event.button === 5;
}

/** Gedrückte Seitentaste des Stifts (Belegung in den Einstellungen, Standard: radieren). */
export function isBarrelButton(event: ButtonInfo): boolean {
  if (event.pointerType !== 'pen') return false;
  return (event.buttons & BUTTON_BARREL) !== 0 || event.button === 2;
}

/** Radierer-Ende oder Seitentaste (bei Standardbelegung) */
export function isEraserButton(event: ButtonInfo): boolean {
  return isEraserEnd(event) || isBarrelButton(event);
}
