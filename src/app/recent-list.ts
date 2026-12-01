import { h } from './dom';
import { icon } from './icons';
import { showToast } from './toast';
import type { DocumentSource } from '../pdf/document';
import { forgetRecent, listRecent, type RecentEntry } from '../save/recent';

/** Datum für die Liste: „heute 10:42“, „gestern 08:15“ oder „28.11.26“. */
export function formatOpened(time: number, now = Date.now()): string {
  const date = new Date(time);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const clock = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (time >= today.getTime()) return `heute ${clock}`;
  if (time >= today.getTime() - day) return `gestern ${clock}`;
  return date.toLocaleDateString('de-DE', { dateStyle: 'short' });
}

/**
 * Leere Ansicht: zuletzt geöffnete PDFs (bis zu 10, neueste oben). Ein Tipp öffnet die Datei
 * wieder über den gemerkten Handle; Edge fragt nach einem Neustart einmal nach der Berechtigung.
 * Der Browser verrät den Ordner einer Datei nicht – gezeigt werden Name und Datum.
 */
export class RecentList {
  constructor(
    private readonly host: HTMLElement,
    private readonly open: (source: DocumentSource) => void,
  ) {}

  async refresh(): Promise<void> {
    let entries: RecentEntry[];
    try {
      entries = await listRecent();
    } catch {
      entries = [];
    }
    if (entries.length === 0) {
      this.host.replaceChildren();
      return;
    }
    this.host.replaceChildren(
      h('section', { class: 'recent' }, h('h3', {}, 'Zuletzt geöffnet'), h('ul', {}, ...entries.map((entry) => this.item(entry)))),
    );
  }

  private item(entry: RecentEntry): HTMLLIElement {
    const openButton = h(
      'button',
      { type: 'button', class: 'recent-open', title: `„${entry.name}“ öffnen` },
      icon('open'),
      h('span', { class: 'recent-name' }, entry.name),
      entry.copy ? h('span', { class: 'recent-tag', title: 'Von Inkpane gespeicherte Kopie mit Zeichnungen' }, 'Kopie') : '',
      h('span', { class: 'recent-time' }, formatOpened(entry.opened)),
    );
    openButton.addEventListener('click', () => void this.openEntry(entry));
    const removeButton = h(
      'button',
      { type: 'button', class: 'icon-btn recent-remove', title: 'Aus der Liste entfernen (die Datei bleibt)', 'aria-label': `„${entry.name}“ aus der Liste entfernen` },
      icon('close'),
    );
    removeButton.addEventListener('click', () => void forgetRecent(entry.key).finally(() => void this.refresh()));
    return h('li', {}, openButton, removeButton);
  }

  private async openEntry(entry: RecentEntry): Promise<void> {
    const handle = entry.handle;
    try {
      const descriptor = { mode: 'read' } as const;
      if (handle.queryPermission && (await handle.queryPermission(descriptor)) !== 'granted') {
        if (!handle.requestPermission || (await handle.requestPermission(descriptor)) !== 'granted') return;
      }
      const file = await handle.getFile();
      this.open({ name: file.name, file, handle });
    } catch (error) {
      console.error(error);
      const missing = error instanceof DOMException && error.name === 'NotFoundError';
      if (missing) {
        showToast(`„${entry.name}“ gibt es dort nicht mehr (verschoben oder gelöscht). Der Eintrag wurde entfernt.`, 'error', 8000);
        await forgetRecent(entry.key).catch(() => undefined);
        void this.refresh();
      } else {
        showToast(`„${entry.name}“ konnte nicht geöffnet werden.`, 'error');
      }
    }
  }
}
