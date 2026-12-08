import { h } from './dom';
import { showToast } from './toast';
import type { DocumentSource } from '../pdf/document';
import { deleteRecovery, listRecovery, type RecoveryEntry } from '../save/recovery';
import { pickPdfFiles } from './open-files';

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
    const known = entry.handle !== undefined || entry.created !== undefined;
    const openButton = h('button', { type: 'button', class: 'btn' }, known ? 'Öffnen' : 'Datei suchen …');
    // Ohne gemerkten Datei-Handle (z. B. per Drag & Drop aus der Download-Liste geöffnet) weiß
    // Inkpane nicht, wo die Datei liegt: Dann öffnet sich der Dateidialog
    openButton.title = known
      ? 'Datei öffnen; die Änderungen werden wiederhergestellt.'
      : `Inkpane kennt den Speicherort nicht. „${entry.name}“ bitte im Dateidialog auswählen – die Änderungen werden dann wiederhergestellt.`;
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
    // Neues Dokument ohne PDF: Inkpane hat die Grundlage selbst aufbewahrt
    const created = entry.created;
    if (created && created.file instanceof Blob && Array.isArray(created.plan)) {
      this.open({ name: created.name, file: created.file, created: { plan: created.plan } });
      return;
    }
    const handle = entry.handle;
    if (!handle) {
      await this.pickEntry(entry);
      return;
    }
    try {
      const descriptor = { mode: 'read' } as const;
      if (handle.queryPermission && (await handle.queryPermission(descriptor)) !== 'granted') {
        if (!handle.requestPermission || (await handle.requestPermission(descriptor)) !== 'granted') return;
      }
      const file = await handle.getFile();
      this.open({ name: file.name, file, handle });
    } catch (error) {
      console.error(error);
      showToast(`„${entry.name}“ ist nicht mehr verfügbar (verschoben oder gelöscht?). Bitte im Dateidialog auswählen.`, 'error');
      await this.pickEntry(entry);
    }
  }

  /** Datei im Dateidialog auswählen lassen; passt sie zum Eintrag, wird wiederhergestellt. */
  private async pickEntry(entry: RecoveryEntry): Promise<void> {
    let picked;
    try {
      picked = await pickPdfFiles();
    } catch (error) {
      console.error(error);
      return;
    }
    const source = picked.sources[0];
    if (!source) return;
    if (source.name !== entry.name) {
      showToast(`Ausgewählt wurde „${source.name}“, die Änderungen gehören zu „${entry.name}“. Sie bleiben in der Liste.`, 'info', 8000);
    }
    this.open(source);
  }
}
