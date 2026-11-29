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

/** Detail tints: a hue-shifted near-black for shadows and a warm white for highlights (never pure #000 / #fff). */
export const SHADE = '#1e1b2e';
export const SHINE = '#fffaf0';
/** The same tint, fully transparent (gradients fade to it so the colour never shifts on the way). */
export const clearOf = (hex: `#${string}`): `#${string}` => `#${hex.slice(1, 7)}00`;

/** Marks a detail layer as locked: it still recolours and can be shown/hidden, but taps go to the design below. */
export const locked = <L extends Layer>(l: L): L => ({ ...l, locked: true });

export const inset = (r: Rect, d: number): Rect => ({ x: r.x + d, y: r.y + d, w: r.w - d * 2, h: r.h - d * 2 });

/** Base colours for a classic Shirt/Pants: the whole torso and both limbs. */
export function classicBase(b: Builder, torso: Paint, limbs: Paint, limbName: string): Layer[] {
  return [
    b.fill(part('torso'), torso, 'Body colour'),
    b.fill(part('right'), limbs, `Right ${limbName} colour`),
    b.fill(part('left'), limbs, `Left ${limbName} colour`),
  ];
}

// ---------- composed graphics (built only from the layer types above) ----------

export type Limb = 'right' | 'left';
export const LIMBS: readonly Limb[] = ['right', 'left'];
export const limbName = (limb: Limb) => (limb === 'right' ? 'Right' : 'Left');

/** Runs `fn` for both arms/legs and flattens the result. */
export const bothLimbs = (fn: (limb: Limb, name: 'Right' | 'Left') => Layer[]): Layer[] => LIMBS.flatMap((l) => fn(l, limbName(l)));

/**
 * Tartan / flannel: horizontal and vertical stripes plus a thin grid. Patterns anchor at the layer's top-left, so the
 * same size on torso and limb side rectangles (which share their top edge on the body) keeps the checks lined up.
 */
export function plaid(b: Builder, rect: Rect, band: Paint, line: Paint, size: number, name: string, opts: LayerOpts = {}): Layer[] {
  return [
    b.pattern(rect, 'stripes', band, null, size, `${name} bands`, { ...opts, opacity: (opts.opacity ?? 1) * 0.45 }),
    b.pattern(rect, 'stripes', band, null, size, `${name} cross bands`, { ...opts, angle: 90, opacity: (opts.opacity ?? 1) * 0.45 }),
    b.pattern(rect, 'grid', line, null, size, `${name} lines`, { ...opts, opacity: (opts.opacity ?? 1) * 0.6 }),
  ];
}

/** Knitted rib (vertical fine stripes) for cuffs, hems and collars. */
export const ribbing = (b: Builder, rect: Rect, color: Paint, name: string, opacity = 0.3): Layer =>
  b.pattern(rect, 'stripes', color, null, 5, name, { angle: 90, opacity });

/** A column of round buttons / snaps, each with a soft rim shadow and a small top-left shine (see detailKit.ts). */
export function buttons(b: Builder, x: number, y: number, count: number, gap: number, color: Paint, name: string, size = 7, opts: LayerOpts = {}): Layer[] {
  return Array.from({ length: count }, (_, i) => shinyButton(b, x, y + i * gap + size / 2, size, color, `${name} ${i + 1}`, opts)).flat();
}

/** One button centred on (x, y): the button with a darker rim, plus a shine dot (locked, named "Highlight · …"). */
export function shinyButton(b: Builder, x: number, y: number, size: number, color: Paint, name: string, opts: LayerOpts = {}): Layer[] {
  const s = Math.max(2, size * 0.34);
  return [
    b.shape('ellipse', { x: x - size / 2, y: y - size / 2, w: size, h: size }, color, name, { ...opts, stroke: `${SHADE}73`, strokeWidth: Math.max(1, size / 7) }),
    locked(b.shape('ellipse', { x: x - size * 0.3, y: y - size * 0.32, w: s, h: s }, SHINE, `Highlight · ${name.toLowerCase()}`, { ...opts, opacity: 0.55 })),
  ];
}

/**
 * Zip: a soft shadow under the tape, metal-look teeth (fine stripes, so it stays one layer however long), the split
 * down the middle and a pull tab with a shine. Teeth are 6px wide so they still read at avatar scale.
 */
export const zip = (b: Builder, x: number, y1: number, y2: number, color: Paint, name = 'Zip'): Layer[] => [
  locked(b.line(x + 1, y1, x + 1, y2, SHADE, 7, `Shading · ${name.toLowerCase()} tape`, { opacity: 0.22 })),
  b.pattern({ x: x - 3, y: y1, w: 6, h: y2 - y1 }, 'stripes', color, null, 4, name),
  locked(b.line(x, y1, x, y2, SHADE, 1, `Shading · ${name.toLowerCase()} split`, { opacity: 0.45 })),
  b.shape('rect', { x: x - 3.5, y: y1 + 4, w: 7, h: 13 }, color, `${name} pull`, { stroke: `${SHADE}80`, strokeWidth: 1 }),
  locked(b.shape('rect', { x: x - 2, y: y1 + 5.5, w: 2, h: 8 }, SHINE, `Highlight · ${name.toLowerCase()} pull`, { opacity: 0.5 })),
];

/** Puffer quilting: soft light-to-shadow fade on each row, so the band reads as padded. */
export function quilt(b: Builder, rect: Rect, rows: number, light: Paint, dark: Paint, name: string, opacity = 0.4): Layer[] {
  const h = rect.h / rows;
  return Array.from({ length: rows }, (_, i) =>
    b.gradient({ x: rect.x, y: rect.y + i * h, w: rect.w, h }, light, dark, `${name} ${i + 1}`, { opacity }),
  );
}

/** Pixel art from rows of '#' (filled) and '.' (empty); each row's runs become one colour block. */
export function pixelArt(b: Builder, rows: string[], x: number, y: number, cell: number, color: Paint, name: string): Layer[] {
  const out: Layer[] = [];
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; ) {
      if (row[c] !== '#') {
        c++;
        continue;
      }
      let end = c;
      while (row[end] === '#') end++;
      out.push(b.fill({ x: x + c * cell, y: y + r * cell, w: (end - c) * cell, h: cell }, color, `${name} ${out.length + 1}`));
      c = end;
    }
  });
  return out;
}

/** Thick zig-zag stroke (lightning, circuit traces) from a list of points. */
export function polyline(b: Builder, points: [number, number][], color: Paint, width: number, name: string, opts: LayerOpts = {}): Layer[] {
  return points.slice(1).map(([x2, y2], i) => {
    const [x1, y1] = points[i]!;
    return b.line(x1, y1, x2, y2, color, width, `${name} ${i + 1}`, opts);
  });
}

/** Petals evenly spread around a centre (flowers, sparkles, bows). */
export function petals(b: Builder, cx: number, cy: number, count: number, dist: number, w: number, h: number, color: Paint, name: string, opts: LayerOpts & { stroke?: Paint; strokeWidth?: number } = {}): Layer[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i * 2 * Math.PI) / count - Math.PI / 2;
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist;
    return b.shape('ellipse', { x: px - w / 2, y: py - h / 2, w, h }, color, `${name} ${i + 1}`, { ...opts, rotation: (a * 180) / Math.PI + 90 });
  });
}
