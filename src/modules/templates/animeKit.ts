import type { Layer } from '../core/schema';
import { bothLimbs, limbBand, petals, region, torsoBand, type Builder, type Paint } from './builders';
import { B, cuffY, cx, F, LF, RF, U } from './kit';

/**
 * Shared pieces for the anime-inspired collection. Everything is a generic genre trope (wrap collars, haori bands,
 * sparkles, frills) built from plain shapes, with original details only: no franchise outfits, crests or symbols.
 */

export const mx = cx(F);
export const bx = cx(B);
export const TR = region('torso-R');
export const TL = region('torso-L');

/** A band at the same height on the torso and both sleeves (dy from the shoulder line), so it lines up on the avatar. */
export const bodyBand = (b: Builder, dy: number, h: number, color: Paint, name: string, opacity = 1): Layer[] => [
  b.fill(torsoBand(F.y + dy, h), color, `${name} (body)`, { opacity }),
  b.fill(limbBand('right', RF.y + dy, h), color, `${name} (right sleeve)`, { opacity }),
  b.fill(limbBand('left', LF.y + dy, h), color, `${name} (left sleeve)`, { opacity }),
];

/** Cuff band on the sleeve sides plus the matching wrist face (arm D region), so the cuff closes at the hand. */
export const wristCuffs = (b: Builder, color: Paint, h: number, name = 'Cuff'): Layer[] =>
  bothLimbs((limb, n) => [
    b.fill(limbBand(limb, cuffY - h, h), color, `${n} ${name.toLowerCase()}`),
    b.fill(region(`${limb}-D`), color, `${n} ${name.toLowerCase()} end`),
  ]);

/** Ring collar around the neck hole on the torso top (UP) face, plus a band on the top of the back. */
export const ringCollar = (b: Builder, color: Paint, name = 'Collar', back = 6): Layer[] => [
  b.shape('ellipse', { x: U.x + 30, y: U.y + 12, w: U.w - 60, h: U.h - 20 }, null, `${name} ring`, { stroke: color, strokeWidth: 6, clip: 'torso-U' }),
  b.fill({ x: B.x, y: B.y, w: B.w, h: back }, color, `${name} back`),
];

/**
 * Crossed wrap collar (kimono / gi style): an inner V, two diagonal collar bands that overlap at the chest,
 * the collar running round the neck on the UP face and down the back of the neck.
 */
export const wrapCollar = (b: Builder, band: Paint, inner: Paint | null, width = 10, depth = 72): Layer[] => [
  ...(inner ? [b.shape('triangle', { x: mx - 26, y: F.y, w: 52, h: depth - 22 }, inner, 'Inner collar', { rotation: 180 })] : []),
  b.line(mx - 34, F.y, mx + 4, F.y + depth - 30, band, width, 'Collar under'),
  b.line(mx + 34, F.y, mx - 20, F.y + depth, band, width, 'Collar over'),
  b.fill({ x: U.x + 30, y: U.y + U.h - 12, w: U.w - 60, h: 12 }, band, 'Collar front neck'),
  b.fill({ x: U.x + 30, y: U.y, w: U.w - 60, h: 10 }, band, 'Collar back neck'),
  b.fill({ x: bx - 30, y: B.y, w: 60, h: 10 }, band, 'Collar back'),
];

/** Wide obi-style sash round the waist with an edge line top and bottom. */
export const sash = (b: Builder, y: number, h: number, color: Paint, edge: Paint, name = 'Sash'): Layer[] => [
  b.fill(torsoBand(y, h), color, name),
  b.fill(torsoBand(y, 2), edge, `${name} top edge`),
  b.fill(torsoBand(y + h - 2, 2), edge, `${name} bottom edge`),
];

/** Original four-point sparkle: a tall and a wide thin diamond crossed. */
export const sparkle = (b: Builder, x: number, y: number, s: number, color: Paint, name: string, opts: { clip?: string; opacity?: number } = {}): Layer[] => [
  b.shape('diamond', { x: x - s * 0.17, y: y - s / 2, w: s * 0.34, h: s }, color, `${name} tall`, opts),
  b.shape('diamond', { x: x - s / 2, y: y - s * 0.17, w: s, h: s * 0.34 }, color, `${name} wide`, opts),
];

/** Original simple crest: a ring holding a triangle and a dot. Not based on any real family crest. */
export const ringCrest = (b: Builder, x: number, y: number, s: number, ring: Paint, mark: Paint, name: string, clip?: string): Layer[] => [
  b.shape('ellipse', { x: x - s / 2, y: y - s / 2, w: s, h: s }, null, `${name} ring`, { stroke: ring, strokeWidth: Math.max(2, s / 10), clip }),
  b.shape('triangle', { x: x - s * 0.28, y: y - s * 0.26, w: s * 0.56, h: s * 0.48 }, mark, `${name} triangle`, { clip }),
  b.shape('ellipse', { x: x - s * 0.08, y: y + s * 0.02, w: s * 0.16, h: s * 0.16 }, ring, `${name} dot`, { clip }),
];

/** Original five-petal blossom (rounded petals and a centre). */
export const blossom = (b: Builder, x: number, y: number, s: number, petal: Paint, centre: Paint, name: string, clip?: string): Layer[] => [
  ...petals(b, x, y, 5, s * 0.28, s * 0.42, s * 0.5, petal, `${name} petal`, clip ? { clip } : {}),
  b.shape('ellipse', { x: x - s * 0.12, y: y - s * 0.12, w: s * 0.24, h: s * 0.24 }, centre, `${name} centre`, clip ? { clip } : {}),
];

/** Frilly hem: a solid band with a scalloped (zig-zag) edge below it. */
export const frill = (b: Builder, rect: { x: number; y: number; w: number; h: number }, color: Paint, name: string): Layer[] => [
  b.fill({ ...rect, h: rect.h - 6 }, color, name),
  b.pattern({ x: rect.x, y: rect.y + rect.h - 8, w: rect.w, h: 8 }, 'zigzag', color, null, 8, `${name} edge`),
];

/** Soft shading at the top of both sleeves, so they read as puffed. */
export const puffSleeves = (b: Builder, light: Paint, dark: Paint, h = 34): Layer[] =>
  bothLimbs((limb, n) => [
    b.gradient(limbBand(limb, RF.y, h), light, dark, `${n} puff shade`, { opacity: 0.35 }),
    b.fill(limbBand(limb, RF.y + h, 3), dark, `${n} puff band`, { opacity: 0.6 }),
  ]);
