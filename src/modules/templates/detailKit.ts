import type { ClothingType } from '../core/clothing';
import { newId, type Layer } from '../core/schema';
import { clearOf, locked, region, SHADE, SHINE, type Builder, type Limb } from './builders';
import { reachesAboveWaist } from './bottoms';
import { CLASSIC_TEMPLATE, getRegion, PANTS_WAIST_Y, regionAt, type Face, type Rect } from './geometry';

/**
 * Detail kit: depth, folds, stitching and fabric feel for the starter templates. `detailLayers` adds a shading pass on
 * top of every Shirt/Pants template, grouped as "Shading & details" so it collapses to one row in the layers panel.
 *
 * Renderer features used (schema v9): shading is real Multiply and highlights Screen, both clipped to the clothing
 * below (clip 'design', so nothing spills onto the background or unused template areas) and adaptive (strength follows
 * the actual colour underneath at render time, so recolouring light ↔ dark keeps the depth); folds are blurred soft
 * strokes; stitching is a real dashed line; fabrics are seeded procedural textures (twill, rib, noise, weave, grain).
 *
 * How it is shaded (after the Roblox 2D-clothing shading guides: devforum.roblox.com/t/1469377 "In-depth shading
 * tutorial", /781861 "Clothing design tips", /805431 "Paint.NET basic clothing", ScenicRose's /1386999 and /1575660,
 * /2391959, /783710, /729342, and bloxlux.com/templates/roblox-shading-template):
 * - Shading goes ON TOP of the base colours and graphics (so folds run over prints), highlights above it, stitching last.
 * - Shading multiplies a hue-shifted near-black (SHADE): ~0.25 on a mid-tone, which adaptive strength turns into
 *   ~0.18 on white/pastel and ~0.36 on black (as the guides recommend). Highlights screen a warm white (SHINE) at
 *   ~0.14 on a mid-tone. Gradients fade to the same tint at alpha 0.
 * - Light comes from above-front: Up faces and shoulders lighter, Down faces, hems, underarms and the back darker. Each
 *   limb's inner face (right limb L, left limb R) is darkest, then back, outer side, front.
 * - Folds are soft tapered strokes (thin blurred ellipses) with a highlight just above each one; stitching is 2px
 *   dashes at ~35%, touching the seam; folds and bands sit at the same height on every side face.
 * Every layer here is locked and named "Shading · …", "Highlight · …", "Fold · …", "Stitching · …" or "Fabric · …".
 */

export const FABRICS = ['cotton', 'fleece', 'denim', 'knit', 'quilt', 'leather', 'satin', 'flannel', 'armor'] as const;
export type Fabric = (typeof FABRICS)[number];
/** Garment cut, so pants-only details (fly, crotch, knees) skip skirts and shorts. */
export type Cut = 'top' | 'trousers' | 'shorts' | 'skirt';

export interface DetailSpec {
  fabric: Fabric;
  cut: Cut;
  /** Multiplies every shading/highlight alpha (1 = default; illusion templates, which are shading designs, use less). */
  strength: number;
}

/** Most layers a starter template may have, detail included, so it stays light on low-end phones. */
export const MAX_TEMPLATE_LAYERS = 44;

const W = CLASSIC_TEMPLATE.width;
const H = CLASSIC_TEMPLATE.height;
const WHOLE: Rect = { x: 0, y: 0, w: W, h: H };

const TF = region('torso-F');
const TB = region('torso-B');
const TR = region('torso-R');
const TL = region('torso-L');
const TU = region('torso-U');
const TD = region('torso-D');
const RF = region('right-F');
const limbTop = RF.y;
const limbBottom = RF.y + RF.h;
const hemY = TF.y + TF.h;
const LIMBS: readonly Limb[] = ['right', 'left'];
const limbFace = (limb: Limb, face: Face) => region(`${limb}-${face}`);
/** The face of a limb that touches the body / the other leg. */
export const innerFaceId = (limb: Limb) => `${limb}-${limb === 'right' ? 'L' : 'R'}`;
export const innerFace = (limb: Limb) => region(innerFaceId(limb));
const limbSidesRect = (limb: Limb): Rect => {
  const a = limbFace(limb, limb === 'right' ? 'L' : 'F');
  const z = limbFace(limb, limb === 'right' ? 'F' : 'R');
  return { x: a.x, y: limbTop, w: z.x + z.w - a.x, h: RF.h };
};
/** One rectangle across the side faces of both limbs (the gap between them is unused canvas). */
export const bothLimbsBand = (y: number, h: number): Rect => {
  const r = limbSidesRect('right');
  const l = limbSidesRect('left');
  return { x: r.x, y, w: l.x + l.w - r.x, h };
};
/** Both limbs' Up (or Down) faces as one rectangle. */
const limbCaps = (face: 'U' | 'D'): Rect => {
  const r = limbFace('right', face);
  const l = limbFace('left', face);
  return { x: r.x, y: r.y, w: l.x + l.w - r.x, h: r.h };
};
const torsoSidesBand = (y: number, h: number): Rect => ({ x: TR.x, y, w: TB.x + TB.w - TR.x, h });
const cxOf = (r: Rect) => r.x + r.w / 2;

// ---------- tone ----------

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})/i.exec(hex);
  if (!m) return 0.5;
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/** Shading and highlight alpha for a base colour at the guides' strengths (what adaptive strength reproduces at render time). */
export function toneFor(base: string): { shade: number; shine: number } {
  const l = luminance(base);
  if (l > 0.6) return { shade: 0.18, shine: 0.1 };
  if (l > 0.25) return { shade: 0.25, shine: 0.14 };
  if (l > 0.06) return { shade: 0.3, shine: 0.16 };
  return { shade: 0.36, shine: 0.2 };
}

/** Shading/highlight strength on a mid-tone; adaptive layers scale it to the real colour underneath. */
export const MID_TONE = { shade: 0.25, shine: 0.14 } as const;

// ---------- primitives (all locked) ----------

/** Shading look: Multiply, clipped to the clothing below, adaptive strength. */
export const asShade = <L extends Layer>(l: L): L => ({ ...l, blend: 'multiply', clip: 'design', adaptive: true });
/** Highlight look: Screen, clipped to the clothing below, adaptive strength. */
export const asShine = <L extends Layer>(l: L): L => ({ ...l, blend: 'screen', clip: 'design', adaptive: true });
const fx = (color: string) => (color.toLowerCase().startsWith(SHINE) ? asShine : asShade);

interface DetailOpts {
  clip?: string;
  kind?: 'linear' | 'radial';
}

/** Soft shadow: SHADE at `alpha` on the side the gradient angle starts from, fading to clear (0° = from the left, 90° = from the top). */
export const shadeGrad = (b: Builder, rect: Rect, name: string, angle: number, alpha: number, o: DetailOpts = {}) =>
  asShade(locked(b.gradient(rect, SHADE, clearOf(SHADE), `Shading · ${name}`, { angle, opacity: alpha, clip: o.clip, kind: o.kind })));

/** Soft highlight, same convention as shadeGrad. */
export const shineGrad = (b: Builder, rect: Rect, name: string, angle: number, alpha: number, o: DetailOpts = {}) =>
  asShine(locked(b.gradient(rect, SHINE, clearOf(SHINE), `Highlight · ${name}`, { angle, opacity: alpha, clip: o.clip, kind: o.kind })));

const tint = (b: Builder, rect: Rect, color: `#${string}`, name: string, alpha: number) => fx(color)(locked(b.fill(rect, color, name, { opacity: alpha })));

/**
 * A fold: a tapered dark stroke centred on (x, y) along `angle` degrees, with a thinner highlight just above it.
 * `shine` 0 leaves the highlight out (one layer).
 */
export function crease(b: Builder, x: number, y: number, len: number, angle: number, name: string, shade: number, shine: number, clip?: string): Layer[] {
  const t = 5;
  const a = (angle * Math.PI) / 180;
  // "Above" = perpendicular to the stroke, towards the top of the canvas.
  const nx = Math.sin(a) * (Math.cos(a) >= 0 ? 1 : -1);
  const ny = -Math.abs(Math.cos(a));
  const out: Layer[] = [
    { ...asShade(locked(b.shape('ellipse', { x: x - len / 2, y: y - t / 2, w: len, h: t }, SHADE, `Fold · ${name}`, { rotation: angle, opacity: Math.min(0.6, shade * 1.7), clip }))), blur: 1.5 },
  ];
  if (shine > 0) {
    const hx = x + nx * 4;
    const hy = y + ny * 4;
    out.push({ ...asShine(locked(b.shape('ellipse', { x: hx - len * 0.4, y: hy - 1.5, w: len * 0.8, h: 3 }, SHINE, `Highlight · ${name}`, { rotation: angle, opacity: Math.min(0.5, shine * 1.8), clip }))), blur: 1 });
  }
  return out;
}

/**
 * Stitched seam: a real dashed line (2px dashes, 2px gaps, ~35%), clipped to the clothing so it never crosses unused
 * template areas. `axis` 'h' runs left→right from (x, y), 'v' runs top→bottom; `width` is the stitch thickness × 2.
 */
export function seam(b: Builder, x: number, y: number, len: number, axis: 'h' | 'v', name: string, width = 3): Layer {
  const [x2, y2] = axis === 'h' ? [x + len, y] : [x, y + len];
  const l = locked(b.line(x, y, x2, y2, SHADE, Math.max(1, width / 2), `Stitching · ${name}`, { opacity: 0.35 }));
  return { ...l, dash: { on: 2, off: 2 }, clip: 'design', adaptive: true };
}

// ---------- construction details (template-facing, recolourable parts stay unlocked) ----------

/** Drop shadow + inner top shade + stitched top hem for a patch pocket (draw the pocket itself first). */
export function pocketDepth(b: Builder, p: Rect, name: string, clip?: string): Layer[] {
  return [
    { ...asShade(locked(b.fill({ x: p.x + 2, y: p.y + p.h, w: p.w, h: 2 }, SHADE, `Shading · ${name} drop`, { opacity: 0.28, clip }))), blur: 1 },
    shadeGrad(b, { x: p.x, y: p.y, w: p.w, h: Math.min(12, p.h / 2) }, `${name} opening`, 90, 0.3, { clip }),
    seam(b, p.x + 2, p.y + 4, p.w - 4, 'h', `${name} hem`, 2),
  ];
}

/** Pocket flap with a shadow under it (flap in `color`). */
export function pocketFlap(b: Builder, p: Rect, color: Parameters<Builder['fill']>[1], name: string, clip?: string): Layer[] {
  return [
    { ...asShade(locked(b.fill({ x: p.x, y: p.y + p.h, w: p.w, h: 4 }, SHADE, `Shading · ${name} shadow`, { opacity: 0.3, clip }))), blur: 1.5 },
    b.fill(p, color, name, { clip }),
    seam(b, p.x + 2, p.y + p.h - 3, p.w - 4, 'h', `${name} edge`, 2),
  ];
}

/** Drawstring cords with metal-look aglets and a soft shadow, hanging from (x, y). */
export function drawstringPair(b: Builder, x: number, y: number, spread: number, len: number, cord: Parameters<Builder['fill']>[1], tip: Parameters<Builder['fill']>[1], name = 'Drawstring'): Layer[] {
  return [-1, 1].flatMap((s) => {
    const side = s < 0 ? 'left' : 'right';
    const x1 = x + s * spread;
    const x2 = x1 + s * 2;
    return [
      { ...asShade(locked(b.line(x1 + 1.5, y + 1.5, x2 + 1.5, y + len + 1.5, SHADE, 3, `Shading · ${name.toLowerCase()} ${side}`, { opacity: 0.3 }))), blur: 1 },
      b.line(x1, y, x2, y + len, cord, 3, `${name} ${side}`),
      b.shape('rect', { x: x2 - 2.5, y: y + len - 1, w: 5, h: 9 }, tip, `${name} aglet ${side}`, { stroke: `${SHADE}66`, strokeWidth: 1 }),
    ];
  });
}

/** Hood seen from behind: inner shade at the top of the back and a fold where it rests on the shoulders. */
export function hoodDepth(b: Builder, alpha = 0.3): Layer[] {
  return [
    shadeGrad(b, { x: TB.x, y: TB.y, w: TB.w, h: 40 }, 'hood inside', 90, alpha, { clip: 'torso-B' }),
    shadeGrad(b, TU, 'hood on shoulders', 90, alpha * 0.8),
  ];
}

/** Ambient occlusion under a collar or belt that ends at `y` (shadow just below the edge). */
export const edgeShadow = (b: Builder, y: number, name: string, alpha = 0.3, h = 8): Layer => shadeGrad(b, torsoSidesBand(y, h), name, 90, alpha);

// ---------- fabrics ----------

export function fabricLayers(b: Builder, fabric: Fabric, clothing: ClothingType, tone: { shade: number; shine: number }): Layer[] {
  const pattern = (kind: Parameters<Builder['pattern']>[1], color: `#${string}`, size: number, name: string, angle: number, opacity: number, rect = WHOLE) =>
    fx(color)(locked(b.pattern(rect, kind, color, null, size, `Fabric · ${name}`, { angle, opacity })));
  /** Seeded procedural texture (one fixed seed per fabric, so a template always looks the same). */
  const texture = (kind: 'noise' | 'twill' | 'rib' | 'weave' | 'grain', color: `#${string}`, size: number, name: string, opacity: number, seed: number) => ({
    ...pattern(kind, color, size, name, 0, opacity),
    seed,
  });
  const sheen = (rect: Rect, name: string, rotation: number, alpha: number, clip: string) =>
    ({ ...asShine(locked(b.shape('ellipse', rect, SHINE, `Fabric · ${name}`, { rotation, opacity: alpha, clip }))), blur: 3 });
  const legFronts = (name: string, alpha: number) =>
    LIMBS.map((l) => {
      const f = limbFace(l, 'F');
      return shineGrad(b, { x: f.x, y: f.y + 6, w: f.w, h: 76 }, `${l} ${name}`, 0, alpha, { kind: 'radial', clip: `${l}-F` });
    });
  switch (fabric) {
    case 'denim':
      return [
        texture('twill', SHADE, 6, 'denim twill', 0.3, 11),
        ...(clothing === 'pants' ? legFronts('denim fade', tone.shine * 1.3) : [shineGrad(b, TF, 'denim fade', 0, tone.shine, { kind: 'radial', clip: 'torso-F' })]),
      ];
    case 'knit':
      return [texture('rib', SHADE, 8, 'knit ribs', 0.22, 23)];
    case 'fleece':
      return [texture('noise', SHADE, 12, 'fleece heather', 0.12, 37)];
    case 'flannel':
      return [texture('twill', SHADE, 4, 'flannel twill', 0.16, 41)];
    case 'quilt':
      return [
        pattern('grid', SHADE, 30, 'quilt seams', 45, 0.28, { x: 0, y: 0, w: W - 2, h: H - 2 }),
        pattern('grid', SHINE, 30, 'quilt puff', 45, 0.14, { x: 2, y: 2, w: W - 2, h: H - 2 }),
      ];
    case 'leather':
      return [
        texture('grain', SHADE, 10, 'leather grain', 0.2, 53),
        sheen({ x: TF.x + 12, y: TF.y + 6, w: 30, h: 112 }, 'leather sheen front', 14, tone.shine * 1.3, 'torso-F'),
        sheen({ x: TB.x + 84, y: TB.y + 6, w: 26, h: 110 }, 'leather sheen back', -12, tone.shine, 'torso-B'),
        ...LIMBS.map((l) => {
          const f = limbFace(l, 'F');
          return sheen({ x: f.x + 12, y: f.y + 4, w: 14, h: f.h - 8 }, `leather sheen ${l}`, 0, tone.shine * 1.2, `${l}-F`);
        }),
      ];
    case 'satin':
      return [
        sheen({ x: TF.x + 4, y: TF.y + 34, w: 120, h: 26 }, 'satin band front', -28, 0.3, 'torso-F'),
        sheen({ x: TB.x + 4, y: TB.y + 40, w: 120, h: 22 }, 'satin band back', 24, 0.18, 'torso-B'),
        ...LIMBS.map((l) => {
          const f = limbFace(l, 'F');
          return sheen({ x: f.x + 20, y: f.y + 4, w: 12, h: f.h - 8 }, `satin band ${l}`, 0, 0.26, `${l}-F`);
        }),
      ];
    case 'armor':
      return [
        sheen({ x: TF.x + 30, y: TF.y + 4, w: 22, h: 120 }, 'metal glint front', 0, 0.32, 'torso-F'),
        ...LIMBS.map((l) => {
          const f = limbFace(l, 'F');
          return sheen({ x: f.x + 14, y: f.y + 4, w: 12, h: f.h - 8 }, `metal glint ${l}`, 0, 0.3, `${l}-F`);
        }),
      ];
    case 'cotton':
      return [texture('weave', SHADE, 8, 'cotton weave', 0.1, 7)];
  }
}

// ---------- the shading pass ----------

export interface Group {
  /** Lower = more important (kept first when the layer budget is tight). */
  pri: number;
  /** Stacking: fabric 10, shading 20, folds 25, highlights 30, stitching 40. */
  order: number;
  layers: Layer[];
}

/** Per-limb gradient across its four side faces, darkest on the inner face, clear on the front. */
export const limbShade = (b: Builder, limb: Limb, alpha: number, noun: string) =>
  shadeGrad(b, limbSidesRect(limb), `${limb} ${noun}`, limb === 'right' ? 0 : 180, alpha);

function torsoGroups(b: Builder, s: number, h: number, noun: 'body' | 'hips'): Group[] {
  return [
    // Side faces: darkest at the edge next to the back, clearer towards the front.
    { pri: 2, order: 20, layers: [shadeGrad(b, TR, `${noun} right side`, 0, s * 1.2), shadeGrad(b, TL, `${noun} left side`, 180, s * 1.2)] },
    { pri: 4, order: 20, layers: [shadeGrad(b, { ...TF, w: 26 }, `${noun} front left edge`, 0, s * 0.8), shadeGrad(b, { ...TF, x: TF.x + TF.w - 26, w: 26 }, `${noun} front right edge`, 180, s * 0.8)] },
    { pri: 5, order: 20, layers: [tint(b, TB, SHADE, `Shading · ${noun} back`, s * 0.35)] },
    { pri: 11, order: 30, layers: [tint(b, TU, SHINE, `Highlight · ${noun} top`, h * 0.9)] },
    { pri: 13, order: 20, layers: [tint(b, TD, SHADE, `Shading · ${noun} bottom`, s * 1.1)] },
    { pri: 17, order: 20, layers: [shadeGrad(b, { ...TB, w: 24 }, `${noun} back left edge`, 0, s * 0.7), shadeGrad(b, { ...TB, x: TB.x + TB.w - 24, w: 24 }, `${noun} back right edge`, 180, s * 0.7)] },
  ];
}

function shirtGroups(b: Builder, s: number, h: number): Group[] {
  const fold = (x: number, y: number, len: number, angle: number, name: string, clip: string, shine = h) => crease(b, x, y, len, angle, name, s, shine, clip);
  return [
    { pri: 1, order: 20, layers: LIMBS.map((l) => limbShade(b, l, s * 1.1, 'sleeve turn')) },
    ...torsoGroups(b, s, h, 'body'),
    { pri: 6, order: 20, layers: [shadeGrad(b, torsoSidesBand(hemY - 24, 24), 'hem', 270, s)] },
    { pri: 7, order: 20, layers: [shadeGrad(b, torsoSidesBand(TF.y, 10), 'under collar', 90, s * 1.1)] },
    { pri: 8, order: 30, layers: [shineGrad(b, torsoSidesBand(TF.y + 8, 44), 'chest and shoulders', 90, h)] },
    { pri: 9, order: 30, layers: [shineGrad(b, bothLimbsBand(limbTop, 26), 'sleeve tops', 90, h)] },
    { pri: 10, order: 20, layers: [shadeGrad(b, bothLimbsBand(limbBottom - 22, 22), 'sleeve ends', 270, s)] },
    { pri: 11, order: 30, layers: [tint(b, limbCaps('U'), SHINE, 'Highlight · shoulder tops', h * 0.9)] },
    { pri: 12, order: 40, layers: [seam(b, cxOf(TR), TR.y, TR.h, 'v', 'right side seam'), seam(b, cxOf(TL), TL.y, TL.h, 'v', 'left side seam')] },
    { pri: 13, order: 20, layers: [tint(b, limbCaps('D'), SHADE, 'Shading · sleeve openings', s * 1.1)] },
    { pri: 14, order: 25, layers: [...fold(TF.x + 18, TF.y + 44, 40, 34, 'chest left', 'torso-F'), ...fold(TF.x + TF.w - 18, TF.y + 44, 40, -34, 'chest right', 'torso-F')] },
    { pri: 15, order: 40, layers: [seam(b, TR.x, hemY - 6, TB.x + TB.w - TR.x, 'h', 'hem', 2), seam(b, bothLimbsBand(0, 0).x, limbBottom - 6, bothLimbsBand(0, 0).w, 'h', 'cuffs', 2)] },
    {
      pri: 16,
      order: 25,
      layers: LIMBS.flatMap((l) => {
        const f = limbFace(l, 'F');
        return fold(cxOf(f), limbTop + 58, 44, l === 'right' ? -8 : 8, `${l} elbow`, `${l}-F`);
      }),
    },
    { pri: 18, order: 40, layers: LIMBS.map((l) => seam(b, cxOf(innerFace(l)), limbTop, RF.h, 'v', `${l} underarm seam`)) },
    { pri: 19, order: 25, layers: [...fold(TF.x + 26, hemY - 22, 24, -62, 'waist left', 'torso-F', 0), ...fold(TF.x + TF.w - 26, hemY - 22, 24, 62, 'waist right', 'torso-F', 0)] },
    { pri: 20, order: 40, layers: [seam(b, TU.x, TU.y + TU.h / 2, TU.w, 'h', 'shoulder seam'), seam(b, bothLimbsBand(0, 0).x, limbTop + 2, bothLimbsBand(0, 0).w, 'h', 'armholes', 2)] },
    {
      pri: 21,
      order: 25,
      layers: LIMBS.flatMap((l) => {
        const f = innerFace(l);
        return fold(cxOf(f), limbTop + 56, 46, l === 'right' ? 10 : -10, `${l} inner elbow`, innerFaceId(l));
      }),
    },
  ];
}

/**
 * Pants torso shading: only the waist & belt band (PANTS_WAIST_Y to the hem) and the Down face; nothing above the
 * waistline, which pants leave transparent for the shirt.
 */
function waistGroups(b: Builder, s: number): Group[] {
  const band = (r: Rect): Rect => ({ x: r.x, y: PANTS_WAIST_Y, w: r.w, h: hemY - PANTS_WAIST_Y });
  return [
    { pri: 2, order: 20, layers: [shadeGrad(b, band(TR), 'hips right side', 0, s * 1.2), shadeGrad(b, band(TL), 'hips left side', 180, s * 1.2)] },
    { pri: 4, order: 20, layers: [shadeGrad(b, band({ ...TF, w: 26 }), 'hips front left edge', 0, s * 0.8), shadeGrad(b, band({ ...TF, x: TF.x + TF.w - 26, w: 26 }), 'hips front right edge', 180, s * 0.8)] },
    { pri: 5, order: 20, layers: [tint(b, band(TB), SHADE, 'Shading · hips back', s * 0.35)] },
    { pri: 13, order: 20, layers: [tint(b, TD, SHADE, 'Shading · hips bottom', s * 1.1)] },
    { pri: 17, order: 20, layers: [shadeGrad(b, band({ ...TB, w: 24 }), 'hips back left edge', 0, s * 0.7), shadeGrad(b, band({ ...TB, x: TB.x + TB.w - 24, w: 24 }), 'hips back right edge', 180, s * 0.7)] },
  ];
}

function pantsGroups(b: Builder, s: number, h: number, cut: Cut): Group[] {
  const legs = cut === 'trousers';
  const fold = (x: number, y: number, len: number, angle: number, name: string, clip: string, shine = h) => crease(b, x, y, len, angle, name, s, shine, clip);
  const mx = cxOf(TF);
  const bx = cxOf(TB);
  const groups: Group[] = [
    { pri: 1, order: 20, layers: LIMBS.map((l) => limbShade(b, l, s * 1.1, 'leg turn')) },
    ...waistGroups(b, s),
    { pri: 6, order: 20, layers: [shadeGrad(b, torsoSidesBand(PANTS_WAIST_Y, 10), 'waist top', 90, s)] },
    { pri: 7, order: 20, layers: [shadeGrad(b, bothLimbsBand(limbTop, 18), 'leg tops', 90, s * 0.9)] },
    { pri: 8, order: 30, layers: [shineGrad(b, torsoSidesBand(PANTS_WAIST_Y + 10, 18), 'hips', 90, h * 0.9)] },
    { pri: 10, order: 20, layers: [shadeGrad(b, bothLimbsBand(limbBottom - 20, 20), 'hems', 270, s)] },
    { pri: 12, order: 40, layers: LIMBS.map((l) => seam(b, cxOf(limbFace(l, l === 'right' ? 'R' : 'L')), limbTop, RF.h, 'v', `${l} outer seam`)) },
    { pri: 15, order: 40, layers: [seam(b, TR.x, PANTS_WAIST_Y + 10, TB.x + TB.w - TR.x, 'h', 'waistband', 2), seam(b, bothLimbsBand(0, 0).x, limbBottom - 6, bothLimbsBand(0, 0).w, 'h', 'leg hems', 2)] },
    { pri: 18, order: 40, layers: LIMBS.map((l) => seam(b, cxOf(innerFace(l)), limbTop, RF.h, 'v', `${l} inseam`)) },
    {
      pri: 19,
      order: 25,
      layers: LIMBS.flatMap((l) => {
        const f = limbFace(l, 'F');
        return [...fold(cxOf(f) - 4, limbBottom - 30, 30, l === 'right' ? 12 : -12, `${l} ankle`, `${l}-F`, 0)];
      }),
    },
  ];
  if (cut !== 'skirt') {
    groups.push({
      pri: 9,
      order: 20,
      layers: [
        { ...asShade(locked(b.shape('ellipse', { x: mx - 18, y: hemY - 22, w: 36, h: 44 }, SHADE, 'Shading · crotch front', { opacity: s * 0.8, clip: 'torso-F' }))), blur: 6 },
        { ...asShade(locked(b.shape('ellipse', { x: bx - 18, y: hemY - 22, w: 36, h: 44 }, SHADE, 'Shading · seat', { opacity: s * 0.8, clip: 'torso-B' }))), blur: 6 },
      ],
    });
    groups.push({ pri: 16, order: 25, layers: [...fold(mx - 22, hemY - 14, 30, -35, 'crotch left', 'torso-F'), ...fold(mx + 22, hemY - 14, 30, 35, 'crotch right', 'torso-F')] });
  }
  if (legs) {
    groups.push({
      pri: 14,
      order: 25,
      layers: LIMBS.flatMap((l) => {
        const f = limbFace(l, 'F');
        return [
          shineGrad(b, { x: f.x, y: limbTop + 38, w: f.w, h: 18 }, `${l} knee`, 270, h * 1.2, { clip: `${l}-F` }),
          ...fold(cxOf(f), limbTop + 58, 46, l === 'right' ? -6 : 6, `${l} knee`, `${l}-F`, 0),
        ];
      }),
    });
    groups.push({ pri: 20, order: 40, layers: [seam(b, mx + 9, PANTS_WAIST_Y + 12, hemY - PANTS_WAIST_Y - 16, 'v', 'fly', 2)] });
  }
  return groups;
}

/** Pieces that sit on top of the garment and cast a shadow below them. */
const ON_TOP = /pocket|flap|belt|waistband|collar|patch|yoke|hood|strap|sash|obi|bib|apron|lapel|tabard|panel|armor|plate|cape/i;
/** Separate bands the garment above overhangs (shadow just inside their top edge). */
const UNDER = /cuff|hem band|rib|boot|sock|legging/i;
const MAX_OVERLAP_SHADOWS = 8;

/**
 * Ambient occlusion where one piece overlaps another, derived from the design's own layers: a soft strip below
 * pockets, flaps, belts, collars and the like, a dark offset under pocket lines, and a shade inside the top of cuffs
 * and hem bands. Rotated shapes are skipped (their bottom edge isn't horizontal).
 */
export function overlapShadows(b: Builder, design: Layer[], s: number): Group[] {
  const out: Group[] = [];
  const seen = new Set<string>();
  for (const l of design) {
    if (out.length >= MAX_OVERLAP_SHADOWS) break;
    if (!l.visible || l.locked || l.rotation || l.opacity < 0.3 || (l.type !== 'fill' && l.type !== 'shape' && l.type !== 'pattern')) continue;
    const name = l.name.toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    const clip = l.clipRegionId ?? undefined;
    if (l.type === 'shape' && l.shape === 'line') {
      if (!/pocket/.test(name) || !l.stroke) continue;
      out.push({ pri: 10 + out.length / 100, order: 20, layers: [asShade(locked(b.line(l.x, l.y + 1.5, l.x + l.width, l.y + l.height + 1.5, SHADE, l.strokeWidth, `Shading · under ${name}`, { opacity: Math.min(0.5, s * 1.3), clip })))] });
      continue;
    }
    if (l.type === 'shape' && l.shape !== 'rect' && l.shape !== 'ellipse') continue;
    if (l.width < 8 || l.height < 3) continue;
    const under = UNDER.test(name);
    if (!under && !ON_TOP.test(name)) continue;
    const y = under ? l.y : l.y + l.height;
    const h = Math.min(6, 559 - y);
    const probe = regionAt(l.x + l.width / 2, y + 1) ?? regionAt(l.x + 2, y + 1);
    if (h <= 0 || !probe || (clip && clip !== 'canvas' && !getRegion(clip))) continue;
    const rect = { x: l.x, y, w: l.width, h };
    if (l.type === 'shape' && l.shape === 'ellipse' && !under) {
      const e = { x: l.x + l.width * 0.15, y: y - 1, w: l.width * 0.7, h: 6 };
      out.push({ pri: 10 + out.length / 100, order: 20, layers: [{ ...asShade(locked(b.shape('ellipse', e, SHADE, `Shading · under ${name}`, { opacity: s * 0.9, clip }))), blur: 1.5 }] });
      continue;
    }
    out.push({ pri: 10 + out.length / 100, order: 20, layers: [shadeGrad(b, rect, `${under ? 'inside' : 'under'} ${name}`, 90, s * (under ? 0.9 : 1.1), { clip })] });
  }
  return out;
}

function select(groups: Group[], budget: number): Layer[] {
  const picked: { g: Group; i: number }[] = [];
  let left = budget;
  groups
    .map((g, i) => ({ g, i }))
    .sort((a, z) => a.g.pri - z.g.pri || a.i - z.i)
    .forEach((e) => {
      if (e.g.layers.length <= left) {
        picked.push(e);
        left -= e.g.layers.length;
      }
    });
  return picked.sort((a, z) => a.g.order - z.g.order || a.g.pri - z.g.pri || a.i - z.i).flatMap((e) => e.g.layers);
}

/** Guesses a template's fabric and cut from its id, name and tags (a template's own `detail` overrides these). */
export function inferDetail(t: { id: string; name: string; tags?: string[]; style: string; clothingType: ClothingType }): DetailSpec {
  const text = [t.id, t.name, ...(t.tags ?? [])].join(' ').toLowerCase();
  const has = (...words: string[]) => words.some((w) => text.includes(w));
  const fabric: Fabric = has('denim', 'jeans')
    ? 'denim'
    : has('puffer', 'quilt')
      ? 'quilt'
      : has('knit', 'sweater', 'fair isle', 'cardigan', 'argyle')
        ? 'knit'
        : has('armor', 'armour', 'greaves', 'mecha', 'pilot')
          ? 'armor'
          : has('leather', 'biker', 'racing')
            ? 'leather'
            : has('satin', 'gala', 'tuxedo', 'idol', 'stage')
              ? 'satin'
              : has('flannel', 'plaid')
                ? 'flannel'
                : has('hoodie', 'jogger', 'sweatpants', 'fleece', 'cozy')
                  ? 'fleece'
                  : 'cotton';
  const cut: Cut = t.clothingType !== 'pants' ? 'top' : has('skirt') ? 'skirt' : has('shorts') ? 'shorts' : 'trousers';
  return { fabric, cut, strength: t.style === 'illusion' ? 0.55 : 1 };
}

/**
 * The detail pass for a template: fabric texture, shading, folds, highlights and stitching, most important first, so it
 * never takes the template past MAX_TEMPLATE_LAYERS. T-shirts get none: they are transparent decals, and shading would
 * tint the shirt underneath instead of the graphic.
 */
export const DETAIL_GROUP_NAME = 'Shading & details';

export function detailLayers(b: Builder, clothing: ClothingType, spec: DetailSpec, design: Layer[]): Layer[] {
  if (clothing === 'tshirt') return [];
  const base = MID_TONE;
  const s = base.shade * spec.strength;
  const h = base.shine * spec.strength;
  const groups = clothing === 'pants' ? pantsGroups(b, s, h, spec.cut) : shirtGroups(b, s, h);
  // Pants: torso-only fabric touches (sheens, glints) above the waistline are left out.
  const fabric = fabricLayers(b, spec.fabric, clothing, { shade: s, shine: h }).filter(
    (l) => clothing !== 'pants' || l.width >= W || !reachesAboveWaist({ x: l.x, y: l.y, w: l.width, h: l.height }),
  );
  if (fabric.length) groups.push({ pri: 3, order: 10, layers: fabric });
  groups.push(...overlapShadows(b, design, s));
  const group = { id: newId(), name: DETAIL_GROUP_NAME };
  return select(groups, Math.max(0, MAX_TEMPLATE_LAYERS - design.length)).map((l) => ({ ...l, group }));
}
