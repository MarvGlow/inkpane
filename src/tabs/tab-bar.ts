import { h } from '../app/dom';
import { icon } from '../app/icons';

export interface TabBarHandlers {
  onSelect(id: string): void;
  onClose(id: string): void;
}

/** Tab-Leiste der Bedienansicht. Erscheint nie im Präsentationsfenster. */
export class TabBar {
  readonly element: HTMLDivElement;

  constructor(private readonly handlers: TabBarHandlers) {
    this.element = h('div', { class: 'tabbar', role: 'tablist', 'aria-label': 'Geöffnete Dokumente' });
  }

  render(tabs: readonly { id: string; name: string; dirty?: boolean }[], activeId: string | null): void {
    this.element.hidden = tabs.length === 0;
    this.element.replaceChildren(
      ...tabs.map((tab) => {
        const active = tab.id === activeId;
        const label = h(
          'button',
          {
            type: 'button',
            class: 'tab-label',
            role: 'tab',
            'aria-selected': String(active),
            title: tab.dirty ? `${tab.name} – nicht gespeicherte Zeichnungen` : tab.name,
          },
          tab.name.replace(/\.pdf$/i, ''),
        );
        label.addEventListener('click', () => this.handlers.onSelect(tab.id));
        const close = h('button', { type: 'button', class: 'tab-close', 'aria-label': `${tab.name} schließen` }, icon('close'));
        close.addEventListener('click', () => this.handlers.onClose(tab.id));

        const el = h('div', { class: ['tab', active ? 'active' : '', tab.dirty ? 'dirty' : ''].filter(Boolean).join(' ') }, label, close);
        // Mittlere Maustaste schließt wie im Browser
        el.addEventListener('auxclick', (event) => {
          if (event.button === 1) this.handlers.onClose(tab.id);
        });
        return el;
      }),
    );
    this.element.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
