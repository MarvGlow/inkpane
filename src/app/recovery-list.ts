import { h } from './dom';
import { showToast } from './toast';
import type { DocumentSource } from '../pdf/document';
import { deleteRecovery, listRecovery, type RecoveryEntry } from '../save/recovery';

/**
 * Leere Ansicht: Dokumente mit nicht gespeicherten Zeichnungen aus dem lokalen Zwischenspeicher
 * (z. B. nach einem Absturz). „Öffnen“ lädt die Datei über den gemerkten Handle; die Zeichnungen
 * werden dann automatisch wiederhergestellt.
 */
export class RecoveryList {
  constructor(
    private readonly host: HTMLElement,
    private readonly open: (source: DocumentSource) => void,
  ) {}

  async refresh(): Promise<void> {
    let entries: RecoveryEntry[];
    try {
      entries = await listRecovery();
    } catch {
      entries = [];
    }
    if (entries.length === 0) {
      this.host.replaceChildren();
      return;
    }
    const items = entries.map((entry) => this.item(entry));
    this.host.replaceChildren(
      h(
        'section',
        { class: 'recovery' },
        h('h3', {}, 'Nicht gespeicherte Änderungen'),
        h('p', { class: 'hint' }, 'Diese Änderungen (Zeichnungen, Seiten) wurden noch nicht als Kopie gespeichert. Beim Öffnen werden sie wiederhergestellt.'),
        h('ul', {}, ...items),
      ),
    );
  }

  private item(entry: RecoveryEntry): HTMLLIElement {
    const time = new Date(entry.updated).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    const openButton = h('button', { type: 'button', class: 'btn', disabled: !entry.handle }, 'Öffnen');
    if (!entry.handle) openButton.title = 'Die Datei bitte selbst öffnen – die Zeichnungen werden dann wiederhergestellt.';
    openButton.addEventListener('click', () => void this.openEntry(entry));
    const discardButton = h('button', { type: 'button', class: 'btn' }, 'Verwerfen');
    discardButton.addEventListener('click', () => {
      if (!window.confirm(`Die nicht gespeicherten Änderungen in „${entry.name}“ endgültig verwerfen?`)) return;
      void deleteRecovery(entry.key).finally(() => void this.refresh());
    });
    return h(
      'li',
      {},
      h('span', { class: 'recovery-name', title: entry.name }, entry.name),
      h('span', { class: 'recovery-time' }, time),
      openButton,
      discardButton,
    );
  }

  private async openEntry(entry: RecoveryEntry): Promise<void> {
    const handle = entry.handle;
    if (!handle) return;
    try {
      const descriptor = { mode: 'read' } as const;
      if (handle.queryPermission && (await handle.queryPermission(descriptor)) !== 'granted') {
        if (!handle.requestPermission || (await handle.requestPermission(descriptor)) !== 'granted') return;
      }
      const file = await handle.getFile();
      this.open({ name: file.name, file, handle });
    } catch (error) {
      console.error(error);
      showToast(`„${entry.name}“ ist nicht mehr verfügbar (verschoben oder gelöscht?).`, 'error');
    }
  }
}
