import { describe, expect, it } from 'vitest';
import { AURA_PART_KINDS, AURA_RANGES, emptyAccessory, type AccessoryPart, type AuraPartKind, type AuraShape } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { edgeReport, signedVolume } from './mesh';
import { AURA_ATTACHMENT, AURA_BUDGET, AURA_TONE, auraVertexColors } from './aura';
import { bakeAccessory } from './exportGlb';
import { MAX_TRIANGLES, runChecks } from './limits';
import { buildPartGeometry, createPart, PART_KINDS, SUGGESTED_ATTACHMENT, triangleCount } from './parts';

/** Slider extremes that matter for size and triangles (count, size and thickness at both ends, shape sliders mixed). */
function extremes(kind: AuraPartKind): AccessoryPart[] {
  const base = createPart(kind);
  const [lo, hi] = PART_KINDS[kind].countRange ?? [1, 1];
  const keys = Object.keys(AURA_RANGES) as (keyof AuraShape)[];
  const out: AccessoryPart[] = [];
  for (const count of [lo, hi]) {
    for (const [size, thickness] of [
      [3, 0.6],
      [0.2, 0.02],
    ] as const) {
      for (const pick of [0, 1, 2, 3]) {
        const aura = { ...base.aura! };
        for (const [i, k] of keys.entries()) aura[k] = pick === 0 ? 1 : pick === 1 ? 0 : (i + pick) % 2 ? 1 : 0;
        out.push({ ...base, count, size, thickness, aura });
      }
    }
  }
  return out;
}


describe('aura kinds', () => {
  it('has ten glowing kinds on verified body attachments', () => {
    expect(AURA_PART_KINDS).toHaveLength(10);
    for (const kind of AURA_PART_KINDS) {
      expect(PART_KINDS[kind].group).toBe('aura');
      expect(PART_KINDS[kind].defaults.material).toBe('emissive');
      expect(SUGGESTED_ATTACHMENT[kind]).toBe(AURA_ATTACHMENT[kind]);
      expect(['BodyBackAttachment', 'WaistBackAttachment', 'WaistFrontAttachment', 'NeckAttachment']).toContain(AURA_ATTACHMENT[kind]);
    }
  });

  it.each(AURA_PART_KINDS.map((k) => [k]))('%s stays under the triangle budget and inside its size box at extreme sliders', (kind) => {
    const box = ATTACHMENTS[AURA_ATTACHMENT[kind]].box;
    for (const part of extremes(kind)) {
      const geo = buildPartGeometry(part);
      const tris = triangleCount(geo);
      expect(tris).toBeGreaterThan(20);
      expect(tris).toBeLessThanOrEqual(AURA_BUDGET);
      expect(tris).toBeLessThan(MAX_TRIANGLES);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      expect(bb.min.x).toBeGreaterThanOrEqual(box.x[0]);
      expect(bb.max.x).toBeLessThanOrEqual(box.x[1]);
      expect(bb.min.y).toBeGreaterThanOrEqual(box.y[0]);
      expect(bb.max.y).toBeLessThanOrEqual(box.y[1]);
      expect(bb.min.z).toBeGreaterThanOrEqual(box.z[0]);
      expect(bb.max.z).toBeLessThanOrEqual(box.z[1]);
      expect(signedVolume(geo)).toBeGreaterThan(0);
      expect(edgeReport(geo).openEdges).toBe(0);
      expect(geo.getAttribute(AURA_TONE).itemSize).toBe(1);
      const pos = geo.getAttribute('position');
      let finite = true;
      for (let i = 0; i < pos.count; i++) finite &&= Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i));
      expect(finite).toBe(true);
      geo.dispose();
    }
  }, 30000);

  it('a single aura part at max sliders passes the triangle and size checks on its attachment', () => {
    for (const kind of AURA_PART_KINDS) {
      const part = extremes(kind)[4]!; // max count, max size and thickness, all shape sliders at 1
      const checks = runChecks({ ...emptyAccessory(AURA_ATTACHMENT[kind]), parts: [part] });
      expect(checks.find((c) => c.id === 'triangles')?.status, kind).toBe('pass');
      expect(checks.find((c) => c.id === 'size')?.status, kind).not.toBe('fail');
    }
  });
});

describe('aura glow colours', () => {
  it('paints core → edge into the export texture (no vertex colours)', () => {
    const d = { ...emptyAccessory('WaistBackAttachment'), parts: [createPart('aura-flame-ring')], glowColor: { core: '#000000', edge: '#ff0000' } };
    const baked = bakeAccessory(d)!;
    expect(baked.geometry.getAttribute(AURA_TONE)).toBeUndefined();
    expect(baked.geometry.getAttribute('color')).toBeUndefined();
    const is = baked.layout.islands[0]!;
    const px = (x: number) => {
      const o = ((is.y + (is.h >> 1)) * baked.layout.size + x) * 4;
      return [...baked.image.pixels.slice(o, o + 3)];
    };
    expect(px(is.x)).toEqual([0, 0, 0]); // core
    expect(px(is.x + is.w - 1)).toEqual([255, 0, 0]); // edge
    expect(baked.image.mask).not.toBeNull(); // auras glow: the emissive mask is included
    baked.geometry.dispose();
  });

  it('one colour when there is no edge colour', () => {
    const geo = buildPartGeometry(createPart('aura-stars'));
    const c = auraVertexColors(geo, { core: '#ffffff', edge: null });
    expect(Math.min(...c)).toBeCloseTo(1, 5);
    geo.dispose();
  });
});

describe('covers too much of the avatar', () => {
  it('warns for a huge, dense flame ring but not for a modest one', () => {
    const huge: AccessoryPart = { ...createPart('aura-flame-ring'), size: 3, count: 24, thickness: 0.6, aura: { spread: 0.2, height: 1, twist: 0, taper: 0 } };
    const checks = runChecks({ ...emptyAccessory('WaistBackAttachment'), parts: [huge] });
    const cover = checks.find((c) => c.id === 'coverage');
    expect(cover?.status).toBe('warn');
    expect(cover?.detail).toMatch(/AvatarForge estimate/);

    const modest = runChecks({ ...emptyAccessory('WaistBackAttachment'), parts: [createPart('aura-flame-ring')] });
    expect(modest.find((c) => c.id === 'coverage')?.status).toBe('pass');
  });

  it('is only listed for auras or when something covers too much', () => {
    expect(runChecks({ ...emptyAccessory('HatAttachment'), parts: [createPart('cap')] }).find((c) => c.id === 'coverage')).toBeUndefined();
  });
});
