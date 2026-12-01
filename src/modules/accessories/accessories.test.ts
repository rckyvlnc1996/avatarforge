import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { ACCESSORY_PART_KINDS, emptyAccessory, isAuraKind, isHairKind, minPartCount, type AccessoryDesign, type AccessoryPart } from '../core/schema';
import { ATTACHMENT_LIST } from './attachments';
import { ATLAS_PADDING, islandsOverlap, layoutAtlas } from './atlas';
import { bakeAccessory, buildAccessoryGeometry, exportAccessoryGlb, exportAccessoryGltf, glbFileName, gltfFileName, readGlbHeader } from './exportGlb';
import { readGlbJson } from './gltf';
import { edgeReport } from './mesh';
import { pngSize } from './png';
import { MAX_TRIANGLES, overallStatus, runChecks } from './limits';
import { buildPartGeometry, createPart, measureParts, PART_KINDS, triangleCount } from './parts';
import { UndoStack } from './history';

interface Gltf {
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  nodes: { name: string; mesh: number }[];
  accessors: { count: number }[];
  materials: { pbrMetallicRoughness: { baseColorTexture?: { index: number } }; emissiveTexture?: { index: number } }[];
  images: { bufferView?: number; uri?: string }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
}

function design(parts: AccessoryPart[], attachment: AccessoryDesign['attachment'] = 'HatAttachment'): AccessoryDesign {
  return { ...emptyAccessory(attachment), parts };
}

describe('part generators', () => {
  it.each(ACCESSORY_PART_KINDS.filter((k) => !isHairKind(k) && !isAuraKind(k)))('%s builds a closed, finite, budget-friendly shape at default settings', (kind) => {
    const part = createPart(kind);
    const geo = buildPartGeometry(part);
    const tris = triangleCount(geo);
    expect(tris).toBeGreaterThan(4);
    // A single default part leaves room for several more under Roblox's 4k limit.
    expect(tris).toBeLessThan(1500);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
    expect(Object.keys(geo.attributes).sort()).toEqual(['normal', 'position']);
    expect(geo.index).not.toBeNull();
    geo.computeBoundingBox();
    const size = geo.boundingBox!.getSize(new Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeLessThan(4);
    geo.dispose();
  });

  it('every kind has default counts inside its range', () => {
    for (const info of Object.values(PART_KINDS)) {
      const [lo, hi] = info.countRange ?? [1, 1];
      expect(info.defaults.count).toBeGreaterThanOrEqual(lo);
      expect(info.defaults.count).toBeLessThanOrEqual(hi);
      // The saved file must keep every count the slider allows (schema clamps to minPartCount).
      expect(minPartCount(info.kind)).toBeLessThanOrEqual(lo);
      expect(minPartCount(info.kind) === 0).toBe(lo === 0);
    }
  });

  it('crown triangles grow with the number of points; size scales the bounds', () => {
    const small = { ...createPart('crown'), count: 3 };
    const big = { ...createPart('crown'), count: 12 };
    expect(triangleCount(buildPartGeometry(big))).toBeGreaterThan(triangleCount(buildPartGeometry(small)));
    const [a] = measureParts([{ ...createPart('halo'), size: 1, position: [0, 0, 0] }]);
    const [b] = measureParts([{ ...createPart('halo'), size: 2, position: [0, 0, 0] }]);
    expect(b!.bounds.getSize(new Vector3()).x).toBeCloseTo(a!.bounds.getSize(new Vector3()).x * 2 - 2 * 0.06, 1);
  });

  it('measures bounds after position and scale, and skips hidden parts', () => {
    const halo = { ...createPart('halo'), size: 1, thickness: 0.05, position: [0, 1, 0] as [number, number, number], scale: 2 };
    const [m] = measureParts([halo, { ...createPart('cap'), visible: false }]);
    expect(measureParts([halo, { ...createPart('cap'), visible: false }])).toHaveLength(1);
    expect(m!.bounds.getSize(new Vector3()).x).toBeCloseTo(2.2, 1);
    expect(m!.bounds.getCenter(new Vector3()).y).toBeCloseTo(1, 1);
  });

  it('names repeated parts', () => {
    const first = createPart('horns');
    expect(createPart('horns', [first]).name).toBe('Horns 2');
  });
});

describe('limit checks', () => {
  const byId = (d: AccessoryDesign) => Object.fromEntries(runChecks(d).map((r) => [r.id, r]));

  it('a default cap on the hat attachment passes', () => {
    const results = runChecks(design([createPart('cap')]));
    expect(overallStatus(results)).toBe('pass');
  });

  it('fails with no visible parts', () => {
    expect(runChecks(design([]))).toEqual([expect.objectContaining({ id: 'parts', status: 'fail' })]);
  });

  it('fails a hat that is wider than 3 studs and explains why', () => {
    const c = byId(design([{ ...createPart('halo'), size: 3, scale: 1.5 }]));
    expect(c.size?.status).toBe('fail');
    expect(c.size?.detail).toMatch(/studs wide \(a Hat may be 3\)/);
  });

  it('warns about a hat floating above the head', () => {
    const c = byId(design([{ ...createPart('halo'), position: [0, 1.5, 0] }]));
    expect(c.head?.status).toBe('warn');
    expect(byId(design([createPart('cap')])).head?.status).toBe('pass');
  });

  it('warns near and fails over the 4,000-triangle limit', () => {
    const heavy = { ...createPart('wings'), count: 8 };
    const tris = measureParts([heavy])[0]!.triangles;
    const n = Math.ceil((MAX_TRIANGLES + 1) / tris);
    const parts = Array.from({ length: n }, () => ({ ...heavy, position: [0, 0, 0] as [number, number, number] }));
    expect(byId(design(parts, 'BodyBackAttachment')).triangles?.status).toBe('fail');
    const exact = { id: 'a', triangles: 3700, openEdges: 0, nonManifoldEdges: 0, bounds: new Box3(new Vector3(-0.1, -0.1, -0.1), new Vector3(0.1, 0.1, 0.1)) };
    expect(runChecks(design([heavy], 'BodyBackAttachment'), [exact]).find((r) => r.id === 'triangles')?.status).toBe('warn');
  });

  it('warns about emissive upload fees and keeps the texture check honest', () => {
    const c = byId(design([{ ...createPart('halo'), material: 'emissive' }]));
    expect(c.emissive?.status).toBe('warn');
    expect(c.emissive?.detail).toMatch(/500 Robux/);
    expect(c.texture?.detail).toMatch(/2048×2048/);
  });

  it('uses the off-centre waist box (1.5 up, 2 down)', () => {
    const at = (y: number) => byId(design([{ ...createPart('halo'), size: 0.5, position: [0, y, 0] }], 'WaistFrontAttachment')).size?.status;
    expect(at(-1.6)).not.toBe('fail');
    expect(at(1.6)).toBe('fail');
  });

  it('every attachment has a usable box', () => {
    for (const a of ATTACHMENT_LIST) for (const axis of ['x', 'y', 'z'] as const) expect(a.box[axis][0]).toBeLessThan(0);
  });
});

describe('GLB export', () => {
  it('joins visible parts into one geometry with UVs and no vertex colours', () => {
    const d = design([createPart('cap'), createPart('crown'), { ...createPart('halo'), visible: false }]);
    const geo = buildAccessoryGeometry(d)!;
    const expected = measureParts(d.parts).reduce((n, m) => n + m.triangles, 0);
    expect(triangleCount(geo)).toBe(expected);
    expect(Object.keys(geo.attributes).sort()).toEqual(['normal', 'position', 'uv']);
    expect(edgeReport(geo).openEdges).toBe(0);
    expect(buildAccessoryGeometry(design([]))).toBeNull();
  });

  it('writes one mesh named Handle with a base-colour texture, matching the checks', async () => {
    const d = design([createPart('cap'), { ...createPart('halo'), material: 'emissive' }]);
    const blob = await exportAccessoryGlb(d);
    expect(blob.type).toBe('model/gltf-binary');
    const buf = await blob.arrayBuffer();
    expect(readGlbHeader(buf)).toEqual({ magic: 'glTF', version: 2, length: buf.byteLength });
    const view = new DataView(buf);
    expect(view.getUint32(16, true)).toBe(0x4e4f534a);
    const json = readGlbJson(buf) as unknown as Gltf;
    expect(json.meshes).toHaveLength(1);
    expect(json.meshes[0]!.name).toBe('Handle');
    expect(json.nodes).toEqual([{ name: 'Handle', mesh: 0 }]);
    const prim = json.meshes[0]!.primitives[0]!;
    expect(Object.keys(prim.attributes).sort()).toEqual(['NORMAL', 'POSITION', 'TEXCOORD_0']);
    expect(json.accessors[prim.indices]!.count / 3).toBe(measureParts(d.parts).reduce((n, m) => n + m.triangles, 0));
    const mat = json.materials[0]!;
    expect(mat.pbrMetallicRoughness.baseColorTexture).toEqual({ index: 0 });
    expect(mat.emissiveTexture).toEqual({ index: 1 });
    expect(json.images).toHaveLength(2);
    // The base colour is a PNG of at most 1024 × 1024.
    const bv = json.bufferViews[json.images[0]!.bufferView!]!;
    const binStart = 20 + view.getUint32(12, true) + 8;
    const png = new Uint8Array(buf, binStart + bv.byteOffset, bv.byteLength);
    expect([...png.slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect(pngSize(png).width).toBeLessThanOrEqual(1024);
  });

  it('also writes a self-contained .gltf', async () => {
    const text = await (await exportAccessoryGltf(design([createPart('cap')]))).text();
    const json = JSON.parse(text) as Gltf;
    expect(json.meshes[0]!.name).toBe('Handle');
    expect(json.images[0]!.uri).toMatch(/^data:image\/png;base64,/);
    expect(json.materials[0]!.emissiveTexture).toBeUndefined();
  });

  it('refuses to export nothing', async () => {
    await expect(exportAccessoryGlb(design([]))).rejects.toThrow(/Nothing to export/);
  });

  it('makes safe file names', () => {
    expect(glbFileName('  Cool hat!! v2 ')).toBe('Cool-hat-v2.glb');
    expect(glbFileName('***')).toBe('accessory.glb');
    expect(gltfFileName('Hat')).toBe('Hat.gltf');
  });
});

describe('texture atlas', () => {
  it('gives every part its own island, ATLAS_PADDING apart, inside the smallest fitting square', () => {
    const kinds = ['solid', 'hair', 'aura', 'solid', 'hair', 'hair', 'aura', 'solid', 'hair', 'hair', 'aura', 'solid'] as const;
    const { size, islands } = layoutAtlas([...kinds]);
    expect(size).toBeLessThanOrEqual(1024);
    expect(islands).toHaveLength(kinds.length);
    for (const [i, a] of islands.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(ATLAS_PADDING);
      expect(a.y).toBeGreaterThanOrEqual(ATLAS_PADDING);
      expect(a.x + a.w).toBeLessThanOrEqual(size - ATLAS_PADDING);
      expect(a.y + a.h).toBeLessThanOrEqual(size - ATLAS_PADDING);
      for (const b of islands.slice(i + 1)) expect(islandsOverlap(a, b)).toBe(false);
    }
    expect(layoutAtlas(['solid']).size).toBe(256);
  });

  it('puts every UV of a part inside its own island', () => {
    const d = design([createPart('cap'), createPart('crown')]);
    const baked = bakeAccessory(d)!;
    const uv = baked.geometry.getAttribute('uv');
    const capVerts = buildPartGeometry(d.parts[0]!).getAttribute('position').count;
    const inside = (i: number, k: number) => {
      const is = baked.layout.islands[k]!;
      const x = uv.getX(i) * baked.layout.size;
      const y = uv.getY(i) * baked.layout.size;
      return x >= is.x && x <= is.x + is.w && y >= is.y && y <= is.y + is.h;
    };
    for (let i = 0; i < uv.count; i++) expect(inside(i, i < capVerts ? 0 : 1)).toBe(true);
  });
});

describe('undo stack', () => {
  it('coalesces rapid changes with the same key and undoes/redoes', () => {
    let t = 0;
    const s = new UndoStack<number>(() => t);
    s.record(0, 'a');
    t = 100;
    s.record(1, 'a');
    t = 2000;
    s.record(2, 'a');
    expect(s.undo(3)).toBe(2);
    expect(s.undo(2)).toBe(0);
    expect(s.undo(0)).toBeNull();
    expect(s.redo(0)).toBe(2);
    s.record(2, 'b');
    expect(s.canRedo).toBe(false);
  });
});
