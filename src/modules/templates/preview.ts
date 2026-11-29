import type { Palette } from '../core/palette';
import type { ProjectDocument } from '../core/schema';
import { createCanvas, renderDesign } from '../editor/render';
import { CLASSIC_TEMPLATE, usesClassicTemplate } from './geometry';
import { instantiateTemplate, TEMPLATE_LIBRARY_VERSION, type StarterTemplate } from './library';

/**
 * Renders a design (no image/paint assets — templates are pure vector layers) at full template resolution.
 * Shirt/Pants are masked to the real template parts so the preview looks like the Roblox template layout.
 * Returns null where the browser has no 2D canvas (e.g. the test environment).
 */
export function renderVectorDesign(doc: ProjectDocument): HTMLCanvasElement | null {
  const canvas = createCanvas(doc.canvas.width, doc.canvas.height);
  let ctx: CanvasRenderingContext2D | null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;
  renderDesign(ctx, doc, () => null);
  if (usesClassicTemplate(doc.clothingType)) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    for (const r of CLASSIC_TEMPLATE.regions) ctx.rect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }
  return canvas;
}

const urlCache = new Map<string, string>();
const MAX_SIDE = 256;

const paletteKey = (p?: Partial<Palette>) => (p ? `${p.primary ?? ''}${p.secondary ?? ''}${p.accent ?? ''}` : 'default');

/** Cache key: library + template version, template id and colours, so changed or new templates never reuse an old picture. */
export const previewCacheKey = (tpl: StarterTemplate, palette?: Partial<Palette>) =>
  `v${TEMPLATE_LIBRARY_VERSION}.${tpl.version ?? 1}|${tpl.id}|${paletteKey(palette)}`;

/** A small PNG data URL previewing a template (optionally recoloured). Cached per template + colours. */
export function templatePreviewUrl(tpl: StarterTemplate, palette?: Partial<Palette>): string | null {
  const key = previewCacheKey(tpl, palette);
  const hit = urlCache.get(key);
  if (hit) return hit;
  const full = renderVectorDesign(instantiateTemplate(tpl, palette));
  if (!full) return null;
  const k = Math.min(1, MAX_SIDE / Math.max(full.width, full.height));
  const small = createCanvas(full.width * k, full.height * k);
  const sctx = small.getContext('2d');
  if (!sctx) return null;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(full, 0, 0, small.width, small.height);
  let url: string;
  try {
    url = small.toDataURL('image/png');
  } catch {
    return null;
  }
  if (urlCache.size > 120) urlCache.clear();
  urlCache.set(key, url);
  return url;
}
