import type { BufferGeometry } from 'three';
import type { Vec3Tuple } from '../core/schema';

/**
 * AvatarForge's own estimate of how much of the avatar an accessory hides, seen straight from the front and from the
 * back. Roblox's Marketplace policy forbids "Obscuring the majority of the user's avatar" but gives no number
 * (docs/ROBLOX_REFERENCES.md), so the thresholds in limits.ts are our guide, not a Roblox rule.
 *
 * The preview avatar's silhouette (head, torso, arms, legs as rectangles in X/Y, world studs) is sampled on a
 * 0.1-stud grid. Each triangle of the accessory is projected onto it; triangles in front of the body's middle plane
 * (z > 0) hide the front view, the others the back view.
 */

const CELL = 0.1;
const X0 = -2;
const Y0 = 0;
const COLS = 40;
const ROWS = 53;
/** [xMin, xMax, yMin, yMax] of the avatar's blocks (src/modules/avatar-preview/rig.ts sizes). */
const BLOCKS: [number, number, number, number][] = [
  [-0.6, 0.6, 4.02, 5.22], // head
  [-1, 1, 2, 4], // torso
  [1, 2, 2, 4], // left arm
  [-2, -1, 2, 4], // right arm
  [-1, 1, 0, 2], // legs
];

const SILHOUETTE: Uint8Array = (() => {
  const s = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = X0 + (c + 0.5) * CELL;
      const y = Y0 + (r + 0.5) * CELL;
      if (BLOCKS.some(([a, b, lo, hi]) => x >= a && x <= b && y >= lo && y <= hi)) s[r * COLS + c] = 1;
    }
  }
  return s;
})();
const SILHOUETTE_CELLS = SILHOUETTE.reduce((n, v) => n + v, 0);

export interface CoverMask {
  front: Uint8Array;
  back: Uint8Array;
}

export const emptyMask = (): CoverMask => ({ front: new Uint8Array(COLS * ROWS), back: new Uint8Array(COLS * ROWS) });

/** Marks the silhouette cells hidden by `geo` (positions relative to the attachment, which sits at `offset`). */
export function rasterizeCover(geo: BufferGeometry, offset: Vec3Tuple, mask: CoverMask = emptyMask()): CoverMask {
  const pos = geo.getAttribute('position');
  const index = geo.index;
  const tris = index ? index.count / 3 : pos.count / 3;
  const at = (i: number) => (index ? index.getX(i) : i);
  for (let t = 0; t < tris; t++) {
    const a = at(t * 3);
    const b = at(t * 3 + 1);
    const c = at(t * 3 + 2);
    const ax = pos.getX(a) + offset[0];
    const ay = pos.getY(a) + offset[1];
    const bx = pos.getX(b) + offset[0];
    const by = pos.getY(b) + offset[1];
    const cx = pos.getX(c) + offset[0];
    const cy = pos.getY(c) + offset[1];
    const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3 + offset[2];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - X0) / CELL));
    const c1 = Math.min(COLS - 1, Math.floor((Math.max(ax, bx, cx) - X0) / CELL));
    const r0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - Y0) / CELL));
    const r1 = Math.min(ROWS - 1, Math.floor((Math.max(ay, by, cy) - Y0) / CELL));
    if (c0 > c1 || r0 > r1) continue;
    const target = z > 0 ? mask.front : mask.back;
    const sign = area > 0 ? 1 : -1;
    for (let r = r0; r <= r1; r++) {
      const py = Y0 + (r + 0.5) * CELL;
      for (let col = c0; col <= c1; col++) {
        const cell = r * COLS + col;
        if (!SILHOUETTE[cell] || target[cell]) continue;
        const px = X0 + (col + 0.5) * CELL;
        const w0 = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) * sign;
        const w1 = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * sign;
        const w2 = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * sign;
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) target[cell] = 1;
      }
    }
  }
  return mask;
}

/** Share (0..1) of the avatar's front and back silhouette hidden by the union of the masks. */
export function coverShare(masks: CoverMask[]): { front: number; back: number } {
  const count = (pick: (m: CoverMask) => Uint8Array) => {
    let n = 0;
    for (let i = 0; i < SILHOUETTE.length; i++) if (SILHOUETTE[i] && masks.some((m) => pick(m)[i])) n++;
    return n / SILHOUETTE_CELLS;
  };
  return { front: count((m) => m.front), back: count((m) => m.back) };
}
