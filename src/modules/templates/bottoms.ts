import { newId, type Layer } from '../core/schema';
import { CLASSIC_TEMPLATE, PANTS_WAIST_Y, type Rect } from './geometry';

/**
 * Bottoms-only rule for Pants templates. Roblox Pants paint the torso too, but on an avatar the shirt sits on top, so
 * pants keep the torso to the waist & belt area: the band from the waistline (PANTS_WAIST_Y) to the bottom of the torso
 * side faces, plus the torso Down face. Above that everything stays transparent, so no tee, jacket, collar or top
 * pattern can come with a pair of pants.
 *
 * The starters were drawn with their waist at the top of the torso faces; `bottomsOnly` moves that waist content down
 * to the waistline (belts, loops, buckles, drawstrings, pockets keep their look) and crops full-height hip pieces
 * (skirt pleats, tabards, panels) to the band. Leg layers are untouched.
 */

const face = (id: string) => CLASSIC_TEMPLATE.regions.find((r) => r.id === id)!;
const TF = face('torso-F');
const TD = face('torso-D');
const SIDES = CLASSIC_TEMPLATE.regions.filter((r) => r.part === 'torso' && r.face !== 'U' && r.face !== 'D');
const TOP = TF.y;
const HEM = TF.y + TF.h;
const SIDES_X0 = Math.min(...SIDES.map((r) => r.x));
const SIDES_X1 = Math.max(...SIDES.map((r) => r.x + r.w));
/** Lowest canvas y of the torso part (bottom of the Down face). Limb faces start below it. */
const TORSO_BOTTOM = TD.y + TD.h;
const SHIFT = PANTS_WAIST_Y - TOP;
const BAND_H = HEM - PANTS_WAIST_Y;

/** Torso areas pants may paint (waist band across the side faces, and the Down face). */
export const PANTS_TORSO_ALLOWED: Rect[] = [
  { x: SIDES_X0, y: PANTS_WAIST_Y, w: SIDES_X1 - SIDES_X0, h: BAND_H },
  { x: TD.x, y: TD.y, w: TD.w, h: TD.h },
];
/** Torso areas pants must leave transparent: the Up face and each side face above the waistline. */
export const PANTS_TORSO_FORBIDDEN: Rect[] = CLASSIC_TEMPLATE.regions
  .filter((r) => r.part === 'torso' && r.face !== 'D')
  .map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.face === 'U' ? r.h : PANTS_WAIST_Y - r.y }));

const box = (l: Layer) => ({ y0: Math.min(l.y, l.y + l.height), y1: Math.max(l.y, l.y + l.height) });
const isRectLike = (l: Layer) => (l.type === 'fill' || l.type === 'pattern' || l.type === 'gradient' || (l.type === 'shape' && l.shape === 'rect' && !l.stroke)) && !l.rotation;

function setY(l: Layer, y0: number, y1: number): Layer {
  // Lines keep their direction (height may be negative).
  if (l.type === 'shape' && l.shape === 'line') {
    const { y0: a, y1: b } = box(l);
    const k = b > a ? (y1 - y0) / (b - a) : 1;
    const ny = y0 + (l.y - a) * k;
    return { ...l, y: ny, height: l.height * k };
  }
  return { ...l, y: y0, height: y1 - y0 };
}

/** One design layer made bottoms-only (null = dropped, two layers when a body colour also covers the Down face). */
function fitLayer(l: Layer): Layer[] {
  const { y0, y1 } = box(l);
  // Legs (and anything below the torso): untouched.
  if (y0 >= TORSO_BOTTOM) return [l];
  if (l.clipRegionId === 'torso-U') return [];
  // Down face only: allowed.
  if (y0 >= TD.y - 2) return [l];
  // Up face only: dropped.
  if (y1 <= TOP) return [];
  // Already within the waist band.
  if (y0 >= PANTS_WAIST_Y && y1 <= HEM + 1) return [l];
  if (isRectLike(l)) {
    // A base colour over the whole torso part: the waist band plus the Down face.
    if (y0 <= TOP && y1 >= TD.y + TD.h - 1) {
      const band = { ...l, x: SIDES_X0, width: SIDES_X1 - SIDES_X0, y: PANTS_WAIST_Y, height: BAND_H };
      const down = { ...l, id: newId(), name: `${l.name} (seat)`, x: TD.x, width: TD.w, y: TD.y, height: TD.h };
      return [band, down];
    }
    // Waist content drawn at the top of the faces moves down to the waistline, then is cropped to the band.
    const s0 = Math.max(y0, TOP) + SHIFT;
    const s1 = Math.min(Math.min(y1, HEM) + SHIFT, HEM);
    return s1 - s0 >= 1 ? [setY(l, s0, s1)] : [];
  }
  // Shapes, lines and text: move with the waist, then fit inside the band (moved up or squeezed).
  // Half the outline sits outside the box: keep it under the waistline too.
  const top = PANTS_WAIST_Y + (l.type === 'shape' && l.stroke ? Math.ceil(l.strokeWidth / 2) : 0);
  let n0 = y0 + (y0 < PANTS_WAIST_Y ? SHIFT : 0);
  if (n0 < top) n0 = top;
  let n1 = n0 + (y1 - y0);
  if (n1 > HEM) {
    if (n1 - n0 <= HEM - top) {
      n0 -= n1 - HEM;
      n1 = HEM;
    } else {
      n0 = top;
      n1 = HEM;
    }
  }
  const moved = setY(l, n0, n1);
  if (moved.type === 'text' && n1 - n0 < y1 - y0) return [{ ...moved, fontSize: Math.max(6, moved.fontSize * ((n1 - n0) / (y1 - y0))) }];
  return [moved];
}

export function bottomsOnly(design: Layer[]): Layer[] {
  return design.flatMap(fitLayer);
}

/** True when a box (canvas units) reaches into a torso area pants must leave transparent. */
export function reachesAboveWaist(r: Rect, tolerance = 0.5): boolean {
  return PANTS_TORSO_FORBIDDEN.some(
    (f) => r.x < f.x + f.w - tolerance && f.x < r.x + r.w - tolerance && r.y < f.y + f.h - tolerance && f.y < r.y + r.h - tolerance,
  );
}
