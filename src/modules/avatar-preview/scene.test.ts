import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  render: vi.fn(),
  ctorArgs: [] as { antialias?: boolean }[],
  ratios: [] as number[],
  /** Number of further update() calls that report camera movement (damping). */
  moving: 0,
  controls: null as null | { emit: (type: string) => void },
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    constructor(opts: { antialias?: boolean }) {
      h.ctorArgs.push(opts);
    }
    setClearColor() {}
    setPixelRatio(r: number) {
      h.ratios.push(r);
    }
    setSize() {}
    render = h.render;
    dispose() {}
    forceContextLoss() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { Vector3 } = await import('three');
  class FakeControls {
    target = new Vector3();
    enabled = true;
    enablePan = true;
    enableDamping = false;
    dampingFactor = 0;
    minDistance = 0;
    maxDistance = 0;
    private listeners = new Map<string, Set<() => void>>();
    constructor() {
      h.controls = this;
    }
    addEventListener(type: string, fn: () => void) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(fn);
    }
    removeEventListener(type: string, fn: () => void) {
      this.listeners.get(type)?.delete(fn);
    }
    emit(type: string) {
      for (const fn of this.listeners.get(type) ?? []) fn();
    }
    update() {
      if (h.moving > 0) {
        h.moving--;
        return true;
      }
      return false;
    }
    dispose() {}
  }
  return { OrbitControls: FakeControls };
});

import { AvatarScene, previewPixelRatio, wantsAntialias } from './scene';

let queue: FrameRequestCallback[] = [];
let nextId = 1;
/** Runs the frames that are pending right now (frames they request run on the next call). */
const flush = () => {
  const run = queue;
  queue = [];
  for (const cb of run) cb(0);
  return run.length;
};

beforeEach(() => {
  queue = [];
  h.render.mockClear();
  h.ctorArgs = [];
  h.ratios = [];
  h.moving = 0;
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((cb: FrameRequestCallback) => {
      queue.push(cb);
      return nextId++;
    }),
  );
  vi.stubGlobal(
    'cancelAnimationFrame',
    vi.fn(() => {
      queue = [];
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const make = () => {
  const src = () => document.createElement('canvas');
  return new AvatarScene(document.createElement('canvas'), { upper: src(), legs: src(), head: src() });
};

describe('AvatarScene on-demand loop', () => {
  it('renders once, then schedules no frames while idle', () => {
    const scene = make();
    expect(flush()).toBe(1);
    expect(h.render).toHaveBeenCalledTimes(1);
    expect(scene.isLooping).toBe(false);
    expect(flush()).toBe(0);
    expect(flush()).toBe(0);
    expect(h.render).toHaveBeenCalledTimes(1);
    scene.dispose();
  });

  it('resumes on invalidate (requestRender, resize, control change) with a single frame each', () => {
    const scene = make();
    flush();
    scene.requestRender();
    scene.requestRender();
    expect(queue).toHaveLength(1);
    flush();
    expect(h.render).toHaveBeenCalledTimes(2);
    scene.resize(100, 100);
    flush();
    h.controls!.emit('change');
    flush();
    expect(h.render).toHaveBeenCalledTimes(4);
    expect(flush()).toBe(0);
    scene.dispose();
  });

  it('keeps ticking during a gesture and while damping, then stops', () => {
    const scene = make();
    flush();
    h.controls!.emit('start');
    flush();
    flush();
    expect(scene.isLooping).toBe(true);
    h.moving = 2;
    h.controls!.emit('end');
    expect(flush()).toBe(1);
    expect(flush()).toBe(1);
    expect(flush()).toBe(1); // last tick: update() reports no movement
    expect(scene.isLooping).toBe(false);
    expect(flush()).toBe(0);
    scene.dispose();
  });

  it('schedules nothing while paused and renders again when resumed', () => {
    const scene = make();
    flush();
    scene.setPaused(true);
    scene.requestRender();
    expect(flush()).toBe(0);
    scene.setPaused(false);
    expect(flush()).toBe(1);
    expect(h.render).toHaveBeenCalledTimes(2);
    scene.dispose();
    scene.requestRender();
    expect(flush()).toBe(0);
  });
});

describe('pixel ratio policy', () => {
  it('caps at 1.5 and uses 1 on low-end phones', () => {
    expect(previewPixelRatio({ devicePixelRatio: 3, deviceMemory: 8, hardwareConcurrency: 8 })).toBe(1.5);
    expect(previewPixelRatio({ devicePixelRatio: 1.25, deviceMemory: 8, hardwareConcurrency: 8 })).toBe(1.25);
    expect(previewPixelRatio({ devicePixelRatio: 3, deviceMemory: 4, hardwareConcurrency: 8 })).toBe(1);
    expect(previewPixelRatio({ devicePixelRatio: 3, deviceMemory: 8, hardwareConcurrency: 4 })).toBe(1);
    expect(previewPixelRatio({ devicePixelRatio: 2 })).toBe(1.5);
    expect(previewPixelRatio({})).toBe(1);
  });

  it('turns antialiasing off at ratio ≥ 1.5', () => {
    expect(wantsAntialias(1)).toBe(true);
    expect(wantsAntialias(1.5)).toBe(false);
  });

  it('thumbnails can pass a fixed ratio (antialiased at 1)', () => {
    const src = () => document.createElement('canvas');
    const scene = new AvatarScene(document.createElement('canvas'), { upper: src(), legs: src(), head: src() }, { pixelRatio: 1 });
    expect(h.ratios[0]).toBe(1);
    expect(h.ctorArgs[0]?.antialias).toBe(true);
    scene.dispose();
  });
});
