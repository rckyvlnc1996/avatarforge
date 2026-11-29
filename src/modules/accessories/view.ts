import { Box3, Box3Helper, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, MeshBasicMaterial } from 'three';
import { composeLegs, composeUpper, drawHead, TEX_H, TEX_W } from '../avatar-preview/compose';
import { HEAD_TEXTURE_SIZE } from '../avatar-preview/rig';
import { AvatarScene } from '../avatar-preview/scene';
import type { AccessoryDesign, AccessoryMaterial, AccessoryPart } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { buildPartGeometry, partMatrix } from './parts';

const SKIN = '#e0ac69';
/** Low-end phones: never render above 1.5× (the avatar scene allows 2×). */
const MAX_PIXEL_RATIO = 1.5;

const MATERIAL: Record<AccessoryMaterial, { roughness: number; metalness: number; emissive: number }> = {
  matte: { roughness: 0.9, metalness: 0, emissive: 0 },
  gloss: { roughness: 0.22, metalness: 0, emissive: 0 },
  metal: { roughness: 0.32, metalness: 0.75, emissive: 0 },
  emissive: { roughness: 0.6, metalness: 0, emissive: 0.9 },
};

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

interface PartMesh {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  shapeKey: string;
}

const shapeKey = (p: AccessoryPart) => `${p.kind}|${p.size}|${p.curve}|${p.count}|${p.thickness}`;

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
    const keep = new Set<string>();
    for (const part of design.parts) {
      keep.add(part.id);
      let entry = this.parts.get(part.id);
      const key = shapeKey(part);
      if (!entry) {
        const mesh = new Mesh(buildPartGeometry(part), new MeshStandardMaterial());
        mesh.matrixAutoUpdate = false;
        entry = { mesh, shapeKey: key };
        this.parts.set(part.id, entry);
        this.root.add(mesh);
      } else if (entry.shapeKey !== key) {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = buildPartGeometry(part);
        entry.shapeKey = key;
      }
      const { mesh } = entry;
      mesh.visible = part.visible;
      mesh.matrix.copy(partMatrix(part));
      mesh.matrixWorldNeedsUpdate = true;
      const color = new Color(design.palette[part.colorRole]);
      const m = MATERIAL[part.material];
      mesh.material.color.copy(color);
      mesh.material.roughness = m.roughness;
      mesh.material.metalness = m.metalness;
      mesh.material.emissive.copy(color).multiplyScalar(m.emissive);
    }
    for (const [id, entry] of this.parts) {
      if (keep.has(id)) continue;
      this.root.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      entry.mesh.material.dispose();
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
