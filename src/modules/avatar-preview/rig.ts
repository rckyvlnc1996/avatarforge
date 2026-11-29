import { CLASSIC_TEMPLATE, getRegion, type Face, type Part, type Rect } from '../templates/geometry';
import type { FaceRects, Vec3 } from './uv';

/**
 * Blocky avatar layouts in studs. R6 is the classic 6-part body; R15 splits it at the official template's dotted
 * "R15 limit" lines. Both are approximations of Roblox's real meshes (see docs/ARCHITECTURE.md → 3D preview).
 */

export type RigType = 'R6' | 'R15';
/** Which composed texture a body piece samples: shirt+pants for torso and arms, pants for legs, or the head. */
export type TextureSlot = 'upper' | 'legs' | 'head';

export interface BodyPiece {
  name: string;
  slot: TextureSlot;
  size: Vec3;
  position: Vec3;
  faces: FaceRects;
}

export const HEAD_TEXTURE_SIZE = 128;

const SIDE_FACES: Face[] = ['F', 'B', 'L', 'R'];

/** All six face rects of one template part (torso / right limb group / left limb group). */
export function partFaces(part: Part): FaceRects {
  const faces: FaceRects = {};
  for (const face of ['F', 'B', 'L', 'R', 'U', 'D'] as Face[]) {
    const reg = getRegion(`${part}-${face}`);
    if (reg) faces[face] = { x: reg.x, y: reg.y, w: reg.w, h: reg.h };
  }
  return faces;
}

/** Template rows (absolute y) where R15 splits each part, from the official dotted lines. */
export function r15Cuts(part: Part): number[] {
  if (part === 'torso') return [CLASSIC_TEMPLATE.r15Lines[0].y];
  return [CLASSIC_TEMPLATE.r15Lines[1].y, CLASSIC_TEMPLATE.r15Lines[2].y];
}

export interface Segment {
  /** Fraction of the part's height (top first). */
  fraction: number;
  faces: FaceRects;
}

/**
 * Splits a part's side faces at the given template rows. The top segment keeps the U face, the bottom one keeps D;
 * the cut faces in between are plain skin (they touch the neighbouring segment, so they're barely visible).
 */
export function splitPart(faces: FaceRects, cuts: number[]): Segment[] {
  const side = faces.F;
  if (!side) return [{ fraction: 1, faces }];
  const top = side.y;
  const bottom = side.y + side.h;
  const rows = [top, ...cuts.filter((c) => c > top && c < bottom).sort((a, b) => a - b), bottom];
  const segments: Segment[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const y0 = rows[i]!;
    const y1 = rows[i + 1]!;
    const seg: FaceRects = {};
    for (const f of SIDE_FACES) {
      const r = faces[f];
      if (r) seg[f] = { x: r.x, y: y0, w: r.w, h: y1 - y0 } satisfies Rect;
    }
    if (i === 0 && faces.U) seg.U = faces.U;
    if (i === rows.length - 2 && faces.D) seg.D = faces.D;
    segments.push({ fraction: (y1 - y0) / (bottom - top), faces: seg });
  }
  return segments;
}

/** Small gap between R15 segments so the joints are visible. */
const R15_GAP = 0.04;

function piece(name: string, slot: TextureSlot, size: Vec3, position: Vec3, faces: FaceRects): BodyPiece {
  return { name, slot, size, position, faces };
}

/** One limb or torso: whole (R6) or split into stacked segments (R15). Centre `c`, full size `size`. */
function bodyPart(rig: RigType, part: Part, name: string, slot: TextureSlot, size: Vec3, c: Vec3, names: string[]): BodyPiece[] {
  const faces = partFaces(part);
  if (rig === 'R6') return [piece(name, slot, size, c, faces)];
  const segments = splitPart(faces, r15Cuts(part));
  const out: BodyPiece[] = [];
  let y = c[1] + size[1] / 2;
  segments.forEach((seg, i) => {
    const h = size[1] * seg.fraction;
    const gapTop = i === 0 ? 0 : R15_GAP / 2;
    const gapBottom = i === segments.length - 1 ? 0 : R15_GAP / 2;
    const segH = h - gapTop - gapBottom;
    const centerY = y - gapTop - segH / 2;
    out.push(piece(names[i] ?? `${name} ${i + 1}`, slot, [size[0], segH, size[2]], [c[0], centerY, c[2]], seg.faces));
    y -= h;
  });
  return out;
}

/** The avatar's body pieces. Feet at y = 0; legs 2 studs, torso 2 studs, head on top. */
export function buildRig(rig: RigType): BodyPiece[] {
  const head = piece('Head', 'head', [1.2, 1.2, 1.2], [0, 4.62, 0], {
    F: { x: 0, y: 0, w: HEAD_TEXTURE_SIZE, h: HEAD_TEXTURE_SIZE },
  });
  return [
    head,
    ...bodyPart(rig, 'torso', 'Torso', 'upper', [2, 2, 1], [0, 3, 0], ['UpperTorso', 'LowerTorso']),
    ...bodyPart(rig, 'right', 'Right Arm', 'upper', [1, 2, 1], [-1.5, 3, 0], ['RightUpperArm', 'RightLowerArm', 'RightHand']),
    ...bodyPart(rig, 'left', 'Left Arm', 'upper', [1, 2, 1], [1.5, 3, 0], ['LeftUpperArm', 'LeftLowerArm', 'LeftHand']),
    ...bodyPart(rig, 'right', 'Right Leg', 'legs', [1, 2, 1], [-0.5, 1, 0], ['RightUpperLeg', 'RightLowerLeg', 'RightFoot']),
    ...bodyPart(rig, 'left', 'Left Leg', 'legs', [1, 2, 1], [0.5, 1, 0], ['LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot']),
  ];
}
