import {
  DEFAULT_ACCESSORY_PALETTE,
  DEFAULT_GLOW_COLOR,
  isAuraKind,
  isHairKind,
  MAX_ACCESSORY_PARTS,
  PART_RANGES,
  newId,
  type AccessoryAttachment,
  type AccessoryDesign,
  type AccessoryMaterial,
  type AccessoryPart,
  type AccessoryPartKind,
  type AuraPartKind,
  type AuraShape,
  type ColorRole,
  type GlowColor,
  type HairColor,
  type HairPartKind,
  type HairShape,
  type Vec3Tuple,
} from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { AURA_ATTACHMENT } from './aura';
import { auraDefaultsFor, hairDefaultsFor, PART_KINDS } from './parts';

/**
 * Ready-made accessories: plain accessory documents built only from the studio's own part kinds and sliders, so a
 * preset is exactly what the owner could build by hand. All shapes, names and colours are AvatarForge originals (no
 * copies of branded or paid items). Every preset passes the live Roblox checks in limits.ts (tested in presets.test.ts).
 *
 * Bump a preset's `version` when its design changes: thumbnails are cached by id + version.
 */

export const PRESET_CATEGORIES = ['Hair', 'Aura', 'Headwear', 'Face', 'Neck', 'Back', 'Shoulders', 'Hair clips', 'Fantasy', 'Cute', 'Tech'] as const;
export type PresetCategory = (typeof PRESET_CATEGORIES)[number];

/** Neutral style groups inside Hair. Any hairstyle can be worn by anyone; nothing is gated. */
export const HAIR_STYLE_TAGS = ['Long', 'Medium', 'Short', 'Updos', 'Textured', 'Anime'] as const;
export type HairStyleTag = (typeof HAIR_STYLE_TAGS)[number];
/** The owner asked for women's and men's hair: these are just "typically worn by" picks, shown as filter chips. */
export const HAIR_PICKS = { women: 'Women’s picks', men: 'Men’s picks' } as const;
export type HairPick = keyof typeof HAIR_PICKS;
export type HairFilter = HairStyleTag | HairPick | 'all';

export interface AccessoryPreset {
  id: string;
  name: string;
  description: string;
  icon: string;
  categories: PresetCategory[];
  version: number;
  design: AccessoryDesign;
  /** Hair presets only. */
  hair?: { styles: HairStyleTag[]; pick?: HairPick };
}

interface PartSpec {
  name?: string;
  size?: number;
  curve?: number;
  count?: number;
  thickness?: number;
  position?: Vec3Tuple;
  rotation?: Vec3Tuple;
  scale?: number;
  colorRole?: ColorRole;
  material?: AccessoryMaterial;
  hair?: Partial<HairShape>;
  aura?: Partial<AuraShape>;
}

/** A part from the kind's defaults plus overrides. Ids inside a preset are stable; instantiating gives new ones. */
function part(presetId: string, index: number, kind: AccessoryPartKind, spec: PartSpec = {}): AccessoryPart {
  const d = PART_KINDS[kind].defaults;
  return {
    id: `preset:${presetId}:${index}`,
    name: spec.name ?? PART_KINDS[kind].label,
    kind,
    size: spec.size ?? d.size,
    curve: spec.curve ?? d.curve,
    count: spec.count ?? d.count,
    thickness: spec.thickness ?? d.thickness,
    position: [...(spec.position ?? d.position)],
    rotation: [...(spec.rotation ?? d.rotation)],
    scale: spec.scale ?? 1,
    colorRole: spec.colorRole ?? d.colorRole,
    material: spec.material ?? d.material,
    visible: true,
    ...(isHairKind(kind) ? { hair: { ...hairDefaultsFor(kind), ...spec.hair } } : {}),
    ...(isAuraKind(kind) ? { aura: { ...auraDefaultsFor(kind), ...spec.aura } } : {}),
  };
}

function preset(
  id: string,
  meta: { name: string; description: string; icon: string; categories: PresetCategory[]; version?: number },
  attachment: AccessoryAttachment,
  palette: Record<ColorRole, string>,
  parts: [AccessoryPartKind, PartSpec][],
): AccessoryPreset {
  return {
    id,
    ...meta,
    version: meta.version ?? 2,
    design: { attachment, palette, parts: parts.map(([kind, spec], i) => part(id, i, kind, spec)), hairColor: { root: '#3b2416', tip: null, highlight: null }, glowColor: { ...DEFAULT_GLOW_COLOR } },
  };
}

function hairPreset(
  id: string,
  meta: { name: string; description: string; icon: string; styles: HairStyleTag[]; pick?: HairPick; version?: number },
  hairColor: HairColor,
  parts: [HairPartKind, PartSpec][],
): AccessoryPreset {
  const { styles, pick, ...rest } = meta;
  return {
    id,
    ...rest,
    categories: ['Hair'],
    version: meta.version ?? 2,
    hair: pick ? { styles, pick } : { styles },
    design: { attachment: 'HairAttachment', palette: { ...DEFAULT_ACCESSORY_PALETTE }, parts: parts.map(([kind, spec], i) => part(id, i, kind, spec)), hairColor, glowColor: { ...DEFAULT_GLOW_COLOR } },
  };
}

/** An aura preset: glowing parts on the first kind's attachment, coloured core → edge. */
function auraPreset(
  id: string,
  meta: { name: string; description: string; icon: string; version?: number },
  glowColor: GlowColor,
  parts: [AuraPartKind, PartSpec][],
): AccessoryPreset {
  const attachment = AURA_ATTACHMENT[parts[0]![0]];
  return {
    id,
    ...meta,
    categories: ['Aura'],
    version: meta.version ?? 2,
    design: {
      attachment,
      palette: { primary: glowColor.edge ?? glowColor.core, secondary: '#f8fafc', accent: glowColor.core },
      parts: parts.map(([kind, spec], i) => part(id, i, kind, spec)),
      hairColor: { root: '#3b2416', tip: null, highlight: null },
      glowColor,
    },
  };
}

const glow = (core: string, edge: string | null = null): GlowColor => ({ core, edge });

/** Twelve original auras. Each is one static glowing mesh: the shape version of an in-game particle aura. */
export const AURA_PRESETS: AccessoryPreset[] = [
  auraPreset('aura-inferno', { name: 'Inferno', description: 'A ring of tall flames rising around the body.', icon: '🔥', version: 3 }, glow('#fff3b0', '#ef4410'), [
    ['aura-flame-ring', { size: 1.7, count: 14, thickness: 0.2, aura: { spread: 0.35, height: 0.6, twist: 0.45, taper: 0.9 } }],
  ]),
  auraPreset('aura-frost', { name: 'Frost', description: 'Ice crystals floating in a cold ring.', icon: '❄️', version: 3 }, glow('#f0fbff', '#38bdf8'), [
    ['aura-crystals', { size: 1.6, count: 10, thickness: 0.22, aura: { spread: 0.45, height: 0.5, twist: 0.4, taper: 0.3 } }],
    ['aura-rings', { size: 2, count: 1, thickness: 0.08, aura: { spread: 0, height: 0, twist: 0.2, taper: 0 } }],
  ]),
  auraPreset('aura-void', { name: 'Void', description: 'Dark spikes bursting in a full circle behind the body.', icon: '🕳️' }, glow('#1e0b3a', '#a855f7'), [
    ['aura-spikes', { size: 1.5, count: 16, thickness: 0.1, aura: { spread: 1, height: 0.4, twist: 0.35, taper: 0.95 } }],
  ]),
  auraPreset('aura-thunder', { name: 'Thunder', description: 'Zig-zag bolts crackling out from the back.', icon: '⚡' }, glow('#ffffff', '#facc15'), [
    ['aura-lightning', { size: 1.6, count: 8, thickness: 0.12, aura: { spread: 0.6, height: 0.5, twist: 0.6, taper: 0.7 } }],
  ]),
  auraPreset('aura-celestial', { name: 'Celestial', description: 'A golden crescent behind the head in a field of stars.', icon: '🌟' }, glow('#fff7d6', '#fbbf24'), [
    ['aura-crescent', { size: 1.4, count: 3, thickness: 0.3, aura: { spread: 0.35, height: 0.3, twist: 0.5, taper: 0.5 } }],
    ['aura-stars', { size: 0.8, count: 12, thickness: 0.1, aura: { spread: 0.4, height: 0.5, twist: 0.6, taper: 0.7 } }],
  ]),
  auraPreset('aura-sakura', { name: 'Sakura Petals', description: 'Soft pink petal shapes drifting behind the shoulders.', icon: '🌸' }, glow('#fff1f7', '#f472b6'), [
    ['aura-stars', { name: 'Petals', size: 1.2, count: 18, thickness: 0.08, aura: { spread: 0.55, height: 0.6, twist: 1, taper: 0.1 } }],
  ]),
  auraPreset('aura-toxic', { name: 'Toxic', description: 'Twisting green flames around the feet.', icon: '☣️' }, glow('#ecfccb', '#16a34a'), [
    ['aura-flame-ring', { size: 1.6, count: 12, thickness: 0.16, aura: { spread: 0.5, height: 0.4, twist: 0.9, taper: 0.8 } }],
  ]),
  auraPreset('aura-shadow-wisps', { name: 'Shadow Wisps', description: 'Dark twisted ribbons of smoke rising behind.', icon: '💨' }, glow('#6b7280', '#111827'), [
    ['aura-smoke', { size: 1, count: 6, thickness: 0.3, aura: { spread: 0.6, height: 0.6, twist: 0.6, taper: 0.7 } }],
  ]),
  auraPreset('aura-solar-ring', { name: 'Solar Ring', description: 'Short golden rays all the way around, like a sun.', icon: '☀️' }, glow('#fff7cc', '#f59e0b'), [
    ['aura-spikes', { size: 0.8, count: 20, thickness: 0.12, aura: { spread: 1, height: 0.1, twist: 0, taper: 0.8 } }],
  ]),
  auraPreset('aura-crystal-orbit', { name: 'Crystal Orbit', description: 'Two tilted rings with crystals circling the body.', icon: '🪐', version: 3 }, glow('#ede9fe', '#8b5cf6'), [
    ['aura-rings', { size: 2, count: 2, thickness: 0.12, aura: { spread: 0.5, height: 0.2, twist: 0.2, taper: 0.2 } }],
    ['aura-crystals', { size: 1.2, count: 6, thickness: 0.18, aura: { spread: 0.3, height: 0.5, twist: 0.6, taper: 0.3 } }],
  ]),
  auraPreset('aura-storm-wings', { name: 'Storm Wings', description: 'Flame-feather wings with lightning between them.', icon: '🌩️' }, glow('#e0f2fe', '#2563eb'), [
    ['aura-wings', { size: 1.8, count: 7, thickness: 0.25, aura: { spread: 0.5, height: 0.4, twist: 0.4, taper: 0.9 } }],
    ['aura-lightning', { size: 1, count: 3, thickness: 0.1, aura: { spread: 0.2, height: 0.3, twist: 0.6, taper: 0.7 } }],
  ]),
  auraPreset('aura-moonlit', { name: 'Moonlit', description: 'A silver crescent with soft mist rising behind.', icon: '🌙' }, glow('#f8fafc', '#93c5fd'), [
    ['aura-crescent', { size: 1.2, count: 2, thickness: 0.28, aura: { spread: 0.2, height: 0.2, twist: 0.35, taper: 0.6 } }],
    ['aura-smoke', { name: 'Mist', size: 0.6, count: 4, thickness: 0.2, aura: { spread: 0.4, height: 0.35, twist: 0.3, taper: 0.8 } }],
  ]),
];

/** Hair colour presets: a natural range plus fantasy shades. `tip` makes it two-tone (roots → tips). */
export const HAIR_COLORS: { id: string; name: string; color: HairColor; fantasy?: boolean }[] = [
  { id: 'black', name: 'Black', color: { root: '#1b1712', tip: null, highlight: null } },
  { id: 'dark-brown', name: 'Dark brown', color: { root: '#3b2416', tip: null, highlight: null } },
  { id: 'brown', name: 'Brown', color: { root: '#6b4329', tip: null, highlight: null } },
  { id: 'auburn', name: 'Auburn', color: { root: '#7a2e1c', tip: null, highlight: null } },
  { id: 'ginger', name: 'Ginger', color: { root: '#b5541c', tip: null, highlight: null } },
  { id: 'blonde', name: 'Blonde', color: { root: '#d8b26e', tip: null, highlight: null } },
  { id: 'platinum', name: 'Platinum', color: { root: '#ece3cf', tip: null, highlight: null } },
  { id: 'grey', name: 'Grey', color: { root: '#9a9a9a', tip: null, highlight: null } },
  { id: 'white', name: 'White', color: { root: '#ececec', tip: null, highlight: null } },
  { id: 'ombre', name: 'Brown to blonde', color: { root: '#3b2416', tip: '#d8b26e', highlight: null } },
  { id: 'pink', name: 'Pink', color: { root: '#f472b6', tip: null, highlight: null }, fantasy: true },
  { id: 'blue', name: 'Blue', color: { root: '#3b82f6', tip: null, highlight: null }, fantasy: true },
  { id: 'purple', name: 'Purple', color: { root: '#8b5cf6', tip: null, highlight: null }, fantasy: true },
  { id: 'green', name: 'Green', color: { root: '#22c55e', tip: null, highlight: null }, fantasy: true },
  { id: 'silver', name: 'Silver', color: { root: '#c0c7d1', tip: null, highlight: '#f8fafc' }, fantasy: true },
  { id: 'midnight-pink', name: 'Midnight to pink', color: { root: '#1f2937', tip: '#ec4899', highlight: null }, fantasy: true },
  { id: 'teal-violet', name: 'Teal to violet', color: { root: '#0f766e', tip: '#a78bfa', highlight: null }, fantasy: true },
];

/** Glow colour sets for auras: core (inside / base) → edge (tips). */
export const GLOW_COLORS: { id: string; name: string; color: GlowColor }[] = [
  { id: 'fire', name: 'Fire', color: { core: '#fff3b0', edge: '#ef4410' } },
  { id: 'ice', name: 'Ice', color: { core: '#f0fbff', edge: '#38bdf8' } },
  { id: 'void', name: 'Void', color: { core: '#1e0b3a', edge: '#a855f7' } },
  { id: 'electric', name: 'Electric', color: { core: '#ffffff', edge: '#facc15' } },
  { id: 'gold', name: 'Gold', color: { core: '#fff7d6', edge: '#fbbf24' } },
  { id: 'sakura', name: 'Sakura', color: { core: '#fff1f7', edge: '#f472b6' } },
  { id: 'toxic', name: 'Toxic', color: { core: '#ecfccb', edge: '#16a34a' } },
  { id: 'shadow', name: 'Shadow', color: { core: '#6b7280', edge: '#111827' } },
  { id: 'ocean', name: 'Ocean', color: { core: '#e0f2fe', edge: '#2563eb' } },
  { id: 'white', name: 'Pure white', color: { core: '#ffffff', edge: null } },
];

const hc = (root: string, tip: string | null = null, highlight: string | null = null): HairColor => ({ root, tip, highlight });

/** About a dozen styles typically worn by women and a dozen typically worn by men; all original and generic. */
export const HAIR_PRESETS: AccessoryPreset[] = [
  // ----- women's picks -----
  hairPreset('hair-long-sleek', { name: 'Long and sleek', description: 'Straight hair past the shoulders with curtain bangs.', icon: '💇‍♀️', styles: ['Long'], pick: 'women' }, hc('#1b1712'), [
    ['hair-cap', { hair: { length: 0.4 } }],
    ['hair-long', { count: 14, hair: { length: 0.7, volume: 0.4, curl: 0.05 } }],
    ['hair-curtain', { count: 6, hair: { length: 0.45 } }],
  ]),
  hairPreset('hair-beach-waves', { name: 'Beach waves', description: 'Long loose waves, brown fading to blonde.', icon: '🌊', styles: ['Long'], pick: 'women' }, hc('#3b2416', '#d8b26e'), [
    ['hair-cap', { hair: { length: 0.4 } }],
    ['hair-long-wavy', { count: 14, hair: { length: 0.7, volume: 0.6, curl: 0.55 } }],
    ['hair-side-fringe', { count: 5, hair: { length: 0.4, fringe: 0.6 } }],
  ]),
  hairPreset('hair-shoulder-waves', { name: 'Shoulder waves', description: 'Medium wavy hair with a middle part.', icon: '🌊', styles: ['Medium'], pick: 'women' }, hc('#7a2e1c'), [
    ['hair-cap', {}],
    ['hair-wavy', { count: 14, hair: { length: 0.5, curl: 0.6 } }],
    ['hair-curtain', { count: 4, hair: { length: 0.3 } }],
  ]),
  hairPreset('hair-soft-bob', { name: 'Soft bob', description: 'Chin-length bob with a side-swept fringe.', icon: '💁', styles: ['Short', 'Medium'], pick: 'women' }, hc('#6b4329', null, '#b07b4f'), [
    ['hair-cap', {}],
    ['hair-bob', { count: 8, hair: { length: 0.6, volume: 0.45, curl: 0.5 } }],
    ['hair-side-fringe', { count: 6, hair: { length: 0.5, fringe: 0.8 } }],
  ]),
  hairPreset('hair-high-pony', { name: 'Sleek high ponytail', description: 'Pulled-back hair in a high ponytail.', icon: '🎀', styles: ['Updos'], pick: 'women' }, hc('#d8b26e'), [
    ['hair-cap', { hair: { length: 0.1, volume: 0.2 } }],
    ['hair-ponytail-high', { hair: { length: 0.6, volume: 0.5, curl: 0.2, tilt: 0.4 } }],
    ['hair-curtain', { count: 4, hair: { length: 0.25, volume: 0.2 } }],
  ]),
  hairPreset('hair-low-pony', { name: 'Low ponytail', description: 'Relaxed ponytail at the nape with face-framing bangs.', icon: '🎀', styles: ['Updos'], pick: 'women' }, hc('#3b2416'), [
    ['hair-cap', { hair: { length: 0.2, volume: 0.25 } }],
    ['hair-ponytail-low', { hair: { length: 0.6, volume: 0.45 } }],
    ['hair-curtain', { count: 6, hair: { length: 0.5 } }],
  ]),
  hairPreset('hair-top-bun', { name: 'Messy top bun', description: 'Big swirled bun on top with loose bangs.', icon: '🍙', styles: ['Updos'], pick: 'women' }, hc('#b5541c'), [
    ['hair-cap', { hair: { length: 0.1, volume: 0.25 } }],
    ['hair-bun', { hair: { volume: 0.6, curl: 0.7, tilt: 0.8 } }],
    ['hair-curtain', { count: 4, hair: { length: 0.3, curl: 0.5 } }],
  ]),
  hairPreset('hair-space-buns', { name: 'Space buns', description: 'Two buns on top with a short fringe.', icon: '🍡', styles: ['Updos', 'Anime'], pick: 'women' }, hc('#f472b6'), [
    ['hair-cap', { hair: { length: 0.2 } }],
    ['hair-space-buns', { hair: { volume: 0.45, curl: 0.5 } }],
    ['hair-side-fringe', { count: 7, hair: { length: 0.35, fringe: 0 } }],
  ]),
  hairPreset('hair-twin-tails', { name: 'Twin tails with bangs', description: 'Two high tails and straight bangs.', icon: '🎏', styles: ['Anime', 'Long'], pick: 'women' }, hc('#3b82f6', '#93c5fd'), [
    ['hair-cap', { hair: { length: 0.3 } }],
    ['hair-twin-tails', { hair: { length: 0.75, volume: 0.5, tilt: 0.3 } }],
    ['hair-side-fringe', { count: 7, hair: { length: 0.5, fringe: 0 } }],
  ]),
  hairPreset('hair-single-braid', { name: 'Single braid', description: 'One long braid down the back.', icon: '🪢', styles: ['Long', 'Updos'], pick: 'women' }, hc('#6b4329'), [
    ['hair-cap', { hair: { length: 0.2, volume: 0.25 } }],
    ['hair-braid', { count: 8, hair: { length: 0.7, volume: 0.5 } }],
    ['hair-curtain', { count: 4, hair: { length: 0.3 } }],
  ]),
  hairPreset('hair-twin-braids', { name: 'Twin braids', description: 'Two braids behind the ears.', icon: '🪢', styles: ['Long'], pick: 'women' }, hc('#1b1712'), [
    ['hair-cap', { hair: { length: 0.2, volume: 0.25 } }],
    ['hair-twin-braids', { count: 6, hair: { length: 0.55, volume: 0.4 } }],
    ['hair-side-fringe', { count: 4, hair: { length: 0.3, fringe: -0.5 } }],
  ]),
  hairPreset('hair-hime', { name: 'Hime cut', description: 'Blunt bangs, cheek-length side locks and long straight hair.', icon: '🎎', styles: ['Long', 'Anime'], pick: 'women' }, hc('#1b1712', null, '#4c1d95'), [
    ['hair-cap', {}],
    ['hair-hime', { hair: { length: 0.7, volume: 0.3 } }],
  ]),
  hairPreset('hair-big-curls', { name: 'Big curls', description: 'Full, rounded curly hair with lots of volume.', icon: '☁️', styles: ['Textured', 'Medium'], pick: 'women' }, hc('#1b1712', '#6b4329'), [
    ['hair-curly', { count: 6, hair: { length: 0.7, volume: 0.75, curl: 0.7 } }],
  ]),
  // ----- men's picks -----
  hairPreset('hair-short-crop', { name: 'Classic short crop', description: 'Short textured top, neat sides.', icon: '✂️', styles: ['Short'], pick: 'men' }, hc('#3b2416'), [['hair-crop', { count: 14, hair: { length: 0.35, volume: 0.4, tilt: 0.4 } }]]),
  hairPreset('hair-buzz-cut', { name: 'Buzz cut', description: 'Very short all over.', icon: '💈', styles: ['Short'], pick: 'men' }, hc('#1b1712'), [['hair-buzz', { hair: { length: 0.2, volume: 0.5 } }]]),
  hairPreset('hair-undercut-quiff', { name: 'Undercut quiff', description: 'Short sides, longer top swept up and over.', icon: '💇', styles: ['Short'], pick: 'men' }, hc('#6b4329'), [['hair-undercut', { count: 9, hair: { length: 0.45, volume: 0.55, part: 0.5, tilt: 0.7 } }]]),
  hairPreset('hair-side-part', { name: 'Swept side part', description: 'Short hair parted on one side and swept across.', icon: '🌬️', styles: ['Short'], pick: 'men' }, hc('#1b1712'), [
    ['hair-cap', { hair: { length: 0.15, volume: 0.45 } }],
    ['hair-side-fringe', { count: 6, hair: { length: 0.1, volume: 0.6, fringe: 1, part: -0.7 } }],
  ]),
  hairPreset('hair-spiky', { name: 'Spiky anime', description: 'Big sharp spikes with spiky bangs.', icon: '⚡', styles: ['Anime', 'Short'], pick: 'men' }, hc('#facc15', '#f97316'), [
    ['hair-cap', { hair: { volume: 0.4 } }],
    ['hair-spikes', { count: 12, hair: { length: 0.7, volume: 0.6, tilt: -0.3, curl: 0.15 } }],
  ]),
  hairPreset('hair-mohawk', { name: 'Mohawk', description: 'A tall fin of spikes on a shaved head.', icon: '🦔', styles: ['Short'], pick: 'men' }, hc('#22c55e', '#166534'), [['hair-mohawk', { count: 8, hair: { length: 0.6, volume: 0.5, tilt: 0.3 } }]]),
  hairPreset('hair-wolf-cut', { name: 'Wolf cut', description: 'Shaggy layers with flicked-out ends.', icon: '🐺', styles: ['Medium'], pick: 'men' }, hc('#3b2416'), [['hair-wolf', { count: 14, hair: { length: 0.5, volume: 0.6, curl: 0.6, fringe: 0.2 } }]]),
  hairPreset('hair-middle-curtains', { name: 'Middle-part curtains', description: 'Medium hair parted in the middle, falling to each side.', icon: '🪟', styles: ['Medium'], pick: 'men' }, hc('#6b4329'), [
    ['hair-cap', { hair: { length: 0.3, volume: 0.4 } }],
    ['hair-curtain', { count: 8, hair: { length: 0.3, volume: 0.5 } }],
  ]),
  hairPreset('hair-messy-medium', { name: 'Messy medium', description: 'Loose, slightly wavy hair to the jaw.', icon: '🌊', styles: ['Medium'], pick: 'men' }, hc('#7a2e1c'), [
    ['hair-cap', { hair: { volume: 0.45 } }],
    ['hair-wavy', { count: 12, hair: { length: 0.15, volume: 0.4, curl: 0.35 } }],
    ['hair-side-fringe', { count: 5, hair: { length: 0.3, fringe: 0.4 } }],
  ]),
  hairPreset('hair-side-shave', { name: 'Side shave', description: 'One side buzzed, longer hair swept to the other.', icon: '〰️', styles: ['Short', 'Medium'], pick: 'men' }, hc('#8b5cf6'), [
    ['hair-buzz', { hair: { length: 0.2, volume: 0.4 } }],
    ['hair-side-shave', { count: 8, hair: { length: 0.35, volume: 0.45, part: 1 } }],
  ]),
  hairPreset('hair-locs', { name: 'Shoulder locs', description: 'Neat, even locs falling to the shoulders, a few with gold wraps.', icon: '🌿', styles: ['Textured', 'Long'], pick: 'men', version: 3 }, hc('#1b1712', '#3b2416', '#c9a24b'), [
    ['hair-buzz', { hair: { length: 0.2, volume: 0.6 } }],
    ['hair-locs', { count: 18, hair: { length: 0.42, volume: 0.45, curl: 0.12, tilt: 0.45 } }],
  ]),
  hairPreset('hair-afro', { name: 'Rounded afro', description: 'Full rounded afro-textured hair.', icon: '☁️', styles: ['Textured'], pick: 'men' }, hc('#1b1712'), [['hair-curly', { count: 8, hair: { length: 0.1, volume: 0.9, curl: 0.8 } }]]),
  hairPreset('hair-low-bun', { name: 'Low bun', description: 'Hair pulled back into a bun at the nape.', icon: '🍙', styles: ['Updos'], pick: 'men' }, hc('#3b2416'), [
    ['hair-cap', { hair: { length: 0.2, volume: 0.35 } }],
    ['hair-bun', { hair: { volume: 0.35, curl: 0.4, tilt: -0.5 } }],
  ]),
];

/** Headband arch over the top of the head (a visor plate bent ear to ear). */
const ARCH: PartSpec = { name: 'Headband', size: 2, curve: 1, thickness: 0.16, position: [0, 0.08, 0], rotation: [-90, 0, 0] };

/** Small flower (a tiny five-point crown) on a head ring at angle `a` (degrees, 0 = front), facing outward. */
const flower = (a: number, role: ColorRole): PartSpec => {
  const r = (a * Math.PI) / 180;
  return {
    name: 'Flower',
    size: 0.3,
    curve: 0.35,
    count: 5,
    thickness: 0.06,
    position: [Math.round(Math.sin(r) * 0.62 * 100) / 100, -0.12, Math.round(Math.cos(r) * 0.62 * 100) / 100],
    rotation: [0, a - 90, -90],
    colorRole: role,
    material: 'gloss',
  };
};

const ITEM_PRESETS: AccessoryPreset[] = [
  preset(
    'royal-crown',
    { name: 'Royal crown', description: 'Gold crown with a velvet cap and a jewel on top.', icon: '👑', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#7f1d1d', secondary: '#f5f5f4', accent: '#eab308' },
    [
      ['crown', { size: 1.18, curve: 0.45, count: 5, thickness: 0.28, position: [0, -0.06, 0], colorRole: 'accent', material: 'metal' }],
      ['beanie', { name: 'Velvet cap', size: 1.04, curve: 0.25, count: 1, thickness: 0.06, position: [0, -0.04, 0], colorRole: 'primary', material: 'matte' }],
      ['halo', { name: 'Fur rim', size: 1.18, curve: 0, thickness: 0.06, position: [0, -0.04, 0], colorRole: 'secondary', material: 'matte' }],
    ],
  ),
  preset(
    'spiked-crown',
    { name: 'Spiked crown', description: 'Tall dark spikes on an iron band with a red rim.', icon: '🗡️', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#27272a', secondary: '#a1a1aa', accent: '#dc2626' },
    [
      ['crown', { size: 1.22, curve: 0.9, count: 9, thickness: 0.18, position: [0, -0.06, 0], colorRole: 'primary', material: 'metal' }],
      ['halo', { name: 'Rim', size: 1.22, curve: 0, thickness: 0.05, position: [0, 0.02, 0], colorRole: 'accent', material: 'gloss' }],
    ],
  ),
  preset(
    'angel-halo-wings',
    { name: 'Angel halo and wings', description: 'Glowing halo with small feathered wings behind the head.', icon: '😇', categories: ['Headwear', 'Fantasy', 'Cute'] },
    'HatAttachment',
    { primary: '#f8fafc', secondary: '#e0e7ff', accent: '#fde68a' },
    [
      ['halo', { size: 1, curve: 0, thickness: 0.06, position: [0, 0.35, 0], colorRole: 'accent', material: 'emissive' }],
      ['wings', { name: 'Small wings', size: 1.4, curve: 0.4, count: 3, thickness: 0.05, position: [0, -0.6, -0.66], colorRole: 'primary', material: 'matte' }],
    ],
  ),
  preset(
    'demon-horns',
    { name: 'Demon horns', description: 'Two glossy curved horns.', icon: '😈', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#b91c1c', secondary: '#1c1917', accent: '#f97316' },
    [['horns', { size: 0.6, curve: 0.45, count: 2, thickness: 0.12, position: [0, -0.15, 0.15], colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'dragon-horns',
    { name: 'Dragon horns', description: 'Four long horns sweeping back.', icon: '🐉', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#14532d', secondary: '#d6d3d1', accent: '#facc15' },
    [
      ['horns', { name: 'Long horns', size: 0.95, curve: 0.6, count: 2, thickness: 0.15, position: [0, -0.2, -0.05], rotation: [0, 180, 0], colorRole: 'secondary', material: 'gloss' }],
      ['horns', { name: 'Short horns', size: 0.5, curve: 0.5, count: 2, thickness: 0.1, position: [0, -0.35, 0.15], rotation: [0, 180, 0], scale: 1.6, colorRole: 'secondary', material: 'gloss' }],
    ],
  ),
  preset(
    'cat-ear-headphones',
    { name: 'Cat-ear headphones', description: 'Headband with ear cups and little cat ears.', icon: '🎧', categories: ['Headwear', 'Cute', 'Tech'] },
    'HatAttachment',
    { primary: '#f9a8d4', secondary: '#1f2937', accent: '#fef3c7' },
    [
      ['visor', { ...ARCH, colorRole: 'secondary', material: 'gloss' }],
      ['shoulder-pads', { name: 'Left ear cup', size: 0.55, curve: 0.5, count: 1, thickness: 0.1, position: [0.6, -0.6, 0], rotation: [0, 0, -90], colorRole: 'primary', material: 'gloss' }],
      ['shoulder-pads', { name: 'Right ear cup', size: 0.55, curve: 0.5, count: 1, thickness: 0.1, position: [-0.6, -0.6, 0], rotation: [0, 0, 90], colorRole: 'primary', material: 'gloss' }],
      ['cat-ears', { size: 0.42, curve: 0.3, thickness: 0.35, position: [0, -0.06, 0], colorRole: 'primary', material: 'matte' }],
    ],
  ),
  preset(
    'bunny-ears',
    { name: 'Bunny ears', description: 'Tall soft ears with pink insides on a headband.', icon: '🐰', categories: ['Headwear', 'Cute'] },
    'HatAttachment',
    { primary: '#f8fafc', secondary: '#f9a8d4', accent: '#e5e7eb' },
    [
      ['cat-ears', { name: 'Ears', size: 1.1, curve: 0.08, thickness: 0.32, position: [0, -0.06, 0], colorRole: 'primary' }],
      ['cat-ears', { name: 'Inner ears', size: 0.85, curve: 0.08, thickness: 0.16, position: [0, -0.02, 0.035], colorRole: 'secondary' }],
      ['visor', { ...ARCH, thickness: 0.12, colorRole: 'accent', material: 'gloss' }],
    ],
  ),
  preset(
    'fox-ears',
    { name: 'Fox ears', description: 'Wide orange ears with cream insides.', icon: '🦊', categories: ['Headwear', 'Cute'] },
    'HatAttachment',
    { primary: '#ea580c', secondary: '#fff7ed', accent: '#431407' },
    [
      ['cat-ears', { name: 'Ears', size: 0.6, curve: 0.35, thickness: 0.5, position: [0, -0.06, 0], colorRole: 'primary' }],
      ['cat-ears', { name: 'Inner ears', size: 0.42, curve: 0.35, thickness: 0.3, position: [0, -0.03, 0.04], colorRole: 'secondary' }],
    ],
  ),
  preset(
    'fox-tail',
    { name: 'Fox tail', description: 'Big bushy tail for the waist.', icon: '🦊', categories: ['Back', 'Cute'] },
    'WaistBackAttachment',
    { primary: '#ea580c', secondary: '#fff7ed', accent: '#431407' },
    [['tail', { size: 1.7, curve: 0.35, count: 10, thickness: 0.34, position: [0, -0.3, -0.1], rotation: [-110, 0, 0], colorRole: 'primary' }]],
  ),
  preset(
    'devil-tail',
    { name: 'Devil tail', description: 'Thin curling red tail.', icon: '😈', categories: ['Back', 'Fantasy'] },
    'WaistBackAttachment',
    { primary: '#b91c1c', secondary: '#1c1917', accent: '#f97316' },
    [['tail', { size: 1.6, curve: 0.65, count: 10, thickness: 0.08, position: [0, -0.3, -0.1], rotation: [-110, 0, 0], colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'ninja-mask',
    { name: 'Ninja mask', description: 'Dark face wrap with a red headband.', icon: '🥷', categories: ['Face'] },
    'FaceFrontAttachment',
    { primary: '#111827', secondary: '#374151', accent: '#dc2626' },
    [
      ['mask', { name: 'Face wrap', size: 1.3, curve: 0.7, thickness: 0.5, position: [0, -0.28, 0.04], colorRole: 'primary' }],
      ['mask', { name: 'Headband', size: 1.32, curve: 0.7, thickness: 0.16, position: [0, 0.34, 0.04], colorRole: 'accent' }],
    ],
  ),
  preset(
    'cyber-visor',
    { name: 'Cyber visor', description: 'Glowing wraparound visor in a metal frame.', icon: '🥽', categories: ['Face', 'Tech'] },
    'FaceFrontAttachment',
    { primary: '#1e293b', secondary: '#64748b', accent: '#22d3ee' },
    [
      ['visor', { name: 'Frame', size: 1.42, curve: 0.65, thickness: 0.36, position: [0, 0.1, 0.02], colorRole: 'primary', material: 'metal' }],
      ['visor', { name: 'Glow lens', size: 1.3, curve: 0.65, thickness: 0.22, position: [0, 0.1, 0.07], colorRole: 'accent', material: 'emissive' }],
    ],
  ),
  preset(
    'knight-helmet',
    { name: 'Knight helmet', description: 'Steel dome, face guard with an eye slit and a red crest.', icon: '🛡️', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#9ca3af', secondary: '#111827', accent: '#b91c1c' },
    [
      ['shoulder-pads', { name: 'Dome', size: 1.36, curve: 0.45, count: 1, thickness: 0.1, position: [0, -0.5, 0], colorRole: 'primary', material: 'metal' }],
      ['mask', { name: 'Face guard', size: 1.3, curve: 0.7, thickness: 0.5, position: [0, -0.86, 0.66], colorRole: 'primary', material: 'metal' }],
      ['visor', { name: 'Eye slit', size: 1.1, curve: 0.7, thickness: 0.1, position: [0, -0.5, 0.66], colorRole: 'secondary', material: 'matte' }],
      ['horns', { name: 'Crest', size: 0.6, curve: 0.6, count: 1, thickness: 0.08, position: [0, 0, 0], rotation: [0, 180, 0], colorRole: 'accent', material: 'matte' }],
    ],
  ),
  preset(
    'wizard-hat',
    { name: 'Wizard hat', description: 'Tall bent cone with a wide brim and a gold band.', icon: '🧙', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#4c1d95', secondary: '#312e81', accent: '#facc15' },
    [
      ['horns', { name: 'Cone', size: 1.4, curve: 0.2, count: 1, thickness: 0.55, position: [0, -0.1, 0], colorRole: 'primary' }],
      ['halo', { name: 'Brim', size: 1.55, curve: 0, thickness: 0.1, position: [0, -0.06, 0], colorRole: 'primary', material: 'matte' }],
      ['halo', { name: 'Inner brim', size: 1.25, curve: 0, thickness: 0.08, position: [0, -0.06, 0], colorRole: 'secondary', material: 'matte' }],
      ['halo', { name: 'Band', size: 1.1, curve: 0, thickness: 0.05, position: [0, 0.03, 0], colorRole: 'accent', material: 'metal' }],
    ],
  ),
  preset(
    'school-backpack',
    { name: 'School backpack', description: 'Roomy backpack with two pockets and a top handle.', icon: '🎒', categories: ['Back'] },
    'BodyBackAttachment',
    { primary: '#2563eb', secondary: '#facc15', accent: '#1e293b' },
    [
      ['backpack', { size: 1.5, curve: 0.5, count: 2, thickness: 0.5, position: [0, 0, -0.27], colorRole: 'primary' }],
      ['halo', { name: 'Handle', size: 0.4, curve: 0, thickness: 0.04, position: [0, 0.77, -0.27], rotation: [90, 0, 0], colorRole: 'accent', material: 'gloss' }],
    ],
  ),
  preset(
    'jetpack',
    { name: 'Jetpack', description: 'Metal pack with two thrusters and glowing flames.', icon: '🚀', categories: ['Back', 'Tech'] },
    'BodyBackAttachment',
    { primary: '#6b7280', secondary: '#111827', accent: '#f97316' },
    [
      ['backpack', { name: 'Tank', size: 1.4, curve: 0.5, count: 1, thickness: 0.45, position: [0, 0.05, -0.25], colorRole: 'primary', material: 'metal' }],
      ['tail', { name: 'Left thruster', size: 0.7, curve: 0, count: 4, thickness: 0.2, position: [0.38, -1.25, -0.5], rotation: [0, 0, 0], colorRole: 'secondary', material: 'metal' }],
      ['tail', { name: 'Right thruster', size: 0.7, curve: 0, count: 4, thickness: 0.2, position: [-0.38, -1.25, -0.5], rotation: [0, 0, 0], colorRole: 'secondary', material: 'metal' }],
      ['horns', { name: 'Left flame', size: 0.4, curve: 0, count: 1, thickness: 0.14, position: [0.38, -1.22, -0.5], rotation: [180, 0, 0], colorRole: 'accent', material: 'emissive' }],
      ['horns', { name: 'Right flame', size: 0.4, curve: 0, count: 1, thickness: 0.14, position: [-0.38, -1.22, -0.5], rotation: [180, 0, 0], colorRole: 'accent', material: 'emissive' }],
    ],
  ),
  preset(
    'bat-wings',
    { name: 'Bat wings', description: 'Wide dark wings with five long vanes.', icon: '🦇', categories: ['Back', 'Fantasy'] },
    'BodyBackAttachment',
    { primary: '#1f1b2e', secondary: '#4c1d95', accent: '#a855f7' },
    [['wings', { size: 2.6, curve: 0.6, count: 5, thickness: 0.05, position: [0, 0.4, -0.15], colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'butterfly-wings',
    { name: 'Butterfly wings', description: 'Two pairs of bright wings.', icon: '🦋', categories: ['Back', 'Cute'] },
    'BodyBackAttachment',
    { primary: '#c084fc', secondary: '#38bdf8', accent: '#fde68a' },
    [
      ['wings', { name: 'Upper wings', size: 2.4, curve: 0.2, count: 2, thickness: 0.04, position: [0, 0.5, -0.15], colorRole: 'primary' }],
      ['wings', { name: 'Lower wings', size: 1.6, curve: 0.3, count: 2, thickness: 0.04, position: [0, -0.15, -0.18], colorRole: 'secondary' }],
    ],
  ),
  preset(
    'armor-shoulder-pad',
    { name: 'Armor shoulder pad', description: 'Layered steel pad for the left shoulder.', icon: '🛡️', categories: ['Shoulders', 'Fantasy'] },
    'LeftShoulderAttachment',
    { primary: '#9ca3af', secondary: '#374151', accent: '#eab308' },
    [
      ['shoulder-pads', { size: 1.15, curve: 0.5, count: 3, thickness: 0.1, position: [0, -0.02, 0], rotation: [0, 0, -8], colorRole: 'primary', material: 'metal' }],
      ['halo', { name: 'Trim', size: 1.12, curve: 0, thickness: 0.04, position: [0, 0.01, 0], rotation: [0, 0, -8], colorRole: 'accent', material: 'metal' }],
    ],
  ),
  preset(
    'spiked-pauldron',
    { name: 'Spiked pauldron', description: 'Dark pad with spikes for the right shoulder.', icon: '⚔️', categories: ['Shoulders', 'Fantasy'] },
    'RightShoulderAttachment',
    { primary: '#27272a', secondary: '#a1a1aa', accent: '#dc2626' },
    [
      ['shoulder-pads', { size: 1.15, curve: 0.55, count: 2, thickness: 0.12, position: [0, -0.05, 0], rotation: [0, 0, 15], colorRole: 'primary', material: 'metal' }],
      ['horns', { name: 'Spikes', size: 0.4, curve: 0, count: 3, thickness: 0.08, position: [0, 0.15, 0], rotation: [0, 90, 15], colorRole: 'secondary', material: 'metal' }],
    ],
  ),
  preset(
    'flower-crown',
    { name: 'Flower crown', description: 'Green ring with five little flowers.', icon: '🌸', categories: ['Headwear', 'Cute'] },
    'HatAttachment',
    { primary: '#f472b6', secondary: '#16a34a', accent: '#fde047' },
    [
      ['halo', { name: 'Vine ring', size: 1.24, curve: 0, thickness: 0.05, position: [0, -0.12, 0], colorRole: 'secondary', material: 'matte' }],
      ['crown', flower(-60, 'primary')],
      ['crown', flower(-30, 'accent')],
      ['crown', flower(0, 'primary')],
      ['crown', flower(30, 'accent')],
      ['crown', flower(60, 'primary')],
    ],
  ),
  preset(
    'star-halo',
    { name: 'Star halo', description: 'Gold ring of star points just above the head.', icon: '⭐', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#fbbf24', secondary: '#fef3c7', accent: '#f59e0b' },
    [
      ['halo', { size: 1.15, curve: 0, thickness: 0.05, position: [0, 0.1, 0], colorRole: 'primary', material: 'metal' }],
      ['crown', { name: 'Star points', size: 1.1, curve: 0.7, count: 8, thickness: 0.05, position: [0, 0.06, 0], colorRole: 'accent', material: 'gloss' }],
    ],
  ),
  preset(
    'sports-cap',
    { name: 'Sports cap', description: 'Classic cap with a contrast brim button.', icon: '🧢', categories: ['Headwear'] },
    'HatAttachment',
    { primary: '#0f766e', secondary: '#f8fafc', accent: '#f59e0b' },
    [
      ['cap', { size: 1.35, curve: 0.45, thickness: 0.3, position: [0, -0.4, 0], colorRole: 'primary' }],
      ['shoulder-pads', { name: 'Top button', size: 0.2, curve: 0.5, count: 1, thickness: 0.04, position: [0, 0.1, 0], colorRole: 'secondary' }],
    ],
  ),
];

/** Phase 2: presets built from the new rigid items (items.ts): glasses, jewellery, ties, back gear, hats and clips. */
const ITEM2_PRESETS: AccessoryPreset[] = [
  preset(
    'scholar-glasses',
    { name: 'Scholar glasses', description: 'Thin round gold frames for the library look.', icon: '👓', categories: ['Face'] },
    'FaceFrontAttachment',
    { primary: '#1f2937', secondary: '#d4a017', accent: '#e0f2fe' },
    [['glasses-round', { size: 1.4, curve: 0, thickness: 0.12, colorRole: 'secondary', material: 'metal' }]],
  ),
  preset(
    'bookworm-frames',
    { name: 'Bookworm frames', description: 'Chunky square frames with a bold top bar.', icon: '🤓', categories: ['Face'] },
    'FaceFrontAttachment',
    { primary: '#111827', secondary: '#7c2d12', accent: '#fef3c7' },
    [['glasses-square', { size: 1.5, curve: 0.6, thickness: 0.35, colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'cyber-shades',
    { name: 'Cyber shades', description: 'One wrap-around visor lens in neon teal.', icon: '🕶️', categories: ['Face', 'Tech'] },
    'FaceFrontAttachment',
    { primary: '#0f172a', secondary: '#334155', accent: '#2dd4bf' },
    [['shades-visor', { size: 1.6, curve: 0.65, thickness: 0.2, colorRole: 'accent', material: 'gloss' }]],
  ),
  preset(
    'captains-patch',
    { name: 'Captain’s eye patch', description: 'Leather patch on a slanted strap.', icon: '🏴‍☠️', categories: ['Face', 'Fantasy'] },
    'FaceFrontAttachment',
    { primary: '#1c1917', secondary: '#292524', accent: '#a8a29e' },
    [['eye-patch', { size: 1.5, curve: 0.7, thickness: 0.25, colorRole: 'secondary' }]],
  ),
  preset(
    'pearl-earrings',
    { name: 'Pearl earrings', description: 'Small gold hoops, each with a pearl drop.', icon: '🦪', categories: ['Face', 'Cute'] },
    'FaceFrontAttachment',
    { primary: '#fde68a', secondary: '#f8fafc', accent: '#d4a017' },
    [
      ['earrings', { name: 'Hoops', size: 0.6, curve: 0, count: 1, thickness: 0.12, colorRole: 'accent', material: 'metal' }],
      ['earrings', { name: 'Pearls', size: 0.6, curve: 0.55, count: 1, thickness: 0.02, colorRole: 'secondary', material: 'gloss' }],
    ],
  ),
  preset(
    'silver-ear-cuffs',
    { name: 'Silver ear cuffs', description: 'Big hoops with two cuffs stacked up each ear.', icon: '💍', categories: ['Face'] },
    'FaceFrontAttachment',
    { primary: '#e5e7eb', secondary: '#9ca3af', accent: '#cbd5e1' },
    [['earrings', { size: 1.6, curve: 0, count: 3, thickness: 0.25, colorRole: 'primary', material: 'metal' }]],
  ),
  preset(
    'desert-bandana',
    { name: 'Desert bandana', description: 'Patterned-colour cloth pulled up over the lower face.', icon: '🤠', categories: ['Face'] },
    'FaceFrontAttachment',
    { primary: '#b91c1c', secondary: '#dc2626', accent: '#fef2f2' },
    [['bandana', { size: 1.4, curve: 0.55, thickness: 0.35, colorRole: 'primary' }]],
  ),
  preset(
    'studio-headphones',
    { name: 'Studio headphones', description: 'Over-ear cups on a padded band.', icon: '🎧', categories: ['Headwear', 'Tech'] },
    'HatAttachment',
    { primary: '#111827', secondary: '#6b7280', accent: '#22d3ee' },
    [['headphones', { size: 1.6, curve: 0.5, thickness: 0.3, colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'bunny-bow',
    { name: 'Bunny bow', description: 'Big satin bow with loops standing up like ears.', icon: '🎀', categories: ['Hair clips', 'Cute'] },
    'HairAttachment',
    { primary: '#f9a8d4', secondary: '#fdf2f8', accent: '#ec4899' },
    [['bow', { size: 1.8, curve: 1, count: 1, thickness: 0.02, position: [0, 0.02, -0.2], colorRole: 'accent', material: 'gloss' }]],
  ),
  preset(
    'double-bow',
    { name: 'Double bow', description: 'Layered back bow with long ribbon tails.', icon: '🎀', categories: ['Hair clips', 'Cute'] },
    'HairAttachment',
    { primary: '#1e3a8a', secondary: '#bfdbfe', accent: '#1d4ed8' },
    [['bow', { size: 1.4, curve: 0.3, count: 2, thickness: 0.4, colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'school-ribbon',
    { name: 'School ribbon', description: 'Neat ribbon tie with two tails on the chest.', icon: '🎗️', categories: ['Neck', 'Cute'] },
    'NeckAttachment',
    { primary: '#be123c', secondary: '#ffe4e6', accent: '#9f1239' },
    [['ribbon-tie', { size: 1.2, curve: 0.3, count: 1, thickness: 0.3, colorRole: 'primary' }]],
  ),
  preset(
    'office-tie',
    { name: 'Office tie', description: 'Long classic tie with a slim knot.', icon: '👔', categories: ['Neck'] },
    'NeckAttachment',
    { primary: '#1e3a8a', secondary: '#f8fafc', accent: '#facc15' },
    [['necktie', { size: 1.5, curve: 0.45, thickness: 0.2, colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'golden-chain',
    { name: 'Golden chain', description: 'Heavy gold chain with a round medallion.', icon: '📿', categories: ['Neck'] },
    'NeckAttachment',
    { primary: '#facc15', secondary: '#eab308', accent: '#fde047' },
    [['necklace', { size: 1.6, curve: 0.55, count: 1, thickness: 0.45, colorRole: 'primary', material: 'metal' }]],
  ),
  preset(
    'heart-locket',
    { name: 'Heart locket', description: 'Fine silver chain with a heart pendant.', icon: '💗', categories: ['Neck', 'Cute'] },
    'NeckAttachment',
    { primary: '#e5e7eb', secondary: '#f472b6', accent: '#f9a8d4' },
    [
      ['necklace', { name: 'Chain', size: 0.2, curve: 0.45, count: 1, thickness: 0.06, colorRole: 'primary', material: 'metal' }],
      ['necklace', { name: 'Heart', size: 1.6, curve: 0.45, count: 3, thickness: 0.02, position: [0, 0, 0.005], colorRole: 'secondary', material: 'gloss' }],
    ],
  ),
  preset(
    'gem-pendant',
    { name: 'Gem pendant', description: 'Thin chain holding a long cut gem.', icon: '💎', categories: ['Neck', 'Fantasy'] },
    'NeckAttachment',
    { primary: '#cbd5e1', secondary: '#7c3aed', accent: '#a78bfa' },
    [['necklace', { size: 2, curve: 0.65, count: 2, thickness: 0.1, colorRole: 'secondary', material: 'gloss' }]],
  ),
  preset(
    'cozy-scarf',
    { name: 'Cozy scarf', description: 'Puffy knit wrap with two hanging ends.', icon: '🧣', categories: ['Neck'] },
    'NeckAttachment',
    { primary: '#ea580c', secondary: '#fed7aa', accent: '#9a3412' },
    [['scarf', { size: 1.3, curve: 0.55, count: 2, thickness: 0.3, colorRole: 'primary' }]],
  ),
  preset(
    'knights-back-shield',
    { name: 'Knight’s back shield', description: 'Heater shield with a boss, a sword slung behind it.', icon: '🛡️', categories: ['Back', 'Fantasy'] },
    'BodyBackAttachment',
    { primary: '#1d4ed8', secondary: '#d1d5db', accent: '#facc15' },
    [
      ['back-shield', { size: 1.5, curve: 0.5, count: 2, thickness: 0.3, position: [0, 0.1, -0.3], colorRole: 'primary', material: 'gloss' }],
      ['back-sword', { size: 1.7, curve: 0.75, thickness: 0.3, position: [0, 0, -0.1], colorRole: 'secondary', material: 'metal' }],
    ],
  ),
  preset(
    'round-buckler',
    { name: 'Round buckler', description: 'Domed round shield with a raised rim.', icon: '🛡️', categories: ['Back'] },
    'BodyBackAttachment',
    { primary: '#78350f', secondary: '#a16207', accent: '#d6d3d1' },
    [['back-shield', { size: 1.3, curve: 0.7, count: 1, thickness: 0.35, colorRole: 'primary' }]],
  ),
  preset(
    'wanderers-blade',
    { name: 'Wanderer’s blade', description: 'Long sheathed sword across the back.', icon: '🗡️', categories: ['Back', 'Fantasy'] },
    'BodyBackAttachment',
    { primary: '#111827', secondary: '#1f2937', accent: '#b45309' },
    [['back-sword', { size: 2.2, curve: 0.6, thickness: 0.25, colorRole: 'secondary', material: 'gloss' }]],
  ),
  preset(
    'rockstar-back-guitar',
    { name: 'Rockstar back guitar', description: 'Offset-body guitar slung across the back.', icon: '🎸', categories: ['Back'] },
    'BodyBackAttachment',
    { primary: '#dc2626', secondary: '#111827', accent: '#f8fafc' },
    [['back-guitar', { size: 1.6, curve: 0.6, count: 3, thickness: 0.25, colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'archer-quiver',
    { name: 'Archer quiver', description: 'Leather quiver with six arrows ready.', icon: '🏹', categories: ['Back', 'Fantasy'] },
    'BodyBackAttachment',
    { primary: '#92400e', secondary: '#78350f', accent: '#f5f5f4' },
    [['quiver', { size: 1.5, curve: 0.5, count: 6, thickness: 0.3, colorRole: 'secondary' }]],
  ),
  preset(
    'velvet-top-hat',
    { name: 'Velvet top hat', description: 'Tall top hat with a wide brim.', icon: '🎩', categories: ['Headwear'] },
    'HatAttachment',
    { primary: '#18181b', secondary: '#7f1d1d', accent: '#a1a1aa' },
    [['top-hat', { size: 1, curve: 0.5, thickness: 0.25, colorRole: 'primary', material: 'gloss' }]],
  ),
  preset(
    'sunset-ranch-hat',
    { name: 'Sunset ranch hat', description: 'Creased crown and a brim curled up at the sides.', icon: '🤠', categories: ['Headwear'] },
    'HatAttachment',
    { primary: '#a16207', secondary: '#713f12', accent: '#fde68a' },
    [['cowboy-hat', { size: 1, curve: 0.6, thickness: 0.35, colorRole: 'primary' }]],
  ),
  preset(
    'painters-beret',
    { name: 'Painter’s beret', description: 'Soft tilted beret with a tiny stalk.', icon: '🎨', categories: ['Headwear', 'Cute'] },
    'HatAttachment',
    { primary: '#be123c', secondary: '#fecdd3', accent: '#881337' },
    [['beret', { size: 1.3, curve: 0.45, thickness: 0.3, colorRole: 'primary' }]],
  ),
  preset(
    'festival-bucket-hat',
    { name: 'Festival bucket hat', description: 'Soft crown and a sloping all-round brim.', icon: '👒', categories: ['Headwear'] },
    'HatAttachment',
    { primary: '#65a30d', secondary: '#ecfccb', accent: '#365314' },
    [['bucket-hat', { size: 1, curve: 0.45, thickness: 0.3, colorRole: 'primary' }]],
  ),
  preset(
    'shadow-hood',
    { name: 'Shadow hood', description: 'Deep rigid hood that frames the face.', icon: '🧥', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#1e1b4b', secondary: '#312e81', accent: '#a5b4fc' },
    [['hood', { size: 1, curve: 0.5, thickness: 0.25, colorRole: 'primary' }]],
  ),
  preset(
    'orbiting-gem-crown',
    { name: 'Orbiting gem crown', description: 'A ring of gems circling the head.', icon: '💫', categories: ['Headwear', 'Fantasy'] },
    'HatAttachment',
    { primary: '#7c3aed', secondary: '#c4b5fd', accent: '#facc15' },
    [['orbit-crown', { size: 1, curve: 0.3, count: 7, thickness: 0.25, colorRole: 'accent', material: 'gloss' }]],
  ),
  preset(
    'twin-barrettes',
    { name: 'Twin barrettes', description: 'Two glossy clips with beads above the ear.', icon: '📎', categories: ['Hair clips', 'Cute'] },
    'HairAttachment',
    { primary: '#fbbf24', secondary: '#fef3c7', accent: '#38bdf8' },
    [['barrette', { size: 1.4, curve: 0.65, count: 2, thickness: 0.25, colorRole: 'accent', material: 'gloss' }]],
  ),
  preset(
    'blossom-clip',
    { name: 'Blossom clip', description: 'Five-petal flower clipped above the ear.', icon: '🌸', categories: ['Hair clips', 'Cute'] },
    'HairAttachment',
    { primary: '#f9a8d4', secondary: '#fce7f3', accent: '#f472b6' },
    [
      ['flower-clip', { name: 'Petals', size: 1.2, curve: 0.3, count: 5, thickness: 0.2, colorRole: 'accent' }],
      ['flower-clip', { name: 'Small flower', size: 0.6, curve: 0.4, count: 6, thickness: 0.15, position: [0.6, -0.4, 0.38], colorRole: 'secondary' }],
    ],
  ),
];

/** Hair first, then auras, then the other accessories. */
export const ACCESSORY_PRESETS: AccessoryPreset[] = [...HAIR_PRESETS, ...AURA_PRESETS, ...ITEM_PRESETS, ...ITEM2_PRESETS];

export const PRESETS_BY_ID: ReadonlyMap<string, AccessoryPreset> = new Map(ACCESSORY_PRESETS.map((p) => [p.id, p]));

/** Hair presets matching a style group or a picks chip. */
export function hairPresetsFor(filter: HairFilter): AccessoryPreset[] {
  if (filter === 'all') return HAIR_PRESETS;
  if (filter === 'women' || filter === 'men') return HAIR_PRESETS.filter((p) => p.hair?.pick === filter);
  return HAIR_PRESETS.filter((p) => p.hair?.styles.includes(filter));
}

export const isHairPreset = (p: AccessoryPreset) => p.design.parts.some((x) => isHairKind(x.kind));
export const isAuraPreset = (p: AccessoryPreset) => p.design.parts.some((x) => isAuraKind(x.kind));

export function presetsInCategory(category: PresetCategory | 'all'): AccessoryPreset[] {
  return category === 'all' ? ACCESSORY_PRESETS : ACCESSORY_PRESETS.filter((p) => p.categories.includes(category));
}

export const presetUsesGlow = (p: AccessoryPreset) => p.design.parts.some((x) => x.material === 'emissive');

const copyPart = (p: AccessoryPart, offset: Vec3Tuple = [0, 0, 0]): AccessoryPart => {
  const [lo, hi] = PART_RANGES.position;
  const clamp = (v: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 1000) / 1000;
  return {
    ...p,
    id: newId(),
    position: [clamp(p.position[0] + offset[0]), clamp(p.position[1] + offset[1]), clamp(p.position[2] + offset[2])],
    rotation: [...p.rotation],
    ...(p.hair ? { hair: { ...p.hair } } : {}),
    ...(p.aura ? { aura: { ...p.aura } } : {}),
  };
};

/** An independent copy of a preset's design: new part ids, no shared arrays or objects. */
export function instantiatePreset(p: AccessoryPreset): AccessoryDesign {
  return { attachment: p.design.attachment, palette: { ...p.design.palette }, parts: p.design.parts.map((x) => copyPart(x)), hairColor: { ...p.design.hairColor }, glowColor: { ...p.design.glowColor } };
}

export type PresetMode = 'replace' | 'merge';

export interface PresetResult {
  design: AccessoryDesign;
  /** Preset parts left out because the accessory reached MAX_ACCESSORY_PARTS. */
  dropped: number;
}

/**
 * Replace: the accessory becomes a copy of the preset (attachment, colours, parts).
 * Merge: the preset's parts are added after the current ones (up to MAX_ACCESSORY_PARTS), keeping the current
 * attachment and colours. Parts are moved so they sit where the preset puts them on the avatar even if the current
 * attachment point differs. An empty accessory always takes the preset as a whole.
 */
export function applyPreset(current: AccessoryDesign, p: AccessoryPreset, mode: PresetMode): PresetResult {
  if (mode === 'replace' || current.parts.length === 0) return { design: instantiatePreset(p), dropped: 0 };
  const from = ATTACHMENTS[p.design.attachment].position;
  const to = ATTACHMENTS[current.attachment].position;
  const offset: Vec3Tuple = [from[0] - to[0], from[1] - to[1], from[2] - to[2]];
  const room = Math.max(0, MAX_ACCESSORY_PARTS - current.parts.length);
  const added = p.design.parts.slice(0, room).map((x) => copyPart(x, offset));
  // Adding hair to an accessory without hair brings the preset's hair colours along.
  const hadHair = current.parts.some((x) => isHairKind(x.kind));
  const hairColor = !hadHair && added.some((x) => isHairKind(x.kind)) ? { ...p.design.hairColor } : current.hairColor;
  // Likewise for the glow colours of auras.
  const hadAura = current.parts.some((x) => isAuraKind(x.kind));
  const glowColor = !hadAura && added.some((x) => isAuraKind(x.kind)) ? { ...p.design.glowColor } : current.glowColor;
  return { design: { ...current, parts: [...current.parts, ...added], hairColor, glowColor }, dropped: p.design.parts.length - added.length };
}
