import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { readGlbJson } from '../accessories/gltf';
import { buildRig, DEFAULT_DIMS } from '../avatar-preview/rig';
import { R15_ATTACHMENT_CHECKLIST, sizeChecks } from './checklist';
import {
  applyPreset,
  BODY_DOC_VERSION,
  BODY_PRESETS,
  clampShape,
  DEFAULT_SHAPE,
  dimsFromShape,
  LIMB_RANGES,
  migrateBody,
  mirrorRightToLeft,
  newBodyDesign,
  setLimb,
  SHAPE_RANGES,
} from './design';
import { bodyFileName, buildBodyGltf, R15_PART_NAMES, writeBodyGlb } from './glb';
import { deleteBody, getBody, listBodies, putBody } from './store';

describe('body design', () => {
  it('the classic shape is exactly the preview avatar', () => {
    expect(dimsFromShape(DEFAULT_SHAPE)).toEqual(DEFAULT_DIMS);
  });

  it('every preset is valid, inside the ranges and distinct', () => {
    expect(new Set(BODY_PRESETS.map((p) => p.id)).size).toBe(BODY_PRESETS.length);
    for (const p of BODY_PRESETS) {
      expect(clampShape(p.shape), p.id).toEqual(p.shape);
      expect(sizeChecks(newBodyDesign('x', p)).every((c) => c.ok), p.id).toBe(true);
    }
    const animal = BODY_PRESETS.find((p) => p.id === 'animal')!;
    expect(animal.addons).toContain('cat-ears');
  });

  it('clamps shape values to the Roblox part boxes', () => {
    const s = clampShape({ headWidth: 9, torsoHeight: 0.1, rightArm: { length: 99, thickness: -1 }, bevel: 'x' });
    expect(s.headWidth).toBe(SHAPE_RANGES.headWidth.max);
    expect(s.torsoHeight).toBe(SHAPE_RANGES.torsoHeight.min);
    expect(s.rightArm).toEqual({ length: LIMB_RANGES.length.max, thickness: LIMB_RANGES.thickness.min });
    expect(s.bevel).toBe(0);
  });

  it('symmetry moves both sides; without it one side', () => {
    const both = setLimb(DEFAULT_SHAPE, 'Arm', 'right', 'length', 3, true);
    expect(both.leftArm.length).toBe(3);
    expect(both.rightArm.length).toBe(3);
    const one = setLimb(DEFAULT_SHAPE, 'Leg', 'left', 'thickness', 1.5, false);
    expect(one.leftLeg.thickness).toBe(1.5);
    expect(one.rightLeg.thickness).toBe(1);
    expect(mirrorRightToLeft({ ...one, rightLeg: { length: 2.5, thickness: 0.5 } }).leftLeg).toEqual({ length: 2.5, thickness: 0.5 });
  });

  it('presets keep the name and clothing', () => {
    const doc = { ...newBodyDesign('Mine'), wear: { shirtId: 's', pantsId: null, tshirtId: null } };
    const robot = applyPreset(doc, BODY_PRESETS.find((p) => p.id === 'robot')!);
    expect(robot.name).toBe('Mine');
    expect(robot.wear.shirtId).toBe('s');
    expect(robot.skin).toBe('#a3a2a5');
  });

  it('migrateBody repairs old or broken documents', () => {
    expect(migrateBody(null)).toBeNull();
    expect(migrateBody({ name: 'no id' })).toBeNull();
    const m = migrateBody({ id: 'a', shape: { torsoWidth: 50 }, skin: 'red', addons: ['tail', 'wings', 'tail'], wear: { shirtId: 3 } })!;
    expect(m.version).toBe(BODY_DOC_VERSION);
    expect(m.shape.torsoWidth).toBe(4);
    expect(m.skin).toBe('#e0ac69');
    expect(m.addons).toEqual(['tail']);
    expect(m.wear).toEqual({ shirtId: null, pantsId: null, tshirtId: null });
    expect(m.symmetry).toBe(true);
    const fresh = newBodyDesign('Hero', BODY_PRESETS[2]);
    expect(migrateBody(JSON.parse(JSON.stringify(fresh)))).toEqual(fresh);
  });
});

describe('body storage (own IndexedDB database)', () => {
  it('saves, lists, reloads and deletes', async () => {
    const a = await putBody(newBodyDesign('One'));
    const b = await putBody(newBodyDesign('Two', BODY_PRESETS[1]));
    expect((await listBodies()).map((d) => d.id)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect((await getBody(b.id))?.shape).toEqual(b.shape);
    await deleteBody(a.id);
    expect(await getBody(a.id)).toBeNull();
  });
});

describe('GLB export', () => {
  const nodes = (json: Record<string, unknown>) => json.nodes as { name: string; mesh: number; translation: number[] }[];

  it('has one node and mesh per R15 part, named like Roblox', () => {
    const doc = newBodyDesign('Tank', BODY_PRESETS.find((p) => p.id === 'tank'));
    const buf = writeBodyGlb(doc);
    const json = readGlbJson(buf);
    const names = nodes(json).map((n) => n.name);
    expect(names.sort()).toEqual([...R15_PART_NAMES].sort());
    expect((json.meshes as { name: string }[]).map((m) => m.name).sort()).toEqual([...R15_PART_NAMES].sort());
    expect(new DataView(buf).getUint32(0, true)).toBe(0x46546c67);
    expect(JSON.stringify(json.asset)).toMatch(/Not a Marketplace body/);
    expect(R15_ATTACHMENT_CHECKLIST.map((r) => r.part).sort()).toEqual([...R15_PART_NAMES].sort());
  });

  it('places parts where the preview draws them and flips V for glTF', () => {
    const doc = newBodyDesign('Lanky', BODY_PRESETS.find((p) => p.id === 'lanky'));
    const { json, bin } = buildBodyGltf(doc);
    const pieces = buildRig('R15', dimsFromShape(doc.shape));
    for (const p of pieces) expect(nodes(json).find((n) => n.name === p.name)!.translation).toEqual(p.position);
    // UVs of the head's front face: the preview has v = 1 at the top, glTF v = 0.
    const head = nodes(json).find((n) => n.name === 'Head')!;
    const mesh = (json.meshes as { primitives: { attributes: { TEXCOORD_0: number } }[] }[])[head.mesh]!;
    const acc = (json.accessors as { bufferView: number }[])[mesh.primitives[0]!.attributes.TEXCOORD_0]!;
    const view = (json.bufferViews as { byteOffset: number; byteLength: number }[])[acc.bufferView]!;
    const uv = new Float32Array(bin.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
    expect([uv[0], uv[1]]).toEqual([0, 0]);
  });

  it('uses textures only when clothing is worn', () => {
    const doc = newBodyDesign('Plain');
    expect(buildBodyGltf(doc).json.images).toBeUndefined();
    const withShirt = buildBodyGltf(doc, { upper: new Uint8Array([137, 80, 78, 71]) }).json;
    expect((withShirt.images as unknown[]).length).toBe(1);
    expect((withShirt.materials as { name: string }[]).map((m) => m.name)).toEqual(['Skin', 'Clothing_upper']);
  });

  it('makes safe file names', () => {
    expect(bodyFileName('  My Hero!! ')).toBe('My-Hero.glb');
    expect(bodyFileName('***')).toBe('character.glb');
  });
});
