import { getAsset } from '../core/storage';
import type { ProjectDocument } from '../core/schema';
import { decodeBlob } from '../editor/assets';
import { createCanvas, renderDesign } from '../editor/render';

/**
 * Renders a saved project at its native resolution, exactly like an export would (same renderer as the editor),
 * loading its images and drawings from IndexedDB. Returns null where the browser has no 2D canvas.
 */
export async function renderProjectFlat(doc: ProjectDocument): Promise<HTMLCanvasElement | null> {
  const canvas = createCanvas(doc.canvas.width, doc.canvas.height);
  let ctx: CanvasRenderingContext2D | null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return null;
  const sources = new Map<string, CanvasImageSource & { width: number; height: number }>();
  const ids = new Set<string>();
  for (const l of doc.layers) if (l.type === 'image' || l.type === 'paint') ids.add(l.assetId);
  await Promise.all(
    [...ids].map(async (id) => {
      const rec = await getAsset(id).catch(() => null);
      if (!rec) return; // A missing picture is skipped, as in the editor.
      sources.set(id, await decodeBlob(rec.blob));
    }),
  );
  renderDesign(ctx, doc, (l) => sources.get(l.assetId) ?? null);
  for (const s of sources.values()) if (typeof ImageBitmap !== 'undefined' && s instanceof ImageBitmap) s.close();
  return canvas;
}

/** Copies a canvas (e.g. the editor's live design) so later edits don't change the preview mid-way. */
export function snapshotCanvas(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const copy = createCanvas(source.width, source.height);
  const ctx = copy.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0);
  return copy;
}

/** True when the browser can create a WebGL context (needed for the 3D preview). */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}
