import type { TextureKind } from '../core/schema';

/**
 * Seeded procedural fabric textures (schema v9 pattern kinds). Each one is a seamless square tile of alpha values:
 * the renderer tints it with the layer colour. Pure and deterministic (same kind/size/seed → same pixels), generated
 * once per kind/size/seed and cached, so redraws never re-generate them.
 */
export interface TextureTile {
  side: number;
  /** side × side alpha values, row by row. */
  alpha: Uint8ClampedArray;
}

/** Integer hash of a lattice point (wraps so tiles are seamless). */
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Periodic value noise in 0..1: `cells` lattice cells across the tile, wrapping at the edges. */
function valueNoise(x: number, y: number, side: number, cells: number, seed: number): number {
  const fx = (x / side) * cells;
  const fy = (y / side) * cells;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smooth(fx - x0);
  const ty = smooth(fy - y0);
  const w = (v: number) => ((v % cells) + cells) % cells;
  const a = hash2(w(x0), w(y0), seed);
  const b = hash2(w(x0 + 1), w(y0), seed);
  const c = hash2(w(x0), w(y0 + 1), seed);
  const d = hash2(w(x0 + 1), w(y0 + 1), seed);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

const MAX_SIDE = 128;

/** Tile side for a texture: a whole number of repeats of its feature size, at most MAX_SIDE. */
function tileSide(period: number, repeats: number): number {
  return Math.max(8, Math.min(MAX_SIDE, Math.floor(MAX_SIDE / period) * period, period * repeats));
}

/**
 * Generates the alpha tile. `size` is the layer's pattern size (feature scale in px). Values are 0..255; most of the
 * texture is mid-alpha, so at the low layer opacity it reads as grain, not as a print.
 */
export function textureAlpha(kind: TextureKind, size: number, seed: number): TextureTile {
  const s = Math.max(4, Math.round(size));
  let side: number;
  let f: (x: number, y: number) => number;
  switch (kind) {
    case 'noise': {
      // Fine noise: a grain block of 1–3 px, white noise per block.
      const block = Math.max(1, Math.min(3, Math.round(s / 8)));
      side = Math.min(MAX_SIDE, block * 48);
      f = (x, y) => hash2(Math.floor(x / block), Math.floor(y / block), seed);
      break;
    }
    case 'twill': {
      // Denim twill: diagonal wales, slightly irregular.
      const p = Math.max(3, Math.round(s / 2));
      side = tileSide(p, 12);
      f = (x, y) => {
        const d = (x + y) % p;
        const wale = d < p * 0.5 ? 1 : 0.15;
        return wale * (0.65 + 0.35 * hash2(x, y, seed));
      };
      break;
    }
    case 'rib': {
      // Knit ribs: soft vertical columns with a small V stitch in each.
      const p = Math.max(3, Math.round(s / 2));
      side = tileSide(p, 12);
      f = (x, y) => {
        const u = (x % p) / p;
        const col = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
        const v = ((y + Math.abs(u - 0.5) * p) % p) / p;
        return Math.min(1, col * 0.75 + (v < 0.2 ? 0.25 : 0)) * (0.8 + 0.2 * hash2(x, y, seed));
      };
      break;
    }
    case 'weave': {
      // Canvas weave: alternating over/under threads, each with a rounded profile.
      const p = Math.max(2, Math.round(s / 4));
      side = tileSide(p * 2, 16);
      f = (x, y) => {
        const cx = Math.floor(x / p);
        const cy = Math.floor(y / p);
        const across = (cx + cy) % 2 === 0;
        const t = across ? (y % p) / p : (x % p) / p;
        const profile = Math.sin(t * Math.PI);
        return (1 - profile) * 0.8 + 0.2 * hash2(x, y, seed);
      };
      break;
    }
    case 'grain': {
      // Leather grain: creases where smooth noise crosses its middle, plus a little pore noise.
      side = MAX_SIDE;
      const cells = Math.max(2, Math.round(side / Math.max(4, s)));
      f = (x, y) => {
        const n = valueNoise(x, y, side, cells, seed);
        const crease = Math.max(0, 1 - Math.abs(n - 0.5) * 9);
        return Math.min(1, crease * 0.85 + 0.25 * hash2(x, y, seed + 7));
      };
      break;
    }
  }
  const alpha = new Uint8ClampedArray(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) alpha[y * side + x] = Math.round(f(x, y) * 255);
  return { side, alpha };
}

const alphaCache = new Map<string, TextureTile>();
const tileCache = new Map<string, HTMLCanvasElement>();

/** Cached alpha tile (generation is the slow part; tinting is cheap). */
export function cachedTextureAlpha(kind: TextureKind, size: number, seed: number): TextureTile {
  const key = `${kind}|${Math.round(size)}|${seed}`;
  let t = alphaCache.get(key);
  if (!t) {
    t = textureAlpha(kind, size, seed);
    if (alphaCache.size > 24) alphaCache.clear();
    alphaCache.set(key, t);
  }
  return t;
}

function parseHex(color: string): [number, number, number] {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})/i.exec(color);
  if (!m) return [0, 0, 0];
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** The texture tinted with `color`, as a repeatable canvas tile. Null where the browser has no 2D canvas. */
export function textureTile(kind: TextureKind, size: number, seed: number, color: string): HTMLCanvasElement | null {
  const key = `${kind}|${Math.round(size)}|${seed}|${color}`;
  const hit = tileCache.get(key);
  if (hit) return hit;
  const { side, alpha } = cachedTextureAlpha(kind, size, seed);
  const tile = document.createElement('canvas');
  tile.width = side;
  tile.height = side;
  const ctx = tile.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(side, side);
  const [r, g, b] = parseHex(color);
  for (let i = 0; i < alpha.length; i++) {
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = alpha[i]!;
  }
  ctx.putImageData(img, 0, 0);
  if (tileCache.size > 32) tileCache.clear();
  tileCache.set(key, tile);
  return tile;
}
