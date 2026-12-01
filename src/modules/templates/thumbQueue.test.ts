import { describe, expect, it, vi } from 'vitest';
import { IdleQueue, ObjectUrlLru } from './thumbQueue';

/** Manual idle scheduler: callbacks run only when the test calls `tick()`. */
function manualIdle() {
  const waiting: (() => void)[] = [];
  return {
    idle: (cb: () => void) => void waiting.push(cb),
    tick: async () => {
      const cb = waiting.shift();
      cb?.();
      // Let the job's promise chain settle.
      for (let i = 0; i < 5; i++) await Promise.resolve();
      return Boolean(cb);
    },
    get waiting() {
      return waiting.length;
    },
  };
}

describe('IdleQueue', () => {
  it('runs one job at a time and yields to the idle scheduler before each', async () => {
    const idle = manualIdle();
    const q = new IdleQueue(idle.idle);
    let running = 0;
    let maxRunning = 0;
    const order: number[] = [];
    const job = (n: number) => async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await Promise.resolve();
      order.push(n);
      running--;
      return n;
    };
    const results = [q.add(job(1)), q.add(job(2)), q.add(job(3))];
    // Nothing runs until the browser is idle.
    expect(q.started).toBe(0);
    expect(idle.waiting).toBe(1);
    await idle.tick();
    expect(order).toEqual([1]);
    // The next job waits for another idle slice.
    expect(q.started).toBe(1);
    await idle.tick();
    await idle.tick();
    expect(await Promise.all(results)).toEqual([1, 2, 3]);
    expect(maxRunning).toBe(1);
  });

  it('skips jobs cancelled before they start (card unmounted)', async () => {
    const idle = manualIdle();
    const q = new IdleQueue(idle.idle);
    const a = vi.fn(() => 'a');
    const b = vi.fn(() => 'b');
    const ctrl = new AbortController();
    const pa = q.add(a);
    const pb = q.add(b, ctrl.signal);
    ctrl.abort();
    await expect(pb).rejects.toMatchObject({ name: 'AbortError' });
    await idle.tick();
    await idle.tick();
    expect(await pa).toBe('a');
    expect(b).not.toHaveBeenCalled();
    expect(q.size).toBe(0);
    await expect(q.add(b, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('keeps going after a failing job', async () => {
    const idle = manualIdle();
    const q = new IdleQueue(idle.idle);
    const bad = q.add(() => {
      throw new Error('boom');
    });
    const good = q.add(() => 7);
    await idle.tick();
    await idle.tick();
    await expect(bad).rejects.toThrow('boom');
    expect(await good).toBe(7);
  });
});

describe('ObjectUrlLru', () => {
  it('evicts the least recently used URL and revokes it', () => {
    const revoke = vi.fn();
    const lru = new ObjectUrlLru(2, revoke);
    lru.set('a', 'blob:a');
    lru.set('b', 'blob:b');
    expect(lru.get('a')).toBe('blob:a'); // a is now most recent
    lru.set('c', 'blob:c');
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:b');
    expect(lru.get('b')).toBeUndefined();
    expect(lru.size).toBe(2);
  });

  it('revokes a replaced URL and everything on clear', () => {
    const revoke = vi.fn();
    const lru = new ObjectUrlLru(5, revoke);
    lru.set('a', 'blob:a1');
    lru.set('a', 'blob:a2');
    expect(revoke).toHaveBeenCalledWith('blob:a1');
    lru.set('b', 'blob:b');
    lru.clear();
    expect(revoke).toHaveBeenCalledWith('blob:a2');
    expect(revoke).toHaveBeenCalledWith('blob:b');
    expect(lru.size).toBe(0);
  });

  it('holds about 200 entries by default without thrashing', () => {
    const revoke = vi.fn();
    const lru = new ObjectUrlLru(undefined, revoke);
    for (let i = 0; i < 200; i++) lru.set(`k${i}`, `blob:${i}`);
    expect(revoke).not.toHaveBeenCalled();
    lru.set('k200', 'blob:200');
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:0');
  });
});
