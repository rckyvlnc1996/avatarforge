import { afterEach, describe, expect, it, vi } from 'vitest';

const rendererMock = vi.hoisted(() => ({ dispose: vi.fn(), forceContextLoss: vi.fn() }));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    setClearColor() {}
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose = rendererMock.dispose;
    forceContextLoss = rendererMock.forceContextLoss;
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { Vector3 } = await import('three');
  class FakeControls {
    target = new Vector3();
    enablePan = true;
    enableDamping = false;
    dampingFactor = 0;
    minDistance = 0;
    maxDistance = 0;
    addEventListener() {}
    removeEventListener() {}
    update() {
      return false;
    }
    dispose() {}
  }
  return { OrbitControls: FakeControls };
});

import { hasWebGL, resetWebGLProbe } from './flatten';
import { AvatarScene } from './scene';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetWebGLProbe();
  rendererMock.dispose.mockClear();
  rendererMock.forceContextLoss.mockClear();
});

describe('hasWebGL', () => {
  it('probes once, releases the probe context, and caches the answer', () => {
    const loseContext = vi.fn();
    const getExtension = vi.fn((name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null));
    const getContext = vi.fn(() => ({ getExtension }));
    const realCreate = document.createElement.bind(document);
    const create = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = realCreate(tag);
      if (tag === 'canvas') (el as HTMLCanvasElement).getContext = getContext as unknown as HTMLCanvasElement['getContext'];
      return el;
    }) as typeof document.createElement);

    expect(hasWebGL()).toBe(true);
    expect(hasWebGL()).toBe(true);
    expect(hasWebGL()).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('caches a negative answer too', () => {
    const getContext = vi.fn(() => null);
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = realCreate(tag);
      if (tag === 'canvas') (el as HTMLCanvasElement).getContext = getContext as unknown as HTMLCanvasElement['getContext'];
      return el;
    }) as typeof document.createElement);

    expect(hasWebGL()).toBe(false);
    expect(hasWebGL()).toBe(false);
    // webgl2 then webgl, once.
    expect(getContext).toHaveBeenCalledTimes(2);
  });
});

describe('AvatarScene.dispose', () => {
  it('disposes the renderer and forces the WebGL context to be lost, once', () => {
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const src = () => document.createElement('canvas');
    const scene = new AvatarScene(document.createElement('canvas'), { upper: src(), legs: src(), head: src() });
    scene.dispose();
    scene.dispose();
    expect(rendererMock.dispose).toHaveBeenCalledTimes(1);
    expect(rendererMock.forceContextLoss).toHaveBeenCalledTimes(1);
  });
});
