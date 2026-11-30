import { describe, expect, it } from 'vitest';
import { TabList } from './tab-list';

const ids = (list: TabList<{ id: string }>) => list.all.map((t) => t.id);

describe('TabList', () => {
  it('fügt neue Tabs rechts vom aktiven ein und aktiviert sie', () => {
    const list = new TabList<{ id: string }>();
    list.add({ id: 'a' });
    list.add({ id: 'b' });
    list.activate('a');
    list.add({ id: 'c' });
    expect(ids(list)).toEqual(['a', 'c', 'b']);
    expect(list.active?.id).toBe('c');
  });

  it('aktiviert beim Schließen den rechten, sonst den linken Nachbarn', () => {
    const list = new TabList<{ id: string }>();
    for (const id of ['a', 'b', 'c']) list.add({ id });
    list.activate('b');
    list.remove('b');
    expect(list.active?.id).toBe('c');
    list.remove('c');
    expect(list.active?.id).toBe('a');
    list.remove('a');
    expect(list.active).toBeNull();
  });

  it('lässt den aktiven Tab, wenn ein anderer geschlossen wird', () => {
    const list = new TabList<{ id: string }>();
    for (const id of ['a', 'b', 'c']) list.add({ id });
    list.remove('a');
    expect(list.active?.id).toBe('c');
    expect(list.remove('x')).toBeUndefined();
  });

  it('wechselt zyklisch zwischen Tabs', () => {
    const list = new TabList<{ id: string }>();
    for (const id of ['a', 'b', 'c']) list.add({ id });
    expect(list.cycle(1)?.id).toBe('a');
    expect(list.cycle(-1)?.id).toBe('c');
  });
});
