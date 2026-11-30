import { describe, expect, it } from 'vitest';
import { drawTemplateGuide, TSHIRT_GUIDE_HINT } from './render';

/** Records method calls (name + args) on a fake 2D context. */
function recorder() {
  const calls: { op: string; args: unknown[] }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, key: string) {
      if (key in t) return t[key];
      return (...args: unknown[]) => calls.push({ op: key, args });
    },
    set(t, key: string, v) {
      t[key] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('template guide', () => {
  it('T-shirt: a torso silhouette around the square and the “shown on the front of the torso” hint', () => {
    const { ctx, calls } = recorder();
    drawTemplateGuide(ctx, 'tshirt', { width: 512, height: 512 }, 1);
    const texts = calls.filter((c) => c.op === 'fillText').map((c) => c.args[0]);
    expect(texts).toContain(TSHIRT_GUIDE_HINT);
    expect(TSHIRT_GUIDE_HINT).toBe('This square is shown on the front of the torso');
    // The silhouette reaches outside the square on both sides (shoulders/sleeves).
    const xs = calls.filter((c) => c.op === 'lineTo').map((c) => c.args[0] as number);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(512);
    expect(calls.some((c) => c.op === 'strokeRect')).toBe(true);
  });
});
