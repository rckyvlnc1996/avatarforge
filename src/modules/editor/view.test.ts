import { describe, expect, it } from 'vitest';
import { fitView, pinchView, toCanvas, toScreen, zoomAt } from './view';

describe('view transform', () => {
  it('fits and centres the design in the viewport', () => {
    const v = fitView({ width: 400, height: 800 }, { width: 585, height: 559 }, 0);
    expect(v.scale).toBeCloseTo(400 / 585);
    expect(toScreen(v, { x: 0, y: 0 }).x).toBeCloseTo(0);
    expect(toScreen(v, { x: 585 / 2, y: 559 / 2 }).y).toBeCloseTo(400);
  });

  it('keeps the pinched point under the fingers', () => {
    const v = { scale: 1, tx: 0, ty: 0 };
    const mid = { x: 100, y: 100 };
    const out = pinchView(v, mid, 100, { x: 120, y: 90 }, 200, 1);
    expect(out.scale).toBe(2);
    const anchor = toCanvas(v, mid);
    expect(toScreen(out, anchor)).toEqual({ x: 120, y: 90 });
  });

  it('clamps zoom', () => {
    const v = zoomAt({ scale: 1, tx: 0, ty: 0 }, { x: 0, y: 0 }, 1000, 1);
    expect(v.scale).toBe(16);
    expect(zoomAt(v, { x: 0, y: 0 }, 0.0001, 1).scale).toBe(0.25);
  });
});
