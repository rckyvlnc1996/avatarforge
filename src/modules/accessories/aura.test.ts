import { describe, expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { AURA_PART_KINDS, AURA_RANGES, emptyAccessory, type AccessoryPart, type AuraPartKind, type AuraShape } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { AURA_ATTACHMENT, AURA_BUDGET, AURA_TONE, auraVertexColors } from './aura';
import { buildAccessoryGeometry } from './exportGlb';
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
  it('writes core → edge vertex colours into the export', () => {
    const d = { ...emptyAccessory('WaistBackAttachment'), parts: [createPart('aura-flame-ring')], glowColor: { core: '#000000', edge: '#ff0000' } };
    const geo = buildAccessoryGeometry(d)!;
    expect(geo.getAttribute(AURA_TONE)).toBeUndefined();
    const col = geo.getAttribute('color');
    let darkest = 3;
    let reddest = 0;
    for (let i = 0; i < col.count; i++) {
      darkest = Math.min(darkest, col.getX(i) + col.getY(i) + col.getZ(i));
      reddest = Math.max(reddest, col.getX(i) - col.getY(i));
    }
    expect(darkest).toBeLessThan(0.01);
    expect(reddest).toBeGreaterThan(0.9);
    geo.dispose();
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
