import { buildRig, HEAD_TEXTURE_SIZE, type TextureSlot } from '../avatar-preview/rig';
import { buildBevelBox } from '../avatar-preview/uv';
import { TEX_H, TEX_W } from '../avatar-preview/compose';
import { dimsFromShape, type BodyDesign } from './design';

/**
 * GLB export of a Body Morph Studio character: one node + mesh per R15 body part, named like Roblox's R15 parts
 * (Head, UpperTorso, LowerTorso, LeftUpperArm, …), each placed at its spot on the body. Clothing pictures (when worn)
 * go in as three textures (torso+arms, legs, head) using the same per-part UV mapping as the 3D preview; faces without
 * clothing use a plain skin-colour material. No bones, attachments, cages or Humanoid: see BODY_EXPORT_NOTE.
 */

export const BODY_EXPORT_NOTE =
  'For use in your own games (e.g. as a StarterCharacter after rigging in Studio). Not a Marketplace body: publishing avatar bodies needs rigging, cages and Roblox’s bundle requirements.';

/** Roblox's 15 R15 body parts, in the order the file lists them. */
export const R15_PART_NAMES = [
  'Head',
  'UpperTorso',
  'LowerTorso',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
] as const;

/** PNG bytes of the composed clothing pictures, per texture slot (any may be missing). */
export type BodyTextures = Partial<Record<TextureSlot, Uint8Array>>;

const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const pad4 = (n: number) => (n + 3) & ~3;

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexToLinear(hex: string): [number, number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255), 1];
}

const SLOTS: TextureSlot[] = ['upper', 'legs', 'head'];

/** Builds the glTF JSON and binary buffer. */
export function buildBodyGltf(design: BodyDesign, textures: BodyTextures = {}, name = 'Character'): { json: Record<string, unknown>; bin: Uint8Array } {
  const pieces = buildRig('R15', dimsFromShape(design.shape));
  const chunks: { bytes: Uint8Array; target?: number }[] = [];
  const accessors: Record<string, unknown>[] = [];
  const addChunk = (bytes: Uint8Array, target?: number) => {
    chunks.push(target ? { bytes, target } : { bytes });
    return chunks.length - 1;
  };
  const addAccessor = (a: Record<string, unknown>) => {
    accessors.push(a);
    return accessors.length - 1;
  };

  // Materials: 0 = skin, then one per slot that has a texture.
  const materials: Record<string, unknown>[] = [{ name: 'Skin', pbrMetallicRoughness: { baseColorFactor: hexToLinear(design.skin), metallicFactor: 0, roughnessFactor: 0.8 } }];
  const images: Record<string, unknown>[] = [];
  const slotMaterial: Partial<Record<TextureSlot, number>> = {};
  for (const slot of SLOTS) {
    const png = textures[slot];
    if (!png) continue;
    images.push({ mimeType: 'image/png', bufferView: addChunk(png), name: `${slot}-clothing` });
    materials.push({ name: `Clothing_${slot}`, pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: 0.8 } });
    slotMaterial[slot] = materials.length - 1;
  }

  const meshes: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [];
  for (const p of pieces) {
    const head = p.slot === 'head';
    const data = buildBevelBox(p.size, p.faces, head ? { texW: HEAD_TEXTURE_SIZE, texH: HEAD_TEXTURE_SIZE } : { texW: TEX_W, texH: TEX_H, inset: 0.5 }, design.shape.bevel);
    const positions = Float32Array.from(data.positions);
    const normals = Float32Array.from(data.normals);
    // The preview's UVs are for flipped textures (v = 1 at the top of the picture); glTF puts v = 0 at the top.
    const uvs = Float32Array.from(data.uvs, (v, i) => (i % 2 === 1 ? 1 - v : v));
    const count = positions.length / 3;
    const min = [-p.size[0] / 2, -p.size[1] / 2, -p.size[2] / 2];
    const max = [p.size[0] / 2, p.size[1] / 2, p.size[2] / 2];
    const pos = addAccessor({ bufferView: addChunk(new Uint8Array(positions.buffer), ARRAY_BUFFER), componentType: FLOAT, count, type: 'VEC3', min, max });
    const nrm = addAccessor({ bufferView: addChunk(new Uint8Array(normals.buffer), ARRAY_BUFFER), componentType: FLOAT, count, type: 'VEC3' });
    const uv = addAccessor({ bufferView: addChunk(new Uint8Array(uvs.buffer), ARRAY_BUFFER), componentType: FLOAT, count, type: 'VEC2' });
    const primitives = data.groups.map((g) => {
      const idx = Uint16Array.from(data.indices.slice(g.start, g.start + g.count));
      const indices = addAccessor({ bufferView: addChunk(new Uint8Array(idx.buffer), ELEMENT_ARRAY_BUFFER), componentType: UNSIGNED_SHORT, count: idx.length, type: 'SCALAR' });
      const material = g.materialIndex === 0 ? (slotMaterial[p.slot] ?? 0) : 0;
      return { attributes: { POSITION: pos, NORMAL: nrm, TEXCOORD_0: uv }, indices, material, mode: 4 };
    });
    meshes.push({ name: p.name, primitives });
    nodes.push({ name: p.name, mesh: meshes.length - 1, translation: [...p.position] });
  }

  let length = 0;
  const bufferViews = chunks.map((c) => {
    const view: Record<string, number> = { buffer: 0, byteOffset: length, byteLength: c.bytes.byteLength };
    if (c.target) view.target = c.target;
    length = pad4(length + c.bytes.byteLength);
    return view;
  });
  const bin = new Uint8Array(length);
  chunks.forEach((c, i) => bin.set(c.bytes, bufferViews[i]!.byteOffset!));

  const json: Record<string, unknown> = {
    asset: { version: '2.0', generator: 'AvatarForge Body Morph Studio', extras: { note: BODY_EXPORT_NOTE } },
    scene: 0,
    scenes: [{ name, nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  };
  if (images.length) {
    json.images = images;
    json.samplers = [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }];
    json.textures = images.map((_, i) => ({ sampler: 0, source: i }));
  }
  return { json, bin };
}

/** Binary glTF: header, JSON chunk (space-padded), BIN chunk (zero-padded). */
export function writeBodyGlb(design: BodyDesign, textures: BodyTextures = {}, name?: string): ArrayBuffer {
  const { json, bin } = buildBodyGltf(design, textures, name);
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = pad4(text.length);
  const binLen = pad4(bin.length);
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, total, true);
  v.setUint32(12, jsonLen, true);
  v.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  for (let i = 20 + text.length; i < 20 + jsonLen; i++) out[i] = 0x20;
  const b = 20 + jsonLen;
  v.setUint32(b, binLen, true);
  v.setUint32(b + 4, 0x004e4942, true);
  out.set(bin, b + 8);
  return out.buffer;
}

export function bodyFileName(name: string): string {
  const base = name
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'character'}.glb`;
}

/** Overall size of the character (studs) for the export checks. */
export function bodyExtents(design: BodyDesign): { width: number; height: number; depth: number } {
  const pieces = buildRig('R15', dimsFromShape(design.shape));
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = 0;
  let maxD = 0;
  for (const p of pieces) {
    minX = Math.min(minX, p.position[0] - p.size[0] / 2);
    maxX = Math.max(maxX, p.position[0] + p.size[0] / 2);
    maxY = Math.max(maxY, p.position[1] + p.size[1] / 2);
    maxD = Math.max(maxD, p.size[2]);
  }
  return { width: maxX - minX, height: maxY, depth: maxD };
}
