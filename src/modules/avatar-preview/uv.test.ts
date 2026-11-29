import { describe, expect, it } from 'vitest';
import type { Face } from '../templates/geometry';
import { buildRig, partFaces, r15Cuts, splitPart } from './rig';
import { buildBox, faceCorners, FACE_NORMAL, FACES, rectUvs, type Vec3 } from './uv';

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];

const TORSO: Vec3 = [1, 1, 0.5]; // half sizes of a 2×2×1 torso

describe('face orientation', () => {
  it('every face is wound counter-clockwise when seen from outside', () => {
    for (const face of FACES) {
      const [tl, , br, bl] = faceCorners(face, ...TORSO);
      const n = cross(sub(bl, tl), sub(br, tl));
      expect(dot(n, FACE_NORMAL[face])).toBeGreaterThan(0);
    }
  });

  it('side faces read upright and left-to-right when viewed from outside (FRONT from the front, BACK from behind)', () => {
    for (const face of ['F', 'B', 'L', 'R'] as Face[]) {
      const [tl, tr, , bl] = faceCorners(face, ...TORSO);
      const forward = neg(FACE_NORMAL[face]); // camera outside, looking at the face
      const up: Vec3 = [0, 1, 0];
      const screenRight = cross(forward, up);
      expect(dot(sub(tr, tl), screenRight)).toBeGreaterThan(0);
      expect(dot(sub(tl, bl), up)).toBeGreaterThan(0);
    }
  });

  it('top and bottom faces have the front edge next to the FRONT face', () => {
    const [, , uBr, uBl] = faceCorners('U', ...TORSO);
    expect(uBl[2]).toBe(TORSO[2]);
    expect(uBr[2]).toBe(TORSO[2]);
    const [dTl, dTr] = faceCorners('D', ...TORSO);
    expect(dTl[2]).toBe(TORSO[2]);
    expect(dTr[2]).toBe(TORSO[2]);
  });

  type Edge = 'left' | 'right' | 'top' | 'bottom';
  const edge = (face: Face, e: Edge, h: Vec3): [Vec3, Vec3] => {
    const [tl, tr, br, bl] = faceCorners(face, ...h);
    return { left: [tl, bl], right: [tr, br], top: [tl, tr], bottom: [bl, br] }[e] as [Vec3, Vec3];
  };

  // Faces that touch in the official template image must share the same 3D edge, in the same direction.
  const seams: Record<string, [Face, Edge, Face, Edge][]> = {
    torso: [
      ['R', 'right', 'F', 'left'],
      ['F', 'right', 'L', 'left'],
      ['L', 'right', 'B', 'left'],
      ['U', 'bottom', 'F', 'top'],
      ['F', 'bottom', 'D', 'top'],
    ],
    right: [
      ['L', 'right', 'B', 'left'],
      ['B', 'right', 'R', 'left'],
      ['R', 'right', 'F', 'left'],
      ['U', 'bottom', 'F', 'top'],
      ['F', 'bottom', 'D', 'top'],
    ],
    left: [
      ['F', 'right', 'L', 'left'],
      ['L', 'right', 'B', 'left'],
      ['B', 'right', 'R', 'left'],
      ['U', 'bottom', 'F', 'top'],
      ['F', 'bottom', 'D', 'top'],
    ],
  };

  for (const [part, list] of Object.entries(seams)) {
    it(`${part}: neighbouring template faces meet along the same 3D edge`, () => {
      const half: Vec3 = part === 'torso' ? TORSO : [0.5, 1, 0.5];
      const faces = partFaces(part as 'torso');
      for (const [a, ea, b, eb] of list) {
        expect(edge(a, ea, half)).toEqual(edge(b, eb, half));
        // ...and they really are neighbours in the image (2 px apart, same span).
        const ra = faces[a]!;
        const rb = faces[b]!;
        if (ea === 'right') {
          expect(rb.x - (ra.x + ra.w)).toBeLessThanOrEqual(3);
          expect([ra.y, ra.h]).toEqual([rb.y, rb.h]);
        } else {
          expect(rb.y - (ra.y + ra.h)).toBeLessThanOrEqual(3);
          expect([ra.x, ra.w]).toEqual([rb.x, rb.w]);
        }
      }
    });
  }
});

describe('UV mapping', () => {
  it('maps the corners of each face to the corners of its template region (flipY texture)', () => {
    const faces = partFaces('torso');
    const box = buildBox([2, 2, 1], faces, { texW: 585, texH: 559 });
    const corners = new Map<string, number[]>();
    for (let i = 0; i < box.positions.length / 3; i++) {
      const key = `${box.normals.slice(i * 3, i * 3 + 3).join(',')}|${box.positions.slice(i * 3, i * 3 + 3).join(',')}`;
      corners.set(key, box.uvs.slice(i * 2, i * 2 + 2));
    }
    for (const face of FACES) {
      const rect = faces[face]!;
      const [tl, , br] = faceCorners(face, ...TORSO);
      expect(corners.get(`${FACE_NORMAL[face].join(',')}|${tl.join(',')}`)).toEqual([rect.x / 585, 1 - rect.y / 559]);
      expect(corners.get(`${FACE_NORMAL[face].join(',')}|${br.join(',')}`)).toEqual([(rect.x + rect.w) / 585, 1 - (rect.y + rect.h) / 559]);
    }
  });

  it('torso front is the official FRONT region and the right arm group is on the image’s left', () => {
    expect(partFaces('torso').F).toEqual({ x: 231, y: 74, w: 128, h: 128 });
    expect(partFaces('right').F).toEqual({ x: 217, y: 355, w: 64, h: 128 });
    expect(partFaces('left').F).toEqual({ x: 308, y: 355, w: 64, h: 128 });
  });

  it('insets rects so neighbouring regions do not bleed in', () => {
    const [tl, , br] = rectUvs({ x: 10, y: 20, w: 30, h: 40 }, { texW: 100, texH: 100, inset: 0.5 });
    expect(tl).toEqual([0.105, 1 - 0.205]);
    expect(br![0]).toBeCloseTo(0.395);
    expect(br![1]).toBeCloseTo(1 - 0.595);
  });

  it('puts untextured faces in the skin material group', () => {
    const box = buildBox([1, 1, 1], { F: { x: 0, y: 0, w: 8, h: 8 } }, { texW: 8, texH: 8 });
    expect(box.groups).toEqual([
      { start: 0, count: 6, materialIndex: 0 },
      { start: 6, count: 30, materialIndex: 1 },
    ]);
    expect(box.indices).toHaveLength(36);
  });
});

describe('R15 split', () => {
  it('cuts the torso at y=170 and limbs at y=407 and y=446 (official dotted lines)', () => {
    expect(r15Cuts('torso')).toEqual([170]);
    expect(r15Cuts('right')).toEqual([407, 446]);
  });

  it('splits limb faces into upper / lower / hand rows that cover the whole face', () => {
    const segs = splitPart(partFaces('right'), r15Cuts('right'));
    expect(segs.map((s) => [s.faces.F!.y, s.faces.F!.h])).toEqual([
      [355, 52],
      [407, 39],
      [446, 37],
    ]);
    expect(segs.reduce((a, s) => a + s.fraction, 0)).toBeCloseTo(1);
    expect(segs[0]!.faces.U).toBeDefined();
    expect(segs[0]!.faces.D).toBeUndefined();
    expect(segs[2]!.faces.D).toBeDefined();
    expect(segs[1]!.faces.U).toBeUndefined();
  });

  it('builds 6 pieces for R6 and 15 for R15, with the same overall height', () => {
    expect(buildRig('R6')).toHaveLength(6);
    const r15 = buildRig('R15');
    expect(r15).toHaveLength(15);
    const top = (n: string) => {
      const p = r15.find((x) => x.name === n)!;
      return p.position[1] + p.size[1] / 2;
    };
    const bottom = (n: string) => {
      const p = r15.find((x) => x.name === n)!;
      return p.position[1] - p.size[1] / 2;
    };
    expect(top('UpperTorso')).toBeCloseTo(4);
    expect(bottom('LowerTorso')).toBeCloseTo(2);
    expect(top('RightUpperLeg')).toBeCloseTo(2);
    expect(bottom('RightFoot')).toBeCloseTo(0);
    expect(bottom('LeftHand')).toBeCloseTo(2);
  });

  it('legs sample the pants texture and arms the shirt texture', () => {
    const r6 = buildRig('R6');
    expect(r6.find((p) => p.name === 'Right Leg')!.slot).toBe('legs');
    expect(r6.find((p) => p.name === 'Right Arm')!.slot).toBe('upper');
    expect(r6.find((p) => p.name === 'Right Arm')!.position[0]).toBeLessThan(0); // avatar's right is at -X
  });
});
