import { CLASSIC_TEMPLATE_VERSION, type ClothingType } from '../core/clothing';

/**
 * Roblox classic Shirt / Pants template geometry.
 *
 * Source: Roblox's official templates (Template-Shirts-R15.png, Template-Pants-R15.png in
 * https://prod.docsiteassets.roblox.com/assets/accessories/classic-clothing/Classic-Clothing-Templates.zip,
 * linked from https://create.roblox.com/docs/art/classic-clothing).
 * Verified pixel-by-pixel on 2026-11-29 by decoding both PNGs. Shirt and Pants share one layout.
 * Re-verify with `npm run verify:template` (downloads the official files; needs internet).
 *
 * The official docs list region sizes (128×128 front/back, 64×128 sides, 128×64 torso up/down,
 * 64×64 limb up/down) but no coordinates; the coordinates below were measured from the official images.
 * We draw our own guide overlay from these numbers and never ship Roblox's branded template image.
 */
export const TEMPLATE_SOURCE = {
  zipUrl: 'https://prod.docsiteassets.roblox.com/assets/accessories/classic-clothing/Classic-Clothing-Templates.zip',
  shirtPngUrl: 'https://prod.docsiteassets.roblox.com/assets/accessories/classic-clothing/Template-Shirts-R15.png',
  pantsPngUrl: 'https://prod.docsiteassets.roblox.com/assets/accessories/classic-clothing/Template-Pants-R15.png',
  docsUrl: 'https://create.roblox.com/docs/art/classic-clothing',
  verifiedOn: '2026-11-29',
} as const;

export type Face = 'U' | 'D' | 'L' | 'R' | 'F' | 'B';
/** `right` is on the left half of the image (the avatar's right side faces the viewer's left). */
export type Part = 'torso' | 'right' | 'left';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TemplateRegion extends Rect {
  /** Stable id, e.g. `torso-F`, `right-U`. Stored in fill layers that target a region. */
  id: string;
  part: Part;
  face: Face;
}

const r = (part: Part, face: Face, x: number, y: number, w: number, h: number): TemplateRegion => ({
  id: `${part}-${face}`,
  part,
  face,
  x,
  y,
  w,
  h,
});

export const CLASSIC_TEMPLATE = {
  version: CLASSIC_TEMPLATE_VERSION,
  width: 585,
  height: 559,
  regions: [
    r('torso', 'U', 231, 8, 128, 64),
    r('torso', 'R', 165, 74, 64, 128),
    r('torso', 'F', 231, 74, 128, 128),
    r('torso', 'L', 361, 74, 64, 128),
    r('torso', 'B', 427, 74, 128, 128),
    r('torso', 'D', 231, 204, 128, 64),
    r('right', 'L', 19, 355, 64, 128),
    r('right', 'B', 85, 355, 64, 128),
    r('right', 'R', 151, 355, 64, 128),
    r('right', 'F', 217, 355, 64, 128),
    r('right', 'U', 217, 289, 64, 64),
    r('right', 'D', 217, 485, 64, 64),
    r('left', 'F', 308, 355, 64, 128),
    r('left', 'L', 374, 355, 64, 128),
    r('left', 'B', 440, 355, 64, 128),
    r('left', 'R', 506, 355, 64, 128),
    r('left', 'U', 308, 289, 64, 64),
    r('left', 'D', 308, 485, 64, 64),
  ] as readonly TemplateRegion[],
  /**
   * Dotted lines on the official template: "maximum limits for height of gloves and lower leg details on R15 only".
   * Torso line spans the torso side/front/back faces; limb lines span all four limb side faces.
   */
  r15Lines: [
    { y: 170, x1: 165, x2: 555 },
    { y: 407, x1: 19, x2: 281 },
    { y: 446, x1: 19, x2: 281 },
    { y: 407, x1: 308, x2: 570 },
    { y: 446, x1: 308, x2: 570 },
  ],
} as const;

const FACE_LABEL: Record<Face, string> = {
  U: 'Top',
  D: 'Bottom',
  L: 'Left side',
  R: 'Right side',
  F: 'Front',
  B: 'Back',
};

/** Short label drawn inside the region on the guide overlay (matches the official template's letters). */
export function faceShortLabel(region: TemplateRegion): string {
  if (region.part === 'torso') return { U: 'UP', D: 'DOWN', L: 'L', R: 'R', F: 'FRONT', B: 'BACK' }[region.face];
  return region.face;
}

export function partLabel(part: Part, clothing: ClothingType): string {
  if (part === 'torso') return 'Torso';
  const limb = clothing === 'pants' ? 'leg' : 'arm';
  return part === 'right' ? `Right ${limb}` : `Left ${limb}`;
}

/** Human label, e.g. "Torso front", "Left arm top". */
export function regionLabel(region: TemplateRegion, clothing: ClothingType): string {
  return `${partLabel(region.part, clothing)} ${FACE_LABEL[region.face].toLowerCase()}`;
}

export function getRegion(id: string): TemplateRegion | undefined {
  return CLASSIC_TEMPLATE.regions.find((reg) => reg.id === id);
}

export function regionAt(x: number, y: number): TemplateRegion | undefined {
  return CLASSIC_TEMPLATE.regions.find((reg) => x >= reg.x && x < reg.x + reg.w && y >= reg.y && y < reg.y + reg.h);
}

/** Bounding box of a whole part (e.g. the full torso net). Corners outside faces are unused by Roblox. */
export function partBounds(part: Part): Rect {
  const regs = CLASSIC_TEMPLATE.regions.filter((reg) => reg.part === part);
  const x = Math.min(...regs.map((reg) => reg.x));
  const y = Math.min(...regs.map((reg) => reg.y));
  const x2 = Math.max(...regs.map((reg) => reg.x + reg.w));
  const y2 = Math.max(...regs.map((reg) => reg.y + reg.h));
  return { x, y, w: x2 - x, h: y2 - y };
}

export interface PlacementTarget {
  id: string;
  label: string;
  rect: Rect;
}

/** Where a new pattern / gradient / colour block can be placed: whole canvas, whole parts, or single faces. */
export function placementTargets(clothing: ClothingType, canvas: { width: number; height: number }): PlacementTarget[] {
  const whole: PlacementTarget = { id: 'canvas', label: 'Whole design', rect: { x: 0, y: 0, w: canvas.width, h: canvas.height } };
  if (clothing === 'tshirt') return [whole];
  const parts: Part[] = ['torso', 'right', 'left'];
  return [
    whole,
    ...parts.map((p) => ({ id: `part-${p}`, label: `${partLabel(p, clothing)} (all sides)`, rect: partBounds(p) })),
    ...CLASSIC_TEMPLATE.regions.map((reg) => ({ id: reg.id, label: regionLabel(reg, clothing), rect: { x: reg.x, y: reg.y, w: reg.w, h: reg.h } })),
  ];
}

export function usesClassicTemplate(clothing: ClothingType): boolean {
  return clothing === 'shirt' || clothing === 'pants';
}

/** Pseudo region id meaning "the whole canvas" (a T-shirt has no template parts). */
export const CANVAS_REGION_ID = 'canvas';

/** Parts an image or graphic can be placed into and clipped to. */
export function clipTargets(clothing: ClothingType, canvas: { width: number; height: number }): PlacementTarget[] {
  if (!usesClassicTemplate(clothing)) {
    return [{ id: CANVAS_REGION_ID, label: 'Whole T-shirt', rect: { x: 0, y: 0, w: canvas.width, h: canvas.height } }];
  }
  return CLASSIC_TEMPLATE.regions.map((reg) => ({ id: reg.id, label: regionLabel(reg, clothing), rect: { x: reg.x, y: reg.y, w: reg.w, h: reg.h } }));
}

// ---------- pants waist area ----------

/**
 * Roblox Pants use the same template as Shirts, so a Pants image also paints the torso. On a real avatar the shirt
 * covers the top of it, and pants that put tees, collars or graphics there look like a shirt mixed in. Pants keep
 * the torso to the waist & belt area: the lower ~32% of each torso side face (Front, Back, Left, Right) plus the
 * whole Down face. Everything above the waistline stays transparent (the shirt or skin shows there).
 */
export const PANTS_WAIST_FRACTION = 0.32;
const TORSO_F = CLASSIC_TEMPLATE.regions.find((r) => r.id === 'torso-F')!;
/** Canvas y of the pants waistline: top edge of the waist & belt band on the torso side faces. */
export const PANTS_WAIST_Y = TORSO_F.y + Math.round(TORSO_F.h * (1 - PANTS_WAIST_FRACTION));

/** The part of a template face pants may paint: the waist band on torso sides, Down whole, Up none, legs whole. */
export function pantsAllowedRect(region: TemplateRegion): Rect | null {
  if (region.part !== 'torso' || region.face === 'D') return { x: region.x, y: region.y, w: region.w, h: region.h };
  if (region.face === 'U') return null;
  return { x: region.x, y: PANTS_WAIST_Y, w: region.w, h: region.y + region.h - PANTS_WAIST_Y };
}

/** True when (x, y) lies on a torso face above the pants waistline (or on the torso Up face). */
export function abovePantsWaist(x: number, y: number): boolean {
  const r = regionAt(x, y);
  if (!r || r.part !== 'torso') return false;
  return r.face === 'U' || (r.face !== 'D' && y < PANTS_WAIST_Y);
}
