import { describe, expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { HAIR_PART_KINDS, HAIR_RANGES, type AccessoryPart, type HairPartKind, type HairShape } from '../core/schema';
import { ATTACHMENTS } from './attachments';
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

function signedVolume(geo: BufferGeometry): number {
  const p = geo.getAttribute('position');
  let v = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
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
      expect(geo.getAttribute(HAIR_TONE).itemSize).toBe(2);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
      geo.dispose();
    }
  });
});

describe('hair colours in the export', () => {
  it('writes two-tone vertex colours (roots → tips) and highlights, and the hair check uses the Hair size box', async () => {
    const { buildAccessoryGeometry, exportAccessoryGlb, readGlbHeader } = await import('./exportGlb');
    const { runChecks } = await import('./limits');
    const { Color } = await import('three');
    const d = {
      attachment: 'HairAttachment' as const,
      palette: { primary: '#000000', secondary: '#000000', accent: '#000000' },
      parts: [createPart('hair-cap'), createPart('hair-long')],
      hairColor: { root: '#000000', tip: '#ff0000', highlight: '#00ff00' },
      glowColor: { core: '#ffffff', edge: null },
    };
    const geo = buildAccessoryGeometry(d)!;
    expect(geo.getAttribute(HAIR_TONE)).toBeUndefined();
    const col = geo.getAttribute('color');
    let darkest = 1;
    let reddest = 0;
    let green = 0;
    for (let i = 0; i < col.count; i++) {
      darkest = Math.min(darkest, col.getX(i) + col.getY(i) + col.getZ(i));
      reddest = Math.max(reddest, col.getX(i) - col.getY(i));
      green = Math.max(green, col.getY(i));
    }
    expect(darkest).toBeLessThan(0.01); // black roots
    expect(reddest).toBeGreaterThan(0.9); // red tips (linear 1.0)
    expect(green).toBeGreaterThan(0.3); // highlight streaks
    expect(new Color('#ff0000').r).toBe(1);
    geo.dispose();

    const checks = runChecks(d);
    expect(checks.find((c) => c.id === 'size')?.detail).toMatch(/Hair on a Classic-size body: 3 × 5 × 3.5 studs/);
    expect(checks.filter((c) => c.status === 'fail')).toEqual([]);
    const blob = await exportAccessoryGlb(d, 'Hair');
    expect(readGlbHeader(await blob.arrayBuffer()).magic).toBe('glTF');
  });
});
