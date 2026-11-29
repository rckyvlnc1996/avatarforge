import {
  MAX_ACCESSORY_PARTS,
  PART_RANGES,
  newId,
  type AccessoryAttachment,
  type AccessoryDesign,
  type AccessoryMaterial,
  type AccessoryPart,
  type AccessoryPartKind,
  type ColorRole,
  type Vec3Tuple,
} from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { PART_KINDS } from './parts';

/**
 * Ready-made accessories: plain accessory documents built only from the studio's own part kinds and sliders, so a
 * preset is exactly what the owner could build by hand. All shapes, names and colours are AvatarForge originals (no
 * copies of branded or paid items). Every preset passes the live Roblox checks in limits.ts (tested in presets.test.ts).
 *
 * Bump a preset's `version` when its design changes: thumbnails are cached by id + version.
 */

export const PRESET_CATEGORIES = ['Headwear', 'Face', 'Back', 'Shoulders', 'Fantasy', 'Cute', 'Tech'] as const;
export type PresetCategory = (typeof PRESET_CATEGORIES)[number];

export interface AccessoryPreset {
  id: string;
  name: string;
  description: string;
  icon: string;
  categories: PresetCategory[];
  version: number;
  design: AccessoryDesign;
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
    version: meta.version ?? 1,
    design: { attachment, palette, parts: parts.map(([kind, spec], i) => part(id, i, kind, spec)) },
  };
}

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

export const ACCESSORY_PRESETS: AccessoryPreset[] = [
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
      ['shoulder-pads', { size: 1.15, curve: 0.5, count: 3, thickness: 0.1, position: [0, -0.1, 0], rotation: [0, 0, -15], colorRole: 'primary', material: 'metal' }],
      ['halo', { name: 'Trim', size: 1.12, curve: 0, thickness: 0.04, position: [0, -0.08, 0], rotation: [0, 0, -15], colorRole: 'accent', material: 'metal' }],
    ],
  ),
  preset(
    'spiked-pauldron',
    { name: 'Spiked pauldron', description: 'Dark pad with spikes for the right shoulder.', icon: '⚔️', categories: ['Shoulders', 'Fantasy'] },
    'RightShoulderAttachment',
    { primary: '#27272a', secondary: '#a1a1aa', accent: '#dc2626' },
    [
      ['shoulder-pads', { size: 1.15, curve: 0.55, count: 2, thickness: 0.12, position: [0, -0.1, 0], rotation: [0, 0, 15], colorRole: 'primary', material: 'metal' }],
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

export const PRESETS_BY_ID: ReadonlyMap<string, AccessoryPreset> = new Map(ACCESSORY_PRESETS.map((p) => [p.id, p]));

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
  };
};

/** An independent copy of a preset's design: new part ids, no shared arrays or objects. */
export function instantiatePreset(p: AccessoryPreset): AccessoryDesign {
  return { attachment: p.design.attachment, palette: { ...p.design.palette }, parts: p.design.parts.map((x) => copyPart(x)) };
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
  return { design: { ...current, parts: [...current.parts, ...added] }, dropped: p.design.parts.length - added.length };
}
