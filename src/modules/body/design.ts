import { clampShape, clampToRange, DEFAULT_SHAPE, DEFAULT_SKIN, LIMB_RANGES, type BodyAddon, type BodyDesign, type BodyShape, type LimbShape, type ShapeKey } from '../core/body';
import type { RigDims } from '../avatar-preview/rig';

/**
 * Body Morph Studio: presets and editing helpers for an ORIGINAL stylised blocky character for the creator's own Roblox
 * games (e.g. a StarterCharacter after rigging in Studio). Not a Marketplace avatar body: publishing bodies needs
 * rigging, cages, a dynamic head and Roblox's bundle requirements (docs/ROBLOX_REFERENCES.md → Avatar bodies).
 *
 * The design itself is the `body` field of a projectType 'body' project (core/body.ts, schema v11), so characters
 * get the Library, version history, autosave and cloud sync like every other project.
 */
export {
  BODY_ADDONS,
  clampShape,
  DEFAULT_SHAPE,
  DEFAULT_SKIN,
  emptyBody,
  isHexColor,
  LIMB_RANGES,
  normalizeBody,
  SHAPE_RANGES,
  type BodyAddon,
  type BodyDesign,
  type BodyShape,
  type BodyWear,
  type LimbShape,
  type Range,
  type ShapeKey,
} from '../core/body';

const limb = (length: number, thickness: number): LimbShape => ({ length, thickness });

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

export const SKINS = ['#f3d2b3', '#e0ac69', '#c68642', '#8d5524', '#5a3825', '#a3a2a5', '#7dd3fc', '#86efac'];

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

/** Sets a limb value; with symmetry on, the other side follows. */
export function setLimb(shape: BodyShape, part: 'Arm' | 'Leg', side: 'right' | 'left', key: keyof LimbShape, value: number, symmetry: boolean): BodyShape {
  const v = clampToRange(value, LIMB_RANGES[key], DEFAULT_SHAPE.rightArm[key]);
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

/** A fresh character design from a preset (the classic body by default). */
export function newBody(preset: BodyPreset = BODY_PRESETS[0]!): BodyDesign {
  return {
    shape: clampShape(preset.shape),
    symmetry: true,
    skin: preset.skin ?? DEFAULT_SKIN,
    addons: [...preset.addons],
    wear: { shirtId: null, pantsId: null, tshirtId: null },
  };
}

/** Applies a preset's shape, skin and add-ons, keeping the worn clothing. */
export function applyPreset(body: BodyDesign, preset: BodyPreset): BodyDesign {
  return { ...body, shape: clampShape(preset.shape), skin: preset.skin ?? body.skin, addons: [...preset.addons], symmetry: true };
}
