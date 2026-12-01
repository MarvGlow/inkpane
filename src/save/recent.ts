import { dbDelete, dbGetAll, dbPut } from './app-db';

/** Höchstens so viele Einträge zeigt „Zuletzt geöffnet“ */
export const MAX_RECENT = 10;

/**
 * Ein zuletzt geöffnetes PDF. Gemerkt wird nur der Datei-Handle (kein Inhalt); Edge fragt beim
 * ersten Öffnen nach einem Neustart einmal nach der Leseberechtigung.
 */
export interface RecentEntry {
  key: string;
  name: string;
  /** Zeitpunkt des letzten Öffnens (ms) */
  opened: number;
  /** Von Inkpane gespeicherte Kopie (mit bearbeitbaren Zeichnungen)? */
  copy: boolean;
  handle: FileSystemFileHandle;
}

/** Vergleicht zwei Handles (in Edge: `isSameEntry`) */
export type SameEntry = (a: FileSystemFileHandle, b: FileSystemFileHandle) => Promise<boolean>;

const sameEntry: SameEntry = (a, b) => a.isSameEntry(b).catch(() => false);

/**
 * Neue Liste nach dem Öffnen von `entry`: neueste oben, dieselbe Datei nur einmal (der alte
 * Eintrag wird ersetzt), höchstens `max` Einträge. Gibt auch die wegfallenden Schlüssel zurück.
 */
export async function mergeRecent(
  list: readonly RecentEntry[],
  entry: RecentEntry,
  same: SameEntry = sameEntry,
  max = MAX_RECENT,
): Promise<{ list: RecentEntry[]; removed: string[] }> {
  const removed: string[] = [];
  const kept: RecentEntry[] = [];
  for (const old of [...list].sort((a, b) => b.opened - a.opened)) {
    if (old.key === entry.key || (await same(old.handle, entry.handle))) removed.push(old.key);
    else kept.push(old);
  }
  const next = [entry, ...kept];
  for (const dropped of next.splice(max)) removed.push(dropped.key);
  return { list: next, removed: removed.filter((key) => key !== entry.key) };
}

export async function listRecent(): Promise<RecentEntry[]> {
  const all = await dbGetAll<RecentEntry>('recent');
  return all.sort((a, b) => b.opened - a.opened);
}

/** Merkt sich ein geöffnetes PDF (nur mit Datei-Handle möglich). */
export async function rememberRecent(name: string, handle: FileSystemFileHandle, copy: boolean): Promise<void> {
  const entry: RecentEntry = { key: crypto.randomUUID(), name, opened: Date.now(), copy, handle };
  const { removed } = await mergeRecent(await listRecent(), entry);
  await dbPut('recent', entry);
  for (const key of removed) await dbDelete('recent', key);
}

export function forgetRecent(key: string): Promise<void> {
  return dbDelete('recent', key);
}
