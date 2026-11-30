import { attachmentPoints, DEFAULT_DIMS, HEAD_ATTACHMENTS, type AttachmentName, type RigDims, type RigType } from './rig';
import type { Vec3 } from './uv';

/**
 * Roblox's avatar body scales, for the "Body" sheet of the 3D preview ("See how your clothing looks on the body shapes
 * players actually use"). Facts checked 2026-12-01, see docs/ROBLOX_REFERENCES.md → Avatar body scales:
 * - Ranges and steps: Roblox's public avatar rules (https://avatar.roblox.com/v1/avatar-rules, "scales"): height
 *   0.90–1.05, width 0.70–1.00, head 0.95–1.00, proportion 0–1, bodyType 0–1, all in 0.01 steps. There is no depth
 *   slider (depth isn't in that list).
 * - Meaning (HumanoidDescription docs): BodyType interpolates from the standard R15 shape (0) to "a taller and more
 *   slender body type" (1); Proportion is "how wide (0) or narrow (1)" and has no effect when BodyType is 0. Height /
 *   width / depth also scale accessories not attached to the head; HeadScale scales the head and its accessories.
 * - Scaling is for R15 characters (Roblox's 2016 "R15 Character Scaling" DevForum announcement; DevForum answers say R6
 *   ignores it). The Creator Docs pages don't state it for R6, so the app words it as "R6 bodies don't scale".
 *
 * How we draw it is OUR approximation: Roblox swaps in differently shaped meshes for Body Type / Proportions; on a
 * blocky body we only stretch boxes so clothing can be checked. Depth follows width (no official depth slider).
 */

export interface AvatarScales {
  height: number;
  width: number;
  head: number;
  proportion: number;
  bodyType: number;
}

export type ScaleKey = keyof AvatarScales;

export interface ScaleRange {
  min: number;
  max: number;
  step: number;
}

/** From https://avatar.roblox.com/v1/avatar-rules (checked 2026-12-01). */
export const SCALE_RANGES: Record<ScaleKey, ScaleRange> = {
  height: { min: 0.9, max: 1.05, step: 0.01 },
  width: { min: 0.7, max: 1, step: 0.01 },
  head: { min: 0.95, max: 1, step: 0.01 },
  proportion: { min: 0, max: 1, step: 0.01 },
  bodyType: { min: 0, max: 1, step: 0.01 },
};

export const SCALE_KEYS: readonly ScaleKey[] = ['height', 'width', 'head', 'proportion', 'bodyType'];

export const SCALE_LABELS: Record<ScaleKey, string> = {
  height: 'Height',
  width: 'Width',
  head: 'Head',
  proportion: 'Proportions',
  bodyType: 'Body Type',
};

/** Roblox's defaults (100 % height/width/head, 0 % proportions and body type). */
export const DEFAULT_SCALES: AvatarScales = { height: 1, width: 1, head: 1, proportion: 0, bodyType: 0 };

/** Clamps to the verified range and rounds to the 1 % step. Non-numbers fall back to the default. */
export function clampScale(key: ScaleKey, value: unknown): number {
  const { min, max, step } = SCALE_RANGES[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SCALES[key];
  const v = Math.min(max, Math.max(min, value));
  return Number((Math.round(v / step) * step).toFixed(2));
}

export function clampScales(raw: Partial<Record<ScaleKey, unknown>> | null | undefined): AvatarScales {
  const out = { ...DEFAULT_SCALES };
  for (const k of SCALE_KEYS) out[k] = clampScale(k, raw?.[k]);
  return out;
}

/** Which settings a rig ignores: R6 bodies don't scale at all. */
export function ignoredScales(rig: RigType): ScaleKey[] {
  return rig === 'R6' ? [...SCALE_KEYS] : [];
}

/** What actually applies on this rig (R6: Roblox's defaults). */
export function effectiveScales(rig: RigType, scales: AvatarScales): AvatarScales {
  return rig === 'R6' ? { ...DEFAULT_SCALES } : clampScales(scales);
}

export interface ScalePreset {
  id: string;
  label: string;
  note: string;
  scales: AvatarScales;
}

/** Shapes players commonly pick, all inside the verified ranges. "Wide" is the default width: Roblox caps width at 100 %. */
export const SCALE_PRESETS: ScalePreset[] = [
  { id: 'default', label: 'Default', note: '100 % height, width and head.', scales: DEFAULT_SCALES },
  { id: 'slim', label: 'Slim', note: 'Narrowest width (70 %), full height.', scales: { height: 1, width: 0.7, head: 1, proportion: 0, bodyType: 0 } },
  { id: 'wide', label: 'Wide', note: 'Full width (Roblox’s maximum is 100 %) with the shortest height.', scales: { height: 0.9, width: 1, head: 1, proportion: 0, bodyType: 0 } },
  { id: 'tall', label: 'Tall', note: 'Tallest height (105 %).', scales: { height: 1.05, width: 0.9, head: 0.95, proportion: 0, bodyType: 0 } },
  { id: 'mini', label: 'Small / Mini', note: 'The smallest Roblox allows: 90 % height, 70 % width, 95 % head.', scales: { height: 0.9, width: 0.7, head: 0.95, proportion: 0, bodyType: 0 } },
  { id: 'rthro', label: 'Rthro-ish', note: 'Body Type 100 %: taller and more slender (approximated on blocks).', scales: { height: 1, width: 1, head: 1, proportion: 0, bodyType: 1 } },
  { id: 'rthro-narrow', label: 'Rthro narrow', note: 'Body Type 100 % with narrow Proportions.', scales: { height: 1, width: 1, head: 1, proportion: 1, bodyType: 1 } },
];

const mul = (v: Vec3, x: number, y: number, z: number): Vec3 => [v[0] * x, v[1] * y, v[2] * z];

/**
 * Blocky body sizes for a set of scales (OUR approximation). Body Type stretches legs most (towards the 6–6.5 stud
 * "humanoid" height Roblox's avatar settings page mentions, from about 5 for classic) and makes the body and head a bit
 * slimmer; Proportions adds narrowness only when Body Type is above 0. Height scales y, width scales x and depth; the
 * head only follows Head (and Body Type).
 */
export function dimsForScales(rig: RigType, raw: AvatarScales): RigDims {
  const s = effectiveScales(rig, raw);
  const bt = s.bodyType;
  const narrow = bt * (0.1 + 0.1 * s.proportion);
  const limbNarrow = bt * (0.15 + 0.15 * s.proportion);
  const torso = mul(DEFAULT_DIMS.torso, s.width * (1 - narrow), s.height * (1 + 0.15 * bt), s.width * (1 - narrow));
  const arm = mul(DEFAULT_DIMS.rightArm, s.width * (1 - limbNarrow), s.height * (1 + 0.15 * bt), s.width * (1 - limbNarrow));
  const leg = mul(DEFAULT_DIMS.rightLeg, s.width * (1 - limbNarrow), s.height * (1 + 0.35 * bt), s.width * (1 - limbNarrow));
  const h = s.head * (1 - 0.15 * bt);
  return {
    head: mul(DEFAULT_DIMS.head, h, h, h),
    torso,
    rightArm: arm,
    leftArm: [...arm],
    rightLeg: leg,
    leftLeg: [...leg],
    shoulder: DEFAULT_DIMS.shoulder * s.width,
    hip: DEFAULT_DIMS.hip * s.width * (1 - limbNarrow),
  };
}

export interface AttachmentTransform {
  position: Vec3;
  /** Scale of the accessory: uniform for head attachments, per axis (width, height, depth) for the rest. */
  scale: Vec3;
}

/**
 * Where an accessory on `attachment` goes on a body of these sizes, and how much it grows or shrinks: head items
 * follow the head's size, the rest follow the torso (Roblox: HeadScale scales head accessories; height/width/depth
 * scale the others).
 */
export function attachmentTransform(attachment: AttachmentName, dims: RigDims): AttachmentTransform {
  const position = attachmentPoints(dims)[attachment];
  if (HEAD_ATTACHMENTS.has(attachment)) {
    const k = dims.head[0] / DEFAULT_DIMS.head[0];
    return { position, scale: [k, k, k] };
  }
  return {
    position,
    scale: [dims.torso[0] / DEFAULT_DIMS.torso[0], dims.torso[1] / DEFAULT_DIMS.torso[1], dims.torso[2] / DEFAULT_DIMS.torso[2]],
  };
}

/** "105 %" */
export function percent(v: number): string {
  return `${Math.round(v * 100)} %`;
}
