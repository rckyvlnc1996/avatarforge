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
