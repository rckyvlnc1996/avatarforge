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
 * Renders an outfit (any mix of T-shirt / Shirt / Pants designs) on the blocky avatar, one PNG per view.
 * `background: null` gives a transparent picture for cards. Loads Three.js on demand, uses one offscreen WebGL
 * renderer for all views and releases its context (forceContextLoss) when done. Throws ThumbnailUnavailableError without WebGL.
 */
export async function renderOutfitPictures(
  outfit: Outfit,
  opts: { size?: number; views?: ViewPreset[]; skin?: string; background?: string | null } = {},
): Promise<Blob[]> {
  const size = opts.size ?? 420;
  const views = opts.views ?? ['front'];
  const skin = opts.skin ?? '#e0ac69';
  const background = opts.background === undefined ? '#2a2640' : opts.background;
  if (!hasWebGL()) throw new ThumbnailUnavailableError('This phone’s browser has no 3D support (WebGL), so product pictures can’t be made here.');
  const sources = { upper: makeCanvas(TEX_W, TEX_H), legs: makeCanvas(TEX_W, TEX_H), head: makeCanvas(HEAD_TEXTURE_SIZE, HEAD_TEXTURE_SIZE) };
  const upper = sources.upper.getContext('2d');
  const legs = sources.legs.getContext('2d');
  const head = sources.head.getContext('2d');
  if (!upper || !legs || !head) throw new ThumbnailUnavailableError('This browser can’t draw the avatar textures.');
  composeUpper(upper, skin, outfit);
  composeLegs(legs, skin, outfit);
  drawHead(head, skin);

  const { AvatarScene } = await import('./scene');
  const canvas = makeCanvas(size, size);
  const scene = new AvatarScene(canvas, sources, { transparent: background === null });
  try {
    scene.setPixelRatio(1);
    scene.resize(size, size);
    scene.setSkin(skin);
    scene.setBackground(background);
    scene.setLighting('studio');
    scene.updateTextures();
    const blobs: Blob[] = [];
    for (const v of views) {
      scene.view(v);
      blobs.push(await scene.screenshot());
    }
    return blobs;
  } finally {
    // One renderer per call, fully released (context included) before the next render starts.
    scene.dispose();
    // Drop the canvases' pixel memory now instead of waiting for GC (matters on low-RAM phones).
    for (const c of [canvas, sources.upper, sources.legs, sources.head]) {
      c.width = 0;
      c.height = 0;
    }
  }
}

/** Product thumbnails for listings: the design on the blocky avatar, one square PNG per view. */
export function renderProductThumbnails(design: CanvasImageSource, clothing: ClothingType, opts: ThumbnailOptions = {}): Promise<Blob[]> {
  return renderOutfitPictures({ [clothing]: design }, opts);
}
