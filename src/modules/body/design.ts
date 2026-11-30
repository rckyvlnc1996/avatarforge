import type { AccessoryPartKind } from '../core/schema';
import type { RigDims } from '../avatar-preview/rig';

/**
 * Body Morph Studio documents: an ORIGINAL stylised blocky character for the creator's own Roblox games (e.g. a
 * StarterCharacter after rigging in Studio). Not a Marketplace avatar body: publishing bodies needs rigging, cages, a
 * dynamic head and Roblox's bundle requirements (docs/ROBLOX_REFERENCES.md → Avatar bodies).
 *
 * Stored as versioned JSON in the body module's own IndexedDB database (store.ts), so the project schema in
 * core/schema.ts is unchanged. Bump BODY_DOC_VERSION and add a step to migrateBody() when the shape changes.
 */

export const BODY_DOC_VERSION = 1;

/** Add-ons drawn with existing 3D Accessory Studio parts (shown in the studio, not part of the body export). */
export const BODY_ADDONS = ['cat-ears', 'horns', 'tail'] as const satisfies readonly AccessoryPartKind[];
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

export interface BodyWear {
  shirtId: string | null;
  pantsId: string | null;
  tshirtId: string | null;
}

export interface BodyDesign {
  version: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  shape: BodyShape;
  /** Left and right sliders move together. */
  symmetry: boolean;
  skin: string;
  addons: BodyAddon[];
  /** Clothing projects shown on the body (classic clothing; UVs per part as on the avatar). */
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

export const SHAPE_LABELS: Record<ShapeKey, string> = {
  headWidth: 'Head width',
  headHeight: 'Head height',
  headDepth: 'Head depth',
  torsoWidth: 'Torso width',
  torsoHeight: 'Torso height',
  torsoDepth: 'Torso depth',
  shoulders: 'Shoulders',
  hips: 'Hips',
  bevel: 'Rounded edges',
};

export const DEFAULT_SKIN = '#e0ac69';
export const SKINS = ['#f3d2b3', '#e0ac69', '#c68642', '#8d5524', '#5a3825', '#a3a2a5', '#7dd3fc', '#86efac'];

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

export interface BodyPreset {
  id: string;
  label: string;
  icon: string;
  note: string;
  shape: BodyShape;
  skin?: string;
  addons: BodyAddon[];
}

const sym = (s: Omit<BodyShape, 'leftArm' | 'leftLeg'>): BodyShape => ({ ...s, leftArm: { ...s.rightArm }, leftLeg: { ...s.rightLeg } });

export const BODY_PRESETS: BodyPreset[] = [
  { id: 'classic', label: 'Classic', icon: '🧍', note: 'The standard blocky body.', shape: DEFAULT_SHAPE, addons: [] },
  {
    id: 'chibi',
    label: 'Chibi',
    icon: '🧸',
    note: 'Big head, tiny body.',
    shape: sym({ headWidth: 2.2, headHeight: 2, headDepth: 2, torsoWidth: 1.5, torsoHeight: 1.2, torsoDepth: 0.9, rightArm: limb(1.1, 0.7), rightLeg: limb(1, 0.7), shoulders: 0, hips: 0.4, bevel: 0.15 }),
    addons: [],
  },
  {
    id: 'hero',
    label: 'Hero',
    icon: '🦸',
    note: 'Broad shoulders, long legs.',
    shape: sym({ headWidth: 1.1, headHeight: 1.15, headDepth: 1.1, torsoWidth: 2.5, torsoHeight: 2.3, torsoDepth: 1.2, rightArm: limb(2.3, 0.95), rightLeg: limb(2.6, 1), shoulders: 0.05, hips: 0.55, bevel: 0.05 }),
    addons: [],
  },
  {
    id: 'tank',
    label: 'Tank',
    icon: '🛡️',
    note: 'Wide and heavy.',
    shape: sym({ headWidth: 1.1, headHeight: 1, headDepth: 1.1, torsoWidth: 3.4, torsoHeight: 2.4, torsoDepth: 1.8, rightArm: limb(2.3, 1.4), rightLeg: limb(1.7, 1.4), shoulders: 0.1, hips: 0.85, bevel: 0.08 }),
    addons: [],
  },
  {
    id: 'lanky',
    label: 'Lanky',
    icon: '🦒',
    note: 'Thin, with long arms and legs.',
    shape: sym({ headWidth: 1, headHeight: 1.1, headDepth: 1, torsoWidth: 1.4, torsoHeight: 2.4, torsoDepth: 0.75, rightArm: limb(3, 0.55), rightLeg: limb(3.4, 0.6), shoulders: 0.05, hips: 0.3, bevel: 0.03 }),
    addons: [],
  },
  {
    id: 'robot',
    label: 'Robot',
    icon: '🤖',
    note: 'Boxy head, sharp edges, wide stance.',
    skin: '#a3a2a5',
    shape: sym({ headWidth: 1.5, headHeight: 1.1, headDepth: 1.3, torsoWidth: 2.3, torsoHeight: 2, torsoDepth: 1.3, rightArm: limb(2.1, 0.8), rightLeg: limb(2, 0.9), shoulders: 0.2, hips: 0.6, bevel: 0 }),
    addons: [],
  },
  {
    id: 'animal',
    label: 'Animal',
    icon: '🐱',
    note: 'Rounded body with ears and a tail (made from 3D Accessory Studio parts).',
    skin: '#c68642',
    shape: sym({ headWidth: 1.6, headHeight: 1.4, headDepth: 1.4, torsoWidth: 1.7, torsoHeight: 1.6, torsoDepth: 1.1, rightArm: limb(1.6, 0.75), rightLeg: limb(1.5, 0.8), shoulders: 0, hips: 0.4, bevel: 0.25 }),
    addons: ['cat-ears', 'tail'],
  },
];

const clamp = (v: unknown, r: Range, fallback: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const x = Math.min(r.max, Math.max(r.min, v));
  return Number((Math.round(x / r.step) * r.step).toFixed(3));
};

function clampLimb(raw: unknown, fallback: LimbShape): LimbShape {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof LimbShape, unknown>>;
  return { length: clamp(o.length, LIMB_RANGES.length, fallback.length), thickness: clamp(o.thickness, LIMB_RANGES.thickness, fallback.thickness) };
}

/** Every value inside its range; unknown or broken values fall back to the classic body. */
export function clampShape(raw: unknown): BodyShape {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_SHAPE };
  for (const k of Object.keys(SHAPE_RANGES) as ShapeKey[]) out[k] = clamp(o[k], SHAPE_RANGES[k], DEFAULT_SHAPE[k]);
  out.rightArm = clampLimb(o.rightArm, DEFAULT_SHAPE.rightArm);
  out.leftArm = clampLimb(o.leftArm, DEFAULT_SHAPE.leftArm);
  out.rightLeg = clampLimb(o.rightLeg, DEFAULT_SHAPE.rightLeg);
  out.leftLeg = clampLimb(o.leftLeg, DEFAULT_SHAPE.leftLeg);
  return out;
}

/** Sets a limb value; with symmetry on, the other side follows. */
export function setLimb(shape: BodyShape, part: 'Arm' | 'Leg', side: 'right' | 'left', key: keyof LimbShape, value: number, symmetry: boolean): BodyShape {
  const v = clamp(value, LIMB_RANGES[key], DEFAULT_SHAPE.rightArm[key]);
  const next = { ...shape, rightArm: { ...shape.rightArm }, leftArm: { ...shape.leftArm }, rightLeg: { ...shape.rightLeg }, leftLeg: { ...shape.leftLeg } };
  const sides: ('right' | 'left')[] = symmetry ? ['right', 'left'] : [side];
  for (const s of sides) next[`${s}${part}`][key] = v;
  return next;
}

/** Turning symmetry on copies the right side to the left. */
export function mirrorRightToLeft(shape: BodyShape): BodyShape {
  return { ...shape, leftArm: { ...shape.rightArm }, leftLeg: { ...shape.rightLeg } };
}

/** The blocky rig sizes for this shape (avatar-preview/rig.ts). */
export function dimsFromShape(s: BodyShape): RigDims {
  const l = (x: LimbShape): [number, number, number] => [x.thickness, x.length, x.thickness];
  return {
    head: [s.headWidth, s.headHeight, s.headDepth],
    torso: [s.torsoWidth, s.torsoHeight, s.torsoDepth],
    rightArm: l(s.rightArm),
    leftArm: l(s.leftArm),
    rightLeg: l(s.rightLeg),
    leftLeg: l(s.leftLeg),
    shoulder: s.shoulders,
    hip: s.hips,
  };
}

export function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
}

export function newBodyDesign(name: string, preset: BodyPreset = BODY_PRESETS[0]!, now = new Date().toISOString()): BodyDesign {
  return {
    version: BODY_DOC_VERSION,
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 80) || 'My character',
    createdAt: now,
    updatedAt: now,
    shape: clampShape(preset.shape),
    symmetry: true,
    skin: preset.skin ?? DEFAULT_SKIN,
    addons: [...preset.addons],
    wear: { shirtId: null, pantsId: null, tshirtId: null },
  };
}

/** Applies a preset's shape, skin and add-ons, keeping name, ids and worn clothing. */
export function applyPreset(doc: BodyDesign, preset: BodyPreset): BodyDesign {
  return { ...doc, shape: clampShape(preset.shape), skin: preset.skin ?? doc.skin, addons: [...preset.addons], symmetry: true };
}

const idOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);

/**
 * Brings any stored body document up to BODY_DOC_VERSION and repairs broken values. Returns null when it isn't a body
 * document at all (no id). Version 1 is the first; later versions add steps here.
 */
export function migrateBody(raw: unknown): BodyDesign | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const now = new Date().toISOString();
  const wear = (o.wear && typeof o.wear === 'object' ? o.wear : {}) as Record<string, unknown>;
  const addons = Array.isArray(o.addons) ? o.addons.filter((a): a is BodyAddon => (BODY_ADDONS as readonly string[]).includes(a as string)) : [];
  return {
    version: BODY_DOC_VERSION,
    id: o.id,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.slice(0, 80) : 'My character',
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : now,
    shape: clampShape(o.shape),
    symmetry: o.symmetry !== false,
    skin: isHexColor(o.skin) ? o.skin : DEFAULT_SKIN,
    addons: [...new Set(addons)],
    wear: { shirtId: idOrNull(wear.shirtId), pantsId: idOrNull(wear.pantsId), tshirtId: idOrNull(wear.tshirtId) },
  };
}
