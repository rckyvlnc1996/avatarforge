import { describe, expect, it } from 'vitest';
import { PANTS_WAIST_Y } from '../templates/geometry';
import { drawTemplateGuide, PANTS_TORSO_LABEL, PANTS_TORSO_NOTE, TSHIRT_GUIDE_HINT } from './render';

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

  it('Pants: the torso block is labelled as the optional waist & belt area, with a waistline', () => {
    const { ctx, calls } = recorder();
    drawTemplateGuide(ctx, 'pants', { width: 585, height: 559 }, 1);
    const texts = calls.filter((c) => c.op === 'fillText').map((c) => c.args[0]);
    expect(texts).toContain(PANTS_TORSO_LABEL.toUpperCase());
    expect(texts).toContain(PANTS_TORSO_NOTE);
    expect(PANTS_TORSO_NOTE).toMatch(/optional — your shirt covers the top/);
    expect(texts).not.toContain('TORSO');
    expect(calls.some((c) => c.op === 'moveTo' && c.args[1] === PANTS_WAIST_Y)).toBe(true);
  });

  it('Shirt: the torso keeps its plain label and no waistline', () => {
    const { ctx, calls } = recorder();
    drawTemplateGuide(ctx, 'shirt', { width: 585, height: 559 }, 1);
    const texts = calls.filter((c) => c.op === 'fillText').map((c) => c.args[0]);
    expect(texts).toContain('TORSO');
    expect(texts).not.toContain(PANTS_TORSO_LABEL.toUpperCase());
  });
});
