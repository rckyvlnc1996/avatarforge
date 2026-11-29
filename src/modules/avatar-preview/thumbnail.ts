import type { ClothingType } from '../core/clothing';
import { composeLegs, composeUpper, drawHead, TEX_H, TEX_W, type Outfit } from './compose';
import { hasWebGL } from './flatten';
import { HEAD_TEXTURE_SIZE } from './rig';
import type { ViewPreset } from './scene';

export interface ThumbnailOptions {
  /** Square output size in pixels. */
  size?: number;
  views?: ViewPreset[];
  skin?: string;
  background?: string;
}

export class ThumbnailUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ThumbnailUnavailableError';
  }
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Product thumbnails for listings: the design on the blocky avatar, one square PNG per view.
 * Loads Three.js on demand and releases the GPU context when done. Throws ThumbnailUnavailableError without WebGL.
 */
export async function renderProductThumbnails(design: CanvasImageSource, clothing: ClothingType, opts: ThumbnailOptions = {}): Promise<Blob[]> {
  const size = opts.size ?? 420;
  const views = opts.views ?? ['front'];
  const skin = opts.skin ?? '#e0ac69';
  if (!hasWebGL()) throw new ThumbnailUnavailableError('This phone’s browser has no 3D support (WebGL), so product pictures can’t be made here.');
  const sources = { upper: makeCanvas(TEX_W, TEX_H), legs: makeCanvas(TEX_W, TEX_H), head: makeCanvas(HEAD_TEXTURE_SIZE, HEAD_TEXTURE_SIZE) };
  const upper = sources.upper.getContext('2d');
  const legs = sources.legs.getContext('2d');
  const head = sources.head.getContext('2d');
  if (!upper || !legs || !head) throw new ThumbnailUnavailableError('This browser can’t draw the avatar textures.');
  const outfit: Outfit = { [clothing]: design };
  composeUpper(upper, skin, outfit);
  composeLegs(legs, skin, outfit);
  drawHead(head, skin);

  const { AvatarScene } = await import('./scene');
  const canvas = makeCanvas(size, size);
  const scene = new AvatarScene(canvas, sources);
  try {
    scene.setPixelRatio(1);
    scene.resize(size, size);
    scene.setSkin(skin);
    scene.setBackground(opts.background ?? '#2a2640');
    scene.setLighting('studio');
    scene.updateTextures();
    const blobs: Blob[] = [];
    for (const v of views) {
      scene.view(v);
      blobs.push(await scene.screenshot());
    }
    return blobs;
  } finally {
    scene.dispose();
  }
}
