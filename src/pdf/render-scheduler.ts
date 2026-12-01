/** Ein Renderauftrag. `run` soll bei Abbruch über `signal` möglichst schnell enden. */
export interface RenderJob {
  key: string;
  run(signal: AbortSignal): Promise<void>;
}

/** Warteschlangen in absteigender Priorität: Seiten, scharfe Ausschnitte bei hohem Zoom, Miniaturen. */
export type RenderLane = 'main' | 'detail' | 'thumbs';
const LANES: RenderLane[] = ['main', 'detail', 'thumbs'];

/**
 * Führt Renderaufträge nacheinander aus (der PDF.js-Worker arbeitet ohnehin seriell).
 * Jede Spur wird bei jedem Aufruf von `setJobs` komplett ersetzt; ein laufender Auftrag,
 * der nicht mehr gewünscht ist, wird abgebrochen. Seitenansicht geht vor Miniaturen.
 */
export class RenderScheduler {
  private readonly queues = new Map<RenderLane, RenderJob[]>(LANES.map((lane) => [lane, []]));
  private running: { lane: RenderLane; key: string; controller: AbortController } | null = null;
  private destroyed = false;

  constructor(private readonly onError: (error: unknown) => void = () => undefined) {}

  setJobs(lane: RenderLane, jobs: RenderJob[]): void {
    if (this.destroyed) return;
    const running = this.running;
    const stillWanted = running?.lane === lane && jobs.some((j) => j.key === running.key);
    this.queues.set(
      lane,
      jobs.filter((j) => !(stillWanted && j.key === running?.key)),
    );
    if (running?.lane === lane && !stillWanted) running.controller.abort();
    this.pump();
  }

  get busy(): boolean {
    return this.running !== null;
  }

  destroy(): void {
    this.destroyed = true;
    for (const lane of LANES) this.queues.set(lane, []);
    this.running?.controller.abort();
  }

  private pump(): void {
    if (this.running || this.destroyed) return;
    for (const lane of LANES) {
      const job = this.queues.get(lane)!.shift();
      if (!job) continue;
      const controller = new AbortController();
      this.running = { lane, key: job.key, controller };
      job
        .run(controller.signal)
        .catch((error: unknown) => {
          if (!controller.signal.aborted) this.onError(error);
        })
        .finally(() => {
          this.running = null;
          this.pump();
        });
      return;
    }
  }
}
