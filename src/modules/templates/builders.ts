import type { Palette } from '../core/palette';
import {
  COLOR_ROLES,
  newId,
  type ColorProp,
  type ColorRole,
  type ColorRoles,
  type FillLayer,
  type GradientLayer,
  type Layer,
  type PatternKind,
  type PatternLayer,
  type ShapeKind,
  type ShapeLayer,
  type TextLayer,
} from '../core/schema';
import { CLASSIC_TEMPLATE, getRegion, partBounds, type Part, type Rect } from './geometry';

/**
 * Small helpers for writing starter templates as code. Every helper returns a normal, editable layer.
 * A colour argument is either a palette role ('primary' | 'secondary' | 'accent'), which is resolved from the palette
 * and recorded in `colorRoles` (so Guided/Quick Edit can recolour it), or a literal hex colour.
 */
export type Paint = ColorRole | `#${string}`;

const isRole = (c: Paint): c is ColorRole => (COLOR_ROLES as readonly string[]).includes(c);

export const FONTS = {
  sans: 'system-ui, Roboto, Arial, sans-serif',
  serif: 'Georgia, "Noto Serif", serif',
  mono: '"Roboto Mono", "Courier New", monospace',
  display: 'Impact, "Arial Black", "Roboto Condensed", sans-serif',
  cursive: '"Comic Sans MS", "Dancing Script", cursive',
} as const;

export interface Builder {
  palette: Palette;
  fill(rect: Rect, color: Paint, name: string, opts?: LayerOpts & { regionId?: string }): FillLayer;
  pattern(rect: Rect, kind: PatternKind, color: Paint, background: Paint | null, size: number, name: string, opts?: LayerOpts & { angle?: number }): PatternLayer;
  gradient(rect: Rect, from: Paint, to: Paint, name: string, opts?: LayerOpts & { angle?: number; kind?: GradientLayer['kind'] }): GradientLayer;
  shape(kind: ShapeKind, rect: Rect, fill: Paint | null, name: string, opts?: LayerOpts & { stroke?: Paint; strokeWidth?: number }): ShapeLayer;
  line(x1: number, y1: number, x2: number, y2: number, color: Paint, width: number, name: string, opts?: LayerOpts): ShapeLayer;
  text(text: string, rect: Rect, color: Paint, fontSize: number, name: string, opts?: LayerOpts & { font?: keyof typeof FONTS; weight?: number; align?: TextLayer['align'] }): TextLayer;
}

export interface LayerOpts {
  opacity?: number;
  rotation?: number;
  /** Clip drawing to a template part id (e.g. 'torso-F'). */
  clip?: string;
}

export function builder(palette: Palette): Builder {
  const resolve = (c: Paint) => (isRole(c) ? palette[c] : c);
  const roles = (entries: [ColorProp, Paint | null | undefined][]): ColorRoles | undefined => {
    const out: ColorRoles = {};
    for (const [prop, c] of entries) if (c && isRole(c)) out[prop] = c;
    return Object.keys(out).length ? out : undefined;
  };
  const base = (name: string, rect: Rect, opts: LayerOpts = {}, colorRoles?: ColorRoles) => ({
    id: newId(),
    name,
    visible: true,
    locked: false,
    opacity: opts.opacity ?? 1,
    x: rect.x,
    y: rect.y,
    width: rect.w,
    height: rect.h,
    rotation: opts.rotation ?? 0,
    ...(colorRoles ? { colorRoles } : {}),
    ...(opts.clip ? { clipRegionId: opts.clip } : {}),
  });
  return {
    palette,
    fill: (rect, color, name, opts = {}) => ({
      ...base(name, rect, opts, roles([['color', color]])),
      type: 'fill',
      color: resolve(color),
      regionId: opts.regionId ?? null,
    }),
    pattern: (rect, kind, color, background, size, name, opts = {}) => ({
      ...base(name, rect, opts, roles([['color', color], ['background', background]])),
      type: 'pattern',
      pattern: kind,
      color: resolve(color),
      background: background ? resolve(background) : null,
      size,
      angle: opts.angle ?? 0,
    }),
    gradient: (rect, from, to, name, opts = {}) => ({
      ...base(name, rect, opts, roles([['from', from], ['to', to]])),
      type: 'gradient',
      kind: opts.kind ?? 'linear',
      from: resolve(from),
      to: resolve(to),
      angle: opts.angle ?? 90,
    }),
    shape: (kind, rect, fill, name, opts = {}) => ({
      ...base(name, rect, opts, roles([['fill', fill], ['stroke', opts.stroke]])),
      type: 'shape',
      shape: kind,
      fill: fill ? resolve(fill) : null,
      stroke: opts.stroke ? resolve(opts.stroke) : null,
      strokeWidth: opts.stroke ? (opts.strokeWidth ?? 3) : 0,
    }),
    line: (x1, y1, x2, y2, color, width, name, opts = {}) => ({
      ...base(name, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, opts, roles([['stroke', color]])),
      type: 'shape',
      shape: 'line',
      fill: null,
      stroke: resolve(color),
      strokeWidth: width,
    }),
    text: (text, rect, color, fontSize, name, opts = {}) => ({
      ...base(name, rect, opts, roles([['color', color]])),
      type: 'text',
      text,
      fontFamily: FONTS[opts.font ?? 'sans'],
      fontSize,
      fontWeight: opts.weight ?? 700,
      color: resolve(color),
      align: opts.align ?? 'center',
    }),
  };
}

// ---------- geometry shortcuts (all from the verified template regions) ----------

export function region(id: string): Rect {
  const r = getRegion(id);
  if (!r) throw new Error(`Unknown template region ${id}`);
  return { x: r.x, y: r.y, w: r.w, h: r.h };
}

export const part = (p: Part): Rect => partBounds(p);

/** Horizontal band across all four torso sides (R, F, L, B wrap around the body). */
export function torsoBand(y: number, h: number): Rect {
  const sides = CLASSIC_TEMPLATE.regions.filter((r) => r.part === 'torso' && r.face !== 'U' && r.face !== 'D');
  const x = Math.min(...sides.map((r) => r.x));
  const x2 = Math.max(...sides.map((r) => r.x + r.w));
  return { x, y, w: x2 - x, h };
}

/** Horizontal band around all four sides of a limb (arm or leg). */
export function limbBand(limb: 'right' | 'left', y: number, h: number): Rect {
  const sides = CLASSIC_TEMPLATE.regions.filter((r) => r.part === limb && r.face !== 'U' && r.face !== 'D');
  const x = Math.min(...sides.map((r) => r.x));
  const x2 = Math.max(...sides.map((r) => r.x + r.w));
  return { x, y, w: x2 - x, h };
}

/** The four side faces of a limb as one rectangle (top of shoulder/hip to wrist/ankle). */
export const limbSides = (limb: 'right' | 'left'): Rect => limbBand(limb, region(`${limb}-F`).y, region(`${limb}-F`).h);
/** All four torso sides as one rectangle. */
export const torsoSides = (): Rect => torsoBand(region('torso-F').y, region('torso-F').h);

/** The side of each limb that faces away from the body (outer seam): right limb's R face, left limb's L face. */
export const outerFace = (limb: 'right' | 'left') => region(limb === 'right' ? 'right-R' : 'left-L');

export const inset = (r: Rect, d: number): Rect => ({ x: r.x + d, y: r.y + d, w: r.w - d * 2, h: r.h - d * 2 });

/** Base colours for a classic Shirt/Pants: the whole torso and both limbs. */
export function classicBase(b: Builder, torso: Paint, limbs: Paint, limbName: string): Layer[] {
  return [
    b.fill(part('torso'), torso, 'Body colour'),
    b.fill(part('right'), limbs, `Right ${limbName} colour`),
    b.fill(part('left'), limbs, `Left ${limbName} colour`),
  ];
}
