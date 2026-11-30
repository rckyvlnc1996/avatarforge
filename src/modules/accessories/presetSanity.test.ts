import { describe, expect, it } from 'vitest';
import { isAuraKind, isHairKind, type AccessoryPart } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { buildPartGeometry, partMatrix } from './parts';
import { ACCESSORY_PRESETS } from './presets';

/**
 * A geometric look over every preset (no renderer in Node): parts stay inside their size box, don't run deep into the
 * avatar's torso or arms (hats and hair may enclose the head: their hidden inner faces sit inside it on purpose), and
 * parts meant to be symmetric are.
 */
const BODY = {
  torso: { min: [-1, 2, -0.5], max: [1, 4.02, 0.5] },
  leftArm: { min: [1, 2, -0.5], max: [2, 4.02, 0.5] },
  rightArm: { min: [-2, 2, -0.5], max: [-1, 4.02, 0.5] },
};
/** How far (studs) a vertex may sit inside the body: a part resting on it, not cutting through it. */
const DEEP = 0.1;
const depthIn = (p: number[], b: { min: number[]; max: number[] }) => Math.min(...[0, 1, 2].map((k) => Math.min(p[k]! - b.min[k]!, b.max[k]! - p[k]!)));

/** Centred, unturned parts whose shape has no deliberate left/right bias. */
function meantSymmetric(p: AccessoryPart): boolean {
  if (p.position[0] !== 0 || p.rotation[1] !== 0 || p.rotation[2] !== 0) return false;
  if (isAuraKind(p.kind)) return p.kind === 'aura-rings' || p.kind === 'aura-flame-ring' || p.kind === 'aura-wings';
  if (isHairKind(p.kind)) return !!p.hair && p.hair.part === 0 && p.hair.fringe === 0 && !/side|undercut/.test(p.kind);
  return true;
}

describe('preset sanity', () => {
  it.each(ACCESSORY_PRESETS.map((p) => [p.id, p] as const))('%s sits on the avatar cleanly', (_id, preset) => {
    const att = ATTACHMENTS[preset.design.attachment];
    for (const part of preset.design.parts) {
      const geo = buildPartGeometry(part);
      geo.applyMatrix4(partMatrix(part));
      const pos = geo.getAttribute('position');
      let deep = 0;
      for (let i = 0; i < pos.count; i++) {
        const l = [pos.getX(i), pos.getY(i), pos.getZ(i)];
        expect(l[0]).toBeGreaterThanOrEqual(att.box.x[0]);
        expect(l[0]).toBeLessThanOrEqual(att.box.x[1]);
        expect(l[1]).toBeGreaterThanOrEqual(att.box.y[0]);
        expect(l[1]).toBeLessThanOrEqual(att.box.y[1]);
        expect(l[2]).toBeGreaterThanOrEqual(att.box.z[0]);
        expect(l[2]).toBeLessThanOrEqual(att.box.z[1]);
        const w = l.map((v, k) => v + att.position[k]!);
        if (Object.values(BODY).some((b) => depthIn(w, b) > DEEP)) deep++;
      }
      expect({ part: part.kind, deep }).toEqual({ part: part.kind, deep: 0 });
      if (meantSymmetric(part)) {
        geo.computeBoundingBox();
        const bb = geo.boundingBox!;
        expect(Math.abs(bb.min.x + bb.max.x)).toBeLessThan(isHairKind(part.kind) ? 0.08 : 0.05);
      }
      geo.dispose();
    }
  }, 60000);
});
