import type { Palette } from '../core/palette';
import type { ProjectDocument } from '../core/schema';
import { createCanvas, renderDesign } from '../editor/render';
import { CLASSIC_TEMPLATE, usesClassicTemplate } from './geometry';
import { instantiateTemplate, TEMPLATE_LIBRARY_VERSION, type StarterTemplate } from './library';
import { IdleQueue, ObjectUrlLru } from './thumbQueue';
import { getTemplateThumb, pruneTemplateThumbs, putTemplateThumb } from './thumbStore';

/**
 * Renders a design (no image/paint assets — templates are pure vector layers) at full template resolution.
 * Shirt/Pants are masked to the real template parts so the preview looks like the Roblox template layout.
 * Draws into `target` (resized as needed) when given. Returns null where the browser has no 2D canvas (e.g. the test environment).
 */
export function renderVectorDesign(doc: ProjectDocument, target?: HTMLCanvasElement): HTMLCanvasElement | null {
  let canvas = target;
  if (canvas) {
    if (canvas.width !== doc.canvas.width) canvas.width = doc.canvas.width;
    if (canvas.height !== doc.canvas.height) canvas.height = doc.canvas.height;
  } else canvas = createCanvas(doc.canvas.width, doc.canvas.height);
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

/** Bump when the thumbnail look changes so cached pictures (memory and IndexedDB) are redrawn. */
export const PREVIEW_VERSION = 'p2';
/** Longest side of a template thumbnail in pixels (cards are ~180 CSS px wide). */
export const THUMB_MAX_SIDE = 256;

/** Short, stable hash (FNV-1a, base 36) of the palette colours. */
export function paletteHash(p?: Partial<Palette>): string {
  if (!p) return 'default';
  const text = `${p.primary ?? ''}|${p.secondary ?? ''}|${p.accent ?? ''}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Prefix shared by every current cache key; anything else in IndexedDB is from an older version. */
export const thumbKeyPrefix = () => `${PREVIEW_VERSION}|v${TEMPLATE_LIBRARY_VERSION}.`;

/** Cache key: preview + library + template version, template id and colours, so changed templates never reuse an old picture. */
export const previewCacheKey = (tpl: StarterTemplate, palette?: Partial<Palette>) =>
  `${thumbKeyPrefix()}${tpl.version ?? 1}|${tpl.id}|${paletteHash(palette)}`;

/** One full-size canvas reused for every thumbnail render (instead of allocating ~1.3 MB per card). */
let scratch: HTMLCanvasElement | null = null;

/** Draws the template (optionally recoloured) into a new thumbnail-sized canvas; null without a 2D canvas. */
export function renderTemplateThumbCanvas(tpl: StarterTemplate, palette?: Partial<Palette>): HTMLCanvasElement | null {
  scratch ??= createCanvas(1, 1);
  const full = renderVectorDesign(instantiateTemplate(tpl, palette), scratch);
  if (!full) return null;
  const k = Math.min(1, THUMB_MAX_SIDE / Math.max(full.width, full.height));
  const small = createCanvas(full.width * k, full.height * k);
  const sctx = small.getContext('2d');
  if (!sctx) return null;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(full, 0, 0, small.width, small.height);
  return small;
}

function canvasToBlob(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      c.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

const urls = new ObjectUrlLru(200);
const queue = new IdleQueue();
const inFlight = new Map<string, Promise<string | null>>();
let pruned = false;

/** The thumbnail's object URL if it's already in memory (so cards that re-mount show it at once). */
export function peekTemplatePreview(tpl: StarterTemplate, palette?: Partial<Palette>): string | undefined {
  return urls.get(previewCacheKey(tpl, palette));
}

/**
 * Object URL of a template thumbnail: from memory, else IndexedDB, else rendered in the idle queue (one at a time)
 * and stored. Null where the browser can't draw it. Rejects with an AbortError when `signal` aborts before the
 * render started (e.g. the card scrolled away or unmounted).
 */
export function loadTemplatePreview(tpl: StarterTemplate, palette?: Partial<Palette>, signal?: AbortSignal): Promise<string | null> {
  const key = previewCacheKey(tpl, palette);
  const hit = urls.get(key);
  if (hit) return Promise.resolve(hit);
  const flying = inFlight.get(key);
  if (flying) return flying;
  if (!pruned) {
    pruned = true;
    queue.add(() => pruneTemplateThumbs(thumbKeyPrefix())).catch(() => undefined);
  }
  const job = (async () => {
    let blob = await getTemplateThumb(key).catch(() => null);
    if (!blob) {
      blob = await queue.add(async () => {
        const c = renderTemplateThumbCanvas(tpl, palette);
        return c ? canvasToBlob(c) : null;
      }, signal);
      if (blob) void putTemplateThumb(key, blob).catch(() => undefined);
    }
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urls.set(key, url);
    return url;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}
