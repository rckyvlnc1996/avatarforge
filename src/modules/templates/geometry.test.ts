import { describe, expect, it } from 'vitest';
import { CLASSIC_TEMPLATE, getRegion, partBounds, placementTargets, regionAt, regionLabel } from './geometry';

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('classic template geometry (official Roblox layout)', () => {
  const regs = CLASSIC_TEMPLATE.regions;

  it('is 585×559 with 18 faces: torso, right limb and left limb × 6 faces', () => {
    expect(CLASSIC_TEMPLATE.width).toBe(585);
    expect(CLASSIC_TEMPLATE.height).toBe(559);
    expect(regs).toHaveLength(18);
    for (const part of ['torso', 'right', 'left'] as const) {
      expect(regs.filter((r) => r.part === part).map((r) => r.face).sort()).toEqual(['B', 'D', 'F', 'L', 'R', 'U']);
    }
    expect(new Set(regs.map((r) => r.id)).size).toBe(18);
  });

  it('uses the sizes from the Roblox docs', () => {
    for (const r of regs) {
      const size = `${r.w}x${r.h}`;
      if (r.part === 'torso') {
        expect(size).toBe(r.face === 'F' || r.face === 'B' ? '128x128' : r.face === 'U' || r.face === 'D' ? '128x64' : '64x128');
      } else {
        expect(size).toBe(r.face === 'U' || r.face === 'D' ? '64x64' : '64x128');
      }
    }
  });

  it('keeps every face inside the canvas with no overlaps', () => {
    for (const r of regs) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(585);
      expect(r.y + r.h).toBeLessThanOrEqual(559);
    }
    for (let i = 0; i < regs.length; i++) for (let j = i + 1; j < regs.length; j++) expect(overlaps(regs[i]!, regs[j]!)).toBe(false);
  });

  it('matches the measured official positions', () => {
    expect(getRegion('torso-F')).toMatchObject({ x: 231, y: 74, w: 128, h: 128 });
    expect(getRegion('right-L')).toMatchObject({ x: 19, y: 355 });
    expect(getRegion('left-R')).toMatchObject({ x: 506, y: 355 });
  });

  it('finds the face under a point and labels it for shirts and pants', () => {
    expect(regionAt(300, 100)?.id).toBe('torso-F');
    expect(regionAt(5, 5)).toBeUndefined();
    expect(regionLabel(getRegion('right-U')!, 'shirt')).toBe('Right arm top');
    expect(regionLabel(getRegion('left-F')!, 'pants')).toBe('Left leg front');
  });

  it('builds part bounds and placement targets', () => {
    expect(partBounds('torso')).toEqual({ x: 165, y: 8, w: 390, h: 260 });
    expect(placementTargets('tshirt', { width: 512, height: 512 })).toHaveLength(1);
    expect(placementTargets('shirt', { width: 585, height: 559 })).toHaveLength(1 + 3 + 18);
  });
});
