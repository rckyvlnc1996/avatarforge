import { emptyBody, normalizeBody, type BodyDesign } from './body';
import { CLASSIC_TEMPLATE_VERSION, CLOTHING_TYPES, isClothingType, type ClothingType } from './clothing';

/**
 * AvatarForge project document — the local-first, versioned JSON format (spec §11–12).
 * A project is always structured data (canvas + layers + metadata), never a flattened image.
 *
 * Changing the shape? Bump CURRENT_SCHEMA_VERSION and add a step to MIGRATIONS.
 */
export const CURRENT_SCHEMA_VERSION = 13;

/**
 * 'accessory' (schema v6) = a 3D accessory built in the Accessory Studio (src/modules/accessories).
 * 'body' (schema v11) = a game character built in the Body Morph Studio (src/modules/body).
 */
export const PROJECT_TYPES = ['classic-clothing', 'accessory', 'body'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

// ---------- 3D accessories (schema v6) ----------

/**
 * Roblox attachment names an accessory can sit on, exactly as listed on
 * https://create.roblox.com/docs/art/accessories/specifications (checked 2026-11-30, see docs/ROBLOX_REFERENCES.md).
 */
export const ACCESSORY_ATTACHMENTS = [
  'HatAttachment',
  'HairAttachment',
  'FaceFrontAttachment',
  'NeckAttachment',
  'LeftShoulderAttachment',
  'RightShoulderAttachment',
  'BodyFrontAttachment',
  'BodyBackAttachment',
  'WaistFrontAttachment',
  'WaistBackAttachment',
] as const;
export type AccessoryAttachment = (typeof ACCESSORY_ATTACHMENTS)[number];

/** Our own parametric shapes (original geometry, generated in src/modules/accessories/parts.ts). */
export const ACCESSORY_PART_KINDS = [
  'cap',
  'beanie',
  'crown',
  'horns',
  'halo',
  'cat-ears',
  'visor',
  'mask',
  'wings',
  'backpack',
  'tail',
  'shoulder-pads',
  // Hair (schema v7): a scalp base plus style modules, all on HairAttachment.
  'hair-cap',
  'hair-buzz',
  'hair-crop',
  'hair-spikes',
  'hair-side-fringe',
  'hair-curtain',
  'hair-undercut',
  'hair-mohawk',
  'hair-side-shave',
  'hair-wolf',
  'hair-wavy',
  'hair-bob',
  'hair-hime',
  'hair-long',
  'hair-long-wavy',
  'hair-ponytail-high',
  'hair-ponytail-low',
  'hair-twin-tails',
  'hair-space-buns',
  'hair-bun',
  'hair-braid',
  'hair-twin-braids',
  'hair-curly',
  'hair-locs',
  // Auras (schema v8): glowing static shapes around the body (src/modules/accessories/aura.ts).
  'aura-flame-ring',
  'aura-spikes',
  'aura-back-flame',
  'aura-rings',
  'aura-crystals',
  'aura-lightning',
  'aura-stars',
  'aura-smoke',
  'aura-wings',
  'aura-crescent',
  // Phase 2 rigid items (schema v10): face, neck, back, headwear and hair clips (src/modules/accessories/items.ts).
  'glasses-round',
  'glasses-square',
  'shades-visor',
  'eye-patch',
  'earrings',
  'headphones',
  'bow',
  'ribbon-tie',
  'necktie',
  'necklace',
  'scarf',
  'bandana',
  'back-sword',
  'back-shield',
  'back-guitar',
  'quiver',
  'top-hat',
  'cowboy-hat',
  'beret',
  'bucket-hat',
  'hood',
  'orbit-crown',
  'barrette',
  'flower-clip',
] as const;
export type AccessoryPartKind = (typeof ACCESSORY_PART_KINDS)[number];
export type HairPartKind = Extract<AccessoryPartKind, `hair-${string}`>;
export const isHairKind = (kind: AccessoryPartKind): kind is HairPartKind => kind.startsWith('hair-');
export const HAIR_PART_KINDS = ACCESSORY_PART_KINDS.filter(isHairKind);
export type AuraPartKind = Extract<AccessoryPartKind, `aura-${string}`>;
export const isAuraKind = (kind: AccessoryPartKind): kind is AuraPartKind => kind.startsWith('aura-');
export const AURA_PART_KINDS = ACCESSORY_PART_KINDS.filter(isAuraKind);

/** 'sheen' (schema v7) = the soft hair sheen; like every material it's a preview look only. */
export const ACCESSORY_MATERIALS = ['matte', 'gloss', 'metal', 'emissive', 'sheen'] as const;
export type AccessoryMaterial = (typeof ACCESSORY_MATERIALS)[number];

export type Vec3Tuple = [number, number, number];

/** Slider ranges (studs for size/thickness/position, degrees for rotation). */
export const PART_RANGES = {
  size: [0.2, 3],
  curve: [0, 1],
  count: [0, 24],
  thickness: [0.02, 0.6],
  position: [-6, 6],
  rotation: [-180, 180],
  scale: [0.1, 4],
} as const;

/**
 * Kinds whose generator works with count 0 (a beanie without a pompom, a backpack without pockets). Every other kind
 * needs at least 1. Kept here so loading a saved project never turns a 0 back into 1.
 */
export const ZERO_COUNT_PART_KINDS: readonly AccessoryPartKind[] = ['beanie', 'backpack', 'hair-bob', 'aura-crescent'];
export const minPartCount = (kind: AccessoryPartKind): number => (ZERO_COUNT_PART_KINDS.includes(kind) ? 0 : 1);

/** Style sliders of a hair part (schema v7). Unitless: the generator maps them to studs inside the hair size box. */
export interface HairShape {
  /** 0..1 short..long. */
  length: number;
  /** 0..1 flat..full. */
  volume: number;
  /** -1..1 fringe/bangs sweep: towards the avatar's right (-1) or left (+1); 0 = straight. */
  fringe: number;
  /** -1..1 where the part sits: avatar's right (-1), middle (0), left (+1). */
  part: number;
  /** 0..1 straight..curly (waves, coils, flicks). */
  curl: number;
  /** -1..1 lean back (-1) or forward (+1); for buns and tails, low (-1) to high (+1). */
  tilt: number;
}
export const HAIR_RANGES: Record<keyof HairShape, readonly [number, number]> = {
  length: [0, 1],
  volume: [0, 1],
  fringe: [-1, 1],
  part: [-1, 1],
  curl: [0, 1],
  tilt: [-1, 1],
};
export const DEFAULT_HAIR_SHAPE: HairShape = { length: 0.5, volume: 0.5, fringe: 0, part: 0, curl: 0, tilt: 0 };

/** Shape sliders of an aura part (schema v8), all 0..1; size, count and thickness use the part's own fields. */
export interface AuraShape {
  /** How far the pieces fan out / scatter. */
  spread: number;
  /** How tall the pieces rise. */
  height: number;
  /** Twist, lean or zig-zag. */
  twist: number;
  /** 0 = even width, 1 = sharp tips. */
  taper: number;
}
export const AURA_RANGES: Record<keyof AuraShape, readonly [number, number]> = { spread: [0, 1], height: [0, 1], twist: [0, 1], taper: [0, 1] };
export const DEFAULT_AURA_SHAPE: AuraShape = { spread: 0.5, height: 0.5, twist: 0.3, taper: 0.7 };

/** Two-tone glow of the aura parts (schema v8), saved as vertex colours: core (inside/base) to edge (tips). */
export interface GlowColor {
  core: string;
  /** null = one colour. */
  edge: string | null;
}
export const DEFAULT_GLOW_COLOR: GlowColor = { core: '#fde68a', edge: '#f97316' };

/** The accessory's hair colours (schema v7), saved as vertex colours on hair parts. */
export interface HairColor {
  /** Colour at the roots. */
  root: string;
  /** Two-tone: colour at the tips (null = one colour). */
  tip: string | null;
  /** Streaks on some locks (null = none). */
  highlight: string | null;
}
export const DEFAULT_HAIR_COLOR: HairColor = { root: '#3b2416', tip: null, highlight: null };

/** Surface patterns of a solid part (schema v12), original parametric designs painted in src/modules/accessories/pattern.ts. */
export const SURFACE_PATTERN_KINDS = ['stripes', 'checker', 'dots', 'gradient', 'scales', 'weave'] as const;
export type SurfacePatternKind = (typeof SURFACE_PATTERN_KINDS)[number];
/** Pattern repeats across the part (gradient: ignored) and rotation in degrees. */
export const PATTERN_RANGES = { scale: [1, 16], rotation: [-180, 180] } as const;
export interface PartPattern {
  kind: SurfacePatternKind;
  /** The second colour (hex); the first is the part's colour role. */
  color: string;
  scale: number;
  rotation: number;
}
export const DEFAULT_PART_PATTERN: PartPattern = { kind: 'stripes', color: '#ffffff', scale: 4, rotation: 0 };

/**
 * Freehand paint of a solid part (schema v13): one PAINT_RES × PAINT_RES layer per box-projection side
 * (+X, +Y, +Z, −X, −Y, −Z), drawn over the flat/pattern colour. Each side is '' (nothing painted) or a compact
 * run-length code "rrggbb,rrggbb|<base64url runs>" (src/modules/accessories/paint.ts).
 */
export const PAINT_RES = 64;
export const PAINT_SIDE_COUNT = 6;
/** Longest accepted code for one side (the worst case, every pixel a new run, is ~11 000 characters). */
export const MAX_PAINT_SIDE_CHARS = 16_000;
export interface PartPaint {
  sides: string[];
}

export interface AccessoryPart {
  id: string;
  name: string;
  kind: AccessoryPartKind;
  /** Overall size in studs (meaning depends on the kind, e.g. the cap's diameter). */
  size: number;
  /** 0..1 bend/roundness. */
  curve: number;
  /** Repeats (crown points, wing feathers, tail segments…); integer. */
  count: number;
  /** Wall/limb thickness in studs. */
  thickness: number;
  /** Offset from the attachment point in studs (x = avatar's left, y = up, z = front). */
  position: Vec3Tuple;
  /** Euler rotation in degrees (XYZ order). */
  rotation: Vec3Tuple;
  scale: number;
  colorRole: ColorRole;
  material: AccessoryMaterial;
  visible: boolean;
  /** Hair kinds only (schema v7); absent on other kinds. */
  hair?: HairShape;
  /** Aura kinds only (schema v8); absent on other kinds. */
  aura?: AuraShape;
  /** Solid (non-hair, non-aura) parts only (schema v12); absent = flat colour. */
  pattern?: PartPattern;
  /** Solid parts only (schema v13); absent = nothing painted. */
  paint?: PartPaint;
}

export interface AccessoryDesign {
  attachment: AccessoryAttachment;
  /** The project's colour roles; parts pick a role, so recolouring keeps the structure. */
  palette: Record<ColorRole, string>;
  /** At most MAX_ACCESSORY_PARTS. */
  parts: AccessoryPart[];
  /** Colours of the hair parts (schema v7). Always present; unused when there's no hair. */
  hairColor: HairColor;
  /** Glow colours of the aura parts (schema v8). Always present; unused when there's no aura. */
  glowColor: GlowColor;
}

export const MAX_ACCESSORY_PARTS = 12;
export const DEFAULT_ACCESSORY_PALETTE: Record<ColorRole, string> = { primary: '#7c3aed', secondary: '#f6f3ff', accent: '#fde68a' };

export function emptyAccessory(attachment: AccessoryAttachment = 'HatAttachment'): AccessoryDesign {
  return { attachment, palette: { ...DEFAULT_ACCESSORY_PALETTE }, parts: [], hairColor: { ...DEFAULT_HAIR_COLOR }, glowColor: { ...DEFAULT_GLOW_COLOR } };
}

/** Roblox publishing workflow statuses (spec Module 10). */
export const PUBLISH_STATUSES = [
  'draft',
  'editing',
  'ready-for-export',
  'exported',
  'ready-for-submission',
  'submitted',
  'moderation-pending',
  'approved',
  'rejected',
  'published',
] as const;
export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

/** One entry of a project's publishing log. `source: 'user'` = the user set it; `'app'` = AvatarForge knew it (export). */
export interface PublishEvent {
  status: PublishStatus;
  at: string;
  source: 'app' | 'user';
  note?: string;
}

/** Publishing preparation stored with the project (schema v4). See core/publishing.ts. */
export interface PublishingInfo {
  /** Oldest first, capped. */
  history: PublishEvent[];
  /** Submission checklist ticks, by item id. */
  checklist: Record<string, boolean>;
  /** Text prepared for Roblox's upload form. */
  listing: { name: string; description: string; priceNote: string };
  /** Fingerprint of the design at its last verified export, to notice later changes. */
  exportedDesignHash: string | null;
  exportedAt: string | null;
}

export function emptyPublishing(): PublishingInfo {
  return { history: [], checklist: {}, listing: { name: '', description: '', priceNote: '' }, exportedDesignHash: null, exportedAt: null };
}

/**
 * Product preparation (schema v5, Milestone 9). Name and description are NOT stored here: they live in
 * `publishing.listing` so there is one source of truth for the text sent to Roblox.
 */
export interface ProductInfo {
  /** Listing category id (see core/product.ts), or null when not chosen yet. */
  category: string | null;
  /** Project this one is a colour variation of (null = an original design). */
  variantOf: string | null;
  /** Short label of the variation, e.g. the colour set's name. */
  variantName: string | null;
  /** Shared id of a matching outfit set (shirt + pants etc.); every member carries the same id. */
  outfitId: string | null;
  /** 3D product pictures saved with the project (assets of type 'product'), front first. */
  pictureAssetIds: string[];
}

export function emptyProduct(): ProductInfo {
  return { category: null, variantOf: null, variantName: null, outfitId: null, pictureAssetIds: [] };
}

/** Product info for a copy (duplicate, restored backup): keeps the category and pictures, drops links to other projects. */
export function productForCopy(product: ProductInfo, remapAsset: (id: string) => string | null): ProductInfo {
  return {
    ...emptyProduct(),
    category: product.category,
    pictureAssetIds: product.pictureAssetIds.map(remapAsset).filter((id): id is string => id !== null),
  };
}

export type LocalSyncStatus = 'saved' | 'unsaved';
export type CloudSyncStatus = 'local-only' | 'pending' | 'synced' | 'conflict';

/** Named colour slots a template exposes, so "change the main colour" edits structured layers, not pixels. */
export const COLOR_ROLES = ['primary', 'secondary', 'accent'] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];
/** Colour properties a role can drive (whichever ones exist on the layer type). */
export const COLOR_PROPS = ['color', 'background', 'from', 'to', 'fill', 'stroke'] as const;
export type ColorProp = (typeof COLOR_PROPS)[number];
export type ColorRoles = Partial<Record<ColorProp, ColorRole>>;

// ---------- layer rendering options (schema v9) ----------

/** How a layer mixes with what's below it (canvas globalCompositeOperation names). Absent = 'normal'. */
export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'darken', 'lighten'] as const;
export type BlendMode = (typeof BLEND_MODES)[number];
/**
 * Clipping mask. 'layer' = only where the nearest unclipped layer below has pixels (like a clipping mask in
 * Photoshop); 'design' = only where anything below has pixels (the clothing colour, prints and all, not the
 * background). Absent = not clipped.
 */
export const CLIP_MODES = ['layer', 'design'] as const;
export type ClipMode = (typeof CLIP_MODES)[number];
/** Largest soft-edge blur in canvas pixels (kept small so it stays fast on low-end phones). */
export const MAX_BLUR = 16;
/** Layers in one group share a group id and name; the layers panel collapses them into one row. */
export interface LayerGroupRef {
  id: string;
  name: string;
}
/** Dashed outline/line (e.g. stitching), in canvas pixels. */
export interface StrokeDash {
  on: number;
  off: number;
}
/** A gradient colour stop between `from` (0) and `to` (1). */
export interface GradientStop {
  at: number;
  color: string;
}
/** Most extra stops a gradient may have (between from and to). */
export const MAX_GRADIENT_STOPS = 6;

interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** 0..1 */
  opacity: number;
  /** Position and size in canvas pixels; rotation in degrees around the centre. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** Which palette role drives which colour property (set by templates; optional). */
  colorRoles?: ColorRoles;
  /**
   * Template part this layer is clipped to (e.g. `torso-F`, or `canvas` for a T-shirt). Non-destructive: the layer
   * keeps its full box; only drawing is limited to the part. Null/absent = not clipped.
   */
  clipRegionId?: string | null;
  /** How an image placed into a part was fitted, kept so "Replace image" re-fits the same way. */
  fitMode?: FitMode;
  /** Schema v9. Absent = 'normal'. */
  blend?: BlendMode;
  /** Schema v9: clipping mask (see CLIP_MODES). Absent = not clipped. */
  clip?: ClipMode;
  /** Schema v9: soft-edge blur radius in canvas px (0..MAX_BLUR). Absent = sharp. */
  blur?: number;
  /**
   * Schema v9 adaptive shading: the layer's strength follows the colour actually under it at render time (stronger on
   * dark fabric, softer on light), so recolouring keeps good depth. Absent = fixed opacity.
   */
  adaptive?: boolean;
  /** Schema v9: layer group (collapsed into one row in the layers panel). */
  group?: LayerGroupRef;
}
export type FitMode = 'fit' | 'fill';

/** Solid colour block. When it was placed on a template part, regionId records which one (e.g. `torso-F`). */
export interface FillLayer extends LayerBase {
  type: 'fill';
  color: string;
  regionId: string | null;
}
/** 'noise' … 'grain' (schema v9) are seeded procedural fabric textures (see editor/textures.ts). */
export const PATTERN_KINDS = ['stripes', 'checks', 'dots', 'stars', 'zigzag', 'hearts', 'grid', 'noise', 'twill', 'rib', 'weave', 'grain'] as const;
export type PatternKind = (typeof PATTERN_KINDS)[number];
export const TEXTURE_KINDS = ['noise', 'twill', 'rib', 'weave', 'grain'] as const satisfies readonly PatternKind[];
export type TextureKind = (typeof TEXTURE_KINDS)[number];
export const isTextureKind = (k: PatternKind): k is TextureKind => (TEXTURE_KINDS as readonly string[]).includes(k);
/** Procedural, original pattern drawn inside the layer box (fully editable: colours, size, angle). */
export interface PatternLayer extends LayerBase {
  type: 'pattern';
  pattern: PatternKind;
  color: string;
  /** Colour behind the pattern, or null for transparent. */
  background: string | null;
  /** Pattern cell size in canvas pixels. */
  size: number;
  /** Pattern angle in degrees (independent of the layer rotation). */
  angle: number;
  /** Texture kinds only (schema v9): random seed, so the same seed always gives the same grain. Absent = 1. */
  seed?: number;
}
export interface GradientLayer extends LayerBase {
  type: 'gradient';
  /** 'elliptical' (schema v9) = a radial gradient stretched to fill the layer box. */
  kind: 'linear' | 'radial' | 'elliptical';
  from: string;
  to: string;
  /** Schema v9: extra colour stops between from and to, sorted by `at`. Absent = two-colour gradient. */
  stops?: GradientStop[];
  /** Direction of a linear gradient in degrees (0 = left→right, 90 = top→bottom). */
  angle: number;
}
/** Non-destructive crop: fraction (0..1) of the source image trimmed from each edge. */
export interface ImageCrop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Non-destructive colour adjustment in percent (100 = unchanged). */
export interface ImageAdjust {
  brightness: number;
  contrast: number;
  saturation: number;
}
export const NO_CROP: ImageCrop = { left: 0, top: 0, right: 0, bottom: 0 };
export const NO_ADJUST: ImageAdjust = { brightness: 100, contrast: 100, saturation: 100 };
/** Largest total crop per axis, so an image can never be cropped away entirely. */
export const MAX_CROP_PER_AXIS = 0.9;

export interface ImageLayer extends LayerBase {
  type: 'image';
  /** Key into the `assets` store. The stored pixels are never modified by crop or adjustments. */
  assetId: string;
  crop: ImageCrop;
  adjust: ImageAdjust;
}
/** Freehand painting stored as a raster asset so strokes stay editable as a layer. */
export interface PaintLayer extends LayerBase {
  type: 'paint';
  assetId: string;
}
export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  align: 'left' | 'center' | 'right';
}
export const SHAPE_KINDS = ['rect', 'ellipse', 'line', 'star', 'heart', 'triangle', 'diamond'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export interface ShapeLayer extends LayerBase {
  type: 'shape';
  shape: ShapeKind;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  /** Schema v9: dashed line/outline. Absent = solid. */
  dash?: StrokeDash;
}

export type Layer = FillLayer | ImageLayer | PaintLayer | TextLayer | ShapeLayer | PatternLayer | GradientLayer;
export type LayerType = Layer['type'];

export interface ProjectDocument {
  schemaVersion: number;
  id: string;
  /** Supabase user id once synced; null for local-only projects. */
  ownerId: string | null;
  name: string;
  description: string;
  projectType: ProjectType;
  /**
   * For accessory and body projects this is always 'tshirt' and unused (check projectType first). It stays a valid clothing
   * type so older code paths and the cloud table's clothing_type check keep working unchanged.
   */
  clothingType: ClothingType;
  /** The 3D accessory (projectType 'accessory' only; null for clothing). */
  accessory: AccessoryDesign | null;
  /** The game character (projectType 'body' only, schema v11; null for every other type). */
  body: BodyDesign | null;
  /** Identifier of the template geometry used (see core/clothing.ts). */
  templateVersion: string | null;
  canvas: {
    width: number;
    height: number;
    /** Solid background colour, or null for transparent. */
    background: string | null;
  };
  /** Bottom-to-top drawing order. */
  layers: Layer[];
  exportSettings: {
    format: 'png';
  };
  metadata: {
    favorite: boolean;
    archived: boolean;
    tags: string[];
    publishStatus: PublishStatus;
  };
  publishing: PublishingInfo;
  product: ProductInfo;
  /** Asset id of a small preview image, if one has been generated. */
  thumbnailAssetId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Increments on every save; used for conflict detection when syncing. */
  version: number;
  sync: {
    local: LocalSyncStatus;
    cloud: CloudSyncStatus;
  };
}

export class ProjectFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectFormatError';
  }
}

type Json = Record<string, unknown>;
export type Migration = (doc: Json) => Json;

/**
 * MIGRATIONS[n] upgrades a document from schema n to n+1.
 * - 1 → 2 (Milestone 3): Shirt/Pants get the verified official template version; pattern and gradient layers and
 *   fill-layer `regionId` were added (older files simply don't contain them). Bumped so older app versions refuse
 *   v2 files instead of silently dropping the new layer types.
 */
export const MIGRATIONS: Record<number, Migration> = {
  1: (doc) => {
    const needsTemplate = (doc.clothingType === 'shirt' || doc.clothingType === 'pants') && typeof doc.templateVersion !== 'string';
    return needsTemplate ? { ...doc, templateVersion: CLASSIC_TEMPLATE_VERSION } : doc;
  },
  // 2 → 3 (Milestone 4): optional layer fields colorRoles / clipRegionId / fitMode and the star, heart, triangle and
  // diamond shapes, plus zigzag/hearts/grid patterns. Nothing to convert; bumped so older app versions refuse v3 files instead of dropping these.
  2: (doc) => doc,
  // 3 → 4 (Milestone 8): `publishing` (status log, checklist, listing text, last export fingerprint). Older projects
  // start with an empty log; normalize() fills the defaults.
  3: (doc) => doc,
  // 4 → 5 (Milestone 9): `product` (category, variant/outfit links, saved product pictures). Older projects get an
  // empty one from normalize(). Bumped so older app versions refuse v5 files instead of dropping product links.
  4: (doc) => doc,
  // 5 → 6 (3D Accessory Studio): projectType 'accessory' and the `accessory` field. Clothing projects get
  // accessory: null from normalize(). Bumped so older app versions refuse accessory projects instead of opening them as T-shirts.
  5: (doc) => doc,
  // 6 → 7 (hair): hair part kinds with a `hair` shape, the 'sheen' material and the design's `hairColor`. Nothing to
  // convert (normalize() fills the default colours); bumped so older app versions refuse hair instead of dropping it.
  6: (doc) => doc,
  // 7 → 8 (auras): aura part kinds with an `aura` shape and the design's `glowColor`. Nothing to convert
  // (normalize() fills the default glow); bumped so older app versions refuse auras instead of dropping them.
  7: (doc) => doc,
  // 8 → 9 (renderer detail features): optional layer fields blend / clip / blur / adaptive / group, gradient `stops`
  // and the 'elliptical' kind, shape `dash`, the seeded texture patterns (noise, twill, rib, weave, grain) with `seed`.
  // Absent fields mean the old behaviour (normal blend, unclipped, sharp), so older projects render the same; bumped
  // so older app versions refuse v9 files instead of dropping these.
  8: (doc) => doc,
  // 9 → 10 (accessory phase 2): new rigid part kinds (glasses, earrings, ties, back items, hats, hair clips…).
  // Nothing to convert; bumped so older app versions refuse v10 files instead of dropping these parts.
  9: (doc) => doc,
  // 10 → 11 (game characters): projectType 'body' and the 'body' field (Body Morph Studio characters, which used to
  // live in their own 'avatarforge-body' database; body/legacy.ts moves them over once). Other projects get body: null
  // from normalize(). Bumped so older app versions refuse characters instead of opening them as T-shirts.
  10: (doc) => doc,
  // 11 → 12 (accessory texture patterns): optional `pattern` on solid accessory parts. Absent = flat colour, so
  // older projects look the same; bumped so older app versions refuse v12 files instead of dropping patterns.
  11: (doc) => doc,
  // 12 → 13 (freehand texture painting): optional `paint` on solid accessory parts. Absent = unpainted, so older
  // projects look the same; bumped so older app versions refuse v13 files instead of dropping the paint.
  12: (doc) => doc,
};

export function runMigrations(doc: Json, migrations: Record<number, Migration>, target: number): Json {
  let current = doc;
  let version = typeof current.schemaVersion === 'number' ? current.schemaVersion : NaN;
  if (!Number.isInteger(version) || version < 1) throw new ProjectFormatError('This file is not an AvatarForge project.');
  if (version > target) {
    throw new ProjectFormatError('This project was made with a newer version of AvatarForge. Update the app to open it.');
  }
  while (version < target) {
    const step = migrations[version];
    if (!step) throw new ProjectFormatError(`Missing upgrade step for project format ${version}.`);
    current = { ...step(current), schemaVersion: version + 1 };
    version += 1;
  }
  return current;
}

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

const STOP_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Valid gradient stops: hex colours only (addColorStop throws on bad colours), `at` clamped to 0..1, sorted, capped. */
export function normalizeStops(raw: unknown): GradientStop[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isObj)
    .filter((s) => typeof s.color === 'string' && STOP_COLOR.test(s.color))
    .map((s) => ({ at: clamp01(num(s.at, 0.5)), color: (s.color as string).toLowerCase() }))
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_GRADIENT_STOPS);
}

export function normalizeDash(raw: unknown): StrokeDash | undefined {
  if (!isObj(raw)) return undefined;
  const len = (v: unknown, d: number) => Math.min(64, Math.max(0.5, num(v, d)));
  return { on: len(raw.on, 3), off: len(raw.off, 3) };
}

/** Copies the schema v9 options onto a layer base, leaving defaults absent (so older projects stay byte-identical). */
function renderOptions(raw: Json, base: LayerBase) {
  if (BLEND_MODES.includes(raw.blend as BlendMode) && raw.blend !== 'normal') base.blend = raw.blend as BlendMode;
  if (CLIP_MODES.includes(raw.clip as ClipMode)) base.clip = raw.clip as ClipMode;
  const blur = Math.min(MAX_BLUR, Math.max(0, num(raw.blur, 0)));
  if (blur > 0) base.blur = blur;
  if (raw.adaptive === true) base.adaptive = true;
  const g = raw.group;
  if (isObj(g) && typeof g.id === 'string' && g.id) base.group = { id: g.id.slice(0, 100), name: str(g.name, 'Group').slice(0, 40) || 'Group' };
}

/** Clamps a crop so each edge is 0..1 and each axis keeps at least 10% of the image. */
export function normalizeCrop(raw: unknown): ImageCrop {
  const c = isObj(raw) ? raw : {};
  const edge = (v: unknown) => Math.min(MAX_CROP_PER_AXIS, Math.max(0, num(v, 0)));
  const axis = (a: number, b: number): [number, number] => {
    const total = a + b;
    if (total <= MAX_CROP_PER_AXIS) return [a, b];
    const k = MAX_CROP_PER_AXIS / total;
    return [a * k, b * k];
  };
  const [left, right] = axis(edge(c.left), edge(c.right));
  const [top, bottom] = axis(edge(c.top), edge(c.bottom));
  return { left, top, right, bottom };
}

export function normalizeAdjust(raw: unknown): ImageAdjust {
  const a = isObj(raw) ? raw : {};
  const pct = (v: unknown) => Math.min(200, Math.max(0, Math.round(num(v, 100))));
  return { brightness: pct(a.brightness), contrast: pct(a.contrast), saturation: pct(a.saturation) };
}

export function normalizeColorRoles(raw: unknown): ColorRoles | undefined {
  if (!isObj(raw)) return undefined;
  const out: ColorRoles = {};
  for (const prop of COLOR_PROPS) {
    const role = raw[prop];
    if (COLOR_ROLES.includes(role as ColorRole)) out[prop] = role as ColorRole;
  }
  return Object.keys(out).length ? out : undefined;
}

function normalizeLayer(raw: unknown, canvasW: number, canvasH: number): Layer | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.type !== 'string') return null;
  const base: LayerBase = {
    id: raw.id,
    name: str(raw.name, 'Layer'),
    visible: bool(raw.visible, true),
    locked: bool(raw.locked, false),
    opacity: clamp01(num(raw.opacity, 1)),
    x: num(raw.x, 0),
    y: num(raw.y, 0),
    width: num(raw.width, canvasW),
    height: num(raw.height, canvasH),
    rotation: num(raw.rotation, 0),
  };
  const roles = normalizeColorRoles(raw.colorRoles);
  if (roles) base.colorRoles = roles;
  if (typeof raw.clipRegionId === 'string' && raw.clipRegionId) base.clipRegionId = raw.clipRegionId;
  if (raw.fitMode === 'fit' || raw.fitMode === 'fill') base.fitMode = raw.fitMode;
  renderOptions(raw, base);
  switch (raw.type) {
    case 'fill':
      return { ...base, type: 'fill', color: str(raw.color, '#ffffff'), regionId: typeof raw.regionId === 'string' ? raw.regionId : null };
    case 'pattern': {
      const pattern = oneOf(raw.pattern, PATTERN_KINDS, 'stripes');
      const seed = num(raw.seed, NaN);
      return {
        ...base,
        type: 'pattern',
        pattern,
        color: str(raw.color, '#000000'),
        background: typeof raw.background === 'string' ? raw.background : null,
        size: Math.min(256, Math.max(4, num(raw.size, 32))),
        angle: num(raw.angle, 0),
        ...(isTextureKind(pattern) && Number.isFinite(seed) ? { seed: Math.abs(Math.floor(seed)) % 1_000_000 } : {}),
      };
    }
    case 'gradient': {
      const stops = normalizeStops(raw.stops);
      return {
        ...base,
        type: 'gradient',
        kind: raw.kind === 'radial' || raw.kind === 'elliptical' ? raw.kind : 'linear',
        from: str(raw.from, '#000000'),
        to: str(raw.to, '#ffffff'),
        angle: num(raw.angle, 90),
        ...(stops.length ? { stops } : {}),
      };
    }
    case 'image': {
      if (typeof raw.assetId !== 'string') return null;
      return { ...base, type: 'image', assetId: raw.assetId, crop: normalizeCrop(raw.crop), adjust: normalizeAdjust(raw.adjust) };
    }
    case 'paint':
      if (typeof raw.assetId !== 'string') return null;
      return { ...base, type: 'paint', assetId: raw.assetId };
    case 'text': {
      const align = raw.align === 'left' || raw.align === 'right' ? raw.align : 'center';
      return {
        ...base,
        type: 'text',
        text: str(raw.text, ''),
        fontFamily: str(raw.fontFamily, 'system-ui'),
        fontSize: num(raw.fontSize, 48),
        fontWeight: num(raw.fontWeight, 700),
        color: str(raw.color, '#000000'),
        align,
      };
    }
    case 'shape': {
      const shape = oneOf(raw.shape, SHAPE_KINDS, 'rect');
      return {
        ...base,
        type: 'shape',
        shape,
        fill: typeof raw.fill === 'string' ? raw.fill : null,
        stroke: typeof raw.stroke === 'string' ? raw.stroke : null,
        strokeWidth: num(raw.strokeWidth, 4),
        ...(normalizeDash(raw.dash) ? { dash: normalizeDash(raw.dash) } : {}),
      };
    }
    default:
      // Unknown layer types are dropped rather than crashing the editor.
      return null;
  }
}

/** Validates a current-version document and fills in safe defaults for missing optional fields. */
function normalize(doc: Json): ProjectDocument {
  if (typeof doc.id !== 'string' || !doc.id) throw new ProjectFormatError('Project is missing its ID.');
  if (!isClothingType(doc.clothingType)) throw new ProjectFormatError('Project has an unknown clothing type.');
  const info = CLOTHING_TYPES[doc.clothingType];
  const canvas = isObj(doc.canvas) ? doc.canvas : {};
  const width = num(canvas.width, info.width);
  const height = num(canvas.height, info.height);
  const meta = isObj(doc.metadata) ? doc.metadata : {};
  const sync = isObj(doc.sync) ? doc.sync : {};
  const now = new Date().toISOString();
  const publishStatus = PUBLISH_STATUSES.includes(meta.publishStatus as PublishStatus) ? (meta.publishStatus as PublishStatus) : 'draft';
  const projectType: ProjectType = doc.projectType === 'accessory' || doc.projectType === 'body' ? doc.projectType : 'classic-clothing';
  const isAccessory = projectType === 'accessory';
  const cloud = ['local-only', 'pending', 'synced', 'conflict'].includes(sync.cloud as string) ? (sync.cloud as CloudSyncStatus) : 'local-only';
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: doc.id,
    ownerId: typeof doc.ownerId === 'string' ? doc.ownerId : null,
    name: str(doc.name, 'Untitled design').slice(0, 80) || 'Untitled design',
    description: str(doc.description, '').slice(0, 1000),
    projectType,
    clothingType: projectType === 'classic-clothing' ? doc.clothingType : 'tshirt',
    accessory: isAccessory ? normalizeAccessory(doc.accessory) : null,
    body: projectType === 'body' ? normalizeBody(doc.body) : null,
    templateVersion: typeof doc.templateVersion === 'string' ? doc.templateVersion : null,
    canvas: { width, height, background: typeof canvas.background === 'string' ? canvas.background : null },
    layers: Array.isArray(doc.layers)
      ? doc.layers.map((l) => normalizeLayer(l, width, height)).filter((l): l is Layer => l !== null)
      : [],
    exportSettings: { format: 'png' },
    metadata: {
      favorite: bool(meta.favorite, false),
      archived: bool(meta.archived, false),
      tags: Array.isArray(meta.tags) ? meta.tags.filter((t): t is string => typeof t === 'string') : [],
      publishStatus,
    },
    publishing: normalizePublishing(doc.publishing),
    product: normalizeProduct(doc.product),
    thumbnailAssetId: typeof doc.thumbnailAssetId === 'string' ? doc.thumbnailAssetId : null,
    createdAt: str(doc.createdAt, now),
    updatedAt: str(doc.updatedAt, now),
    version: Math.max(1, Math.floor(num(doc.version, 1))),
    sync: { local: sync.local === 'unsaved' ? 'unsaved' : 'saved', cloud },
  };
}

const clampNum = (v: unknown, range: readonly [number, number], fallback: number) => Math.min(range[1], Math.max(range[0], num(v, fallback)));
function vec3(v: unknown, range: readonly [number, number]): Vec3Tuple {
  const a = Array.isArray(v) ? v : [];
  return [clampNum(a[0], range, 0), clampNum(a[1], range, 0), clampNum(a[2], range, 0)];
}

export function normalizeAccessoryPart(raw: unknown): AccessoryPart | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  if (!ACCESSORY_PART_KINDS.includes(raw.kind as AccessoryPartKind)) return null;
  const R = PART_RANGES;
  const kind = raw.kind as AccessoryPartKind;
  return {
    id: raw.id.slice(0, 100),
    name: str(raw.name, 'Part').slice(0, 40) || 'Part',
    kind: raw.kind as AccessoryPartKind,
    size: clampNum(raw.size, R.size, 1),
    curve: clampNum(raw.curve, R.curve, 0.5),
    count: Math.max(minPartCount(kind), Math.round(clampNum(raw.count, R.count, 1))),
    thickness: clampNum(raw.thickness, R.thickness, 0.1),
    position: vec3(raw.position, R.position),
    rotation: vec3(raw.rotation, R.rotation),
    scale: clampNum(raw.scale, R.scale, 1),
    colorRole: oneOf(raw.colorRole, COLOR_ROLES, 'primary'),
    material: oneOf(raw.material, ACCESSORY_MATERIALS, 'matte'),
    visible: bool(raw.visible, true),
    ...(isHairKind(kind) ? { hair: normalizeHairShape(raw.hair) } : {}),
    ...(isAuraKind(kind) ? { aura: normalizeAuraShape(raw.aura) } : {}),
    ...(!isHairKind(kind) && !isAuraKind(kind) && isObj(raw.pattern) ? { pattern: normalizePartPattern(raw.pattern) } : {}),
    ...(() => {
      const paint = !isHairKind(kind) && !isAuraKind(kind) ? normalizePartPaint(raw.paint) : null;
      return paint ? { paint } : {};
    })(),
  };
}

const PAINT_SIDE_RE = /^[0-9a-f]{6}(,[0-9a-f]{6})*\|[A-Za-z0-9_-]+$/;

/** Cleans a part's paint: malformed sides become '' (blank); null when nothing is painted. */
export function normalizePartPaint(raw: unknown): PartPaint | null {
  const list: unknown = isObj(raw) ? raw.sides : null;
  if (!Array.isArray(list)) return null;
  const sides = Array.from({ length: PAINT_SIDE_COUNT }, (_, i) => {
    const s: unknown = list[i];
    return typeof s === 'string' && s.length <= MAX_PAINT_SIDE_CHARS && PAINT_SIDE_RE.test(s) ? s : '';
  });
  return sides.some(Boolean) ? { sides } : null;
}

export function normalizePartPattern(raw: unknown): PartPattern {
  const p = isObj(raw) ? raw : {};
  const R = PATTERN_RANGES;
  return {
    kind: oneOf(p.kind, SURFACE_PATTERN_KINDS, DEFAULT_PART_PATTERN.kind),
    color: typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : DEFAULT_PART_PATTERN.color,
    scale: Math.round(clampNum(p.scale, R.scale, DEFAULT_PART_PATTERN.scale)),
    rotation: Math.round(clampNum(p.rotation, R.rotation, 0)),
  };
}

export function normalizeHairShape(raw: unknown): HairShape {
  const h = isObj(raw) ? raw : {};
  const out = { ...DEFAULT_HAIR_SHAPE };
  for (const key of Object.keys(HAIR_RANGES) as (keyof HairShape)[]) out[key] = clampNum(h[key], HAIR_RANGES[key], DEFAULT_HAIR_SHAPE[key]);
  return out;
}

export function normalizeAuraShape(raw: unknown): AuraShape {
  const h = isObj(raw) ? raw : {};
  const out = { ...DEFAULT_AURA_SHAPE };
  for (const key of Object.keys(AURA_RANGES) as (keyof AuraShape)[]) out[key] = clampNum(h[key], AURA_RANGES[key], DEFAULT_AURA_SHAPE[key]);
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
export function normalizeAccessory(raw: unknown): AccessoryDesign {
  const a = isObj(raw) ? raw : {};
  const pal = isObj(a.palette) ? a.palette : {};
  const palette = { ...DEFAULT_ACCESSORY_PALETTE };
  for (const role of COLOR_ROLES) if (typeof pal[role] === 'string' && HEX.test(pal[role])) palette[role] = pal[role];
  const hc = isObj(a.hairColor) ? a.hairColor : {};
  const hex = (v: unknown): string | null => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null);
  const hairColor: HairColor = { root: hex(hc.root) ?? DEFAULT_HAIR_COLOR.root, tip: hex(hc.tip), highlight: hex(hc.highlight) };
  const gc = isObj(a.glowColor) ? a.glowColor : {};
  const glowColor: GlowColor = { core: hex(gc.core) ?? DEFAULT_GLOW_COLOR.core, edge: 'edge' in gc ? hex(gc.edge) : DEFAULT_GLOW_COLOR.edge };
  return {
    attachment: oneOf(a.attachment, ACCESSORY_ATTACHMENTS, 'HatAttachment'),
    palette,
    parts: Array.isArray(a.parts)
      ? a.parts
          .map(normalizeAccessoryPart)
          .filter((p): p is AccessoryPart => p !== null)
          .slice(0, MAX_ACCESSORY_PARTS)
      : [],
    hairColor,
    glowColor,
  };
}

function normalizePublishing(raw: unknown): PublishingInfo {
  const p = isObj(raw) ? raw : {};
  const history: PublishEvent[] = Array.isArray(p.history)
    ? p.history
        .filter(isObj)
        .filter((e) => PUBLISH_STATUSES.includes(e.status as PublishStatus) && typeof e.at === 'string')
        .map((e) => ({
          status: e.status as PublishStatus,
          at: e.at as string,
          source: e.source === 'user' ? ('user' as const) : ('app' as const),
          ...(typeof e.note === 'string' && e.note ? { note: e.note.slice(0, 300) } : {}),
        }))
        .slice(-100)
    : [];
  const checklist: Record<string, boolean> = {};
  if (isObj(p.checklist)) for (const [k, v] of Object.entries(p.checklist)) if (typeof v === 'boolean') checklist[k.slice(0, 40)] = v;
  const listing = isObj(p.listing) ? p.listing : {};
  return {
    history,
    checklist,
    listing: {
      name: str(listing.name, '').slice(0, 200),
      description: str(listing.description, '').slice(0, 4000),
      priceNote: str(listing.priceNote, '').slice(0, 500),
    },
    exportedDesignHash: typeof p.exportedDesignHash === 'string' ? p.exportedDesignHash : null,
    exportedAt: typeof p.exportedAt === 'string' ? p.exportedAt : null,
  };
}

function normalizeProduct(raw: unknown): ProductInfo {
  const p = isObj(raw) ? raw : {};
  const id = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 100) : null);
  return {
    category: id(p.category),
    variantOf: id(p.variantOf),
    variantName: typeof p.variantName === 'string' && p.variantName ? p.variantName.slice(0, 60) : null,
    outfitId: id(p.outfitId),
    pictureAssetIds: Array.isArray(p.pictureAssetIds) ? p.pictureAssetIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 4) : [],
  };
}

/** Loads any stored or imported project JSON, upgrading older formats. Throws ProjectFormatError. */
export function migrateProject(raw: unknown): ProjectDocument {
  if (!isObj(raw)) throw new ProjectFormatError('This file is not an AvatarForge project.');
  return normalize(runMigrations(raw, MIGRATIONS, CURRENT_SCHEMA_VERSION));
}

export function newId(): string {
  return crypto.randomUUID();
}

export function createProjectDocument(clothingType: ClothingType, name: string, now = new Date()): ProjectDocument {
  const info = CLOTHING_TYPES[clothingType];
  const iso = now.toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: newId(),
    ownerId: null,
    name: name.trim().slice(0, 80) || 'Untitled design',
    description: '',
    projectType: 'classic-clothing',
    clothingType,
    accessory: null,
    body: null,
    templateVersion: info.templateVersion,
    canvas: { width: info.width, height: info.height, background: clothingType === 'tshirt' ? null : '#ffffff' },
    layers: [],
    exportSettings: { format: 'png' },
    metadata: { favorite: false, archived: false, tags: [], publishStatus: 'draft' },
    publishing: emptyPublishing(),
    product: emptyProduct(),
    thumbnailAssetId: null,
    createdAt: iso,
    updatedAt: iso,
    version: 1,
    sync: { local: 'saved', cloud: 'local-only' },
  };
}

/** A new 3D accessory project (schema v6). The canvas fields are unused by accessories but kept valid. */
export function createAccessoryDocument(name: string, attachment: AccessoryAttachment = 'HatAttachment', now = new Date()): ProjectDocument {
  const doc = createProjectDocument('tshirt', name, now);
  return {
    ...doc,
    name: name.trim().slice(0, 80) || 'My accessory',
    projectType: 'accessory',
    templateVersion: null,
    canvas: { width: 512, height: 512, background: null },
    accessory: emptyAccessory(attachment),
  };
}

/** A new game character project (schema v11). The canvas fields are unused by characters but kept valid. */
export function createBodyDocument(name: string, body: BodyDesign = emptyBody(), now = new Date()): ProjectDocument {
  const doc = createProjectDocument('tshirt', name, now);
  return {
    ...doc,
    name: name.trim().slice(0, 80) || 'My character',
    projectType: 'body',
    templateVersion: null,
    canvas: { width: 512, height: 512, background: null },
    body: normalizeBody(body),
  };
}
