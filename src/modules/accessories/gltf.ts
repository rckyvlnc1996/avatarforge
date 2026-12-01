/**
 * A minimal glTF 2.0 writer for one textured mesh: exactly what a rigid Roblox accessory needs and nothing else
 * (one node and one mesh named "Handle", POSITION / NORMAL / TEXCOORD_0, triangle indices, one material with a
 * base-colour texture and an optional emissive mask; no vertex colours, cameras, lights or animations).
 * Binary (.glb) or text (.gltf with the buffer and images embedded as data URIs).
 */

export interface GltfMesh {
  name: string;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
}

export interface GltfTextures {
  /** PNG bytes of the base colour (sRGB). */
  baseColor: Uint8Array;
  /** PNG bytes of the greyscale emissive mask, if anything glows. */
  emissiveMask?: Uint8Array;
}

const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;
const LINEAR = 9729;
const LINEAR_MIPMAP_LINEAR = 9987;
const CLAMP_TO_EDGE = 33071;

const pad4 = (n: number) => (n + 3) & ~3;

function minMax(a: Float32Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = a[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return { min, max };
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

interface Built {
  json: Record<string, unknown>;
  bin: Uint8Array;
}

function build(mesh: GltfMesh, tex: GltfTextures, embed: boolean): Built {
  const chunks: { bytes: Uint8Array; target?: number }[] = [
    { bytes: new Uint8Array(mesh.positions.buffer, mesh.positions.byteOffset, mesh.positions.byteLength), target: ARRAY_BUFFER },
    { bytes: new Uint8Array(mesh.normals.buffer, mesh.normals.byteOffset, mesh.normals.byteLength), target: ARRAY_BUFFER },
    { bytes: new Uint8Array(mesh.uvs.buffer, mesh.uvs.byteOffset, mesh.uvs.byteLength), target: ARRAY_BUFFER },
    { bytes: new Uint8Array(mesh.indices.buffer, mesh.indices.byteOffset, mesh.indices.byteLength), target: ELEMENT_ARRAY_BUFFER },
  ];
  const images = [tex.baseColor, ...(tex.emissiveMask ? [tex.emissiveMask] : [])];
  if (!embed) for (const png of images) chunks.push({ bytes: png });
  let length = 0;
  const bufferViews = chunks.map((c) => {
    const view: Record<string, number> = { buffer: 0, byteOffset: length, byteLength: c.bytes.byteLength };
    if (c.target) view.target = c.target;
    length = pad4(length + c.bytes.byteLength);
    return view;
  });
  const bin = new Uint8Array(length);
  chunks.forEach((c, i) => bin.set(c.bytes, bufferViews[i]!.byteOffset!));

  const vertexCount = mesh.positions.length / 3;
  const { min, max } = minMax(mesh.positions);
  const material: Record<string, unknown> = {
    name: 'HandleMaterial',
    pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 },
  };
  if (tex.emissiveMask) {
    material.emissiveTexture = { index: 1 };
    material.emissiveFactor = [1, 1, 1];
  }
  const json: Record<string, unknown> = {
    asset: { version: '2.0', generator: 'AvatarForge 3D Accessory Studio' },
    scene: 0,
    scenes: [{ name: 'Accessory', nodes: [0] }],
    nodes: [{ name: mesh.name, mesh: 0 }],
    meshes: [{ name: mesh.name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [material],
    // Mipmaps stay on (Roblox builds its own anyway); the atlas's 16 px padding + edge dilation keeps islands apart.
    samplers: [{ magFilter: LINEAR, minFilter: LINEAR_MIPMAP_LINEAR, wrapS: CLAMP_TO_EDGE, wrapT: CLAMP_TO_EDGE }],
    textures: images.map((_, i) => ({ sampler: 0, source: i })),
    images: images.map((png, i) => (embed ? { mimeType: 'image/png', uri: `data:image/png;base64,${toBase64(png)}` } : { mimeType: 'image/png', bufferView: 4 + i })),
    accessors: [
      { bufferView: 0, componentType: FLOAT, count: vertexCount, type: 'VEC3', min, max },
      { bufferView: 1, componentType: FLOAT, count: vertexCount, type: 'VEC3' },
      { bufferView: 2, componentType: FLOAT, count: vertexCount, type: 'VEC2' },
      { bufferView: 3, componentType: mesh.indices instanceof Uint16Array ? UNSIGNED_SHORT : UNSIGNED_INT, count: mesh.indices.length, type: 'SCALAR' },
    ],
    bufferViews,
    buffers: [embed ? { byteLength: length, uri: `data:application/octet-stream;base64,${toBase64(bin)}` } : { byteLength: length }],
  };
  return { json, bin };
}

/** Binary glTF: header, JSON chunk (space-padded), BIN chunk (zero-padded). */
export function writeGlb(mesh: GltfMesh, tex: GltfTextures): ArrayBuffer {
  const { json, bin } = build(mesh, tex, false);
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = pad4(text.length);
  const binLen = pad4(bin.length);
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); // "glTF"
  v.setUint32(4, 2, true);
  v.setUint32(8, total, true);
  v.setUint32(12, jsonLen, true);
  v.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(text, 20);
  for (let i = 20 + text.length; i < 20 + jsonLen; i++) out[i] = 0x20;
  const b = 20 + jsonLen;
  v.setUint32(b, binLen, true);
  v.setUint32(b + 4, 0x004e4942, true); // "BIN\0"
  out.set(bin, b + 8);
  return out.buffer;
}

/** Text glTF with everything embedded (one self-contained .gltf file). */
export function writeGltfJson(mesh: GltfMesh, tex: GltfTextures): string {
  return JSON.stringify(build(mesh, tex, true).json);
}

/** The JSON chunk of a GLB (tests and sanity checks). */
export function readGlbJson(buffer: ArrayBuffer): Record<string, unknown> {
  const view = new DataView(buffer);
  const len = view.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len))) as Record<string, unknown>;
}
