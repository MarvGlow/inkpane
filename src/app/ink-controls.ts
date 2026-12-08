import { h } from './dom';
import { icon, type IconName } from './icons';
import { onLongPress } from './long-press';
import { showToast } from './toast';
import type { InkbarPosition } from './app-settings';
import type { InkState } from '../ink/ink-document';
import type { ToolState } from '../ink/tool-state';
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_SIZE_CHOICES,
  PEN_COLORS,
  PEN_SIZE_CHOICES,
  PRESSURE_LEVELS,
  QUICK_SIZE_COUNT,
  applyPreset,
  formatSize,
  presetActive,
  presetFromSettings,
  type PenPreset,
  type ColorChoice,
  type EraserMode,
  type EraserSize,
  ERASER_SIZES,
  type Tool,
  type ToolSettings,
  SHAPE_CHOICES,
} from '../ink/tools';
import { isClosedShape, type ShapeKind } from '../ink/stroke';
import { OBJECT_CHOICES, type ObjectKind } from '../ink/objects';
import type { RulerSettings, RulerState } from '../ink/ruler-state';
import type { RulerKind } from '../ink/ruler';
import { MAX_COMPASS_RADIUS_MM, MIN_COMPASS_RADIUS_MM, parseRadiusCm } from '../ink/compass';

const RULER_KINDS: { kind: RulerKind; label: string; icon: IconName }[] = [
  { kind: 'ruler', label: 'Lineal', icon: 'ruler' },
  { kind: 'triangle', label: 'Geodreieck', icon: 'triangle' },
  { kind: 'compass', label: 'Zirkel', icon: 'compass' },
];
const OBJECT_ICONS: Record<ObjectKind, IconName> = {
  note: 'objNote',
  task: 'objTask',
  field: 'objField',
  thought: 'objThought',
  speech: 'objSpeech',
};

const SHAPE_ICONS: Record<ShapeKind, IconName> = {
  line: 'shapeLine',
  arrow: 'shapeArrow',
  rect: 'shapeRect',
  ellipse: 'shapeEllipse',
  triangle: 'shapeTriangle',
};

export interface InkControlHandlers {
  undo(): void;
  redo(): void;
  /** Lasso-Auswahl kopieren (wie Strg+C) */
  copy(): void;
  /** Einfügen auf der aktuellen Seite: kopierte Auswahl bzw. Bild aus der Zwischenablage (wie Strg+V) */
  paste(): void;
  /** Bild aus einer Datei auf der aktuellen Seite einfügen (Dateidialog) */
  imageFromFile(): void;
}

/**
 * Werkzeuge in Gruppen (in der Leiste durch schmale Trenner abgesetzt): Ansehen · Schreiben
 * (Stift, Textmarker, Form, Radierer) · Einfügen und Bearbeiten (Objekt, Auswahl) · Zeigen (Laser)
 */
const TOOL_GROUPS: Tool[][] = [['hand'], ['pen', 'highlighter', 'shape', 'eraser'], ['object', 'lasso'], ['laser']];

const TOOLS: { tool: Tool; icon: IconName; label: string }[] = [
  { tool: 'hand', icon: 'hand', label: 'Ansehen und verschieben, nicht zeichnen (H)' },
  { tool: 'pen', icon: 'pen', label: 'Stift (S)' },
  { tool: 'highlighter', icon: 'highlighter', label: 'Textmarker (T)' },
  { tool: 'shape', icon: 'shape', label: 'Form (G): aufziehen; Umschalt bzw. Seitentaste rastet ein (Kreis, Quadrat, 15°)' },
  { tool: 'object', icon: 'object', label: 'Objekt (O): Notizzettel, Aufgabe, Schreibfeld, Gedanken- oder Sprechblase – antippen oder aufziehen; danach schreibt der Stift darauf. Bilder: Strg+V, aus Datei oder per Ziehen' },
  { tool: 'lasso', icon: 'lasso', label: 'Auswahl (E): Schlinge ziehen oder Strich, Objekt bzw. Bild antippen; dann verschieben, an den Ecken skalieren, kopieren (Strg+C), ausschneiden, duplizieren, umfärben, löschen' },
  { tool: 'eraser', icon: 'eraser', label: 'Radierer (R)' },
  { tool: 'laser', icon: 'laser', label: 'Laserpointer (L) – auch beim Schweben des Stifts' },
];

const ERASER_MODES: { mode: EraserMode; label: string; title: string }[] = [
  { mode: 'stroke', label: 'Ganze Striche', title: 'Berührte Striche ganz entfernen' },
  { mode: 'partial', label: 'Teilweise', title: 'Nur den berührten Teil eines Strichs entfernen' },
];

/** Durchmesser des Vorschaupunkts (CSS-Pixel) für eine Stärke in PDF-Punkten */
function dotSize(tool: 'pen' | 'highlighter', size: number): number {
  return tool === 'pen' ? Math.min(24, 1.5 + size * 2.4) : Math.min(26, 2 + size * 0.8);
}


/**
 * Lage eines Popovers an einem Knopf der Zeichenleiste: unter dem Knopf (Leiste oben), darüber
 * (unten), rechts daneben (links) bzw. links daneben (rechts); immer ganz im Fenster.
 */
export function placeBesideAnchor(
  anchor: { left: number; top: number; right: number; bottom: number },
  size: { width: number; height: number },
  position: InkbarPosition,
  viewport: { width: number; height: number },
): { left: number; top: number } {
  let left = anchor.left;
  let top = anchor.bottom + 6;
  if (position === 'bottom') top = anchor.top - size.height - 6;
  else if (position === 'left') {
    left = anchor.right + 6;
    top = anchor.top;
  } else if (position === 'right') {
    left = anchor.left - size.width - 6;
    top = anchor.top;
  }
  return {
    left: Math.max(8, Math.min(left, viewport.width - size.width - 8)),
    top: Math.max(8, Math.min(top, viewport.height - size.height - 8)),
  };
}

/** Zeichenleiste: Werkzeuge, Stift-Speicherplätze, Farben, Stärken, Radiermodus, Rückgängig/Wiederholen. */
export class InkControls {
  readonly element: HTMLDivElement;
  private readonly toolButtons = new Map<Tool, HTMLButtonElement>();
  private readonly penSwatches: HTMLDivElement;
  private readonly highlighterSwatches: HTMLDivElement;
  private readonly customInput: HTMLInputElement;
  private readonly customSwatch: HTMLLabelElement;
  private readonly sizeGroup: HTMLDivElement;
  private readonly sizeButtons: HTMLButtonElement[];
  private readonly eraserGroup: HTMLDivElement;
  private readonly eraserButtons = new Map<EraserMode, HTMLButtonElement>();
  private readonly eraserSizeGroup: HTMLDivElement;
  private readonly eraserSizeButtons = new Map<EraserSize, HTMLButtonElement>();
  private readonly presetButtons: HTMLButtonElement[];
  private readonly shapeGroup: HTMLDivElement;
  private readonly shapeButtons = new Map<ShapeKind, HTMLButtonElement>();
  private readonly fillButton: HTMLButtonElement;
  private readonly objectGroup: HTMLDivElement;
  /** Werkzeug „Auswahl“: Kopieren und Einfügen (ohne Tastatur) */
  private readonly lassoGroup: HTMLDivElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly objectButtons = new Map<ObjectKind, HTMLButtonElement>();
  private position: InkbarPosition = 'top';
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private popover: HTMLDivElement | null = null;
  private popoverCleanup: (() => void) | null = null;
  private readonly rulerButton: HTMLButtonElement;

  constructor(
    private readonly tools: ToolState,
    handlers: InkControlHandlers,
    private readonly ruler: RulerState,
  ) {
    const toolGroup = h('div', { class: 'control-group tool-group', role: 'toolbar', 'aria-label': 'Werkzeug' });
    TOOL_GROUPS.forEach((group, index) => {
      if (index > 0) toolGroup.append(h('span', { class: 'tool-sep', 'aria-hidden': 'true' }));
      for (const tool of group) {
        const t = TOOLS.find((entry) => entry.tool === tool)!;
        const button = h('button', { type: 'button', class: 'icon-btn tool-btn', title: t.label, 'aria-label': t.label }, icon(t.icon));
        button.addEventListener('click', () => tools.update({ tool: t.tool }));
        this.toolButtons.set(t.tool, button);
        toolGroup.append(button);
      }
    });

    // Stift-Speicherplätze: Antippen wählt, langes Drücken (bzw. Rechtsklick) belegt
    this.presetButtons = tools.settings.presets.map((_, index) => {
      const button = h('button', { type: 'button', class: 'icon-btn preset-btn' }, h('span', { class: 'preset-icon' }), h('span', { class: 'preset-dot' }));
      button.addEventListener('click', () => {
        const preset = this.tools.settings.presets[index];
        if (preset) this.tools.update(applyPreset(this.tools.settings, preset));
      });
      onLongPress(button, () => this.assignPreset(index));
      return button;
    });
    const presetGroup = h('div', { class: 'control-group presets', role: 'group', 'aria-label': 'Stift-Speicherplätze' }, ...this.presetButtons);

    this.penSwatches = this.swatchGroup(PEN_COLORS, 'penColor');
    this.customInput = h('input', { type: 'color', class: 'swatch-input', 'aria-label': 'Eigene Farbe wählen' });
    // „input“ beim Ziehen im Farbdialog; „change“ beim Schließen – Edge meldet eine mit der
    // Pipette des Farbdialogs gewählte Farbe teils nur so
    const applyCustom = (): void => this.setCustomColor(this.customInput.value);
    this.customInput.addEventListener('input', applyCustom);
    this.customInput.addEventListener('change', applyCustom);
    this.customInput.addEventListener('click', () => {
      tools.update({ penColor: this.customInput.value });
    });
    this.customSwatch = h('label', { class: 'swatch swatch-custom', title: 'Eigene Farbe' }, this.customInput);
    this.penSwatches.append(this.customSwatch);
    const pipette = this.createPipette();
    if (pipette) this.penSwatches.append(pipette);
    this.highlighterSwatches = this.swatchGroup(HIGHLIGHTER_COLORS, 'highlighterColor');

    this.sizeButtons = Array.from({ length: QUICK_SIZE_COUNT }, (_, index) => {
      const button = h('button', { type: 'button', class: 'icon-btn size-btn' }, h('span', { class: 'size-dot' }));
      button.addEventListener('click', () => this.handleSizeClick(index, button));
      return button;
    });
    this.sizeGroup = h('div', { class: 'control-group', role: 'group', 'aria-label': 'Stärke' }, ...this.sizeButtons);

    this.eraserGroup = h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Radiermodus' });
    for (const m of ERASER_MODES) {
      const button = h('button', { type: 'button', class: 'segment', title: m.title }, m.label);
      button.addEventListener('click', () => tools.update({ eraserMode: m.mode }));
      this.eraserButtons.set(m.mode, button);
      this.eraserGroup.append(button);
    }

    // Radierer: drei Größen (wie die Stärken des Stifts, der Kreis zeigt die Größe)
    this.eraserSizeGroup = h('div', { class: 'control-group', role: 'group', 'aria-label': 'Radierergröße' });
    for (const s of ERASER_SIZES) {
      const label = `Radierer ${s.label.toLowerCase()} – gilt auch für Radierer-Ende und Seitentaste`;
      const dot = h('span', { class: 'size-dot eraser-size-dot' });
      dot.style.width = dot.style.height = `${Math.round(6 + s.radius * 0.65)}px`;
      const button = h('button', { type: 'button', class: 'icon-btn size-btn', title: label, 'aria-label': label }, dot);
      button.addEventListener('click', () => tools.update({ eraserSize: s.size }));
      this.eraserSizeButtons.set(s.size, button);
      this.eraserSizeGroup.append(button);
    }

    // Werkzeug „Form“: welche Form, Füllung ein/aus (Farbe und Stärke wie der Stift)
    this.shapeGroup = h('div', { class: 'control-group shape-group', role: 'group', 'aria-label': 'Form' });
    for (const choice of SHAPE_CHOICES) {
      const button = h('button', { type: 'button', class: 'icon-btn', title: choice.label, 'aria-label': choice.label }, icon(SHAPE_ICONS[choice.kind]));
      button.addEventListener('click', () => tools.update({ shapeKind: choice.kind }));
      this.shapeButtons.set(choice.kind, button);
      this.shapeGroup.append(button);
    }
    this.fillButton = this.iconButton('fill', 'Füllung (Rechteck, Ellipse, Dreieck)', () => tools.update({ shapeFill: !this.tools.settings.shapeFill }));
    this.shapeGroup.append(this.fillButton);

    // Werkzeug „Objekt“: welches Standardobjekt eingefügt wird
    this.objectGroup = h('div', { class: 'control-group object-group', role: 'group', 'aria-label': 'Objekt' });
    for (const choice of OBJECT_CHOICES) {
      const button = h('button', { type: 'button', class: 'icon-btn', title: choice.label, 'aria-label': choice.label }, icon(OBJECT_ICONS[choice.kind]));
      button.addEventListener('click', () => tools.update({ objectKind: choice.kind }));
      this.objectButtons.set(choice.kind, button);
      this.objectGroup.append(button);
    }
    // Kein Objekt zum Aufziehen, sondern sofort: Bild aus der Zwischenablage (wie Strg+V) bzw. aus einer Datei
    this.objectGroup.append(
      h('span', { class: 'separator', 'aria-hidden': 'true' }),
      this.iconButton('image', 'Einfügen aus der Zwischenablage: Bild oder kopierte Auswahl (Strg+V)', handlers.paste),
      this.iconButton('imageFile', 'Bild aus Datei einfügen (PNG, JPEG, WebP, GIF) – Bilddateien lassen sich auch aus dem Explorer auf die Seite ziehen', handlers.imageFromFile),
    );

    // Werkzeug „Auswahl“: Kopieren und Einfügen, auch ohne Tastatur (Ausschneiden in der Leiste der Auswahl)
    this.copyButton = this.iconButton('copy', 'Kopieren (Strg+C): gewählte Striche, Objekte bzw. Bild', handlers.copy);
    this.copyButton.disabled = true;
    this.lassoGroup = h(
      'div',
      { class: 'control-group lasso-group', role: 'group', 'aria-label': 'Auswahl' },
      this.copyButton,
      this.iconButton('paste', 'Einfügen (Strg+V): zuletzt kopierte Auswahl bzw. Bild aus der Zwischenablage', handlers.paste),
    );

    // Lineal, Geodreieck bzw. Zirkel: Antippen blendet ein/aus, langes Drücken (Rechtsklick) wählt
    this.rulerButton = h('button', { type: 'button', class: 'icon-btn ruler-btn' });
    this.rulerButton.addEventListener('click', () => ruler.update({ visible: !ruler.settings.visible }));
    onLongPress(this.rulerButton, () => this.openRulerPopover());

    this.undoButton = this.iconButton('undo', 'Rückgängig (Strg+Z)', handlers.undo);
    this.redoButton = this.iconButton('redo', 'Wiederholen (Strg+Y)', handlers.redo);

    // Optionen des gewählten Werkzeugs: In schmaleren Fenstern stehen sie in einer zweiten Zeile
    // (CSS: .inkbar-break, .tool-options)
    for (const group of [
      this.shapeGroup,
      this.objectGroup,
      this.lassoGroup,
      this.penSwatches,
      this.highlighterSwatches,
      this.sizeGroup,
      this.eraserGroup,
      this.eraserSizeGroup,
    ]) {
      group.classList.add('tool-options');
    }

    this.element = h(
      'div',
      { class: 'inkbar', role: 'toolbar', 'aria-label': 'Zeichnen' },
      toolGroup,
      h('span', { class: 'separator', 'aria-hidden': 'true' }),
      presetGroup,
      h('span', { class: 'separator options-sep', 'aria-hidden': 'true' }),
      h('span', { class: 'inkbar-break', 'aria-hidden': 'true' }),
      this.shapeGroup,
      this.objectGroup,
      this.lassoGroup,
      this.penSwatches,
      this.highlighterSwatches,
      this.sizeGroup,
      this.eraserGroup,
      this.eraserSizeGroup,
      h('div', { class: 'toolbar-spacer' }),
      h('div', { class: 'control-group' }, this.rulerButton),
      h('span', { class: 'separator', 'aria-hidden': 'true' }),
      h('div', { class: 'control-group' }, this.undoButton, this.redoButton),
    );

    tools.onChange((settings) => this.render(settings));
    this.render(tools.settings);
    ruler.onChange((settings) => this.renderRuler(settings));
    this.renderRuler(ruler.settings);
    this.updateInk(null);
  }

  /** Rückgängig/Wiederholen für das aktive Dokument; `null` = kein Dokument offen. */
  updateInk(state: InkState | null): void {
    this.element.hidden = state === null;
    this.undoButton.disabled = !state?.canUndo;
    this.redoButton.disabled = !state?.canRedo;
    if (state === null) this.closePopover();
  }

  /** Lage der Leiste: senkrecht links/rechts, waagrecht oben/unten (Popover öffnen passend daneben). */
  setPosition(position: InkbarPosition): void {
    this.position = position;
    this.element.dataset.position = position;
    this.element.setAttribute('aria-orientation', position === 'left' || position === 'right' ? 'vertical' : 'horizontal');
    this.closePopover();
  }

  /** Belegt einen Speicherplatz mit der aktuellen Einstellung von Stift bzw. Textmarker. */
  private assignPreset(index: number): void {
    const preset = presetFromSettings(this.tools.settings);
    if (!preset) {
      showToast('Zum Belegen zuerst Stift oder Textmarker wählen und einstellen.', 'info', 4000);
      return;
    }
    const presets = [...this.tools.settings.presets];
    presets[index] = preset;
    this.tools.update({ presets });
    showToast(`Speicherplatz ${index + 1} belegt: ${describePreset(preset)}.`, 'info', 3000);
  }

  private renderPresets(settings: ToolSettings): void {
    this.presetButtons.forEach((button, index) => {
      const preset = settings.presets[index];
      if (!preset) return;
      const label = `Speicherplatz ${index + 1}: ${describePreset(preset)} – lange drücken: mit aktueller Einstellung belegen`;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(presetActive(settings, preset)));
      button.dataset.tool = preset.tool;
      button.style.setProperty('--preset-color', preset.color);
      const [iconHost, dot] = button.children as unknown as [HTMLElement, HTMLElement];
      if (iconHost.dataset.tool !== preset.tool) {
        iconHost.dataset.tool = preset.tool;
        iconHost.replaceChildren(icon(preset.tool === 'pen' ? 'pen' : 'highlighter'));
      }
      const d = Math.min(13, Math.max(8, dotSize(preset.tool, preset.size) / 1.6));
      dot.style.width = dot.style.height = `${d}px`;
    });
  }

  /** Knopf „Kopieren“: nur mit einer Lasso-Auswahl */
  setCanCopy(canCopy: boolean): void {
    this.copyButton.disabled = !canCopy;
    this.copyButton.title = canCopy ? 'Kopieren (Strg+C): gewählte Striche, Objekte bzw. Bild' : 'Kopieren (Strg+C) – zuerst etwas mit der Schlinge wählen oder antippen';
  }

  private render(settings: ToolSettings): void {
    this.renderPresets(settings);
    for (const [tool, button] of this.toolButtons) button.setAttribute('aria-pressed', String(tool === settings.tool));
    // Die Form zeichnet mit Farbe und Stärke des Stifts
    const drawTool = settings.tool === 'highlighter' ? 'highlighter' : settings.tool === 'pen' || settings.tool === 'shape' ? 'pen' : null;
    this.penSwatches.hidden = drawTool !== 'pen';
    this.shapeGroup.hidden = settings.tool !== 'shape';
    for (const [kind, button] of this.shapeButtons) button.setAttribute('aria-pressed', String(kind === settings.shapeKind));
    this.fillButton.setAttribute('aria-pressed', String(settings.shapeFill));
    this.fillButton.disabled = !isClosedShape(settings.shapeKind);
    this.objectGroup.hidden = settings.tool !== 'object';
    this.lassoGroup.hidden = settings.tool !== 'lasso';
    for (const [kind, button] of this.objectButtons) button.setAttribute('aria-pressed', String(kind === settings.objectKind));
    this.highlighterSwatches.hidden = settings.tool !== 'highlighter';
    this.sizeGroup.hidden = !drawTool;
    this.eraserGroup.hidden = settings.tool !== 'eraser';
    this.eraserSizeGroup.hidden = settings.tool !== 'eraser';
    if (!drawTool) this.closePopover();

    const selected = settings.tool === 'highlighter' ? settings.highlighterColor : settings.penColor;
    for (const swatch of this.element.querySelectorAll<HTMLButtonElement>('button.swatch')) {
      swatch.setAttribute('aria-pressed', String(swatch.dataset.color === selected));
    }
    // Nur bei Änderung setzen, damit ein offener Farbdialog nicht gestört wird
    if (this.customInput.value !== settings.customColor) this.customInput.value = settings.customColor;
    this.customSwatch.style.setProperty('--swatch', settings.customColor);
    const customActive = settings.penColor === settings.customColor && !PEN_COLORS.some((c) => c.value === settings.penColor);
    this.customSwatch.classList.toggle('selected', customActive);

    if (drawTool) {
      const sizes = drawTool === 'pen' ? settings.penSizes : settings.highlighterSizes;
      const current = drawTool === 'pen' ? settings.penSize : settings.highlighterSize;
      this.sizeButtons.forEach((button, index) => {
        const size = sizes[index] ?? 1;
        const isCurrent = index === current;
        button.setAttribute('aria-pressed', String(isCurrent));
        const label = `Stärke ${formatSize(size)}${isCurrent ? (settings.tool === 'pen' ? ' – nochmal tippen: Stärke und Druck ändern' : ' – nochmal tippen zum Ändern') : ''}`;
        button.title = label;
        button.setAttribute('aria-label', label);
        const dot = button.firstElementChild as HTMLElement;
        dot.style.width = dot.style.height = `${dotSize(drawTool, size)}px`;
        dot.style.background = selected;
        dot.classList.toggle('size-dot-highlighter', drawTool === 'highlighter');
      });
    }

    for (const [mode, button] of this.eraserButtons) button.setAttribute('aria-pressed', String(mode === settings.eraserMode));
    for (const [size, button] of this.eraserSizeButtons) button.setAttribute('aria-pressed', String(size === settings.eraserSize));
  }

  private renderRuler(settings: RulerSettings): void {
    const choice = RULER_KINDS.find((k) => k.kind === settings.kind) ?? RULER_KINDS[0]!;
    const label = `${choice.label} ${settings.visible ? 'ausblenden' : 'einblenden'} – lange drücken: Lineal, Geodreieck oder Zirkel, Radius, im Präsentationsfenster zeigen`;
    this.rulerButton.title = label;
    this.rulerButton.setAttribute('aria-label', label);
    this.rulerButton.setAttribute('aria-pressed', String(settings.visible));
    if (this.rulerButton.dataset.kind !== settings.kind) {
      this.rulerButton.dataset.kind = settings.kind;
      this.rulerButton.replaceChildren(icon(choice.icon));
    }
  }

  /** Auswahl: Lineal, Geodreieck oder Zirkel (blendet es ein), Radius des Zirkels und ob es im Präsentationsfenster erscheint */
  private openRulerPopover(): void {
    const wasOpen = this.popover?.classList.contains('ruler-popover');
    this.closePopover();
    if (wasOpen) return;
    const kinds = h('div', { class: 'control-group segmented ruler-kinds', role: 'group', 'aria-label': 'Hilfsmittel' });
    const kindButtons = RULER_KINDS.map((choice) => {
      const button = h('button', { type: 'button', class: 'segment' }, icon(choice.icon), h('span', {}, choice.label));
      button.addEventListener('click', () => {
        this.ruler.update({ kind: choice.kind, visible: true });
        this.closePopover();
      });
      kinds.append(button);
      return { choice, button };
    });
    const present = h('div', { class: 'control-group segmented', role: 'group', 'aria-label': 'Im Präsentationsfenster' });
    const presentButtons = [
      { value: false, label: 'Nicht zeigen' },
      { value: true, label: 'Zeigen' },
    ].map((option) => {
      const button = h('button', { type: 'button', class: 'segment' }, option.label);
      button.addEventListener('click', () => this.ruler.update({ present: option.value }));
      present.append(button);
      return { option, button };
    });
    // Zirkel: Radius als Zahl (cm); Ziehen an der Mine bleibt der Hauptweg
    const radiusInput = h('input', {
      type: 'text',
      inputmode: 'decimal',
      class: 'page-input compass-radius-input',
      'aria-label': 'Radius in Zentimetern',
      title: `Radius in cm (${MIN_COMPASS_RADIUS_MM / 10} bis ${MAX_COMPASS_RADIUS_MM / 10}, auf halbe Millimeter)`,
    }) as HTMLInputElement;
    const applyRadius = (): void => {
      const mm = parseRadiusCm(radiusInput.value);
      if (mm === null) {
        showToast(`Bitte einen Radius zwischen ${MIN_COMPASS_RADIUS_MM / 10} und ${MAX_COMPASS_RADIUS_MM / 10} cm eingeben.`, 'error');
        radiusInput.value = radiusText(this.ruler.settings.compassRadiusMm);
        return;
      }
      this.ruler.update({ compassRadiusMm: mm, kind: 'compass', visible: true });
    };
    radiusInput.addEventListener('change', applyRadius);
    radiusInput.addEventListener('keydown', (e) => {
      e.stopPropagation(); // Tastenkürzel der Seite nicht auslösen
      if (e.key === 'Enter') {
        e.preventDefault();
        applyRadius();
        radiusInput.select();
      }
    });
    const radiusRow = h(
      'div',
      { class: 'compass-radius' },
      h('div', { class: 'popover-title popover-section' }, 'Radius des Zirkels'),
      h('label', { class: 'compass-radius-row' }, radiusInput, h('span', {}, 'cm')),
    );
    const hint = h('p', { class: 'popover-hint' });
    const render = (settings: RulerSettings): void => {
      for (const { choice, button } of kindButtons) button.setAttribute('aria-pressed', String(choice.kind === settings.kind));
      for (const { option, button } of presentButtons) button.setAttribute('aria-pressed', String(option.value === settings.present));
      const compass = settings.kind === 'compass';
      radiusRow.hidden = !compass;
      if (document.activeElement !== radiusInput) radiusInput.value = radiusText(settings.compassRadiusMm);
      hint.textContent = compass
        ? 'An Spitze oder Schenkel verschieben (rastet an Strichenden, Ecken und Gitterpunkten ein). Griff um die Spitze drehen zeichnet einen Bogen; an der Mine: nach außen bzw. innen ziehen = Radius, seitlich = Bogen. Stift und Textmarker zeichnen auf dem Zirkel einen Bogen. Wird nicht gespeichert.'
        : 'Mit einem Finger verschieben, mit zwei Fingern drehen (rastet bei 0°, 45°, 90° … ein). Stift und Textmarker zeichnen nahe der Kante genau an ihr entlang. Wird nicht gespeichert.';
    };
    render(this.ruler.settings);
    const unsubscribe = this.ruler.onChange(render);

    const popover = h(
      'div',
      { class: 'popover ruler-popover', role: 'dialog', 'aria-label': 'Lineal, Geodreieck und Zirkel' },
      h('div', { class: 'popover-title' }, 'Lineal, Geodreieck und Zirkel'),
      kinds,
      radiusRow,
      h('div', { class: 'popover-title popover-section' }, 'Im Präsentationsfenster'),
      present,
      hint,
    );
    this.showPopover(popover, this.rulerButton);
    const cleanup = this.popoverCleanup;
    this.popoverCleanup = () => {
      unsubscribe();
      cleanup?.();
    };
  }

  /** Popover neben `anchor` zeigen; schließt bei Tippen außerhalb oder Escape. */
  private showPopover(popover: HTMLDivElement, anchor: HTMLElement): void {
    document.body.append(popover);
    const place = placeBesideAnchor(
      anchor.getBoundingClientRect(),
      { width: popover.offsetWidth, height: popover.offsetHeight },
      this.position,
      { width: window.innerWidth, height: window.innerHeight },
    );
    popover.style.left = `${place.left}px`;
    popover.style.top = `${place.top}px`;
    this.popover = popover;

    const controller = new AbortController();
    this.popoverCleanup = () => controller.abort();
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!popover.contains(e.target as Node) && e.target !== anchor && !anchor.contains(e.target as Node)) this.closePopover();
      },
      { capture: true, signal: controller.signal },
    );
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.closePopover(), { signal: controller.signal });
  }

  /** Erstes Tippen wählt die Stärke, zweites Tippen auf die gewählte öffnet die feine Auswahl. */
  private handleSizeClick(index: number, button: HTMLButtonElement): void {
    const settings = this.tools.settings;
    const highlighter = settings.tool === 'highlighter';
    const current = highlighter ? settings.highlighterSize : settings.penSize;
    if (current !== index) {
      this.closePopover();
      this.tools.update(highlighter ? { highlighterSize: index } : { penSize: index });
      return;
    }
    if (this.popover) {
      this.closePopover();
      return;
    }
    this.openSizePopover(index, button, highlighter);
  }

  private openSizePopover(index: number, anchor: HTMLButtonElement, highlighter: boolean): void {
    const settings = this.tools.settings;
    const sizes = highlighter ? settings.highlighterSizes : settings.penSizes;
    const choices = highlighter ? HIGHLIGHTER_SIZE_CHOICES : PEN_SIZE_CHOICES;
    const color = highlighter ? settings.highlighterColor : settings.penColor;
    const grid = h('div', { class: 'size-grid' });
    for (const size of choices) {
      const dot = h('span', { class: 'size-dot' });
      dot.style.width = dot.style.height = `${dotSize(highlighter ? 'highlighter' : 'pen', size)}px`;
      dot.style.background = color;
      dot.classList.toggle('size-dot-highlighter', highlighter);
      const option = h(
        'button',
        { type: 'button', class: 'size-option', 'aria-pressed': String(size === sizes[index]) },
        h('span', { class: 'size-option-dot' }, dot),
        h('span', {}, formatSize(size)),
      );
      option.addEventListener('click', () => {
        const next = [...sizes];
        next[index] = size;
        this.tools.update(highlighter ? { highlighterSizes: next } : { penSizes: next });
        this.closePopover();
      });
      grid.append(option);
    }
    const popover = h(
      'div',
      { class: 'popover', role: 'dialog', 'aria-label': 'Stärke wählen' },
      h('div', { class: 'popover-title' }, highlighter ? 'Stärke des Textmarkers' : 'Stärke des Stifts'),
      grid,
      h('p', { class: 'popover-hint' }, 'pt = Punkt auf der Seite (≈ 0,35 mm), unabhängig vom Zoom'),
    );
    if (settings.tool === 'pen') popover.append(...this.pressureSection());
    this.showPopover(popover, anchor);
  }

  /** Druckempfindlichkeit (nur Stift): Stark / Mittel / Leicht / Keine */
  private pressureSection(): HTMLElement[] {
    const group = h('div', { class: 'control-group segmented pressure-levels', role: 'group', 'aria-label': 'Druckempfindlichkeit' });
    const buttons = PRESSURE_LEVELS.map((level) => {
      const button = h('button', { type: 'button', class: 'segment', title: level.hint }, level.label);
      button.addEventListener('click', () => {
        this.tools.update({ pressure: level.level });
        for (const [i, b] of buttons.entries()) b.setAttribute('aria-pressed', String(PRESSURE_LEVELS[i]!.level === level.level));
      });
      button.setAttribute('aria-pressed', String(level.level === this.tools.settings.pressure));
      group.append(button);
      return button;
    });
    return [
      h('div', { class: 'popover-title popover-section' }, 'Druckempfindlichkeit'),
      group,
      h('p', { class: 'popover-hint' }, 'Gilt für neue Striche; vorhandene behalten ihr Aussehen.'),
    ];
  }

  private closePopover(): void {
    this.popoverCleanup?.();
    this.popoverCleanup = null;
    this.popover?.remove();
    this.popover = null;
  }

  /** Übernimmt eine frei gewählte Farbe als eigene Farbe und Stiftfarbe. */
  private setCustomColor(value: string): void {
    const color = value.toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color)) return;
    this.tools.update({ customColor: color, penColor: color });
  }

  /**
   * Pipette: Farbe von irgendeiner Stelle des Bildschirms übernehmen (EyeDropper-API, in Edge
   * vorhanden). Ohne die API gibt es den Knopf nicht.
   */
  private createPipette(): HTMLButtonElement | null {
    if (!window.EyeDropper) return null;
    const label = 'Farbe vom Bildschirm aufnehmen (Pipette)';
    return this.iconButton('pipette', label, () => {
      const Dropper = window.EyeDropper;
      if (!Dropper) return;
      new Dropper()
        .open()
        .then((result) => this.setCustomColor(result.sRGBHex))
        .catch(() => undefined); // Escape oder abgebrochen
    });
  }

  private swatchGroup(colors: ColorChoice[], key: 'penColor' | 'highlighterColor'): HTMLDivElement {
    const group = h('div', { class: 'control-group swatches', role: 'group', 'aria-label': 'Farbe' });
    for (const color of colors) {
      const button = h('button', { type: 'button', class: 'swatch', title: color.label, 'aria-label': color.label, 'data-color': color.value });
      button.style.setProperty('--swatch', color.value);
      button.addEventListener('click', () => this.tools.update({ [key]: color.value }));
      group.append(button);
    }
    return group;
  }

  private iconButton(name: IconName, label: string, onClick: () => void): HTMLButtonElement {
    const button = h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label }, icon(name));
    button.addEventListener('click', onClick);
    return button;
  }
}

/** Kurzbeschreibung eines Speicherplatzes, z. B. „Stift Rot 2 pt“ */
function describePreset(preset: PenPreset): string {
  const colors = preset.tool === 'pen' ? PEN_COLORS : HIGHLIGHTER_COLORS;
  const name = colors.find((c) => c.value === preset.color)?.label ?? 'eigene Farbe';
  const pressure = preset.tool === 'pen' ? `, Druck ${PRESSURE_LEVELS.find((l) => l.level === preset.pressure)?.label ?? ''}` : '';
  return `${preset.tool === 'pen' ? 'Stift' : 'Textmarker'} ${name} ${formatSize(preset.size)}${pressure}`;
}

/** Radius fürs Eingabefeld: „4,5“ (cm, ohne Einheit) */
function radiusText(mm: number): string {
  return (mm / 10).toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
}
