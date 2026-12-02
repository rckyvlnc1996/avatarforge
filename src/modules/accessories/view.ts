import { Box3, Box3Helper, BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, Raycaster, SRGBColorSpace, Vector2, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, MeshBasicMaterial } from 'three';
import { composeLegs, composeUpper, drawHead, TEX_H, TEX_W } from '../avatar-preview/compose';
import { HEAD_TEXTURE_SIZE } from '../avatar-preview/rig';
import { AvatarScene } from '../avatar-preview/scene';
import { isAuraKind, isHairKind, type AccessoryDesign, type AccessoryMaterial, type AccessoryPart } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { AURA_TONE, auraVertexColors, glowMid } from './aura';
import { HAIR_TONE, hairVertexColors } from './hair';
import { buildPartGeometry, partMatrix } from './parts';
import { paintBox, paintedPixels, paintPixel, paintPreviewGeometry, pointUv, triangleSide } from './paint';
import { boxUv, patternPixels } from './pattern';

/** Side of a part's preview pattern texture (px). */
const PATTERN_TEX = 128;
/** Side of one box side's cell in a painted part's preview texture (px; the texture is 3 × 2 cells). */
const PAINT_CELL = 128;

/** Where a finger touched a part: box side and paint pixel. */
export interface PaintHit {
  side: number;
  x: number;
  y: number;
}

/** The part's preview geometry: solid kinds also get box-projected pattern UVs (pattern.ts), painted ones per-side cell UVs (paint.ts). */
function previewGeometry(part: AccessoryPart): BufferGeometry {
  const geo = buildPartGeometry(part);
  if (part.paint && !isHairKind(part.kind) && !isAuraKind(part.kind)) {
    const sided = paintPreviewGeometry(geo, PAINT_CELL).geometry;
    geo.dispose();
    return sided;
  }
  if (!isHairKind(part.kind) && !isAuraKind(part.kind)) geo.setAttribute('uv', new Float32BufferAttribute(boxUv(geo), 2));
  return geo;
}

const SKIN = '#e0ac69';
/** Low-end phones: never render above 1.5× (the avatar scene allows 2×). */
const MAX_PIXEL_RATIO = 1.5;

const MATERIAL: Record<AccessoryMaterial, { roughness: number; metalness: number; emissive: number }> = {
  matte: { roughness: 0.9, metalness: 0, emissive: 0 },
  gloss: { roughness: 0.22, metalness: 0, emissive: 0 },
  metal: { roughness: 0.32, metalness: 0.75, emissive: 0 },
  emissive: { roughness: 0.6, metalness: 0, emissive: 0.9 },
  sheen: { roughness: 0.48, metalness: 0.06, emissive: 0 },
};

/** Camera framing for hair: the head and shoulders, close up. */
const HAIR_FOCUS = { y: 4.35, distance: 5.2 };
/** Camera framing for auras: the whole avatar and the space around it. */
export const AURA_FOCUS = { y: 2.9, distance: 13 };

/**
 * A preview part's material colour and emissive (linear, like everything three.js renders). Hex strings are sRGB and
 * `new Color(hex)` already converts them to linear (ColorManagement is on), so they're used as is: no second
 * conversion. Hair and auras take their colours from vertex colours (also linear), so their base colour is white.
 */
export function partMaterialColors(design: AccessoryDesign, part: AccessoryPart, tint: 'solid' | 'hair' | 'aura'): { color: Color; emissive: Color } {
  const color = tint === 'solid' ? new Color(design.palette[part.colorRole]) : new Color(1, 1, 1);
  // Emissive can't follow vertex colours, so a glowing aura gets a soft, static tint between core and edge.
  const glow = tint === 'hair' ? new Color(design.hairColor.root) : tint === 'aura' ? new Color(glowMid(design.glowColor)).multiplyScalar(0.6) : color.clone();
  return { color, emissive: glow.multiplyScalar(MATERIAL[part.material].emissive) };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

interface PartMesh {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  shapeKey: string;
  /** Hair and aura parts: the colours their vertex colours were made from. */
  colorKey: string;
  /** Patterned parts: what the texture was painted from ('' = no texture). */
  patternKey: string;
  texture: DataTexture | null;
}

const shapeKey = (p: AccessoryPart) => `${p.paint ? 'P' : ''}|${p.kind}|${p.size}|${p.curve}|${p.count}|${p.thickness}|${p.hair ? JSON.stringify(p.hair) : ''}|${p.aura ? JSON.stringify(p.aura) : ''}`;

/**
 * The studio's 3D view: the avatar-preview scene (plain avatar) plus the accessory, attached at the chosen point.
 * Rebuilds a part's geometry only when its shape sliders change; everything is disposed in dispose().
 */
export class AccessoryView {
  readonly scene: AvatarScene;
  private readonly root = new Group();
  private readonly parts = new Map<string, PartMesh>();
  private readonly marker: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly limitBox = new Box3();
  private readonly limitHelper: Box3Helper;
  private readonly selectBox = new Box3();
  private readonly selectHelper: Box3Helper;
  private readonly sources: HTMLCanvasElement[];
  private attachment: AccessoryDesign['attachment'] | null = null;
  /** Hair part being edited (or the number of hair parts), to frame the head once when hair editing starts. */
  private hairFocus = '';
  /** Number of aura parts last framed (adding the first aura frames the whole avatar). */
  private auraCount = 0;

  constructor(target: HTMLCanvasElement) {
    const upper = canvas(TEX_W, TEX_H);
    const legs = canvas(TEX_W, TEX_H);
    const head = canvas(HEAD_TEXTURE_SIZE, HEAD_TEXTURE_SIZE);
    this.sources = [upper, legs, head];
    const u = upper.getContext('2d');
    const l = legs.getContext('2d');
    const h = head.getContext('2d');
    if (u) composeUpper(u, SKIN, {});
    if (l) composeLegs(l, SKIN, {});
    if (h) drawHead(h, SKIN);
    this.scene = new AvatarScene(target, { upper, legs, head }, { transparent: true });
    this.scene.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    this.scene.setSkin(SKIN);
    this.scene.setLighting('studio');
    this.scene.updateTextures();
    this.marker = new Mesh(new SphereGeometry(0.06, 10, 6), new MeshBasicMaterial({ color: 0xfde68a, depthTest: false }));
    this.marker.renderOrder = 2;
    this.limitHelper = new Box3Helper(this.limitBox, new Color(0xa855f7));
    this.selectHelper = new Box3Helper(this.selectBox, new Color(0xfde68a));
    this.root.add(this.marker);
    this.scene.addObject(this.root);
    this.scene.addObject(this.limitHelper);
    this.scene.addObject(this.selectHelper);
  }

  /** Shows the design; `selectedId` gets a yellow box. */
  setDesign(design: AccessoryDesign, selectedId: string | null, showLimit: boolean) {
    const att = ATTACHMENTS[design.attachment];
    this.root.position.set(...att.position);
    if (this.attachment !== design.attachment) {
      this.attachment = design.attachment;
      this.scene.focusHeight(att.focusY, design.attachment === 'BodyBackAttachment' ? 12 : 8);
    }
    // Editing hair: frame the head (once per selected hair part / added hair part, so zooming by hand still works).
    const hairParts = design.parts.filter((p) => isHairKind(p.kind));
    const selectedHair = hairParts.find((p) => p.id === selectedId);
    const focus = hairParts.length ? `${selectedHair?.id ?? ''}|${hairParts.length}` : '';
    if (focus !== this.hairFocus) {
      if (focus && (selectedHair || focus.split('|')[1] !== this.hairFocus.split('|')[1])) this.scene.focusHeight(HAIR_FOCUS.y, HAIR_FOCUS.distance);
      this.hairFocus = focus;
    }
    const auraCount = design.parts.filter((p) => isAuraKind(p.kind)).length;
    if (auraCount > this.auraCount) this.scene.focusHeight(AURA_FOCUS.y, AURA_FOCUS.distance);
    this.auraCount = auraCount;
    const hairKey = JSON.stringify(design.hairColor);
    const glowKey = JSON.stringify(design.glowColor);
    const keep = new Set<string>();
    for (const part of design.parts) {
      keep.add(part.id);
      let entry = this.parts.get(part.id);
      const key = shapeKey(part);
      if (!entry) {
        const mesh = new Mesh(previewGeometry(part), new MeshStandardMaterial());
        mesh.matrixAutoUpdate = false;
        entry = { mesh, shapeKey: key, colorKey: '', patternKey: '', texture: null };
        this.parts.set(part.id, entry);
        this.root.add(mesh);
      } else if (entry.shapeKey !== key) {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = previewGeometry(part);
        entry.shapeKey = key;
        entry.colorKey = '';
      }
      const hair = entry.mesh.geometry.getAttribute(HAIR_TONE) !== undefined;
      const aura = entry.mesh.geometry.getAttribute(AURA_TONE) !== undefined;
      if (hair && entry.colorKey !== hairKey) {
        entry.mesh.geometry.setAttribute('color', new Float32BufferAttribute(hairVertexColors(entry.mesh.geometry, design.hairColor), 3));
        entry.colorKey = hairKey;
      }
      if (aura && entry.colorKey !== glowKey) {
        entry.mesh.geometry.setAttribute('color', new Float32BufferAttribute(auraVertexColors(entry.mesh.geometry, design.glowColor), 3));
        entry.colorKey = glowKey;
      }
      const tinted = hair || aura;
      if (entry.mesh.material.vertexColors !== tinted) {
        entry.mesh.material.vertexColors = tinted;
        entry.mesh.material.needsUpdate = true;
      }
      const { mesh } = entry;
      mesh.visible = part.visible;
      mesh.matrix.copy(partMatrix(part));
      mesh.matrixWorldNeedsUpdate = true;
      const m = MATERIAL[part.material];
      const { color, emissive } = partMaterialColors(design, part, hair ? 'hair' : aura ? 'aura' : 'solid');
      const pattern = !hair && !aura ? part.pattern : undefined;
      const paint = !hair && !aura ? part.paint : undefined;
      const pKey = pattern || paint ? `${JSON.stringify(pattern ?? null)}|${paint ? paint.sides.join('/') : ''}|${design.palette[part.colorRole]}` : '';
      if (pKey !== entry.patternKey) {
        entry.texture?.dispose();
        entry.texture = null;
        if (paint) {
          const tex = new DataTexture(paintedPixels(part, design.palette[part.colorRole], PAINT_CELL), PAINT_CELL * 3, PAINT_CELL * 2);
          tex.colorSpace = SRGBColorSpace;
          // No mipmaps: they would blend neighbouring side cells.
          tex.generateMipmaps = false;
          tex.minFilter = LinearFilter;
          tex.needsUpdate = true;
          entry.texture = tex;
        } else if (pattern) {
          const tex = new DataTexture(patternPixels(pattern, design.palette[part.colorRole], PATTERN_TEX), PATTERN_TEX, PATTERN_TEX);
          tex.colorSpace = SRGBColorSpace;
          tex.generateMipmaps = true;
          tex.minFilter = LinearMipmapLinearFilter;
          tex.needsUpdate = true;
          entry.texture = tex;
        }
        mesh.material.map = entry.texture;
        mesh.material.needsUpdate = true;
        entry.patternKey = pKey;
      }
      // A texture carries the colours; white keeps them as they are.
      if (entry.texture) mesh.material.color.setRGB(1, 1, 1);
      else mesh.material.color.copy(color);
      mesh.material.roughness = m.roughness;
      mesh.material.metalness = m.metalness;
      mesh.material.emissive.copy(emissive);
    }
    for (const [id, entry] of this.parts) {
      if (keep.has(id)) continue;
      this.root.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      entry.mesh.material.dispose();
      entry.texture?.dispose();
      this.parts.delete(id);
    }

    this.root.updateMatrixWorld(true);
    const [ax, ay, az] = att.position;
    this.limitBox.set(new Vector3(att.box.x[0] + ax, att.box.y[0] + ay, att.box.z[0] + az), new Vector3(att.box.x[1] + ax, att.box.y[1] + ay, att.box.z[1] + az));
    this.limitHelper.visible = showLimit;
    const selected = selectedId ? this.parts.get(selectedId) : undefined;
    if (selected && selected.mesh.visible) {
      this.selectBox.setFromObject(selected.mesh);
      this.selectHelper.visible = true;
    } else {
      this.selectHelper.visible = false;
    }
    this.scene.requestRender();
  }

  /** The paint pixel of part `partId` under a point of the view (normalised device coordinates), or null on a miss. */
  paintHit(partId: string, ndcX: number, ndcY: number): PaintHit | null {
    const entry = this.parts.get(partId);
    if (!entry || !entry.mesh.visible) return null;
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(ndcX, ndcY), this.scene.viewCamera);
    const hit = ray.intersectObject(entry.mesh, false)[0];
    if (!hit || !hit.face) return null;
    const geo = entry.mesh.geometry;
    const side = triangleSide(geo, hit.face.a, hit.face.b, hit.face.c);
    const p = entry.mesh.worldToLocal(hit.point.clone());
    const [u, v] = pointUv(paintBox(geo), side, p.x, p.y, p.z);
    const [x, y] = paintPixel(u, v);
    return { side, x, y };
  }

  /** A transparent PNG of the avatar wearing the accessory, without the helper boxes. */
  async picture(): Promise<Blob> {
    const limit = this.limitHelper.visible;
    const select = this.selectHelper.visible;
    this.limitHelper.visible = false;
    this.selectHelper.visible = false;
    this.marker.visible = false;
    try {
      return await this.scene.screenshot();
    } finally {
      this.limitHelper.visible = limit;
      this.selectHelper.visible = select;
      this.marker.visible = true;
      this.scene.requestRender();
    }
  }

  dispose() {
    for (const entry of this.parts.values()) {
      entry.mesh.geometry.dispose();
      entry.mesh.material.dispose();
      entry.texture?.dispose();
    }
    this.parts.clear();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
    this.limitHelper.dispose();
    this.selectHelper.dispose();
    this.scene.dispose();
    for (const c of this.sources) {
      c.width = 0;
      c.height = 0;
    }
  }
}
