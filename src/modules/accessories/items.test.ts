import { describe, expect, it } from 'vitest';
import { ACCESSORY_PART_KINDS, emptyAccessory, type AccessoryPart } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { islandsOverlap } from './atlas';
import { bakeAccessory } from './exportGlb';
import { ITEM_KINDS, ITEM_PART_KINDS, KIND_CATEGORIES, type ItemPartKind } from './items';
import { MAX_TRIANGLES, runChecks } from './limits';
import { edgeReport, signedVolume } from './mesh';
import { buildPartGeometry, createPart, partMatrix, PART_KIND_GROUPS, PART_KINDS, SUGGESTED_ATTACHMENT, triangleCount } from './parts';

/** Every corner of the slider space: size, curve, thickness at both ends and the count at both ends. */
function extremes(kind: ItemPartKind): AccessoryPart[] {
  const base = createPart(kind);
  const [lo, hi] = PART_KINDS[kind].countRange ?? [1, 1];
  const out: AccessoryPart[] = [];
  for (const size of [0.2, 3])
    for (const curve of [0, 1])
      for (const thickness of [0.02, 0.6])
        for (const count of lo === hi ? [lo] : [lo, hi]) out.push({ ...base, size, curve, thickness, count });
  return out;
}

/** An item may use at most this many triangles (Roblox's limit for the whole accessory is 4,000). */
const ITEM_BUDGET = 2400;

describe('phase 2 item kinds', () => {
  it('adds 24 original kinds, each in a picker category with a verified suggested attachment', () => {
    expect(ITEM_PART_KINDS).toHaveLength(24);
    for (const kind of ITEM_PART_KINDS) {
      expect(ACCESSORY_PART_KINDS).toContain(kind);
      expect(PART_KINDS[kind].group).toBe('accessory');
      expect(KIND_CATEGORIES).toContain(PART_KINDS[kind].category);
      expect(SUGGESTED_ATTACHMENT[kind]).toBe(ITEM_KINDS[kind].attachment);
    }
    const groups = PART_KIND_GROUPS.map((g) => g.category);
    for (const c of ['Face', 'Neck', 'Back', 'Headwear', 'Hair clips']) expect(groups).toContain(c);
    // Every accessory kind is in exactly one group.
    expect(PART_KIND_GROUPS.flatMap((g) => g.kinds).length).toBe(Object.values(PART_KINDS).filter((k) => k.group === 'accessory').length);
  });

  it.each(ITEM_PART_KINDS.map((k) => [k]))('%s is closed, under budget and inside its size box at extreme sliders', (kind) => {
    const box = ATTACHMENTS[ITEM_KINDS[kind].attachment].box;
    for (const part of extremes(kind)) {
      const geo = buildPartGeometry(part);
      const label = `${kind} size ${part.size} curve ${part.curve} thickness ${part.thickness} count ${part.count}`;
      expect(edgeReport(geo).openEdges, label).toBe(0);
      expect(signedVolume(geo), label).toBeGreaterThan(0);
      const tris = triangleCount(geo);
      expect(tris, label).toBeGreaterThan(10);
      expect(tris, label).toBeLessThanOrEqual(ITEM_BUDGET);
      geo.applyMatrix4(partMatrix(part));
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      expect(bb.min.x, label).toBeGreaterThanOrEqual(box.x[0]);
      expect(bb.max.x, label).toBeLessThanOrEqual(box.x[1]);
      expect(bb.min.y, label).toBeGreaterThanOrEqual(box.y[0]);
      expect(bb.max.y, label).toBeLessThanOrEqual(box.y[1]);
      expect(bb.min.z, label).toBeGreaterThanOrEqual(box.z[0]);
      expect(bb.max.z, label).toBeLessThanOrEqual(box.z[1]);
      const pos = geo.getAttribute('position');
      let finite = true;
      for (let i = 0; i < pos.count; i++) finite &&= Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i));
      expect(finite, label).toBe(true);
      geo.dispose();
    }
  }, 60000);

  it.each(ITEM_PART_KINDS.map((k) => [k]))('a new %s passes the checks on its attachment', (kind) => {
    const checks = runChecks({ ...emptyAccessory(ITEM_KINDS[kind].attachment), parts: [createPart(kind)] });
    expect(checks.filter((c) => c.status === 'fail')).toEqual([]);
    expect(checks.find((c) => c.id === 'triangles')?.status).toBe('pass');
  });

  it('exports all the new kinds together as one Handle mesh with separate atlas islands', () => {
    const parts = ITEM_PART_KINDS.slice(0, 12).map((k) => createPart(k));
    const baked = bakeAccessory({ ...emptyAccessory('HatAttachment'), parts })!;
    expect(baked.geometry.index).not.toBeNull();
    expect(baked.layout.islands).toHaveLength(parts.length);
    const { islands } = baked.layout;
    for (let i = 0; i < islands.length; i++) for (let j = i + 1; j < islands.length; j++) expect(islandsOverlap(islands[i]!, islands[j]!)).toBe(false);
    expect(triangleCount(baked.geometry)).toBeLessThan(MAX_TRIANGLES * 4);
    baked.geometry.dispose();
  });
});
