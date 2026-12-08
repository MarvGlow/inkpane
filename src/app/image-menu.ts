import { h } from './dom';
import { icon } from './icons';

/**
 * Kleines Menü für ein eingefügtes Bild (Etappe 17): Rechtsklick mit der Maus bzw. langes
 * Drücken mit Stift oder Finger auf ein Bild – ohne Werkzeugwechsel. „Bild kopieren“ legt nur das
 * Bild (ohne die Notizen darauf) in die Zwischenablage: zum Einfügen auf einer anderen Seite, in
 * einem anderen Tab oder in Word, PowerPoint usw.
 */
export class ImageMenu {
  private readonly panel: HTMLDivElement;
  private action: (() => void) | null = null;

  constructor() {
    const copy = h('button', { type: 'button', class: 'menu-item' }, icon('copy'), h('span', {}, 'Bild kopieren'));
    copy.title = 'Nur das Bild kopieren (ohne die Notizen darauf) – Einfügen mit Strg+V, auch in Word oder PowerPoint';
    copy.addEventListener('click', () => {
      const action = this.action;
      this.close();
      action?.();
    });
    this.panel = h('div', { class: 'popover image-menu', popover: 'auto' }, copy);
    document.body.append(this.panel);
  }

  get isOpen(): boolean {
    return this.panel.matches(':popover-open');
  }

  /** Öffnet das Menü bei (x, y) (Bildschirmkoordinaten); `onCopy` läuft bei „Bild kopieren“. */
  open(x: number, y: number, onCopy: () => void): void {
    this.action = onCopy;
    if (!this.isOpen) this.panel.showPopover();
    const width = this.panel.offsetWidth;
    const height = this.panel.offsetHeight;
    this.panel.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    this.panel.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
  }

  close(): void {
    this.action = null;
    if (this.isOpen) this.panel.hidePopover();
  }
}
