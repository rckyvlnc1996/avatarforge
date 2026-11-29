import { describe, expect, it } from 'vitest';
import { composeLegs, composeUpper, TSHIRT_RECT, type ComposeCtx } from './compose';

function recorder() {
  const calls: string[] = [];
  const ctx: ComposeCtx = {
    fillStyle: '',
    fillRect: (x, y, w, h) => calls.push(`fill ${String(ctx.fillStyle)} ${x},${y},${w},${h}`),
    drawImage: (img, x, y, w, h) => calls.push(`draw ${(img as unknown as { id: string }).id} ${x},${y},${w},${h}`),
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    beginPath: () => undefined,
    rect: () => calls.push('rect'),
    clip: () => calls.push('clip'),
  };
  return { ctx, calls };
}

const img = (id: string) => ({ id }) as unknown as CanvasImageSource;

describe('texture composition', () => {
  it('torso/arms: skin, then pants (clipped to the torso), then shirt, then T-shirt on the torso front', () => {
    const { ctx, calls } = recorder();
    composeUpper(ctx, '#c08060', { shirt: img('shirt'), pants: img('pants'), tshirt: img('tee') });
    const order = calls.filter((c) => !c.startsWith('rect'));
    expect(order).toEqual([
      'fill #c08060 0,0,585,559',
      'save',
      'clip',
      'draw pants 0,0,585,559',
      'restore',
      'draw shirt 0,0,585,559',
      `draw tee ${TSHIRT_RECT.x},${TSHIRT_RECT.y},${TSHIRT_RECT.w},${TSHIRT_RECT.h}`,
    ]);
    // The pants clip covers exactly the 6 torso faces.
    expect(calls.filter((c) => c === 'rect')).toHaveLength(6);
  });

  it('T-shirt goes on the torso front face', () => {
    expect(TSHIRT_RECT).toEqual({ x: 231, y: 74, w: 128, h: 128 });
  });

  it('legs: skin then pants; a shirt never reaches the legs', () => {
    const { ctx, calls } = recorder();
    composeLegs(ctx, '#ffffff', { shirt: img('shirt'), pants: img('pants') });
    expect(calls).toEqual(['fill #ffffff 0,0,585,559', 'draw pants 0,0,585,559']);
  });

  it('with no clothing, only skin is drawn', () => {
    const { ctx, calls } = recorder();
    composeUpper(ctx, '#123456', {});
    expect(calls).toEqual(['fill #123456 0,0,585,559']);
  });
});
