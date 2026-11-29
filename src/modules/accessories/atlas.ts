import { Color } from 'three';
import type { AccessoryDesign, AccessoryPart } from '../core/schema';
import { isAuraKind, isHairKind } from '../core/schema';
import { auraPalette } from './aura';
import { hairPalette } from './hair';

/**
 * The export's texture atlas. Roblox takes a rigid accessory's colours from a texture (the MeshPart's VertexColor is
 * 1,1,1 and mesh vertex colours aren't used), so every visible part gets its own island in one image:
 * - plain parts: a small square of their colour (all their UVs point at its centre);
 * - hair: u runs roots → tips (two-tone gradient), v runs across each clump (darker underneath, a lighter "bevel"
 *   band near the top ridge); the lower half is ordinary hair, the upper half highlight streaks;
 * - auras: u runs core → edge.
 * Islands are 4 px apart; each is painted 2 px past its edge so texture filtering never mixes neighbours.
 * UVs follow glTF: (0, 0) is the image's top-left corner.
 */

export type IslandKind = 'solid' | 'hair' | 'aura';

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

/** Space between islands (px). */
export const ATLAS_PADDING = 4;
/** How far each island's colours are painted past its edge (half the padding). */
const BLEED = ATLAS_PADDING / 2;
/** Default largest atlas side (Roblox's Marketplace limit is 2048). */
export const DEFAULT_ATLAS_MAX = 1024;
const BASE: Record<IslandKind, [number, number]> = { solid: [16, 16], hair: [128, 64], aura: [128, 16] };

export const islandKind = (p: Pick<AccessoryPart, 'kind'>): IslandKind => (isHairKind(p.kind) ? 'hair' : isAuraKind(p.kind) ? 'aura' : 'solid');

function pack(kinds: IslandKind[], size: number, scale: number): Island[] | null {
  let x = ATLAS_PADDING;
  let y = ATLAS_PADDING;
  let rowH = 0;
  const out: Island[] = [];
  for (const kind of kinds) {
    const w = Math.max(8, Math.round(BASE[kind][0] * scale));
    const h = Math.max(8, Math.round(BASE[kind][1] * scale));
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

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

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
    const solid = is.kind === 'solid' ? new Color(design.palette[part.colorRole]) : null;
    const x0 = Math.max(0, is.x - BLEED);
    const y0 = Math.max(0, is.y - BLEED);
    const x1 = Math.min(size, is.x + is.w + BLEED);
    const y1 = Math.min(size, is.y + is.h + BLEED);
    for (let y = y0; y < y1; y++) {
      const fv = clamp01((y - is.y) / Math.max(1, is.h - 1));
      for (let x = x0; x < x1; x++) {
        const fu = clamp01((x - is.x) / Math.max(1, is.w - 1));
        if (solid) c.copy(solid);
        else {
          if (is.kind === 'hair') {
            const [shade, streak] = hairFromV(fv);
            hair(fu, clamp01(shade), streak, c);
          } else aura(fu, c);
          c.convertLinearToSRGB();
        }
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

/** True when two islands (with half the padding around each) overlap. */
export function islandsOverlap(a: Island, b: Island): boolean {
  return a.x - BLEED < b.x + b.w + BLEED && b.x - BLEED < a.x + a.w + BLEED && a.y - BLEED < b.y + b.h + BLEED && b.y - BLEED < a.y + a.h + BLEED;
}
