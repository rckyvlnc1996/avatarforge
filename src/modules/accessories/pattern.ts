import { Color, type BufferGeometry } from 'three';
import type { PartPattern, SurfacePatternKind } from '../core/schema';

/**
 * Surface patterns of solid accessory parts (schema v12): original parametric designs, evaluated at a point of the
 * part's pattern square (fu, fv in 0..1). The same function paints the studio preview texture and the export atlas
 * island, so what you see is what's exported.
 *
 * Mapping: boxUv() projects each vertex onto the plane its normal faces most (box / "cube" projection) in the part's
 * own space, scaled by the part's largest side so the pattern keeps its proportions on every face. Seams between
 * projection sides show as a jump in the pattern — the honest limit of an automatic mapping.
 */

export const PATTERN_LABEL: Record<SurfacePatternKind, string> = {
  stripes: 'Stripes',
  checker: 'Checker',
  dots: 'Dots',
  gradient: 'Gradient',
  scales: 'Scales',
  weave: 'Weave',
};

const frac = (v: number) => v - Math.floor(v);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** How much of the second colour (0..1) the pattern has at (fu, fv). */
export function patternMix(p: PartPattern, fu: number, fv: number): number {
  const r = (p.rotation * Math.PI) / 180;
  const cx = fu - 0.5;
  const cy = fv - 0.5;
  const ru = cx * Math.cos(r) - cy * Math.sin(r);
  const rv = cx * Math.sin(r) + cy * Math.cos(r);
  const x = ru * p.scale;
  const y = rv * p.scale;
  switch (p.kind) {
    case 'stripes':
      return frac(x) < 0.5 ? 0 : 1;
    case 'checker':
      return (Math.floor(x) + Math.floor(y)) & 1 ? 1 : 0;
    case 'dots': {
      const dx = frac(x) - 0.5;
      const dy = frac(y) - 0.5;
      return Math.hypot(dx, dy) < 0.3 ? 1 : 0;
    }
    case 'gradient':
      // Along the rotated u axis across the whole part (diagonal reach ~0.71 from the centre).
      return clamp01(ru / 1.4 + 0.5);
    case 'scales': {
      const row = Math.floor(y);
      const sx = x + (row & 1 ? 0.5 : 0);
      const d = Math.hypot(frac(sx) - 0.5, frac(y));
      // Each scale is darker in its middle, rimmed with the second colour.
      return smooth(0.3, 0.55, d);
    }
    case 'weave': {
      const over = (Math.floor(x) + Math.floor(y)) & 1;
      const across = over ? frac(y * 3) : frac(x * 3);
      const thread = smooth(0.0, 0.2, across) * (1 - smooth(0.8, 1, across));
      // Over cells: base threads; under cells: second-colour threads; thread gaps lean towards the other colour.
      return over ? 1 - thread * 0.85 : 0.15 + thread * 0.85;
    }
  }
}

/** Linear colour of the pattern at (fu, fv); `base` and `second` are linear (as `new Color(hex)` gives them). */
export function patternColor(p: PartPattern, base: Color, second: Color, fu: number, fv: number, out: Color): Color {
  return out.copy(base).lerp(second, patternMix(p, fu, fv));
}

/** An sRGB RGBA square (size × size) of the pattern, for the studio preview texture. */
export function patternPixels(p: PartPattern, baseHex: string, size: number): Uint8ClampedArray {
  const base = new Color(baseHex);
  const second = new Color(p.color);
  const c = new Color();
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      patternColor(p, base, second, (x + 0.5) / size, (y + 0.5) / size, c).convertLinearToSRGB();
      const o = (y * size + x) * 4;
      out[o] = Math.round(clamp01(c.r) * 255);
      out[o + 1] = Math.round(clamp01(c.g) * 255);
      out[o + 2] = Math.round(clamp01(c.b) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Box-projected pattern coordinates (0..1 per vertex, 2 floats each) of a geometry in the part's own space. */
export function boxUv(geo: BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const ext = Math.max(1e-6, box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
  const n = pos.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const px = (pos.getX(i) - box.min.x) / ext;
    const py = (pos.getY(i) - box.min.y) / ext;
    const pz = (pos.getZ(i) - box.min.z) / ext;
    const ax = nor ? Math.abs(nor.getX(i)) : 0;
    const ay = nor ? Math.abs(nor.getY(i)) : 1;
    const az = nor ? Math.abs(nor.getZ(i)) : 0;
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) {
      u = pz;
      v = 1 - py;
    } else if (ay >= az) {
      u = px;
      v = pz;
    } else {
      u = px;
      v = 1 - py;
    }
    uv[i * 2] = clamp01(u);
    uv[i * 2 + 1] = clamp01(v);
  }
  return uv;
}
