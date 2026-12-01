import { h } from './dom';
import { icon, type IconName } from './icons';
import type { InkState } from '../ink/ink-document';
import type { ToolState } from '../ink/tool-state';
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_SIZE_CHOICES,
  PEN_COLORS,
  PEN_SIZE_CHOICES,
  PRESSURE_LEVELS,
  QUICK_SIZE_COUNT,
  formatSize,
  type ColorChoice,
  type EraserMode,
  type Tool,
  type ToolSettings,
} from '../ink/tools';

export interface InkControlHandlers {
  undo(): void;
  redo(): void;
}

const TOOLS: { tool: Tool; icon: IconName; label: string }[] = [
  { tool: 'hand', icon: 'hand', label: 'Ansehen und verschieben, nicht zeichnen (H)' },
  { tool: 'pen', icon: 'pen', label: 'Stift (S)' },
  { tool: 'highlighter', icon: 'highlighter', label: 'Textmarker (T)' },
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

/** Zeichenleiste: Werkzeuge, Farben, Stärken, Radiermodus, Rückgängig/Wiederholen. */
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
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private popover: HTMLDivElement | null = null;
  private popoverCleanup: (() => void) | null = null;

  constructor(
    private readonly tools: ToolState,
    handlers: InkControlHandlers,
  ) {
    const toolGroup = h('div', { class: 'control-group', role: 'toolbar', 'aria-label': 'Werkzeug' });
    for (const t of TOOLS) {
      const button = h('button', { type: 'button', class: 'icon-btn tool-btn', title: t.label, 'aria-label': t.label }, icon(t.icon));
      button.addEventListener('click', () => tools.update({ tool: t.tool }));
      this.toolButtons.set(t.tool, button);
      toolGroup.append(button);
    }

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

    this.undoButton = this.iconButton('undo', 'Rückgängig (Strg+Z)', handlers.undo);
    this.redoButton = this.iconButton('redo', 'Wiederholen (Strg+Y)', handlers.redo);

    this.element = h(
      'div',
      { class: 'inkbar', role: 'toolbar', 'aria-label': 'Zeichnen' },
      toolGroup,
      h('span', { class: 'separator', 'aria-hidden': 'true' }),
      this.penSwatches,
      this.highlighterSwatches,
      this.sizeGroup,
      this.eraserGroup,
      h('div', { class: 'toolbar-spacer' }),
      h('div', { class: 'control-group' }, this.undoButton, this.redoButton),
    );

    tools.onChange((settings) => this.render(settings));
    this.render(tools.settings);
    this.updateInk(null);
  }

  /** Rückgängig/Wiederholen für das aktive Dokument; `null` = kein Dokument offen. */
  updateInk(state: InkState | null): void {
    this.element.hidden = state === null;
    this.undoButton.disabled = !state?.canUndo;
    this.redoButton.disabled = !state?.canRedo;
    if (state === null) this.closePopover();
  }

  private render(settings: ToolSettings): void {
    for (const [tool, button] of this.toolButtons) button.setAttribute('aria-pressed', String(tool === settings.tool));
    const drawTool = settings.tool === 'pen' || settings.tool === 'highlighter' ? settings.tool : null;
    this.penSwatches.hidden = settings.tool !== 'pen';
    this.highlighterSwatches.hidden = settings.tool !== 'highlighter';
    this.sizeGroup.hidden = !drawTool;
    this.eraserGroup.hidden = settings.tool !== 'eraser';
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
        const label = `Stärke ${formatSize(size)}${isCurrent ? (drawTool === 'pen' ? ' – nochmal tippen: Stärke und Druck ändern' : ' – nochmal tippen zum Ändern') : ''}`;
        button.title = label;
        button.setAttribute('aria-label', label);
        const dot = button.firstElementChild as HTMLElement;
        dot.style.width = dot.style.height = `${dotSize(drawTool, size)}px`;
        dot.style.background = selected;
        dot.classList.toggle('size-dot-highlighter', drawTool === 'highlighter');
      });
    }

    for (const [mode, button] of this.eraserButtons) button.setAttribute('aria-pressed', String(mode === settings.eraserMode));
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
    if (!highlighter) popover.append(...this.pressureSection());
    document.body.append(popover);
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popover.offsetWidth - 8));
    popover.style.left = `${left}px`;
    popover.style.top = `${rect.bottom + 6}px`;
    this.popover = popover;

    // Schließen bei Tippen außerhalb oder Escape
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
