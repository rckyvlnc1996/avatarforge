import type { BlendMode, Layer } from '../core/schema';
import type { Rect } from '../templates/geometry';

/**
 * Pure helpers for the schema v9 layer options: blend → composite op, adaptive strength from the colour beneath,
 * and layer bounds (used to keep offscreen work to the layer's own box).
 */

export function compositeOp(blend: BlendMode | undefined): GlobalCompositeOperation {
  return !blend || blend === 'normal' ? 'source-over' : blend;
}

/** Relative luminance (0..1) of a #rgb/#rrggbb colour; null when it isn't one. */
export function luminance(color: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(color.trim());
  if (!m) return null;
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/**
 * Opacity multiplier for an adaptive detail layer over a base of luminance `l`: a layer's opacity is its strength on
 * a mid-tone; white fabric gets ~0.72× and black ~1.44× (matching the shading guides' 0.18 → 0.36 range), so shading
 * and highlights keep their depth whichever colour the garment is recoloured to.
 */
export function adaptiveFactor(l: number): number {
  return 0.72 + 0.72 * (1 - Math.sqrt(Math.min(1, Math.max(0, l))));
}

/** The colour a layer paints with most (for picking the "base" colour under adaptive layers). */
function mainColor(l: Layer): string | null {
  switch (l.type) {
    case 'fill':
      return l.color;
    case 'shape':
      return l.shape === 'line' ? null : l.fill;
    case 'pattern':
      return l.background;
    case 'gradient':
      return null;
    default:
      return null;
  }
}

/**
 * The colour actually under (x, y) just below `index`: the topmost visible, mostly opaque, normal-blend layer whose box
 * contains the point (detail layers themselves are skipped), else the canvas background. Structural, so it needs no
 * pixel read-back and costs nothing per frame.
 */
export function colorBeneath(layers: readonly Layer[], index: number, x: number, y: number, background: string | null): string | null {
  for (let i = index - 1; i >= 0; i--) {
    const l = layers[i]!;
    if (!l.visible || l.opacity < 0.6 || l.adaptive || (l.blend && l.blend !== 'normal')) continue;
    const x0 = Math.min(l.x, l.x + l.width);
    const y0 = Math.min(l.y, l.y + l.height);
    if (x < x0 || y < y0 || x > x0 + Math.abs(l.width) || y > y0 + Math.abs(l.height)) continue;
    const c = mainColor(l);
    if (c && luminance(c) !== null) return c;
  }
  return background;
}

const SAMPLES = [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]] as const;

/** Opacity multiplier for layer `index` (1 unless it's adaptive and something is under it). */
export function adaptiveScale(layers: readonly Layer[], index: number, background: string | null): number {
  const l = layers[index];
  if (!l?.adaptive) return 1;
  // Centre first, then points across the box: a band spanning both sleeves has its centre in the unused gap.
  let base: string | null = null;
  for (const [fx, fy] of SAMPLES) {
    base = colorBeneath(layers, index, l.x + l.width * fx, l.y + l.height * fy, null);
    if (base) break;
  }
  base ??= background;
  const lum = base ? luminance(base) : null;
  return lum === null ? 1 : adaptiveFactor(lum);
}

/** Axis-aligned bounds of a layer (rotation, stroke and blur included), in whole canvas pixels. */
export function layerBounds(l: Layer): Rect {
  const stroke = l.type === 'shape' ? l.strokeWidth : 0;
  const pad = Math.ceil((l.blur ?? 0) * 2.5 + stroke + 2);
  let x0: number, y0: number, x1: number, y1: number;
  if (l.type === 'shape' && l.shape === 'line') {
    x0 = Math.min(l.x, l.x + l.width);
    x1 = Math.max(l.x, l.x + l.width);
    y0 = Math.min(l.y, l.y + l.height);
    y1 = Math.max(l.y, l.y + l.height);
  } else {
    const cx = l.x + l.width / 2;
    const cy = l.y + l.height / 2;
    const a = (l.rotation * Math.PI) / 180;
    const hw = (Math.abs(l.width * Math.cos(a)) + Math.abs(l.height * Math.sin(a))) / 2;
    const hh = (Math.abs(l.width * Math.sin(a)) + Math.abs(l.height * Math.cos(a))) / 2;
    x0 = cx - hw;
    x1 = cx + hw;
    y0 = cy - hh;
    y1 = cy + hh;
  }
  const x = Math.floor(x0 - pad);
  const y = Math.floor(y0 - pad);
  return { x, y, w: Math.ceil(x1 + pad) - x, h: Math.ceil(y1 + pad) - y };
}

export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
