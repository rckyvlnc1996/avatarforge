import type { Face, Rect } from '../templates/geometry';

/**
 * Box geometry with per-face texture rectangles, laid out the way Roblox folds a classic clothing template onto a
 * blocky body. Pure math (no Three.js) so it can be unit-tested.
 *
 * World axes: the avatar faces +Z (towards the default camera), +Y is up, and the avatar's RIGHT side is at -X
 * (the viewer's left when looking at the front).
 *
 * Every template face is mapped "as seen from outside", matching how the official template net folds up:
 *   F (+Z)  image right → +X, image down → -Y   (R sits left of FRONT, L right of FRONT)
 *   B (-Z)  image right → -X, image down → -Y   (reads correctly when viewed from behind)
 *   R (-X)  image right → +Z, image down → -Y   (its right edge touches FRONT's left edge)
 *   L (+X)  image right → -Z, image down → -Y   (its left edge touches FRONT's right edge)
 *   U (+Y)  image right → +X, image down → +Z   (its bottom edge touches FRONT's top edge)
 *   D (-Y)  image right → +X, image down → -Z   (its top edge touches FRONT's bottom edge)
 * The same rule holds for the torso and both limb groups, which is what makes the neighbouring edges of the net meet.
 */

export type Vec3 = [number, number, number];

export const FACES: readonly Face[] = ['F', 'B', 'R', 'L', 'U', 'D'];

export const FACE_NORMAL: Record<Face, Vec3> = {
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [-1, 0, 0],
  L: [1, 0, 0],
  U: [0, 1, 0],
  D: [0, -1, 0],
};

/** Corners of a face of a box with half-sizes (hx, hy, hz), in image order: top-left, top-right, bottom-right, bottom-left. */
export function faceCorners(face: Face, hx: number, hy: number, hz: number): [Vec3, Vec3, Vec3, Vec3] {
  switch (face) {
    case 'F':
      return [[-hx, hy, hz], [hx, hy, hz], [hx, -hy, hz], [-hx, -hy, hz]];
    case 'B':
      return [[hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, -hz], [hx, -hy, -hz]];
    case 'R':
      return [[-hx, hy, -hz], [-hx, hy, hz], [-hx, -hy, hz], [-hx, -hy, -hz]];
    case 'L':
      return [[hx, hy, hz], [hx, hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]];
    case 'U':
      return [[-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz]];
    case 'D':
      return [[-hx, -hy, hz], [hx, -hy, hz], [hx, -hy, -hz], [-hx, -hy, -hz]];
  }
}

/** Texture rectangle per face; a missing face is drawn in plain skin colour. */
export type FaceRects = Partial<Record<Face, Rect>>;

export interface BoxGeometryData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  /** Index ranges: material 0 = textured, 1 = plain skin. */
  groups: { start: number; count: number; materialIndex: 0 | 1 }[];
}

export interface UvOptions {
  /** Texture size in pixels. */
  texW: number;
  texH: number;
  /** Pixels trimmed from each edge of a rect so linear filtering doesn't bleed in neighbouring regions. */
  inset?: number;
}

/**
 * UVs for the four corners of a rect (top-left, top-right, bottom-right, bottom-left), for a texture uploaded with
 * flipY (Three.js default for canvas textures): v = 1 at the top of the image.
 */
export function rectUvs(rect: Rect, { texW, texH, inset = 0 }: UvOptions): [number, number][] {
  const x0 = (rect.x + inset) / texW;
  const x1 = (rect.x + rect.w - inset) / texW;
  const y0 = 1 - (rect.y + inset) / texH;
  const y1 = 1 - (rect.y + rect.h - inset) / texH;
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** Builds a box of `size` (full widths) whose faces show the given texture rects. */
export function buildBox(size: Vec3, rects: FaceRects, uv: UvOptions): BoxGeometryData {
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const out: BoxGeometryData = { positions: [], normals: [], uvs: [], indices: [], groups: [] };
  // Textured faces first so they form one draw group, then the plain ones.
  const ordered = [...FACES.filter((f) => rects[f]), ...FACES.filter((f) => !rects[f])];
  let vertex = 0;
  for (const face of ordered) {
    const corners = faceCorners(face, hx, hy, hz);
    const rect = rects[face];
    const uvs = rect ? rectUvs(rect, uv) : [[0, 0], [0, 0], [0, 0], [0, 0]];
    for (let i = 0; i < 4; i++) {
      out.positions.push(...corners[i]!);
      out.normals.push(...FACE_NORMAL[face]);
      out.uvs.push(...(uvs[i] as [number, number]));
    }
    const start = out.indices.length;
    // TL, BL, BR and TL, BR, TR: counter-clockwise when seen from outside.
    out.indices.push(vertex, vertex + 3, vertex + 2, vertex, vertex + 2, vertex + 1);
    vertex += 4;
    const materialIndex = rect ? 0 : 1;
    const last = out.groups[out.groups.length - 1];
    if (last && last.materialIndex === materialIndex) last.count += 6;
    else out.groups.push({ start, count: 6, materialIndex });
  }
  return out;
}

const AXIS: Record<Face, number> = { F: 2, B: 2, R: 0, L: 0, U: 1, D: 1 };

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unit(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
const at = (v: Vec3, k: number): number => v[k] ?? 0;
function axisVec(axis: number, sign: number): Vec3 {
  const v: Vec3 = [0, 0, 0];
  v[axis] = sign;
  return v;
}

/** Largest bevel a box of this size can take (keeps every face a real quad). */
export function maxBevel(size: Vec3): number {
  return 0.45 * Math.min(size[0], size[1], size[2]);
}

/**
 * A box with chamfered ("rounded") edges for the Body Morph Studio. Each face keeps its WHOLE texture rect on the flat
 * middle, so clothing maps exactly as on the sharp box (only a little smaller). The bevel strips are split along their
 * middle: each half belongs to the neighbouring face and repeats that face's edge pixels, so no other template region
 * bleeds in; corner patches repeat the face's corner pixel. Normals bend across the bevel, so lighting looks rounded.
 * radius ≤ 0 gives exactly buildBox().
 */
export function buildBevelBox(size: Vec3, rects: FaceRects, uv: UvOptions, radius: number): BoxGeometryData {
  const r = Math.min(radius, maxBevel(size));
  if (!(r > 0)) return buildBox(size, rects, uv);
  const half: Vec3 = [size[0] / 2, size[1] / 2, size[2] / 2];
  const out: BoxGeometryData = { positions: [], normals: [], uvs: [], indices: [], groups: [] };
  const ordered = [...FACES.filter((f) => rects[f]), ...FACES.filter((f) => !rects[f])];
  let vertex = 0;
  const quad = (p: Vec3[], nrm: Vec3[], uvs: [number, number][], outward: Vec3, centre = false) => {
    let order = [0, 1, 2, 3];
    if (!centre && dot(cross(sub(p[1]!, p[0]!), sub(p[2]!, p[0]!)), outward) < 0) order = [0, 3, 2, 1];
    for (const k of order) {
      out.positions.push(...p[k]!);
      out.normals.push(...nrm[k]!);
      out.uvs.push(...uvs[k]!);
    }
    if (centre) out.indices.push(vertex, vertex + 3, vertex + 2, vertex, vertex + 2, vertex + 1);
    else out.indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
    vertex += 4;
  };
  for (const face of ordered) {
    const start = out.indices.length;
    const a = AXIS[face];
    const n = FACE_NORMAL[face];
    const shrunk = half.map((h, k) => (k === a ? h : h - r)) as Vec3;
    const c = faceCorners(face, ...shrunk);
    const rect = rects[face];
    const cu: [number, number][] = rect ? rectUvs(rect, uv) : [[0, 0], [0, 0], [0, 0], [0, 0]];
    // Flat middle: same corner order and winding as buildBox.
    quad(c, [n, n, n, n], cu, n, true);
    const inPlane = [0, 1, 2].filter((k) => k !== a);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ci = c[i]!;
      const cj = c[j]!;
      // Edge strip half towards the neighbour across edge i–j (the in-plane axis both corners share).
      const k = inPlane.find((ax) => Math.sign(at(ci, ax)) === Math.sign(at(cj, ax)))!;
      const nb = axisVec(k, Math.sign(at(ci, k)));
      const toMid = sub(nb, n);
      const bent = unit(add(n, nb));
      quad([ci, cj, add(cj, toMid, r / 2), add(ci, toMid, r / 2)], [n, n, bent, bent], [cu[i]!, cu[j]!, cu[j]!, cu[i]!], add(n, nb));
      // Corner patch at corner i: a third of the small corner triangle.
      const nu = axisVec(inPlane[0]!, Math.sign(at(ci, inPlane[0]!)));
      const nv = axisVec(inPlane[1]!, Math.sign(at(ci, inPlane[1]!)));
      const mu = add(ci, sub(nu, n), r / 2);
      const mv = add(ci, sub(nv, n), r / 2);
      const kc = add(ci, add(add(nu, nv), n, -2), r / 3);
      quad([ci, mu, kc, mv], [n, unit(add(n, nu)), unit(add(add(n, nu), nv)), unit(add(n, nv))], [cu[i]!, cu[i]!, cu[i]!, cu[i]!], add(add(n, nu), nv));
    }
    const materialIndex = rect ? 0 : 1;
    const count = out.indices.length - start;
    const last = out.groups[out.groups.length - 1];
    if (last && last.materialIndex === materialIndex) last.count += count;
    else out.groups.push({ start, count, materialIndex });
  }
  return out;
}
