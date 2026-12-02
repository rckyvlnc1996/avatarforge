import { Color } from 'three';
import type { AccessoryDesign, AccessoryPart } from '../core/schema';
import { isAuraKind, isHairKind } from '../core/schema';
import { auraPalette } from './aura';
import { hairPalette } from './hair';
import { compositeTexel, decodePaint, surfaceSampler } from './paint';
import { patternColor } from './pattern';

/**
 * The export's texture atlas. Roblox takes a rigid accessory's colours from a texture (the MeshPart's VertexColor is
 * 1,1,1 and mesh vertex colours aren't used), so every visible part gets its own island in one image:
 * - plain parts: a small square of their colour (all their UVs point at its centre);
 * - hair: u runs roots → tips (two-tone gradient), v runs across each clump (darker underneath, a lighter "bevel"
 *   band near the top ridge); the lower half is ordinary hair, the upper half highlight streaks;
 * - auras: u runs core → edge;
 * - patterned solid parts (schema v12): a larger square with the pattern painted over the part's box-projected
 *   pattern coordinates (pattern.ts); the same edge dilation keeps it apart from its neighbours;
 * - painted solid parts (schema v13): a 192 × 128 island of 3 × 2 cells, one per box side (paint.ts), each holding
 *   the flat/pattern colour with the side's paint on top. Cells touch each other inside the island (the seams between
 *   sides are the documented limit); the island's outer edge gets the usual dilation.
 * Colours: hex → `new Color(hex)` is linear (three.js ColorManagement); every pixel written here is converted back to
 * sRGB, because the PNG is an sRGB base-colour texture.
 * Bleed: Roblox (and most glTF viewers) mipmap the texture, so 2 px of padding isn't enough at a distance. Islands sit
 * on a 4 px grid with sizes that are multiples of 4 and are ATLAS_PADDING = 16 px apart; each island's border pixels
 * are copied outward 8 px (edge dilation) into the padding. A mip-level-2 texel (a 4 × 4 block) therefore never mixes
 * two islands, and bilinear sampling one mip-2 texel out from an island's edge still reads only its own colours.
 * UVs sit on pixel centres (half a texel inside each island), see islandUv.
 * UVs follow glTF: (0, 0) is the image's top-left corner.
 */

export type IslandKind = 'solid' | 'hair' | 'aura' | 'pattern' | 'paint';

export interface Island {
  kind: IslandKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasLayout {
  size: number;
  islands: Island[];
}

/** Space between islands, and from the image border (px). Enough to keep islands apart down to mip level 2. */
export const ATLAS_PADDING = 16;
/** How far each island's border pixels are copied past its edge (edge dilation; half the padding). */
const BLEED = ATLAS_PADDING / 2;
/** Default largest atlas side (Roblox's Marketplace limit is 2048). */
export const DEFAULT_ATLAS_MAX = 1024;
const BASE: Record<IslandKind, [number, number]> = { solid: [16, 16], hair: [128, 64], aura: [128, 16], pattern: [128, 128], paint: [192, 128] };

export const islandKind = (p: Pick<AccessoryPart, 'kind' | 'pattern' | 'paint'>): IslandKind =>
  isHairKind(p.kind) ? 'hair' : isAuraKind(p.kind) ? 'aura' : p.paint ? 'paint' : p.pattern ? 'pattern' : 'solid';

/** Width (= height) of one side's cell in a paint island. */
export const paintCell = (is: Island) => Math.floor(Math.min(is.w / 3, is.h / 2));

/** UV of (u, v) on box side `side` in a paint island (pixel centres of that side's cell). */
export function paintIslandUv(is: Island, size: number, side: number, u: number, v: number): [number, number] {
  const cell = paintCell(is);
  const col = side % 3;
  const row = Math.floor(side / 3);
  return [(is.x + col * cell + 0.5 + clamp01(u) * (cell - 1)) / size, (is.y + row * cell + 0.5 + clamp01(v) * (cell - 1)) / size];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Rounds up to a multiple of 4, so islands (and the gaps between them) line up with mip-level-2 texels. */
const grid4 = (v: number) => Math.ceil(v / 4) * 4;

function pack(kinds: IslandKind[], size: number, scale: number): Island[] | null {
  let x = ATLAS_PADDING;
  let y = ATLAS_PADDING;
  let rowH = 0;
  const out: Island[] = [];
  for (const kind of kinds) {
    const w = grid4(Math.max(8, BASE[kind][0] * scale));
    const h = grid4(Math.max(8, BASE[kind][1] * scale));
    if (x + w + ATLAS_PADDING > size) {
      x = ATLAS_PADDING;
      y += rowH + ATLAS_PADDING;
      rowH = 0;
    }
    if (x + w + ATLAS_PADDING > size || y + h + ATLAS_PADDING > size) return null;
    out.push({ kind, x, y, w, h });
    x += w + ATLAS_PADDING;
    rowH = Math.max(rowH, h);
  }
  return out;
}

/** The smallest square atlas (256, 512 or 1024 px) that holds one island per kind, in order. */
export function layoutAtlas(kinds: IslandKind[], max = DEFAULT_ATLAS_MAX): AtlasLayout {
  for (let scale = 1; scale >= 1 / 8; scale /= 2) {
    for (let size = 256; size <= max; size *= 2) {
      const islands = pack(kinds, size, scale);
      if (islands) return { size, islands };
    }
  }
  throw new Error('Too many parts for one texture.');
}

/** UV of a point in an island: fu, fv from 0 to 1 (pixel centres of the island's first and last column/row). */
export function islandUv(is: Island, size: number, fu: number, fv: number): [number, number] {
  return [(is.x + 0.5 + clamp01(fu) * (is.w - 1)) / size, (is.y + 0.5 + clamp01(fv) * (is.h - 1)) / size];
}

/** Hair: where (shade, streak) sit across the island (lower half ordinary hair, upper half streaks). */
export const hairV = (shade: number, streak: boolean) => (streak ? 0.55 + 0.45 * clamp01(shade) : 0.45 * clamp01(shade));
const hairFromV = (fv: number): [number, boolean] => (fv >= 0.5 ? [(fv - 0.55) / 0.45, true] : [fv / 0.45, false]);

export interface AtlasImage {
  size: number;
  /** RGBA, sRGB, opaque. */
  pixels: Uint8ClampedArray;
  /** Greyscale emissive mask (one byte per pixel), or null when nothing glows. */
  mask: Uint8Array | null;
}

/** Paints the islands of `parts` (the visible parts, in layout order) with the design's colours. */
export function paintAtlas(design: AccessoryDesign, parts: AccessoryPart[], layout: AtlasLayout): AtlasImage {
  const { size, islands } = layout;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 128;
    pixels[i + 1] = 128;
    pixels[i + 2] = 128;
    pixels[i + 3] = 255;
  }
  const glowing = parts.some((p) => p.material === 'emissive');
  const mask = glowing ? new Uint8Array(size * size) : null;
  const hair = hairPalette(design.hairColor);
  const aura = auraPalette(design.glowColor);
  const c = new Color();
  parts.forEach((part, k) => {
    const is = islands[k];
    if (!is) return;
    const solid = is.kind === 'solid' || is.kind === 'pattern' ? new Color(design.palette[part.colorRole]) : null;
    const pattern = is.kind === 'pattern' ? part.pattern : undefined;
    const second = pattern ? new Color(pattern.color) : null;
    if (is.kind === 'paint') {
      paintIsland(part, design.palette[part.colorRole], is, size, pixels, mask);
      return;
    }
    const x0 = Math.max(0, is.x - BLEED);
    const y0 = Math.max(0, is.y - BLEED);
    const x1 = Math.min(size, is.x + is.w + BLEED);
    const y1 = Math.min(size, is.y + is.h + BLEED);
    for (let y = y0; y < y1; y++) {
      const fv = clamp01((y - is.y) / Math.max(1, is.h - 1));
      for (let x = x0; x < x1; x++) {
        const fu = clamp01((x - is.x) / Math.max(1, is.w - 1));
        if (pattern && solid && second) patternColor(pattern, solid, second, fu, fv, c);
        else if (solid) c.copy(solid);
        else if (is.kind === 'hair') {
          const [shade, streak] = hairFromV(fv);
          hair(fu, clamp01(shade), streak, c);
        } else aura(fu, c);
        // Every colour above is linear; the PNG is sRGB.
        c.convertLinearToSRGB();
        const o = (y * size + x) * 4;
        pixels[o] = Math.round(clamp01(c.r) * 255);
        pixels[o + 1] = Math.round(clamp01(c.g) * 255);
        pixels[o + 2] = Math.round(clamp01(c.b) * 255);
        if (mask && part.material === 'emissive') mask[y * size + x] = 255;
      }
    }
  });
  return { size, pixels, mask };
}

/** A paint island, its 8 px dilation included: each pixel takes its nearest cell (clamped) and that cell's colour. */
function paintIsland(part: AccessoryPart, baseHex: string, is: Island, size: number, pixels: Uint8ClampedArray, mask: Uint8Array | null) {
  const cell = paintCell(is);
  const surface = surfaceSampler(part, baseHex);
  const sides = decodePaint(part.paint);
  const rgb = [0, 0, 0];
  const x0 = Math.max(0, is.x - BLEED);
  const y0 = Math.max(0, is.y - BLEED);
  const x1 = Math.min(size, is.x + is.w + BLEED);
  const y1 = Math.min(size, is.y + is.h + BLEED);
  for (let y = y0; y < y1; y++) {
    const ly = Math.min(2 * cell - 1, Math.max(0, y - is.y));
    const row = Math.floor(ly / cell);
    const fv = (ly - row * cell) / Math.max(1, cell - 1);
    for (let x = x0; x < x1; x++) {
      const lx = Math.min(3 * cell - 1, Math.max(0, x - is.x));
      const col = Math.floor(lx / cell);
      const fu = (lx - col * cell) / Math.max(1, cell - 1);
      compositeTexel(surface, sides, row * 3 + col, fu, fv, rgb);
      const o = (y * size + x) * 4;
      pixels[o] = rgb[0]!;
      pixels[o + 1] = rgb[1]!;
      pixels[o + 2] = rgb[2]!;
      if (mask && part.material === 'emissive') mask[y * size + x] = 255;
    }
  }
}

/** True when two islands (with half the padding around each) overlap. */
export function islandsOverlap(a: Island, b: Island): boolean {
  return a.x - BLEED < b.x + b.w + BLEED && b.x - BLEED < a.x + a.w + BLEED && a.y - BLEED < b.y + b.h + BLEED && b.y - BLEED < a.y + a.h + BLEED;
}
