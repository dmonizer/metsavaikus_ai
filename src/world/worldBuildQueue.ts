// At most one build can be stale when the camera moves. Queued work is replaced
// with the latest plan, and results are keyed by world coordinates, never by mesh slot.
export class WorldBuildQueue<Job extends { key: string; priority: number }, Result> {
  private worker: Worker | null = null;
  private queue: Job[] = [];
  private active: Job | undefined;
  private waiters: Array<() => void> = [];

  constructor(
    open: () => Worker,
    init: object,
    private readonly cached: (key: string) => boolean,
    private readonly accept: (job: Job, data: Result) => void,
  ) {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = open();
      this.worker = worker;
      worker.onerror = worker.onmessageerror = () => this.dispose();
      worker.onmessage = ({ data }: MessageEvent<Result | null>) => {
        if (!this.worker) return;
        if (!data || !this.active) {
          this.dispose();
          return;
        }
        if (!this.cached(this.active.key)) this.accept(this.active, data);
        this.active = undefined;
        this.next();
      };
      worker.postMessage(init);
    } catch {
      this.dispose();
    }
  }

  get available(): boolean { return this.worker !== null; }

  schedule(jobs: Job[]): void {
    if (!this.worker) return;
    this.queue = jobs.sort((a, b) => b.priority - a.priority);
    if (!this.active) this.next();
  }

  whenIdle(): Promise<void> {
    if (!this.active) return Promise.resolve();
    return new Promise(resolve => this.waiters.push(resolve));
  }

  private next(): void {
    while (this.worker && this.queue.length) {
      const job = this.queue.pop()!;
      if (this.cached(job.key)) continue;
      this.active = job;
      try {
        this.worker.postMessage(job);
      } catch {
        this.dispose();
      }
      return;
    }
    for (const resolve of this.waiters) resolve();
    this.waiters.length = 0;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.queue.length = 0;
    this.active = undefined;
    this.next();
  }
}
