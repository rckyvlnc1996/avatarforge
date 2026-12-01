import { describe, expect, it } from 'vitest';
import { ACCESSORY_PART_KINDS, AURA_RANGES, HAIR_RANGES, minPartCount, PART_RANGES, type AccessoryPart, type AccessoryPartKind, type AuraShape, type HairShape } from '../core/schema';
import { edgeReport, weld } from './mesh';
import { buildPartGeometry, createPart, measureParts, PART_KINDS } from './parts';
import { ACCESSORY_PRESETS } from './presets';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three';

/** Small seeded PRNG (mulberry32), so the sampled slider combinations are the same on every run. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Slider combinations for one kind: every slider at its minimum, every slider at its maximum, every count, and 18 seeded samples
 * where each slider is at its minimum, its maximum or a random value in between (a third each), so corners mix.
 */
function sliderCombos(kind: AccessoryPartKind, samples = 18): AccessoryPart[] {
  const base = createPart(kind);
  const [cLo, cHi] = PART_KINDS[kind].countRange ?? [1, 1];
  const countRange: [number, number] = [Math.max(minPartCount(kind), cLo), cHi];
  const ranges: Record<'size' | 'curve' | 'thickness', readonly [number, number]> = { size: PART_RANGES.size, curve: PART_RANGES.curve, thickness: PART_RANGES.thickness };
  const make = (pick: (r: readonly [number, number], int?: boolean) => number): AccessoryPart => {
    const part: AccessoryPart = { ...base, size: pick(ranges.size), curve: pick(ranges.curve), thickness: pick(ranges.thickness), count: pick(countRange, true) };
    if (base.hair) {
      const hair = { ...base.hair };
      for (const k of Object.keys(HAIR_RANGES) as (keyof HairShape)[]) hair[k] = pick(HAIR_RANGES[k]);
      part.hair = hair;
    }
    if (base.aura) {
      const aura = { ...base.aura };
      for (const k of Object.keys(AURA_RANGES) as (keyof AuraShape)[]) aura[k] = pick(AURA_RANGES[k]);
      part.aura = aura;
    }
    return part;
  };
  const rand = rng([...kind].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7));
  const out = [make(([lo]) => lo), make(([, hi]) => hi)];
  // Every count the slider allows, other sliders at their defaults (a hair-bob with 14 ridges once opened at the pole).
  for (let c = countRange[0]; c <= countRange[1]; c++) out.push({ ...base, count: c });
  for (let i = 0; i < samples; i++) {
    out.push(
      make(([lo, hi], int) => {
        const r = rand();
        const v = r < 1 / 3 ? lo : r < 2 / 3 ? hi : lo + rand() * (hi - lo);
        return int ? Math.round(v) : v;
      }),
    );
  }
  return out;
}

describe('closed meshes', () => {
  it('welds a box into 8 corners with no open edges', () => {
    const box = new BoxGeometry(1, 1, 1, 2, 2, 2);
    const g = weld(box);
    expect(g.getAttribute('position').count).toBe(26);
    expect(edgeReport(g)).toEqual({ openEdges: 0, nonManifoldEdges: 0 });
    // Removing one side of the box (its last two triangles) leaves a square hole: 4 open edges.
    const flat = new BoxGeometry(1, 1, 1).toNonIndexed();
    const holed = new BufferGeometry().setAttribute('position', new Float32BufferAttribute((flat.getAttribute('position').array as Float32Array).slice(0, 30 * 3), 3));
    expect(edgeReport(weld(holed)).openEdges).toBe(4);
  });

  it.each(ACCESSORY_PART_KINDS.map((k) => [k]))('a new %s part is watertight', (kind) => {
    const geo = buildPartGeometry(createPart(kind));
    expect(edgeReport(geo).openEdges).toBe(0);
    geo.dispose();
  });

  it.each(ACCESSORY_PART_KINDS.map((k) => [k]))('%s stays watertight at slider extremes (all min, all max, every count, 18 seeded mixes)', (kind) => {
    for (const part of sliderCombos(kind)) {
      const geo = buildPartGeometry(part);
      const sliders = JSON.stringify({ size: part.size, curve: part.curve, count: part.count, thickness: part.thickness, hair: part.hair, aura: part.aura });
      expect(edgeReport(geo).openEdges, sliders).toBe(0);
      geo.dispose();
    }
  });

  it.each(ACCESSORY_PRESETS.map((p) => [p.id, p] as const))('preset %s has no open edges', (_id, p) => {
    for (const m of measureParts(p.design.parts)) expect(m.openEdges).toBe(0);
  });
});
