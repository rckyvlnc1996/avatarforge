import { wearAccessory, type WornAccessory } from '../avatar-preview/accessoryObject';
import { composeLegs, composeUpper, drawHead, TEX_H, TEX_W, type Outfit } from '../avatar-preview/compose';
import { HEAD_TEXTURE_SIZE } from '../avatar-preview/rig';
import { AvatarScene } from '../avatar-preview/scene';
import { createPart, SUGGESTED_ATTACHMENT } from '../accessories/parts';
import { emptyAccessory } from '../core/schema';
import { dimsFromShape, type BodyAddon, type BodyDesign } from './design';
import type { BodyTextures } from './glb';

/** Low-end phones: never render above 1.5×. */
const MAX_PIXEL_RATIO = 1.5;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Add-on accessory (ears, horns, tail) in the skin colour with a soft accent. */
function addonObject(kind: BodyAddon, skin: string): WornAccessory | null {
  const design = emptyAccessory(SUGGESTED_ATTACHMENT[kind]);
  design.palette = { primary: skin, secondary: skin, accent: '#f9a8d4' };
  design.parts.push(createPart(kind));
  return wearAccessory(design);
}

function pngBytes(c: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject) : reject(new Error('Couldn’t encode the clothing picture.'))), 'image/png');
  });
}

/**
 * The Body Morph Studio's 3D view: the shared avatar scene (one WebGL context for the whole screen) with the
 * character's sizes, bevel, skin, worn clothing and add-ons. Geometry is rebuilt only when the shape changes;
 * dispose() frees everything.
 */
export class BodyView {
  readonly scene: AvatarScene;
  private readonly sources: { upper: HTMLCanvasElement; legs: HTMLCanvasElement; head: HTMLCanvasElement };
  private readonly addons = new Map<BodyAddon, WornAccessory>();
  private shapeKey = '';
  private textureKey = '';
  private addonSkin = '';
  private outfit: Outfit = {};

  constructor(target: HTMLCanvasElement) {
    this.sources = { upper: canvas(TEX_W, TEX_H), legs: canvas(TEX_W, TEX_H), head: canvas(HEAD_TEXTURE_SIZE, HEAD_TEXTURE_SIZE) };
    this.scene = new AvatarScene(target, this.sources, { transparent: true });
    this.scene.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    this.scene.setLighting('studio');
  }

  /** Shows the character. `outfit` holds the flattened clothing pictures (same object = no redraw). */
  setBody(doc: BodyDesign, outfit: Outfit, outfitKey: string) {
    const dims = dimsFromShape(doc.shape);
    const shapeKey = JSON.stringify(doc.shape);
    if (shapeKey !== this.shapeKey) {
      this.shapeKey = shapeKey;
      this.scene.setRig('R15', dims, doc.shape.bevel);
    }
    const textureKey = `${doc.skin}|${outfitKey}`;
    if (textureKey !== this.textureKey) {
      this.textureKey = textureKey;
      this.outfit = outfit;
      const u = this.sources.upper.getContext('2d');
      const l = this.sources.legs.getContext('2d');
      const h = this.sources.head.getContext('2d');
      if (u) composeUpper(u, doc.skin, outfit);
      if (l) composeLegs(l, doc.skin, outfit);
      if (h) drawHead(h, doc.skin);
      this.scene.setSkin(doc.skin);
      this.scene.updateTextures();
    }
    // Add-ons: rebuild when the list or the skin changes, refit to the body every time.
    if (this.addonSkin !== doc.skin) {
      this.addonSkin = doc.skin;
      for (const kind of [...this.addons.keys()]) this.removeAddon(kind);
    }
    for (const kind of [...this.addons.keys()]) if (!doc.addons.includes(kind)) this.removeAddon(kind);
    for (const kind of doc.addons) {
      if (this.addons.has(kind)) continue;
      const w = addonObject(kind, doc.skin);
      if (!w) continue;
      this.addons.set(kind, w);
      this.scene.addObject(w.object);
    }
    for (const w of this.addons.values()) w.fit(dims);
    this.scene.requestRender();
  }

  private removeAddon(kind: BodyAddon) {
    const w = this.addons.get(kind);
    if (!w) return;
    this.scene.removeObject(w.object);
    w.dispose();
    this.addons.delete(kind);
  }

  /** PNGs for the GLB: the face always, torso/arms and legs only when clothing covers them. */
  async textures(): Promise<BodyTextures> {
    const out: BodyTextures = { head: await pngBytes(this.sources.head) };
    if (this.outfit.shirt || this.outfit.tshirt || this.outfit.pants) out.upper = await pngBytes(this.sources.upper);
    if (this.outfit.pants) out.legs = await pngBytes(this.sources.legs);
    return out;
  }

  dispose() {
    for (const kind of [...this.addons.keys()]) this.removeAddon(kind);
    this.scene.dispose();
  }
}
