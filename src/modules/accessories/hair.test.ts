import { describe, expect, it } from 'vitest';
import { HAIR_PART_KINDS, HAIR_RANGES, type AccessoryPart, type HairPartKind, type HairShape } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { edgeReport, signedVolume } from './mesh';
import { MAX_TRIANGLES } from './limits';
import { HAIR_TONE, STYLE_BUDGET } from './hair';
import { buildPartGeometry, createPart, PART_KINDS, triangleCount } from './parts';

const BOX = ATTACHMENTS.HairAttachment.box;

/** Every combination of slider extremes that matters for size and triangles. */
function extremes(kind: HairPartKind): AccessoryPart[] {
  const base = createPart(kind);
  const [, hiCount] = PART_KINDS[kind].countRange ?? [1, 1];
  const [loCount] = PART_KINDS[kind].countRange ?? [1, 1];
  const out: AccessoryPart[] = [];
  const keys = Object.keys(HAIR_RANGES) as (keyof HairShape)[];
  for (const count of [loCount, hiCount]) {
    for (const pick of [0, 1, 2, 3]) {
      const hair = { ...base.hair! };
      for (const [i, k] of keys.entries()) {
        const [lo, hi] = HAIR_RANGES[k];
        hair[k] = pick === 0 ? hi : pick === 1 ? lo : (i + pick) % 2 ? hi : lo;
      }
      out.push({ ...base, count, hair });
    }
  }
  return out;
}


describe('hair kinds', () => {
  it('has at least 22 styles plus the scalp base, all on HairAttachment', () => {
    expect(HAIR_PART_KINDS.length).toBeGreaterThanOrEqual(23);
    for (const kind of HAIR_PART_KINDS) expect(PART_KINDS[kind].group).toBe('hair');
  });

  it.each(HAIR_PART_KINDS.map((k) => [k]))('%s stays under the triangle budget and inside the hair box at extreme sliders', (kind) => {
    for (const part of extremes(kind)) {
      const geo = buildPartGeometry(part);
      const tris = triangleCount(geo);
      expect(tris).toBeGreaterThan(20);
      expect(tris).toBeLessThanOrEqual(STYLE_BUDGET);
      expect(tris).toBeLessThan(MAX_TRIANGLES);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      expect(bb.min.x).toBeGreaterThanOrEqual(BOX.x[0]);
      expect(bb.max.x).toBeLessThanOrEqual(BOX.x[1]);
      expect(bb.min.y).toBeGreaterThanOrEqual(BOX.y[0]);
      expect(bb.max.y).toBeLessThanOrEqual(BOX.y[1]);
      expect(bb.min.z).toBeGreaterThanOrEqual(BOX.z[0]);
      expect(bb.max.z).toBeLessThanOrEqual(BOX.z[1]);
      // Closed and facing outward: a positive enclosed volume.
      expect(signedVolume(geo)).toBeGreaterThan(0);
      expect(edgeReport(geo).openEdges).toBe(0);
      expect(geo.getAttribute(HAIR_TONE).itemSize).toBe(3);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
      geo.dispose();
    }
  });
});

describe('hair colours in the export', () => {
  it('paints two-tone roots → tips, shading and highlight streaks into the texture, and the hair check uses the Hair size box', async () => {
    const { bakeAccessory, exportAccessoryGlb, readGlbHeader } = await import('./exportGlb');
    const { runChecks } = await import('./limits');
    const d = {
      attachment: 'HairAttachment' as const,
      palette: { primary: '#000000', secondary: '#000000', accent: '#000000' },
      parts: [createPart('hair-cap'), createPart('hair-long')],
      hairColor: { root: '#000000', tip: '#ff0000', highlight: '#00ff00' },
      glowColor: { core: '#ffffff', edge: null },
    };
    const baked = bakeAccessory(d)!;
    expect(baked.geometry.getAttribute(HAIR_TONE)).toBeUndefined();
    expect(baked.geometry.getAttribute('color')).toBeUndefined();
    const { size } = baked.layout;
    const is = baked.layout.islands[1]!;
    expect(is.kind).toBe('hair');
    const px = (fu: number, fv: number) => {
      const o = (Math.round(is.y + fv * (is.h - 1)) * size + Math.round(is.x + fu * (is.w - 1))) * 4;
      return [...baked.image.pixels.slice(o, o + 3)] as [number, number, number];
    };
    expect(px(0, 0.2)).toEqual([0, 0, 0]); // black roots
    const [r, g] = px(1, 0.3);
    expect(r).toBeGreaterThan(200); // red tips
    expect(g).toBeLessThan(40);
    expect(px(0, 0.75)[1]).toBeGreaterThan(150); // green streaks (upper half)
    // The lighter band near the top of each clump (shade ≈ 0.85) is brighter than its underside.
    expect(px(0.5, 0.45 * 0.85)[0]).toBeGreaterThan(px(0.5, 0.05)[0]);
    expect(baked.image.mask).toBeNull();
    baked.geometry.dispose();

    const checks = runChecks(d);
    expect(checks.find((c) => c.id === 'size')?.detail).toMatch(/Hair on a Classic-size body: 3 × 5 × 3.5 studs/);
    expect(checks.filter((c) => c.status === 'fail')).toEqual([]);
    const blob = await exportAccessoryGlb(d);
    expect(readGlbHeader(await blob.arrayBuffer()).magic).toBe('glTF');
  });
});
