import { hasWebGL } from '../avatar-preview/flatten';
import { ATTACHMENTS } from './attachments';
import type { AccessoryPreset } from './presets';
import type { AccessoryView } from './view';

/**
 * Preset thumbnails rendered on the phone with the studio's own 3D view (AccessoryView, the avatar wearing the item),
 * one at a time on a single off-screen canvas. Results are object URLs cached for the session by preset id + version.
 * The renderer is freed shortly after the queue empties. Without WebGL this resolves null and the UI draws a flat card.
 */

const SIDE = 192;
const IDLE_MS = 4000;

const cache = new Map<string, Promise<string | null>>();
let chain: Promise<unknown> = Promise.resolve();
let pending = 0;
let renderer: { view: AccessoryView; canvas: HTMLCanvasElement } | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

/** Bump to re-render every preset picture (e.g. when the avatar, lighting or a part generator changes). */
export const PRESET_THUMBS_VERSION = 2;

export const presetThumbKey = (p: Pick<AccessoryPreset, 'id' | 'version'>) => `${p.id}@${p.version}#${PRESET_THUMBS_VERSION}`;

async function getRenderer() {
  if (renderer) return renderer;
  const { AccessoryView } = await import('./view');
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const view = new AccessoryView(canvas);
  view.scene.setPixelRatio(1);
  view.scene.resize(SIDE, SIDE);
  renderer = { view, canvas };
  return renderer;
}

function releaseLater() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (pending > 0 || !renderer) return;
    renderer.view.dispose();
    renderer.canvas.width = 0;
    renderer.canvas.height = 0;
    renderer = null;
  }, IDLE_MS);
}

async function render(p: AccessoryPreset): Promise<string | null> {
  const { view } = await getRenderer();
  const att = ATTACHMENTS[p.design.attachment];
  view.setDesign(p.design, null, false);
  const back = p.design.attachment === 'BodyBackAttachment' || p.design.attachment === 'WaistBackAttachment';
  view.scene.view(back ? 'back' : 'hero');
  const hair = p.design.attachment === 'HairAttachment';
  if (p.categories.includes('Aura')) view.scene.focusHeight(2.9, 11);
  else view.scene.focusHeight(hair ? 4.35 : att.focusY, back ? 9 : hair ? 5 : att.onHead ? 4.2 : 6);
  const blob = await view.picture();
  return URL.createObjectURL(blob);
}

/** The preset's picture (object URL), or null when this device can't render 3D or the render failed. */
export function presetThumbnail(p: AccessoryPreset): Promise<string | null> {
  const key = presetThumbKey(p);
  const hit = cache.get(key);
  if (hit) return hit;
  if (!hasWebGL()) {
    const none = Promise.resolve(null);
    cache.set(key, none);
    return none;
  }
  pending++;
  const job = chain.then(() => render(p)).catch(() => null);
  chain = job.finally(() => {
    pending--;
    releaseLater();
  });
  // A failed render isn't cached, so it's retried next time the sheet opens.
  void job.then((url) => url === null && cache.delete(key));
  cache.set(key, job);
  return job;
}
