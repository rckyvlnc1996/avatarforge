import { Box3, Vector3 } from 'three';
import type { AccessoryDesign } from '../core/schema';
import { ATTACHMENTS, HEAD_BOX } from './attachments';
import { measureParts, type PartMeasure } from './parts';

/**
 * Live checks against Roblox's rigid accessory rules, from
 * https://create.roblox.com/docs/art/accessories/specifications and the Marketplace policy (checked 2026-11-30,
 * docs/ROBLOX_REFERENCES.md). These are a guide on this phone; Roblox Studio and moderation make the real decision.
 */
export const LIMITS_CHECKED = '2026-11-30';
/** "Rigid accessories can't exceed 4k triangles." */
export const MAX_TRIANGLES = 4000;
/** "Rigid accessory textures for Marketplace assets cannot exceed 2048x2048 resolution." */
export const MAX_TEXTURE_SIDE = 2048;
/** Warn when a value uses more than this share of its limit. */
const NEAR = 0.9;

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  id: 'parts' | 'triangles' | 'size' | 'head' | 'single-mesh' | 'texture' | 'emissive';
  status: CheckStatus;
  title: string;
  detail: string;
}

const AXES = ['x', 'y', 'z'] as const;
const AXIS_WORD = { x: 'wide', y: 'tall', z: 'deep' } as const;
const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

export function combinedBounds(measures: PartMeasure[]): Box3 {
  const box = new Box3();
  for (const m of measures) box.union(m.bounds);
  return box;
}

export function runChecks(design: AccessoryDesign, measures: PartMeasure[] = measureParts(design.parts)): CheckResult[] {
  const att = ATTACHMENTS[design.attachment];
  const results: CheckResult[] = [];
  if (measures.length === 0) {
    results.push({ id: 'parts', status: 'fail', title: 'No visible parts', detail: 'Add a part (or show a hidden one) to make an accessory.' });
    return results;
  }

  const triangles = measures.reduce((n, m) => n + m.triangles, 0);
  results.push({
    id: 'triangles',
    status: triangles > MAX_TRIANGLES ? 'fail' : triangles > MAX_TRIANGLES * NEAR ? 'warn' : 'pass',
    title: `Triangles: ${triangles.toLocaleString('en')} of ${MAX_TRIANGLES.toLocaleString('en')}`,
    detail:
      triangles > MAX_TRIANGLES
        ? 'Too detailed: Roblox rigid accessories can’t exceed 4,000 triangles. Remove parts or lower counts (points, feathers, smoothness).'
        : triangles > MAX_TRIANGLES * NEAR
          ? 'Close to Roblox’s 4,000-triangle limit for rigid accessories.'
          : 'Within Roblox’s 4,000-triangle limit for rigid accessories.',
  });

  const box = combinedBounds(measures);
  const size = box.getSize(new Vector3());
  const over: string[] = [];
  const near: string[] = [];
  for (const axis of AXES) {
    const [lo, hi] = att.box[axis];
    const min = box.min[axis];
    const max = box.max[axis];
    const allowed = hi - lo;
    const word = AXIS_WORD[axis];
    if (min < lo - 1e-6 || max > hi + 1e-6) {
      over.push(
        size[axis] > allowed
          ? `${fmt(size[axis])} studs ${word} (a ${att.assetType} may be ${fmt(allowed)})`
          : `too far ${axis === 'x' ? 'to the side' : axis === 'y' ? (max > hi ? 'up' : 'down') : max > hi ? 'forward' : 'back'} from the attachment point`,
      );
    } else if (Math.max(max / hi, min / lo) > NEAR) {
      near.push(word);
    }
  }
  const sizeText = `${fmt(size.x)} × ${fmt(size.y)} × ${fmt(size.z)} studs`;
  const note = `Limit for a ${att.assetType} on a Classic-size body: ${fmt(att.box.x[1] - att.box.x[0])} × ${fmt(att.box.y[1] - att.box.y[0])} × ${fmt(att.box.z[1] - att.box.z[0])} studs, measured from the attachment point.${att.approximate ? ` ${att.approximate}` : ''} Rthro-size bodies have different limits.`;
  results.push({
    id: 'size',
    status: over.length ? 'fail' : near.length ? 'warn' : 'pass',
    title: `Size: ${sizeText}`,
    detail: over.length ? `Too big: ${over.join('; ')}. ${note}` : near.length ? `Close to the limit (${near.join(', ')}). ${note}` : `Fits. ${note}`,
  });

  if (att.onHead) {
    // Bounds in world space on the preview avatar; must touch the head (with a small margin).
    const [ax, ay, az] = att.position;
    const world = box.clone().translate(new Vector3(ax, ay, az));
    const head = new Box3(new Vector3(...HEAD_BOX.min), new Vector3(...HEAD_BOX.max)).expandByScalar(0.08);
    const touches = world.intersectsBox(head);
    results.push({
      id: 'head',
      status: touches ? 'pass' : 'warn',
      title: touches ? 'Touches the head' : 'Doesn’t touch the head',
      detail: touches
        ? 'Roblox’s Marketplace policy says head attachment points must be on the visible surface of the head; here the attachment point is on the head.'
        : 'The shape floats away from the head. Roblox’s Marketplace policy doesn’t allow attachment points that float away from the visible head: keep the attachment on the head when you set it up in Studio, or move the shape down.',
    });
  }

  results.push({
    id: 'single-mesh',
    status: 'pass',
    title: measures.length === 1 ? 'One mesh' : `${measures.length} parts joined into one mesh`,
    detail: 'Roblox needs a rigid accessory to be a single mesh. The export joins all visible parts into one. Each part is a closed shape.',
  });

  results.push({
    id: 'texture',
    status: 'pass',
    title: 'Texture: none used',
    detail: `No image texture, so the ${MAX_TEXTURE_SIDE}×${MAX_TEXTURE_SIDE} Marketplace limit can’t be exceeded. Colours are saved as vertex colours; Roblox’s docs don’t say Studio keeps them, so plan to add a texture there or in Blender.`,
  });

  const emissive = design.parts.some((p) => p.visible && p.material === 'emissive');
  if (emissive) {
    results.push({
      id: 'emissive',
      status: 'warn',
      title: 'Glowing material',
      detail: 'The glow is a preview only and isn’t saved in the file. A glowing item needs an emissive mask set up in Studio, and Roblox charges 500 Robux to upload items with one (80 otherwise).',
    });
  }
  return results;
}

export function overallStatus(results: CheckResult[]): CheckStatus {
  if (results.some((r) => r.status === 'fail')) return 'fail';
  if (results.some((r) => r.status === 'warn')) return 'warn';
  return 'pass';
}
