import { describe, expect, it } from 'vitest';
import { RenderScheduler, type RenderJob } from './render-scheduler';

/** Auftrag, der erst endet, wenn der Test ihn freigibt (oder er abgebrochen wird). */
function controllableJob(key: string, log: string[]) {
  let finish!: () => void;
  const job: RenderJob = {
    key,
    run: (signal) =>
      new Promise<void>((resolve) => {
        log.push(`start ${key}`);
        finish = () => {
          log.push(`done ${key}`);
          resolve();
        };
        signal.addEventListener('abort', () => {
          log.push(`abort ${key}`);
          resolve();
        });
      }),
  };
  return { job, finish: () => finish() };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('RenderScheduler', () => {
  it('führt Aufträge nacheinander aus, Seitenansicht vor Miniaturen', async () => {
    const log: string[] = [];
    const scheduler = new RenderScheduler();
    const a = controllableJob('a', log);
    const t = controllableJob('t', log);
    const b = controllableJob('b', log);
    scheduler.setJobs('thumbs', [t.job]);
    scheduler.setJobs('main', [a.job, b.job]);
    // `t` lief bereits an, bevor die Hauptaufträge kamen
    expect(log).toEqual(['start t']);
    t.finish();
    await tick();
    expect(log).toEqual(['start t', 'done t', 'start a']);
    a.finish();
    await tick();
    b.finish();
    await tick();
    expect(log).toEqual(['start t', 'done t', 'start a', 'done a', 'start b', 'done b']);
  });

  it('bricht laufende Aufträge ab, die nicht mehr gebraucht werden', async () => {
    const log: string[] = [];
    const scheduler = new RenderScheduler();
    const a = controllableJob('a', log);
    const b = controllableJob('b', log);
    scheduler.setJobs('main', [a.job]);
    scheduler.setJobs('main', [b.job]);
    await tick();
    expect(log).toEqual(['start a', 'abort a', 'start b']);
  });

  it('lässt einen weiterhin gewünschten Auftrag weiterlaufen und startet ihn nicht doppelt', async () => {
    const log: string[] = [];
    const scheduler = new RenderScheduler();
    const a = controllableJob('a', log);
    scheduler.setJobs('main', [a.job]);
    scheduler.setJobs('main', [controllableJob('a', log).job]);
    a.finish();
    await tick();
    expect(log).toEqual(['start a', 'done a']);
    expect(scheduler.busy).toBe(false);
  });

  it('meldet Fehler, aber keine Abbrüche', async () => {
    const errors: unknown[] = [];
    const scheduler = new RenderScheduler((e) => errors.push(e));
    scheduler.setJobs('main', [{ key: 'x', run: () => Promise.reject(new Error('kaputt')) }]);
    await tick();
    expect(errors).toHaveLength(1);
  });
});
