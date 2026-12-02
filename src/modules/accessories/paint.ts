import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { PAINT_RES, PAINT_SIDE_COUNT, type AccessoryPart, type PartPaint } from '../core/schema';
import { patternColor } from './pattern';

/**
 * Freehand texture painting of solid accessory parts (schema v13).
 *
 * Layout: the same automatic box projection as patterns (pattern.ts), but with the six box sides kept apart:
 * side 0..5 = +X, +Y, +Z, −X, −Y, −Z. Each TRIANGLE uses the side its (summed vertex) normal faces most, so a
 * triangle never straddles two sides. Inside a side, (u, v) are the part-space coordinates on that side's plane,
 * scaled by the part's largest side (exactly the pattern's coordinates, so a pattern looks the same under paint).
 * Each side has a PAINT_RES × PAINT_RES layer; opaque paint pixels replace the flat/pattern colour.
 * Texture: the six sides sit in a 3 × 2 grid of square cells (cell = side % 3, row = floor(side / 3)).
 * Honest limit: seams where two sides meet (a stroke stops at the edge of a side; no UV unwrapping).
 *
 * Storage per side: '' or "rrggbb,rrggbb|<base64url runs>": a palette and (index, length ≤ 255) byte pairs, index 0 =
 * unpainted, 1.. = palette colour. Row-major from row 0 (v = 0).
 */

export type PaintPixels = Uint8ClampedArray;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Box side (0..5) a normal faces most. */
export function sideOf(nx: number, ny: number, nz: number): number {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az) return nx >= 0 ? 0 : 3;
  if (ay >= az) return ny >= 0 ? 1 : 4;
  return nz >= 0 ? 2 : 5;
}

/** (u, v) on a side of a point given in box-normalised part space (0..1 per axis, scaled by the largest side). */
export function sideUv(side: number, px: number, py: number, pz: number): [number, number] {
  const axis = side % 3;
  if (axis === 0) return [clamp01(pz), clamp01(1 - py)];
  if (axis === 1) return [clamp01(px), clamp01(pz)];
  return [clamp01(px), clamp01(1 - py)];
}

/** Paint pixel (column, row) under (u, v). */
export const paintPixel = (u: number, v: number): [number, number] => [Math.min(PAINT_RES - 1, Math.floor(clamp01(u) * PAINT_RES)), Math.min(PAINT_RES - 1, Math.floor(clamp01(v) * PAINT_RES))];

export interface PaintBox {
  min: [number, number, number];
  ext: number;
}

export function paintBox(geo: BufferGeometry): PaintBox {
  geo.computeBoundingBox();
  const b = geo.boundingBox!;
  return { min: [b.min.x, b.min.y, b.min.z], ext: Math.max(1e-6, b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) };
}

/** (u, v) of a part-space point on a side. */
export function pointUv(box: PaintBox, side: number, x: number, y: number, z: number): [number, number] {
  return sideUv(side, (x - box.min[0]) / box.ext, (y - box.min[1]) / box.ext, (z - box.min[2]) / box.ext);
}

export interface SidedGeometry {
  /** Non-indexed corners with a sequential index (so it merges with indexed geometries); triangle t = corners 3t..3t+2. */
  geometry: BufferGeometry;
  /** Side of each triangle. */
  sides: Uint8Array;
  /** (u, v) of each corner on its triangle's side. */
  uv: Float32Array;
}

/** Side of triangle (a, b, c) of a geometry, from its summed vertex normals (geometric normal without normals). */
export function triangleSide(geo: BufferGeometry, a: number, b: number, c: number): number {
  const nor = geo.getAttribute('normal');
  if (nor) return sideOf(nor.getX(a) + nor.getX(b) + nor.getX(c), nor.getY(a) + nor.getY(b) + nor.getY(c), nor.getZ(a) + nor.getZ(b) + nor.getZ(c));
  const p = geo.getAttribute('position');
  const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a);
  const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a);
  return sideOf(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

/** Splits a part geometry (in its own space) per triangle and gives every corner its side's (u, v). */
export function sidedGeometry(source: BufferGeometry): SidedGeometry {
  const box = paintBox(source);
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const pos = geometry.getAttribute('position');
  const n = pos.count;
  const tris = Math.floor(n / 3);
  const sides = new Uint8Array(tris);
  const uv = new Float32Array(n * 2);
  for (let t = 0; t < tris; t++) {
    const side = triangleSide(geometry, t * 3, t * 3 + 1, t * 3 + 2);
    sides[t] = side;
    for (let k = t * 3; k < t * 3 + 3; k++) {
      const [u, v] = pointUv(box, side, pos.getX(k), pos.getY(k), pos.getZ(k));
      uv[k * 2] = u;
      uv[k * 2 + 1] = v;
    }
  }
  geometry.setIndex(Array.from({ length: n }, (_, i) => i));
  return { geometry, sides, uv };
}

/** Where (u, v) on a side lands in a 3 × 2 grid of `cell`-px cells inside a box at (x, y): pixel-centre coordinates. */
export function cellPoint(side: number, u: number, v: number, cell: number): [number, number] {
  const col = side % 3;
  const row = Math.floor(side / 3);
  return [col * cell + 0.5 + clamp01(u) * (cell - 1), row * cell + 0.5 + clamp01(v) * (cell - 1)];
}

/** Preview UVs (0..1 over the 3 × 2 cell texture) of a sided geometry. */
export function cellUvs(s: SidedGeometry, cell: number): Float32Array {
  const out = new Float32Array(s.uv.length);
  for (let i = 0; i < out.length / 2; i++) {
    const [x, y] = cellPoint(s.sides[Math.floor(i / 3)]!, s.uv[i * 2]!, s.uv[i * 2 + 1]!, cell);
    out[i * 2] = x / (3 * cell);
    out[i * 2 + 1] = y / (2 * cell);
  }
  return out;
}

/** A sided geometry with preview UVs set (for the studio). */
export function paintPreviewGeometry(source: BufferGeometry, cell: number): SidedGeometry {
  const s = sidedGeometry(source);
  s.geometry.setAttribute('uv', new Float32BufferAttribute(cellUvs(s, cell), 2));
  return s;
}

// ---------- pixels and their compact code ----------

export const blankSide = (): PaintPixels => new Uint8ClampedArray(PAINT_RES * PAINT_RES * 4);

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toB64(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63]!;
    if (i + 2 < bytes.length) out += B64[n & 63]!;
  }
  return out;
}

function fromB64(s: string): number[] | null {
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const ch of s) {
    const d = B64.indexOf(ch);
    if (d < 0) return null;
    acc = ((acc << 6) | d) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
    }
  }
  return out;
}

const hex2 = (v: number) => v.toString(16).padStart(2, '0');

/** Encodes one side's RGBA pixels ('' when nothing is painted). Pixels with alpha < 128 count as unpainted. */
export function encodeSide(px: PaintPixels): string {
  const palette: string[] = [];
  const index = new Map<string, number>();
  const bytes: number[] = [];
  let cur = -1;
  let run = 0;
  let painted = false;
  const flush = () => {
    if (run > 0) bytes.push(cur, run);
  };
  for (let i = 0; i < PAINT_RES * PAINT_RES; i++) {
    const o = i * 4;
    let k = 0;
    if (px[o + 3]! >= 128) {
      painted = true;
      const h = hex2(px[o]!) + hex2(px[o + 1]!) + hex2(px[o + 2]!);
      let found = index.get(h);
      if (found === undefined) {
        if (palette.length < 255) {
          palette.push(h);
          found = palette.length;
        } else found = 1;
        index.set(h, found);
      }
      k = found;
    }
    if (k === cur && run < 255) run++;
    else {
      flush();
      cur = k;
      run = 1;
    }
  }
  flush();
  if (!painted) return '';
  return `${palette.join(',')}|${toB64(bytes)}`;
}

/** Decodes one side; '' → null (nothing painted); malformed → null too. */
export function decodeSide(code: string): PaintPixels | null {
  if (!code) return null;
  const bar = code.indexOf('|');
  if (bar < 6) return null;
  const palette = code
    .slice(0, bar)
    .split(',')
    .map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)] as const);
  if (palette.some((c) => c.some((v) => !Number.isFinite(v)))) return null;
  const bytes = fromB64(code.slice(bar + 1));
  if (!bytes) return null;
  const px = blankSide();
  let at = 0;
  const total = PAINT_RES * PAINT_RES;
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const k = bytes[i]!;
    const run = bytes[i + 1]!;
    if (run === 0 || at + run > total || k > palette.length) return null;
    if (k > 0) {
      const [r, g, b] = palette[k - 1]!;
      for (let j = at; j < at + run; j++) {
        px[j * 4] = r;
        px[j * 4 + 1] = g;
        px[j * 4 + 2] = b;
        px[j * 4 + 3] = 255;
      }
    }
    at += run;
  }
  return at === total ? px : null;
}

/** All six sides of a part's paint, decoded (null = blank side). */
export function decodePaint(paint: PartPaint | undefined): (PaintPixels | null)[] {
  return Array.from({ length: PAINT_SIDE_COUNT }, (_, i) => decodeSide(paint?.sides[i] ?? ''));
}

/** Encodes decoded sides; undefined when nothing is painted (so the part drops its `paint`). */
export function encodePaint(sides: (PaintPixels | null)[]): PartPaint | undefined {
  const codes = Array.from({ length: PAINT_SIDE_COUNT }, (_, i) => {
    const s = sides[i];
    return s ? encodeSide(s) : '';
  });
  return codes.some(Boolean) ? { sides: codes } : undefined;
}

/** RGB of a '#rrggbb' colour, or null for the eraser. */
export type BrushColor = [number, number, number] | null;
export const brushRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** Stamps a round brush (radius in paint pixels, 0 = one pixel) at (cx, cy); null colour erases. */
export function stamp(px: PaintPixels, cx: number, cy: number, radius: number, color: BrushColor): void {
  const r = Math.max(0, radius);
  const r2 = (r + 0.5) * (r + 0.5);
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(PAINT_RES - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(PAINT_RES - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r2) continue;
      const o = (y * PAINT_RES + x) * 4;
      if (color) {
        px[o] = color[0];
        px[o + 1] = color[1];
        px[o + 2] = color[2];
        px[o + 3] = 255;
      } else {
        px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 0;
      }
    }
  }
}

/** Stamps along a line from (x0, y0) to (x1, y1), so quick finger moves leave no gaps. */
export function strokeLine(px: PaintPixels, x0: number, y0: number, x1: number, y1: number, radius: number, color: BrushColor): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) stamp(px, Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps), radius, color);
}

// ---------- compositing (shared by the preview texture and the export atlas) ----------

/** sRGB bytes of the part's own surface (flat colour or pattern) at (fu, fv) on a side. */
export function surfaceSampler(part: Pick<AccessoryPart, 'pattern'>, baseHex: string): (fu: number, fv: number, out: Uint8ClampedArray | number[]) => void {
  const base = new Color(baseHex);
  const second = part.pattern ? new Color(part.pattern.color) : null;
  const c = new Color();
  return (fu, fv, out) => {
    if (part.pattern && second) patternColor(part.pattern, base, second, fu, fv, c);
    else c.copy(base);
    c.convertLinearToSRGB();
    out[0] = Math.round(clamp01(c.r) * 255);
    out[1] = Math.round(clamp01(c.g) * 255);
    out[2] = Math.round(clamp01(c.b) * 255);
  };
}

/** Writes the composited sRGB colour (surface, then paint on top) at (fu, fv) of `side` into out[0..2]. */
export function compositeTexel(surface: ReturnType<typeof surfaceSampler>, sides: (PaintPixels | null)[], side: number, fu: number, fv: number, out: Uint8ClampedArray | number[]): void {
  const layer = sides[side];
  if (layer) {
    const [x, y] = paintPixel(fu, fv);
    const o = (y * PAINT_RES + x) * 4;
    if (layer[o + 3]! >= 128) {
      out[0] = layer[o]!;
      out[1] = layer[o + 1]!;
      out[2] = layer[o + 2]!;
      return;
    }
  }
  surface(fu, fv, out);
}

/** The studio preview texture of a painted part: 3 × 2 cells of `cell` px, sRGB RGBA, opaque. */
export function paintedPixels(part: Pick<AccessoryPart, 'pattern' | 'paint'>, baseHex: string, cell: number): Uint8ClampedArray {
  const w = cell * 3;
  const out = new Uint8ClampedArray(w * cell * 2 * 4);
  const surface = surfaceSampler(part, baseHex);
  const sides = decodePaint(part.paint);
  const rgb = [0, 0, 0];
  for (let side = 0; side < PAINT_SIDE_COUNT; side++) {
    const ox = (side % 3) * cell;
    const oy = Math.floor(side / 3) * cell;
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        compositeTexel(surface, sides, side, (x + 0.5) / cell, (y + 0.5) / cell, rgb);
        const o = ((oy + y) * w + ox + x) * 4;
        out[o] = rgb[0]!;
        out[o + 1] = rgb[1]!;
        out[o + 2] = rgb[2]!;
        out[o + 3] = 255;
      }
    }
  }
  return out;
}
