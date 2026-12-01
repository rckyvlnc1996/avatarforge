/**
 * Small helpers for drawing many template thumbnails without freezing a low-end phone:
 * - `IdleQueue` runs jobs one at a time and yields to the browser (requestIdleCallback, or a timeout where that's
 *   missing) before each job, so scrolling and taps stay responsive while ~180 cards fill in.
 * - `ObjectUrlLru` keeps the most recent object URLs and revokes the ones it evicts, so blobs don't pile up in memory.
 */

export class AbortedError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'AbortError';
  }
}

type IdleFn = (cb: () => void) => void;

/** Waits for an idle moment (max ~200 ms), falling back to a macrotask where requestIdleCallback is missing. */
export const yieldToIdle: IdleFn = (cb) => {
  const w = typeof window === 'undefined' ? undefined : (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number });
  if (w?.requestIdleCallback) w.requestIdleCallback(cb, { timeout: 200 });
  else setTimeout(cb, 16);
};

interface Entry {
  run: () => Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
  signal?: AbortSignal;
}

/** Runs jobs strictly one at a time, yielding before each; jobs whose signal is aborted before they start are skipped. */
export class IdleQueue {
  private readonly pending: Entry[] = [];
  private busy = false;
  /** Jobs that started (for tests and debugging). */
  started = 0;

  constructor(private readonly idle: IdleFn = yieldToIdle) {}

  get size() {
    return this.pending.length;
  }

  add<T>(job: () => Promise<T> | T, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(new AbortedError());
    return new Promise<T>((resolve, reject) => {
      const entry: Entry = { run: async () => job(), resolve: resolve as (v: unknown) => void, reject, signal };
      this.pending.push(entry);
      signal?.addEventListener(
        'abort',
        () => {
          const i = this.pending.indexOf(entry);
          if (i >= 0) {
            this.pending.splice(i, 1);
            reject(new AbortedError());
          }
        },
        { once: true },
      );
      this.pump();
    });
  }

  private pump() {
    if (this.busy || this.pending.length === 0) return;
    this.busy = true;
    this.idle(() => {
      const entry = this.pending.shift();
      if (!entry) {
        this.busy = false;
        return;
      }
      this.started++;
      entry
        .run()
        .then(entry.resolve, entry.reject)
        .finally(() => {
          this.busy = false;
          this.pump();
        });
    });
  }
}

/** Least-recently-used map of object URLs; evicted URLs are revoked. */
export class ObjectUrlLru {
  private readonly map = new Map<string, string>();

  constructor(
    private readonly max = 200,
    private readonly revoke: (url: string) => void = (u) => URL.revokeObjectURL(u),
  ) {}

  get size() {
    return this.map.size;
  }

  get(key: string): string | undefined {
    const url = this.map.get(key);
    if (url === undefined) return undefined;
    // Re-insert to mark as most recently used.
    this.map.delete(key);
    this.map.set(key, url);
    return url;
  }

  set(key: string, url: string) {
    const old = this.map.get(key);
    if (old !== undefined) {
      this.map.delete(key);
      if (old !== url) this.revoke(old);
    }
    this.map.set(key, url);
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value as string;
      const u = this.map.get(oldest)!;
      this.map.delete(oldest);
      this.revoke(u);
    }
  }

  clear() {
    for (const u of this.map.values()) this.revoke(u);
    this.map.clear();
  }
}
