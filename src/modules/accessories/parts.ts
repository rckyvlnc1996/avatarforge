import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  Euler,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DEFAULT_AURA_SHAPE,
  DEFAULT_HAIR_SHAPE,
  isAuraKind,
  isHairKind,
  newId,
  type AccessoryAttachment,
  type AccessoryPart,
  type AccessoryPartKind,
  type AuraPartKind,
  type AuraShape,
  type ColorRole,
  type HairPartKind,
  type HairShape,
  type Vec3Tuple,
} from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { AURA_ATTACHMENT, AURA_TONE, buildAuraGeometry } from './aura';
import { rasterizeCover, type CoverMask } from './coverage';
import { edgeReport, HARD_EDGE_ANGLE, splitNormals, weld } from './mesh';
import { HAIR_GENERATORS, HAIR_TONE, hairShapeOf } from './hair';
import { buildItemPieces, isItemKind, ITEM_KINDS, KIND_CATEGORIES, type ItemPartKind, type KindCategory } from './items';

/**
 * Parametric accessory parts. Every shape is our own original geometry built from closed solids (lathes with both
 * profile ends on the axis, closed rings, cones, tori, boxes, extrusions); after welding each piece is watertight as
 * Roblox asks (no open edges, tested for every preset).
 * Units are studs. Pure math: no WebGL needed, so it runs in tests and for the export.
 */

type Slider = 'size' | 'curve' | 'count' | 'thickness';

export interface PartKindInfo {
  kind: AccessoryPartKind;
  label: string;
  icon: string;
  /** Labels of the shape sliders this kind uses (others are hidden). */
  sliders: Partial<Record<Slider, string>>;
  /** Allowed count range for this kind (within PART_RANGES.count). */
  countRange?: [number, number];
  defaults: Pick<AccessoryPart, 'size' | 'curve' | 'count' | 'thickness' | 'position' | 'rotation' | 'colorRole' | 'material'>;
  /** 'hair' kinds are listed under Hair and use the hair sliders below; 'aura' kinds under Aura with aura sliders. */
  group: 'accessory' | 'hair' | 'aura';
  /** Picker group of an accessory kind (Headwear, Face, Neck…). */
  category?: KindCategory;
  /** Size and thickness are relative slider values (mapped to studs by the generator), not studs. */
  relative?: boolean;
  /** Labels of the hair style sliders this kind uses. */
  hairSliders?: Partial<Record<keyof HairShape, string>>;
  hairDefaults?: Partial<HairShape>;
  /** Labels of the aura shape sliders this kind uses. */
  auraSliders?: Partial<Record<keyof AuraShape, string>>;
  auraDefaults?: Partial<AuraShape>;
}

const d = (
  size: number,
  curve: number,
  count: number,
  thickness: number,
  position: Vec3Tuple,
  colorRole: ColorRole = 'primary',
  material: AccessoryPart['material'] = 'matte',
  rotation: Vec3Tuple = [0, 0, 0],
): PartKindInfo['defaults'] => ({ size, curve, count, thickness, position, rotation, colorRole, material });

const hairKind = (
  kind: HairPartKind,
  label: string,
  icon: string,
  hairSliders: PartKindInfo['hairSliders'],
  hairDefaults: Partial<HairShape>,
  count?: { label: string; range: [number, number]; value: number },
  material: AccessoryPart['material'] = 'sheen',
): PartKindInfo => ({
  kind,
  label,
  icon,
  group: 'hair',
  sliders: count ? { count: count.label } : {},
  ...(count ? { countRange: count.range } : {}),
  hairSliders,
  hairDefaults,
  defaults: d(1, 0.5, count?.value ?? 1, 0.1, [0, 0, 0], 'primary', material),
});

const L = 'Length';
const V = 'Volume';
/** Hair kinds: a scalp base and style modules, all original procedural shapes (src/modules/accessories/hair.ts). */
const HAIR_KINDS: Record<HairPartKind, PartKindInfo> = {
  'hair-cap': hairKind('hair-cap', 'Scalp base', '🧑', { length: 'Hairline', volume: 'Thickness' }, { length: 0.3, volume: 0.3 }, undefined, 'matte'),
  'hair-buzz': hairKind('hair-buzz', 'Buzz', '💈', { length: 'Hairline', volume: 'Thickness' }, { length: 0.2, volume: 0.5 }, undefined, 'matte'),
  'hair-crop': hairKind('hair-crop', 'Short crop', '✂️', { length: L, volume: V, fringe: 'Sweep', curl: 'Messy', tilt: 'Lean' }, { length: 0.4, volume: 0.4, tilt: 0.3 }, { label: 'Tufts', range: [6, 20], value: 14 }, 'matte'),
  'hair-spikes': hairKind('hair-spikes', 'Spikes', '⚡', { length: L, volume: V, fringe: 'Bangs sweep', part: 'Turn', curl: 'Droop', tilt: 'Lean' }, { length: 0.6, volume: 0.5, tilt: -0.3, curl: 0.2 }, { label: 'Spikes', range: [5, 16], value: 11 }),
  'hair-side-fringe': hairKind('hair-side-fringe', 'Side fringe', '🌬️', { length: L, volume: V, fringe: 'Sweep side', part: 'Part side', curl: 'Flick' }, { length: 0.5, volume: 0.4, fringe: 0.7, part: -0.3 }, { label: 'Locks', range: [3, 9], value: 6 }),
  'hair-curtain': hairKind('hair-curtain', 'Curtain bangs', '🪟', { length: L, volume: V, part: 'Part', curl: 'Flick' }, { length: 0.35, volume: 0.4, curl: 0.3 }, { label: 'Locks', range: [2, 12], value: 6 }),
  'hair-undercut': hairKind('hair-undercut', 'Undercut', '💇', { length: 'Top length', volume: V, part: 'Sweep side', curl: 'Tip curl', tilt: 'Quiff' }, { length: 0.4, volume: 0.5, part: 0.4, tilt: 0.4 }, { label: 'Locks', range: [4, 12], value: 9 }, 'matte'),
  'hair-mohawk': hairKind('hair-mohawk', 'Mohawk', '🦔', { length: 'Height', volume: 'Thickness', curl: 'Bend back', tilt: 'Lean' }, { length: 0.5, volume: 0.5, tilt: 0.2 }, { label: 'Spikes', range: [4, 12], value: 7 }),
  'hair-side-shave': hairKind('hair-side-shave', 'Side shave', '〰️', { length: L, volume: V, part: 'Hair side', curl: 'Flick' }, { length: 0.5, volume: 0.4, part: 1 }, { label: 'Locks', range: [4, 12], value: 8 }),
  'hair-wolf': hairKind('hair-wolf', 'Wolf cut', '🐺', { length: L, volume: V, fringe: 'Fringe sweep', part: 'Part', curl: 'Flicks' }, { length: 0.5, volume: 0.6, curl: 0.5 }, { label: 'Locks', range: [6, 20], value: 14 }),
  'hair-wavy': hairKind('hair-wavy', 'Wavy medium', '🌊', { length: L, volume: V, part: 'Part', curl: 'Waves' }, { length: 0.5, volume: 0.5, curl: 0.5 }, { label: 'Locks', range: [8, 20], value: 14 }),
  'hair-bob': hairKind('hair-bob', 'Bob', '💁', { length: L, volume: V, curl: 'Tuck under' }, { length: 0.6, volume: 0.4, curl: 0.4 }, { label: 'Ridges', range: [0, 16], value: 8 }),
  'hair-hime': hairKind('hair-hime', 'Hime cut', '🎎', { length: L, volume: V }, { length: 0.6, volume: 0.3 }),
  'hair-long': hairKind('hair-long', 'Long straight', '💇‍♀️', { length: L, volume: V, part: 'Part', curl: 'Wave' }, { length: 0.6, volume: 0.4, curl: 0.1 }, { label: 'Locks', range: [10, 24], value: 14 }),
  'hair-long-wavy': hairKind('hair-long-wavy', 'Long wavy', '🌊', { length: L, volume: V, part: 'Part', curl: 'Waves' }, { length: 0.6, volume: 0.5, curl: 0.5 }, { label: 'Locks', range: [10, 24], value: 14 }),
  'hair-ponytail-high': hairKind('hair-ponytail-high', 'High ponytail', '🎀', { length: L, volume: V, curl: 'Curl', tilt: 'Height' }, { length: 0.5, volume: 0.5, tilt: 0.4 }),
  'hair-ponytail-low': hairKind('hair-ponytail-low', 'Low ponytail', '🎀', { length: L, volume: V, curl: 'Curl', tilt: 'Height' }, { length: 0.5, volume: 0.4 }),
  'hair-twin-tails': hairKind('hair-twin-tails', 'Twin tails', '🎏', { length: L, volume: V, curl: 'Curl', tilt: 'Height' }, { length: 0.5, volume: 0.5, tilt: 0.2 }),
  'hair-space-buns': hairKind('hair-space-buns', 'Space buns', '🍡', { volume: 'Size', curl: 'Swirl', tilt: 'Height' }, { volume: 0.4, curl: 0.5 }, undefined, 'matte'),
  'hair-bun': hairKind('hair-bun', 'Bun', '🍙', { volume: 'Size', curl: 'Swirl', tilt: 'Height' }, { volume: 0.5, curl: 0.5, tilt: 0.6 }, undefined, 'matte'),
  'hair-braid': hairKind('hair-braid', 'Braid', '🪢', { length: L, volume: V, part: 'Swing', tilt: 'Height' }, { length: 0.6, volume: 0.5 }, { label: 'Crossings', range: [3, 12], value: 7 }),
  'hair-twin-braids': hairKind('hair-twin-braids', 'Twin braids', '🪢', { length: L, volume: V, tilt: 'Height' }, { length: 0.5, volume: 0.4 }, { label: 'Crossings', range: [3, 12], value: 6 }),
  'hair-curly': hairKind('hair-curly', 'Curly volume', '☁️', { length: L, volume: V, curl: 'Curl depth' }, { length: 0.3, volume: 0.6, curl: 0.6 }, { label: 'Coil size', range: [2, 12], value: 7 }, 'matte'),
  'hair-locs': hairKind('hair-locs', 'Locs', '🌿', { length: L, volume: V, curl: 'Wave', tilt: 'Wraps' }, { length: 0.5, volume: 0.4, curl: 0.2, tilt: 0.35 }, { label: 'Locs', range: [10, 24], value: 16 }, 'matte'),
};

const auraKind = (
  kind: AuraPartKind,
  label: string,
  icon: string,
  sliders: PartKindInfo['sliders'],
  countRange: [number, number],
  auraSliders: PartKindInfo['auraSliders'],
  base: { size: number; count: number; thickness: number; aura: Partial<AuraShape> },
): PartKindInfo => ({
  kind,
  label,
  icon,
  group: 'aura',
  sliders,
  countRange,
  auraSliders,
  auraDefaults: base.aura,
  defaults: d(base.size, 0.5, base.count, base.thickness, [0, 0, 0], 'accent', 'emissive'),
});

const SP = 'Spread';
const HT = 'Height';
const TP = 'Taper';
/** Aura kinds: glowing static shapes around the body (src/modules/accessories/aura.ts). */
const AURA_KINDS: Record<AuraPartKind, PartKindInfo> = {
  'aura-flame-ring': auraKind('aura-flame-ring', 'Flame ring', '🔥', { size: 'Radius', count: 'Flames', thickness: 'Thickness' }, [6, 24], { spread: 'Flare out', height: HT, twist: 'Twist', taper: TP }, { size: 1.6, count: 14, thickness: 0.2, aura: { spread: 0.3, height: 0.45, twist: 0.4, taper: 0.85 } }),
  'aura-spikes': auraKind('aura-spikes', 'Energy spikes', '✴️', { size: 'Length', count: 'Spikes', thickness: 'Thickness' }, [4, 24], { spread: 'Fan', height: 'Sweep back', twist: 'Swirl', taper: TP }, { size: 1.4, count: 12, thickness: 0.12, aura: { spread: 0.5, height: 0.3, twist: 0.2, taper: 0.9 } }),
  'aura-back-flame': auraKind('aura-back-flame', 'Back flame', '☄️', { size: 'Size', count: 'Flames', thickness: 'Thickness' }, [3, 16], { spread: 'Fan', height: HT, twist: 'Flicker', taper: TP }, { size: 1.2, count: 7, thickness: 0.25, aura: { spread: 0.5, height: 0.55, twist: 0.5, taper: 0.9 } }),
  'aura-rings': auraKind('aura-rings', 'Orbit rings', '🪐', { size: 'Radius', count: 'Rings', thickness: 'Thickness' }, [1, 5], { spread: 'Turn apart', height: 'Spacing', twist: 'Tilt', taper: 'Narrow ends' }, { size: 2, count: 2, thickness: 0.15, aura: { spread: 0.5, height: 0.4, twist: 0.4, taper: 0.3 } }),
  'aura-crystals': auraKind('aura-crystals', 'Floating crystals', '💎', { size: 'Size', count: 'Crystals', thickness: 'Thickness' }, [3, 16], { spread: 'Distance', height: HT, twist: 'Lean', taper: 'Point' }, { size: 1.5, count: 8, thickness: 0.25, aura: { spread: 0.4, height: 0.6, twist: 0.5, taper: 0.4 } }),
  'aura-lightning': auraKind('aura-lightning', 'Lightning', '⚡', { size: 'Length', count: 'Bolts', thickness: 'Thickness' }, [2, 12], { spread: 'Fan', height: 'Reach', twist: 'Zig-zag', taper: TP }, { size: 1.5, count: 6, thickness: 0.15, aura: { spread: 0.5, height: 0.4, twist: 0.5, taper: 0.7 } }),
  'aura-stars': auraKind('aura-stars', 'Sparkle stars', '✨', { size: 'Star size', count: 'Stars', thickness: 'Depth' }, [3, 24], { spread: 'Width', height: HT, twist: 'Turn', taper: 'Sharpness' }, { size: 1, count: 12, thickness: 0.15, aura: { spread: 0.4, height: 0.5, twist: 0.5, taper: 0.6 } }),
  'aura-smoke': auraKind('aura-smoke', 'Smoke wisps', '💨', { size: 'Sway', count: 'Wisps', thickness: 'Width' }, [2, 10], { spread: SP, height: HT, twist: 'Twist', taper: TP }, { size: 1, count: 5, thickness: 0.3, aura: { spread: 0.5, height: 0.5, twist: 0.5, taper: 0.7 } }),
  'aura-wings': auraKind('aura-wings', 'Wing aura', '🪽', { size: 'Span', count: 'Front-row feathers', thickness: 'Width' }, [3, 10], { spread: 'Fan', height: 'Lift', twist: 'Flicker', taper: TP }, { size: 2, count: 7, thickness: 0.3, aura: { spread: 0.5, height: 0.4, twist: 0.4, taper: 0.9 } }),
  'aura-crescent': auraKind('aura-crescent', 'Crescent halo', '🌙', { size: 'Radius', count: 'Stars', thickness: 'Thickness' }, [0, 6], { spread: 'Arc', height: 'Stretch', twist: 'Turn', taper: 'Sharp tips' }, { size: 1.4, count: 3, thickness: 0.35, aura: { spread: 0.3, height: 0.3, twist: 0.5, taper: 0.5 } }),
};

/** Phase 2 rigid items (src/modules/accessories/items.ts). */
const ITEM_INFO = Object.fromEntries(
  Object.entries(ITEM_KINDS).map(([kind, k]) => [
    kind,
    {
      kind: kind as ItemPartKind,
      group: 'accessory',
      category: k.category,
      relative: true,
      label: k.label,
      icon: k.icon,
      sliders: k.sliders,
      ...(k.countRange ? { countRange: k.countRange } : {}),
      defaults: d(k.defaults.size, k.defaults.curve, k.defaults.count, k.defaults.thickness, k.defaults.position, k.defaults.colorRole, k.defaults.material),
    } satisfies PartKindInfo,
  ]),
) as Record<ItemPartKind, PartKindInfo>;

export const PART_KINDS: Record<AccessoryPartKind, PartKindInfo> = {
  cap: { kind: 'cap', group: 'accessory', label: 'Cap', icon: '🧢', sliders: { size: 'Width', curve: 'Crown height', thickness: 'Brim length' }, defaults: d(1.35, 0.45, 1, 0.3, [0, -0.4, 0]) },
  beanie: {
    kind: 'beanie',
    group: 'accessory',
    label: 'Beanie',
    icon: '🧶',
    sliders: { size: 'Width', curve: 'Height', count: 'Pompoms', thickness: 'Cuff' },
    countRange: [0, 1],
    defaults: d(1.35, 0.6, 1, 0.18, [0, -0.45, 0], 'primary', 'matte'),
  },
  crown: {
    kind: 'crown',
    group: 'accessory',
    label: 'Crown',
    icon: '👑',
    sliders: { size: 'Width', curve: 'Point height', count: 'Points', thickness: 'Band height' },
    countRange: [3, 12],
    defaults: d(1.1, 0.5, 5, 0.25, [0, -0.05, 0], 'accent', 'metal'),
  },
  horns: {
    kind: 'horns',
    group: 'accessory',
    label: 'Horns',
    icon: '😈',
    sliders: { size: 'Length', curve: 'Bend', count: 'Horns', thickness: 'Base width' },
    countRange: [1, 4],
    defaults: d(0.8, 0.5, 2, 0.16, [0, -0.1, 0.1], 'secondary', 'gloss'),
  },
  halo: { kind: 'halo', group: 'accessory', label: 'Halo', icon: '😇', sliders: { size: 'Width', curve: 'Tilt', thickness: 'Thickness' }, defaults: d(1.1, 0, 1, 0.06, [0, 0.55, 0], 'accent', 'emissive') },
  'cat-ears': { kind: 'cat-ears', group: 'accessory', label: 'Cat ears', icon: '🐱', sliders: { size: 'Height', curve: 'Tilt out', thickness: 'Width' }, defaults: d(0.5, 0.3, 1, 0.4, [0, -0.05, 0]) },
  visor: { kind: 'visor', group: 'accessory', label: 'Visor', icon: '🥽', sliders: { size: 'Width', curve: 'Wrap', thickness: 'Height' }, defaults: d(1.3, 0.6, 1, 0.35, [0, 0.1, 0.05], 'accent', 'gloss') },
  mask: { kind: 'mask', group: 'accessory', label: 'Mask', icon: '😷', sliders: { size: 'Width', curve: 'Wrap', thickness: 'Height' }, defaults: d(1.25, 0.6, 1, 0.45, [0, -0.3, 0.05], 'secondary') },
  wings: {
    kind: 'wings',
    group: 'accessory',
    label: 'Wings',
    icon: '🪽',
    sliders: { size: 'Span', curve: 'Spread', count: 'Feathers', thickness: 'Thickness' },
    countRange: [1, 8],
    defaults: d(2.2, 0.5, 4, 0.08, [0, 0.4, -0.15], 'secondary'),
  },
  backpack: {
    kind: 'backpack',
    group: 'accessory',
    label: 'Backpack',
    icon: '🎒',
    sliders: { size: 'Height', curve: 'Pocket size', count: 'Pockets', thickness: 'Depth' },
    countRange: [0, 3],
    defaults: d(1.5, 0.5, 1, 0.5, [0, 0, -0.27]),
  },
  tail: {
    kind: 'tail',
    group: 'accessory',
    label: 'Tail',
    icon: '🦊',
    sliders: { size: 'Length', curve: 'Curl', count: 'Smoothness', thickness: 'Thickness' },
    countRange: [3, 12],
    defaults: d(1.8, 0.5, 8, 0.22, [0, -0.3, -0.1], 'primary', 'matte', [-110, 0, 0]),
  },
  'shoulder-pads': {
    kind: 'shoulder-pads',
    group: 'accessory',
    label: 'Shoulder pad',
    icon: '🛡️',
    sliders: { size: 'Width', curve: 'Height', count: 'Layers', thickness: 'Thickness' },
    countRange: [1, 4],
    defaults: d(1.15, 0.5, 2, 0.1, [0, -0.1, 0], 'accent', 'metal'),
  },
  ...HAIR_KINDS,
  ...AURA_KINDS,
  ...ITEM_INFO,
};

/** Picker groups of the first accessory kinds; items carry their own. */
const FIRST_CATEGORIES: Partial<Record<AccessoryPartKind, KindCategory>> = {
  cap: 'Headwear',
  beanie: 'Headwear',
  crown: 'Headwear',
  horns: 'Headwear',
  halo: 'Headwear',
  'cat-ears': 'Headwear',
  visor: 'Face',
  mask: 'Face',
  wings: 'Back',
  backpack: 'Back',
  tail: 'Body',
  'shoulder-pads': 'Body',
};
for (const [kind, category] of Object.entries(FIRST_CATEGORIES)) PART_KINDS[kind as AccessoryPartKind].category = category;

/** Where each kind is usually worn; the first part of a new accessory moves the attachment there. */
export const SUGGESTED_ATTACHMENT: Record<AccessoryPartKind, AccessoryAttachment> = {
  cap: 'HatAttachment',
  beanie: 'HatAttachment',
  crown: 'HatAttachment',
  horns: 'HatAttachment',
  halo: 'HatAttachment',
  'cat-ears': 'HatAttachment',
  visor: 'FaceFrontAttachment',
  mask: 'FaceFrontAttachment',
  wings: 'BodyBackAttachment',
  backpack: 'BodyBackAttachment',
  tail: 'WaistBackAttachment',
  'shoulder-pads': 'LeftShoulderAttachment',
  ...(Object.fromEntries(Object.keys(HAIR_KINDS).map((k) => [k, 'HairAttachment'])) as Record<HairPartKind, AccessoryAttachment>),
  ...AURA_ATTACHMENT,
  ...(Object.fromEntries(Object.entries(ITEM_KINDS).map(([k, v]) => [k, v.attachment])) as Record<ItemPartKind, AccessoryAttachment>),
};

export const PART_KIND_LIST: PartKindInfo[] = Object.values(PART_KINDS).filter((k) => k.group === 'accessory');
export const HAIR_KIND_LIST: PartKindInfo[] = Object.values(HAIR_KINDS);
export const AURA_KIND_LIST: PartKindInfo[] = Object.values(AURA_KINDS);
/** The accessory kinds grouped for the "Add a part" picker, in KIND_CATEGORIES order. */
export const PART_KIND_GROUPS: { category: KindCategory; kinds: PartKindInfo[] }[] = KIND_CATEGORIES.map((category) => ({
  category,
  kinds: PART_KIND_LIST.filter((k) => k.category === category),
})).filter((g) => g.kinds.length > 0);

/** The full aura shape of a new part of this kind. */
export function auraDefaultsFor(kind: AuraPartKind): AuraShape {
  return { ...DEFAULT_AURA_SHAPE, ...PART_KINDS[kind].auraDefaults };
}

/** The full hair shape of a new part of this kind. */
export function hairDefaultsFor(kind: HairPartKind): HairShape {
  return { ...DEFAULT_HAIR_SHAPE, ...PART_KINDS[kind].hairDefaults };
}

export function clampCount(kind: AccessoryPartKind, count: number): number {
  const [lo, hi] = PART_KINDS[kind].countRange ?? [1, 1];
  return Math.min(hi, Math.max(lo, Math.round(count)));
}

export function createPart(kind: AccessoryPartKind, existing: AccessoryPart[] = []): AccessoryPart {
  const info = PART_KINDS[kind];
  const same = existing.filter((p) => p.kind === kind).length;
  return {
    id: newId(),
    name: same ? `${info.label} ${same + 1}` : info.label,
    kind,
    ...info.defaults,
    position: [...info.defaults.position],
    rotation: [...info.defaults.rotation],
    scale: 1,
    visible: true,
    ...(isHairKind(kind) ? { hair: hairDefaultsFor(kind) } : {}),
    ...(isAuraKind(kind) ? { aura: auraDefaultsFor(kind) } : {}),
  };
}

// ---------- geometry helpers ----------

const SEG = 20;

/**
 * Each piece is welded on its own ("merge by distance", mesh.ts): seams and poles of lathes, cones, boxes and tubes
 * join up, so every piece is a closed, indexed shell with smooth normals. Only position, normal and the hair/aura
 * tone are kept, so all pieces can be merged into one mesh.
 */
function clean(geo: BufferGeometry): BufferGeometry {
  for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== HAIR_TONE && name !== AURA_TONE) geo.deleteAttribute(name);
  const g = weld(geo);
  geo.dispose();
  return g;
}

function combine(parts: BufferGeometry[]): BufferGeometry {
  const cleaned = parts.map(clean);
  if (cleaned.length === 1) return cleaned[0]!;
  const merged = mergeGeometries(cleaned, false);
  for (const g of cleaned) g.dispose();
  if (!merged) throw new Error('Couldn’t join the part’s pieces.');
  return merged;
}

/** Lathe around +Y. `profile` = [radius, y] points, bottom first; open ends must touch the axis (r = 0). */
function lathe(profile: [number, number][], segments = SEG): BufferGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
}

/** Closed dome: flat bottom disc + quarter-ellipse up to the top. */
function domeProfile(radius: number, height: number, steps = 8): [number, number][] {
  const pts: [number, number][] = [
    [0, 0],
    [radius, 0],
  ];
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([i === steps ? 0 : radius * Math.cos(a), height * Math.sin(a)]);
  }
  return pts;
}

/** Closed ring (rectangular cross-section) from r0 to r1, y0 to y1. */
function ringProfile(r0: number, r1: number, y0: number, y1: number): [number, number][] {
  return [
    [r0, y0],
    [r1, y0],
    [r1, y1],
    [r0, y1],
    [r0, y0],
  ];
}

/** Tapered closed limb along +Y (length L, base radius r), `steps` rings. */
function taperProfile(length: number, radius: number, steps: number, tipRadius = 0): [number, number][] {
  const pts: [number, number][] = [[0, 0]];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([Math.max(tipRadius, radius * (1 - t * (1 - tipRadius / Math.max(radius, 1e-6)))) * (1 - 0.15 * t * t), length * t]);
  }
  pts.push([0, length]);
  return pts;
}

/** Bends geometry that runs along +Y (0..length) into an arc towards +Z. `amount` 0..1 = straight..¾ circle. */
function bendY(geo: BufferGeometry, length: number, amount: number): BufferGeometry {
  const theta = amount * Math.PI * 1.5;
  if (theta < 1e-3) return geo;
  const R = length / theta;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = y / R;
    pos.setXYZ(i, pos.getX(i), (R - z) * Math.sin(a), R - (R - z) * Math.cos(a));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Wraps a plate lying in X (centred) around a vertical axis behind it. `amount` 0..1. */
function wrapX(geo: BufferGeometry, width: number, amount: number): BufferGeometry {
  const theta = amount * Math.PI * 0.9;
  if (theta < 1e-3) return geo;
  const R = width / theta;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const a = x / R;
    pos.setXYZ(i, (R + z) * Math.sin(a), pos.getY(i), (R + z) * Math.cos(a) - R);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function at(geo: BufferGeometry, pos: Vec3Tuple, rot: Vec3Tuple = [0, 0, 0]): BufferGeometry {
  const m = new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

function ellipseShape(length: number, width: number, steps = 14): Shape {
  const s = new Shape();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const x = (length / 2) * (1 - Math.cos(a));
    const y = (width / 2) * Math.sin(a) * (0.6 + 0.4 * (x / length));
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

function extrude(shape: Shape, depth: number, curveSegments = 4): BufferGeometry {
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- generators (part-local space: the part's origin, before position/rotation/scale) ----------

type Gen = (p: AccessoryPart) => BufferGeometry[];

const GENERATORS: Record<Exclude<AccessoryPartKind, HairPartKind | AuraPartKind | ItemPartKind>, Gen> = {
  cap: (p) => {
    const r = p.size / 2;
    const h = r * (0.45 + p.curve * 0.75);
    const brimLen = 0.15 + p.thickness * 2;
    const brim = new Shape();
    brim.moveTo(-r * 0.95, 0);
    brim.absellipse(0, 0, r * 0.95, brimLen + r * 0.6, Math.PI, 0, true);
    brim.lineTo(-r * 0.95, 0);
    // The shape lies in XY; turn it flat (Y → +Z, the front).
    const brimGeo = at(extrude(brim, 0.05, 12), [0, 0.03, 0], [Math.PI / 2, 0, 0]);
    return [lathe(domeProfile(r, h)), brimGeo];
  },
  beanie: (p) => {
    const r = p.size / 2;
    const h = r * (0.6 + p.curve * 0.9);
    const cuff = Math.max(0.06, p.thickness);
    const pieces = [lathe(domeProfile(r, h)), lathe(ringProfile(r * 0.97, r * 1.06, 0, cuff))];
    if (p.count >= 1) pieces.push(at(new SphereGeometry(r * 0.28, 12, 8), [0, h + r * 0.2, 0]));
    return pieces;
  },
  crown: (p) => {
    const r = p.size / 2;
    const band = Math.max(0.05, p.thickness);
    const wall = Math.max(0.04, r * 0.08);
    const pieces = [lathe(ringProfile(r - wall, r, 0, band), 24)];
    const n = clampCount('crown', p.count);
    const pointH = 0.1 + p.curve * r * 1.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const cone = new ConeGeometry(Math.min(r * 0.45, (Math.PI * r) / n), pointH, 8);
      pieces.push(at(cone, [Math.sin(a) * (r - wall / 2), band + pointH / 2 - 0.01, Math.cos(a) * (r - wall / 2)]));
    }
    return pieces;
  },
  horns: (p) => {
    const n = clampCount('horns', p.count);
    const pieces: BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const horn = bendY(lathe(taperProfile(p.size, p.thickness, 8), 10), p.size, p.curve * 0.6);
      // Spread the horns across the head; each leans outward on its side.
      const t = n === 1 ? 0 : i / (n - 1) - 0.5;
      const x = t * 0.9;
      pieces.push(at(horn, [x, 0, 0], [-0.35, 0, -t * 1.2]));
    }
    return pieces;
  },
  halo: (p) => [at(new TorusGeometry(p.size / 2, Math.max(0.02, p.thickness), 8, 32), [0, 0, 0], [Math.PI / 2 + p.curve * 0.6, 0, 0])],
  'cat-ears': (p) => {
    const w = 0.15 + p.thickness * 0.6;
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const ear = new ConeGeometry(w / 2, p.size, 4);
      ear.scale(1, 1, 0.45);
      pieces.push(at(ear, [side * 0.38, p.size / 2, 0], [0, 0, -side * (0.1 + p.curve * 0.6)]));
    }
    return pieces;
  },
  visor: (p) => [wrapX(new BoxGeometry(p.size, Math.max(0.05, p.thickness), 0.06, 16, 1, 1), p.size, p.curve)],
  mask: (p) => [wrapX(new BoxGeometry(p.size, Math.max(0.1, p.thickness), 0.08, 16, 2, 1), p.size, p.curve)],
  wings: (p) => {
    const n = clampCount('wings', p.count);
    const pieces: BufferGeometry[] = [];
    const t = Math.max(0.02, p.thickness);
    for (const side of [1, -1]) {
      for (let i = 0; i < n; i++) {
        const len = (p.size / 2) * (1 - (i / Math.max(1, n)) * 0.45);
        const feather = extrude(ellipseShape(len, (p.size / 2) * 0.32), t);
        // Fan the feathers from up-and-out down towards the waist; `curve` widens the fan.
        const angle = 0.5 - (i / Math.max(1, n - 1)) * (0.4 + p.curve * 1.4);
        at(feather, [0.12, 0, -i * t * 0.6], [0, 0, angle]);
        // The left wing is the right one turned around (a rotation, so faces keep pointing outward).
        if (side === -1) feather.rotateY(Math.PI);
        pieces.push(feather);
      }
    }
    return pieces;
  },
  backpack: (p) => {
    const h = p.size;
    const w = p.size * 0.8;
    const depth = Math.max(0.1, p.thickness);
    const pieces = [at(new BoxGeometry(w, h, depth), [0, 0, 0])];
    const n = clampCount('backpack', p.count);
    const ph = (h / Math.max(1, n)) * (0.35 + p.curve * 0.5);
    for (let i = 0; i < n; i++) {
      const y = -h / 2 + (h / (n + 1)) * (i + 1) - ph * 0.2;
      pieces.push(at(new BoxGeometry(w * 0.7, ph, depth * 0.45), [0, y, -depth / 2 - (depth * 0.45) / 2 + 0.01]));
    }
    return pieces;
  },
  tail: (p) => {
    const steps = clampCount('tail', p.count);
    return [bendY(lathe(taperProfile(p.size, p.thickness, steps, p.thickness * 0.25), 12), p.size, p.curve)];
  },
  'shoulder-pads': (p) => {
    const n = clampCount('shoulder-pads', p.count);
    const pieces: BufferGeometry[] = [];
    let r = p.size / 2;
    let y = 0;
    for (let i = 0; i < n; i++) {
      const h = r * (0.35 + p.curve * 0.6);
      pieces.push(at(lathe(domeProfile(r, h, 6), 18), [0, y, 0]));
      y += Math.max(0.04, p.thickness);
      r *= 0.82;
    }
    return pieces;
  },
};

/**
 * Kinds with flat facets, sharp points or blade-like edges. Their normals are split where faces meet at more than
 * HARD_EDGE_ANGLE, so crystals, stars, spikes, boxes and crowns stay crisp. Every other kind (hair clumps, halos, rings,
 * horns, tails, domes and other curved shells) keeps smooth welded normals.
 */
export const FACETED_KINDS: ReadonlySet<AccessoryPartKind> = new Set<AccessoryPartKind>([
  'cap',
  'crown',
  'cat-ears',
  'visor',
  'mask',
  'wings',
  'backpack',
  'shoulder-pads',
  'aura-crystals',
  'aura-stars',
  'aura-spikes',
  'aura-lightning',
  ...(Object.keys(ITEM_KINDS) as ItemPartKind[]).filter((k) => ITEM_KINDS[k].faceted),
]);

/** The part's shape in its own space (before its position/rotation/scale), with its final normals. Caller disposes it. */
export function buildPartGeometry(part: AccessoryPart): BufferGeometry {
  const geo = isHairKind(part.kind)
    ? combine(HAIR_GENERATORS[part.kind](hairShapeOf(part), clampCount(part.kind, part.count)))
    : isAuraKind(part.kind)
      ? combine([buildAuraGeometry(part.kind, part, clampCount(part.kind, part.count))])
      : isItemKind(part.kind)
        ? combine(buildItemPieces({ ...part, kind: part.kind }, clampCount(part.kind, part.count)))
        : combine(GENERATORS[part.kind](part));
  if (!FACETED_KINDS.has(part.kind)) return geo;
  const split = splitNormals(geo, HARD_EDGE_ANGLE);
  geo.dispose();
  return split;
}

/** Position/rotation/scale of a part relative to the attachment point. */
export function partMatrix(part: Pick<AccessoryPart, 'position' | 'rotation' | 'scale'>): Matrix4 {
  const deg = Math.PI / 180;
  const q = new Quaternion().setFromEuler(new Euler(part.rotation[0] * deg, part.rotation[1] * deg, part.rotation[2] * deg));
  return new Matrix4().compose(new Vector3(...part.position), q, new Vector3(part.scale, part.scale, part.scale));
}

export function triangleCount(geo: BufferGeometry): number {
  return geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
}

export interface PartMeasure {
  id: string;
  triangles: number;
  /** Bounds relative to the attachment point (studs). */
  bounds: Box3;
  /** Holes (edges with one triangle) and edges shared by 3+ triangles, after welding. */
  openEdges: number;
  nonManifoldEdges: number;
  /** Avatar silhouette cells this part hides (only when measured for an attachment). */
  cover?: CoverMask;
}

/** Triangles and attachment-space bounds of each visible part; with an attachment, also what it hides. */
export function measureParts(parts: AccessoryPart[], attachment?: AccessoryAttachment): PartMeasure[] {
  return parts
    .filter((p) => p.visible)
    .map((p) => {
      const geo = buildPartGeometry(p);
      const triangles = triangleCount(geo);
      const edges = edgeReport(geo);
      geo.applyMatrix4(partMatrix(p));
      geo.computeBoundingBox();
      const bounds = geo.boundingBox?.clone() ?? new Box3();
      const cover = attachment ? rasterizeCover(geo, ATTACHMENTS[attachment].position) : undefined;
      geo.dispose();
      const m = { id: p.id, triangles, bounds, ...edges };
      return cover ? { ...m, cover } : m;
    });
}
