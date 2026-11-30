import { describe, expect, it } from 'vitest';
import { DEFAULT_HAIR_SHAPE, type AccessoryDesign, type AccessoryPartKind } from '../core/schema';
import { exportAccessoryGlb, exportAccessoryGltf } from './exportGlb';
import { readGlbJson } from './gltf';
import { HAIR_GENERATORS, locRadius, locSides, locStrands } from './hair';
import { edgeReport, HARD_EDGE_ANGLE, weldRemap } from './mesh';
import { buildPartGeometry, createPart, FACETED_KINDS } from './parts';
import { BufferGeometry, Float32BufferAttribute } from 'three';

interface Accessor {
  bufferView: number;
  count: number;
  componentType: number;
}
interface Gltf {
  accessors: Accessor[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  buffers: { uri?: string }[];
}

function design(kind: AccessoryPartKind): AccessoryDesign {
  return {
    attachment: 'HatAttachment',
    palette: { primary: '#ff0000', secondary: '#00ff00', accent: '#0000ff' },
    parts: [createPart(kind)],
    hairColor: { root: '#000000', tip: null, highlight: null },
    glowColor: { core: '#ffffff', edge: null },
  };
}

/** Positions, normals and indices of the one primitive of a glTF, given its JSON and binary buffer. */
function readMesh(json: Gltf, bin: Uint8Array) {
  const prim = json.meshes[0]!.primitives[0]!;
  const view = (a: number) => {
    const acc = json.accessors[a]!;
    const bv = json.bufferViews[acc.bufferView]!;
    const bytes = bin.slice(bv.byteOffset, bv.byteOffset + bv.byteLength);
    return { acc, buffer: bytes.buffer };
  };
  const p = view(prim.attributes.POSITION!);
  const nv = view(prim.attributes.NORMAL!);
  const iv = view(prim.indices);
  const indices = iv.acc.componentType === 5123 ? Array.from(new Uint16Array(iv.buffer)) : Array.from(new Uint32Array(iv.buffer));
  return { positions: new Float32Array(p.buffer), normals: new Float32Array(nv.buffer), indices };
}

async function glbMesh(d: AccessoryDesign) {
  const buf = await (await exportAccessoryGlb(d)).arrayBuffer();
  const json = readGlbJson(buf) as unknown as Gltf;
  const dv = new DataView(buf);
  const binStart = 20 + dv.getUint32(12, true) + 8;
  return readMesh(json, new Uint8Array(buf, binStart));
}

/**
 * Hard edges (adjacent faces, by welded position, meeting at more than the crease angle) and whether each keeps its
 * crease: on both sides the corner normals stay closer to their own face than the face normals are to each other.
 */
function hardEdges(positions: Float32Array, normals: Float32Array, indices: number[]) {
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  const { remap } = weldRemap(g);
  const tris = indices.length / 3;
  const fn: number[][] = [];
  for (let t = 0; t < tris; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => indices[t * 3 + k]!);
    const P = (i: number) => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    const [pa, pb, pc] = [P(a!), P(b!), P(c!)];
    const u = [pb![0]! - pa![0]!, pb![1]! - pa![1]!, pb![2]! - pa![2]!];
    const v = [pc![0]! - pa![0]!, pc![1]! - pa![1]!, pc![2]! - pa![2]!];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    fn.push(n.map((x) => x / len));
  }
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const edges = new Map<string, { t: number; a: number; b: number }[]>();
  for (let t = 0; t < tris; t++) {
    for (let e = 0; e < 3; e++) {
      const a = indices[t * 3 + e]!;
      const b = indices[t * 3 + ((e + 1) % 3)]!;
      const wa = remap[a]!;
      const wb = remap[b]!;
      const key = wa < wb ? `${wa}|${wb}` : `${wb}|${wa}`;
      const list = edges.get(key) ?? [];
      list.push({ t, a, b });
      edges.set(key, list);
    }
  }
  const cos = Math.cos((HARD_EDGE_ANGLE * Math.PI) / 180);
  let hard = 0;
  let soft = 0;
  for (const list of edges.values()) {
    if (list.length !== 2) continue;
    const [x, y] = list as [{ t: number; a: number; b: number }, { t: number; a: number; b: number }];
    const faceDot = dot(fn[x.t]!, fn[y.t]!);
    if (faceDot >= cos - 0.02) continue;
    hard++;
    const nrm = (i: number) => normals.subarray(i * 3, i * 3 + 3);
    for (const side of [x, y]) {
      const other = side === x ? y : x;
      for (const i of [side.a, side.b]) {
        // The corner normal on this side is closer to its own face than to the other face.
        if (!(dot(nrm(i), fn[side.t]!) > dot(nrm(i), fn[other.t]!) && dot(nrm(i), fn[side.t]!) > faceDot)) soft++;
      }
    }
  }
  return { hard, soft };
}

describe('hard-edge normals', () => {
  it.each([...FACETED_KINDS].map((k) => [k]))('%s keeps its creases after GLB export', async (kind) => {
    const { positions, normals, indices } = await glbMesh(design(kind));
    const { hard, soft } = hardEdges(positions, normals, indices);
    expect(hard).toBeGreaterThan(0);
    expect(soft).toBe(0);
  });

  it('the .gltf carries the same split normals', async () => {
    const text = await (await exportAccessoryGltf(design('aura-crystals'))).text();
    const json = JSON.parse(text) as Gltf;
    const b64 = json.buffers[0]!.uri!.split(',')[1]!;
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const { positions, normals, indices } = readMesh(json, bin);
    expect(hardEdges(positions, normals, indices).soft).toBe(0);
  });

  it('split corners share positions, so the closed-mesh check still finds no holes', () => {
    for (const kind of FACETED_KINDS) {
      const geo = buildPartGeometry(createPart(kind));
      expect(edgeReport(geo).openEdges).toBe(0);
      geo.dispose();
    }
  });

  it('curved kinds stay smooth (no duplicated corners)', () => {
    for (const kind of ['halo', 'hair-long', 'aura-rings'] as const) {
      const geo = buildPartGeometry(createPart(kind));
      const { reps } = weldRemap(geo);
      expect(reps.length).toBe(geo.getAttribute('position').count);
      geo.dispose();
    }
  });
});

describe('locs', () => {
  const shapes = [
    { ...DEFAULT_HAIR_SHAPE, length: 0.35, volume: 0.5, curl: 0.2, tilt: 0.4 },
    { ...DEFAULT_HAIR_SHAPE, length: 1, volume: 1, curl: 1, tilt: 1 },
    { ...DEFAULT_HAIR_SHAPE, length: 0, volume: 0, curl: 0, tilt: -1 },
  ];

  it.each(shapes.flatMap((h) => [10, 16, 24].map((n) => [n, h] as const)))('%i locs are uniformly thick round tubes', (n, h) => {
    const sides = locSides(n);
    expect(sides).toBeGreaterThanOrEqual(6);
    expect(sides).toBeLessThanOrEqual(8);
    const strands = locStrands(h, n);
    expect(strands).toHaveLength(n);
    const pieces = HAIR_GENERATORS['hair-locs'](h, n);
    // Each loc is the first piece of its strand (a wrap follows it when it has one).
    let at = 0;
    const radii: number[] = [];
    for (const s of strands) {
      const pos = pieces[at]!.getAttribute('position');
      const bodyRings = s.path.length;
      for (let j = 0; j < bodyRings; j++) {
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (let k = 0; k < sides; k++) {
          cx += pos.getX(j * sides + k) / sides;
          cy += pos.getY(j * sides + k) / sides;
          cz += pos.getZ(j * sides + k) / sides;
        }
        for (let k = 0; k < sides; k++) radii.push(Math.hypot(pos.getX(j * sides + k) - cx, pos.getY(j * sides + k) - cy, pos.getZ(j * sides + k) - cz));
      }
      at += s.wrap ? 2 : 1;
    }
    expect(at).toBe(pieces.length);
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    const sd = Math.sqrt(radii.reduce((a, b) => a + (b - mean) ** 2, 0) / radii.length);
    expect(Math.abs(mean - locRadius(h))).toBeLessThan(locRadius(h) * 0.08);
    expect(sd / mean).toBeLessThan(0.06);
    for (const p of pieces) p.dispose();
  });

  it('are mirror-symmetric left to right', () => {
    const strands = locStrands({ ...DEFAULT_HAIR_SHAPE, length: 0.5, volume: 0.5 }, 16);
    const roots = strands.map((s) => s.path[0]!);
    for (const r of roots) {
      const twin = Math.min(...roots.map((q) => Math.hypot(q.x + r.x, q.y - r.y, q.z - r.z)));
      expect(twin).toBeLessThan(0.02);
    }
  });
});
