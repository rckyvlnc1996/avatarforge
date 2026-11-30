import { describe, expect, it } from 'vitest';
import { CLASSIC_TEMPLATE, getRegion, partBounds, placementTargets, regionAt, regionLabel } from './geometry';

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('classic template geometry (official Roblox layout)', () => {
  const regions = CLASSIC_TEMPLATE.regions;

  it('is the 585×559 canvas with 18 faces (6 torso + 6 per limb)', () => {
    expect(CLASSIC_TEMPLATE.width).toBe(585);
    expect(CLASSIC_TEMPLATE.height).toBe(559);
    expect(regions).toHaveLength(18);
    expect(new Set(regions.map((r) => r.id)).size).toBe(18);
    for (const part of ['torso', 'right', 'left'] as const) {
      expect(regions.filter((r) => r.part === part).map((r) => r.face).sort()).toEqual(['B', 'D', 'F', 'L', 'R', 'U']);
    }
  });

  it('keeps every face inside the canvas and none overlap', () => {
    for (const r of regions) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(585);
      expect(r.y + r.h).toBeLessThanOrEqual(559);
    }
    for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) expect(overlaps(regions[i]!, regions[j]!)).toBe(false);
  });

  it('matches the sizes in Roblox’s documentation', () => {
    for (const r of regions) {
      const size = `${r.w}x${r.h}`;
      if (r.part === 'torso') {
        if (r.face === 'F' || r.face === 'B') expect(size).toBe('128x128');
        else if (r.face === 'U' || r.face === 'D') expect(size).toBe('128x64');
        else expect(size).toBe('64x128');
      } else if (r.face === 'U' || r.face === 'D') expect(size).toBe('64x64');
      else expect(size).toBe('64x128');
    }
  });

  it('pins the measured coordinates of key faces', () => {
    expect(getRegion('torso-F')).toMatchObject({ x: 231, y: 74 });
    expect(getRegion('right-L')).toMatchObject({ x: 19, y: 355 });
    expect(getRegion('left-R')).toMatchObject({ x: 506, y: 355 });
    expect(getRegion('left-D')).toMatchObject({ x: 308, y: 485 });
  });

  it('finds the face under a point and labels it for shirts and pants', () => {
    expect(regionAt(300, 100)?.id).toBe('torso-F');
    expect(regionAt(229, 100)).toBeUndefined(); // 2 px gap between faces
    expect(regionAt(5, 5)).toBeUndefined();
    const arm = getRegion('left-U')!;
    expect(regionLabel(arm, 'shirt')).toBe('Left arm top');
    expect(regionLabel(arm, 'pants')).toBe('Left leg top');
  });

  it('offers whole-part and per-face placement targets for templates only', () => {
    expect(placementTargets('tshirt', { width: 512, height: 512 })).toHaveLength(1);
    const targets = placementTargets('shirt', { width: 585, height: 559 });
    expect(targets).toHaveLength(1 + 3 + 18);
    expect(partBounds('torso')).toEqual({ x: 165, y: 8, w: 390, h: 260 });
    expect(partBounds('right')).toEqual({ x: 19, y: 289, w: 262, h: 260 });
  });
});

describe('pants waist area', () => {
  it('keeps the lower ~32% of torso sides, the whole Down face and the legs; nothing of the Up face', async () => {
    const { pantsAllowedRect, PANTS_WAIST_Y, abovePantsWaist } = await import('./geometry');
    const f = getRegion('torso-F')!;
    expect(PANTS_WAIST_Y).toBe(f.y + 87);
    expect(pantsAllowedRect(f)).toEqual({ x: f.x, y: PANTS_WAIST_Y, w: f.w, h: f.y + f.h - PANTS_WAIST_Y });
    expect(pantsAllowedRect(getRegion('torso-U')!)).toBeNull();
    expect(pantsAllowedRect(getRegion('torso-D')!)).toMatchObject({ h: 64 });
    expect(pantsAllowedRect(getRegion('left-F')!)).toMatchObject({ h: 128 });
    expect(abovePantsWaist(f.x + 5, f.y + 5)).toBe(true);
    expect(abovePantsWaist(f.x + 5, PANTS_WAIST_Y + 1)).toBe(false);
  });
});
