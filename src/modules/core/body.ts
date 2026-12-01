/**
 * Game character body (schema v10): the `body` field of a projectType 'body' project, made in the Body Morph Studio
 * (src/modules/body). An ORIGINAL stylised blocky character for the creator's own Roblox games, not a Marketplace
 * avatar body. Lives in core so loading a project can validate it; the studio's presets and helpers stay in the body
 * module.
 */

/** Add-ons drawn with existing 3D Accessory Studio parts (shown in the studio, not part of the body export). */
export const BODY_ADDONS = ['cat-ears', 'horns', 'tail'] as const;
export type BodyAddon = (typeof BODY_ADDONS)[number];

export interface LimbShape {
  /** Length in studs. */
  length: number;
  /** Width and depth in studs. */
  thickness: number;
}

export interface BodyShape {
  headWidth: number;
  headHeight: number;
  headDepth: number;
  torsoWidth: number;
  torsoHeight: number;
  torsoDepth: number;
  rightArm: LimbShape;
  leftArm: LimbShape;
  rightLeg: LimbShape;
  leftLeg: LimbShape;
  /** Extra gap between the torso and each arm (studs; negative tucks the arms in). */
  shoulders: number;
  /** Distance of each leg's centre from the middle (studs). */
  hips: number;
  /** Edge rounding (studs). 0 = sharp blocks. */
  bevel: number;
}

/** Clothing projects shown on the body (ids of classic-clothing projects). */
export interface BodyWear {
  shirtId: string | null;
  pantsId: string | null;
  tshirtId: string | null;
}

export interface BodyDesign {
  shape: BodyShape;
  /** Left and right sliders move together. */
  symmetry: boolean;
  skin: string;
  addons: BodyAddon[];
  wear: BodyWear;
}

export type ShapeKey = Exclude<keyof BodyShape, 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg'>;

export interface Range {
  min: number;
  max: number;
  step: number;
}

/**
 * Slider limits. Part sizes stay inside the per-part bounding boxes of Roblox's character body specifications
 * (https://create.roblox.com/docs/art/characters/specifications, checked 2026-12-01): Head 0.5–3 on each axis, Torso
 * 0.4–4 wide / 0.65–4 tall / 0.4–4 deep, Arm and Leg 0.15–2 thick and 0.5–4.5 long. A game character doesn't have to
 * follow them, but it keeps shapes Studio-friendly.
 */
export const SHAPE_RANGES: Record<ShapeKey, Range> = {
  headWidth: { min: 0.5, max: 3, step: 0.05 },
  headHeight: { min: 0.5, max: 3, step: 0.05 },
  headDepth: { min: 0.5, max: 3, step: 0.05 },
  torsoWidth: { min: 0.4, max: 4, step: 0.05 },
  torsoHeight: { min: 0.65, max: 4, step: 0.05 },
  torsoDepth: { min: 0.4, max: 4, step: 0.05 },
  shoulders: { min: -0.3, max: 1, step: 0.05 },
  hips: { min: 0.1, max: 1.5, step: 0.05 },
  bevel: { min: 0, max: 0.5, step: 0.01 },
};

export const LIMB_RANGES: Record<keyof LimbShape, Range> = {
  length: { min: 0.5, max: 4.5, step: 0.05 },
  thickness: { min: 0.15, max: 2, step: 0.05 },
};

export const DEFAULT_SKIN = '#e0ac69';

const limb = (length: number, thickness: number): LimbShape => ({ length, thickness });

/** The classic blocky avatar. */
export const DEFAULT_SHAPE: BodyShape = {
  headWidth: 1.2,
  headHeight: 1.2,
  headDepth: 1.2,
  torsoWidth: 2,
  torsoHeight: 2,
  torsoDepth: 1,
  rightArm: limb(2, 1),
  leftArm: limb(2, 1),
  rightLeg: limb(2, 1),
  leftLeg: limb(2, 1),
  shoulders: 0,
  hips: 0.5,
  bevel: 0,
};

/** Clamps to the range and snaps to its step. */
export function clampToRange(v: unknown, r: Range, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const x = Math.min(r.max, Math.max(r.min, v));
  return Number((Math.round(x / r.step) * r.step).toFixed(3));
}

function clampLimb(raw: unknown, fallback: LimbShape): LimbShape {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof LimbShape, unknown>>;
  return { length: clampToRange(o.length, LIMB_RANGES.length, fallback.length), thickness: clampToRange(o.thickness, LIMB_RANGES.thickness, fallback.thickness) };
}

/** Every value inside its range; unknown or broken values fall back to the classic body. */
export function clampShape(raw: unknown): BodyShape {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_SHAPE };
  for (const k of Object.keys(SHAPE_RANGES) as ShapeKey[]) out[k] = clampToRange(o[k], SHAPE_RANGES[k], DEFAULT_SHAPE[k]);
  out.rightArm = clampLimb(o.rightArm, DEFAULT_SHAPE.rightArm);
  out.leftArm = clampLimb(o.leftArm, DEFAULT_SHAPE.leftArm);
  out.rightLeg = clampLimb(o.rightLeg, DEFAULT_SHAPE.rightLeg);
  out.leftLeg = clampLimb(o.leftLeg, DEFAULT_SHAPE.leftLeg);
  return out;
}

export function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
}

const idOrNull = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 100) : null);

/** The classic body with default skin, nothing worn. */
export function emptyBody(): BodyDesign {
  return { shape: clampShape(DEFAULT_SHAPE), symmetry: true, skin: DEFAULT_SKIN, addons: [], wear: { shirtId: null, pantsId: null, tshirtId: null } };
}

/** Validates a stored body design, repairing broken values (never throws). */
export function normalizeBody(raw: unknown): BodyDesign {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const wear = (o.wear && typeof o.wear === 'object' ? o.wear : {}) as Record<string, unknown>;
  const addons = Array.isArray(o.addons) ? o.addons.filter((a): a is BodyAddon => (BODY_ADDONS as readonly unknown[]).includes(a)) : [];
  return {
    shape: clampShape(o.shape),
    symmetry: o.symmetry !== false,
    skin: isHexColor(o.skin) ? o.skin : DEFAULT_SKIN,
    addons: [...new Set(addons)],
    wear: { shirtId: idOrNull(wear.shirtId), pantsId: idOrNull(wear.pantsId), tshirtId: idOrNull(wear.tshirtId) },
  };
}
