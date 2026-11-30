import type { ClothingType } from '../core/clothing';
import { isTextureKind, MAX_BLUR, type GradientLayer, type GradientStop, type ImageAdjust, type ImageLayer, type Layer, type PatternKind, type PatternLayer, type ProjectDocument, type ShapeKind, type ShapeLayer } from '../core/schema';
import { CANVAS_REGION_ID, CLASSIC_TEMPLATE, faceShortLabel, getRegion, PANTS_WAIST_Y, partLabel, usesClassicTemplate, type Rect } from '../templates/geometry';
import { adaptiveScale, compositeOp, intersect, layerBounds } from './layerFx';
import { fontCss, layerCenter } from './layers';
import { textureTile } from './textures';

type Ctx = CanvasRenderingContext2D;

/** Supplies decoded pixels for image/paint layers. Returns null while an asset is still loading. */
export type SourceLookup = (layer: Layer & { assetId: string }) => CanvasImageSource | null;

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

// ---------- patterns (original, procedural) ----------

const tileCache = new Map<string, HTMLCanvasElement>();

function starPath(ctx: Ctx, cx: number, cy: number, outer: number, inner: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** One repeat tile of a pattern. Stars and dots use a 2-cell-tall tile so alternate rows are offset. */
function patternTile(kind: PatternKind, size: number, color: string): HTMLCanvasElement {
  const s = Math.max(4, Math.round(size));
  const key = `${kind}|${s}|${color}`;
  const hit = tileCache.get(key);
  if (hit) return hit;
  const tall = kind === 'stars' || kind === 'dots' || kind === 'hearts';
  const tile = createCanvas(s, tall ? s * 2 : s);
  const ctx = tile.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    switch (kind) {
      case 'stripes':
        ctx.fillRect(0, 0, s, s / 2);
        break;
      case 'checks':
        ctx.fillRect(0, 0, s / 2, s / 2);
        ctx.fillRect(s / 2, s / 2, s / 2, s / 2);
        break;
      case 'dots':
        for (const [cx, cy] of [[s / 2, s / 2], [0, s * 1.5], [s, s * 1.5]] as const) {
          ctx.beginPath();
          ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'stars':
        for (const [cx, cy] of [[s / 2, s / 2], [0, s * 1.5], [s, s * 1.5]] as const) {
          starPath(ctx, cx, cy, s * 0.32, s * 0.13);
          ctx.fill();
        }
        break;
      case 'hearts':
        for (const [cx, cy] of [[s / 2, s / 2], [0, s * 1.5], [s, s * 1.5]] as const) {
          ctx.save();
          ctx.translate(cx, cy);
          shapePath(ctx, 'heart', s * 0.5, s * 0.46);
          ctx.fill();
          ctx.restore();
        }
        break;
      case 'zigzag':
        // A row of upward points: reads as flames, teeth or mountains depending on colour and size.
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.lineTo(s / 2, 0);
        ctx.lineTo(s, s);
        ctx.closePath();
        ctx.fill();
        break;
      case 'grid': {
        const t = Math.max(1, Math.round(s / 12));
        ctx.fillRect(0, 0, s, t);
        ctx.fillRect(0, 0, t, s);
        break;
      }
    }
  }
  if (tileCache.size > 64) tileCache.clear();
  tileCache.set(key, tile);
  return tile;
}

function drawPattern(ctx: Ctx, l: PatternLayer) {
  const w = l.width;
  const h = l.height;
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.clip();
  if (l.background) {
    ctx.fillStyle = l.background;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  const tile = isTextureKind(l.pattern) ? textureTile(l.pattern, l.size, l.seed ?? 1, l.color) : patternTile(l.pattern, l.size, l.color);
  const pattern = tile && ctx.createPattern(tile, 'repeat');
  if (!pattern) return;
  const reach = Math.hypot(w, h) / 2 + l.size * 2;
  ctx.rotate(rad(l.angle));
  // Anchor the repeat at the layer's top-left corner so a band exactly one cell tall shows one clean row.
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = pattern;
  ctx.fillRect(-reach + w / 2, -reach + h / 2, reach * 2, reach * 2);
}

/** All colour stops of a gradient, from (0) through the extra stops to to (1). */
export function gradientStops(l: Pick<GradientLayer, 'from' | 'to' | 'stops'>): GradientStop[] {
  return [{ at: 0, color: l.from }, ...(l.stops ?? []), { at: 1, color: l.to }];
}

function addStops(g: CanvasGradient, l: GradientLayer) {
  for (const s of gradientStops(l)) {
    try {
      g.addColorStop(Math.min(1, Math.max(0, s.at)), s.color);
    } catch {
      /* an unparseable colour is skipped rather than breaking the whole design */
    }
  }
}

function drawGradient(ctx: Ctx, l: GradientLayer) {
  const w = l.width;
  const h = l.height;
  let g: CanvasGradient;
  if (l.kind === 'elliptical') {
    // A unit-circle gradient stretched to the box: centre colour in the middle, end colour at the box edges.
    if (!w || !h) return;
    ctx.scale(w / 2, h / 2);
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    addStops(g, l);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    return;
  }
  if (l.kind === 'radial') {
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(w, h) / 2);
  } else {
    const dx = Math.cos(rad(l.angle));
    const dy = Math.sin(rad(l.angle));
    const half = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy);
    g = ctx.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
  }
  addStops(g, l);
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
}

// ---------- images ----------

/** CSS filter for an image layer's colour adjustment, or 'none' when unchanged. */
export function adjustFilter(a: ImageAdjust): string {
  const parts: string[] = [];
  if (a.brightness !== 100) parts.push(`brightness(${a.brightness}%)`);
  if (a.contrast !== 100) parts.push(`contrast(${a.contrast}%)`);
  if (a.saturation !== 100) parts.push(`saturate(${a.saturation}%)`);
  return parts.length ? parts.join(' ') : 'none';
}

const sourceSize = (src: CanvasImageSource) => {
  const s = src as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  return { w: s.naturalWidth || s.width || 0, h: s.naturalHeight || s.height || 0 };
};

/** Draws the visible (cropped) part of the image into the layer box, with colour adjustments. Origin = layer centre. */
function drawImageLayer(ctx: Ctx, l: ImageLayer, src: CanvasImageSource) {
  const { w: sw, h: sh } = sourceSize(src);
  if (!sw || !sh) return;
  const { crop } = l;
  const sx = crop.left * sw;
  const sy = crop.top * sh;
  const cw = Math.max(1, (1 - crop.left - crop.right) * sw);
  const ch = Math.max(1, (1 - crop.top - crop.bottom) * sh);
  const filter = withBlur(adjustFilter(l.adjust), l);
  // Canvas filters are supported by Chrome on Android; elsewhere the image is drawn unadjusted.
  if (filter !== 'none' && 'filter' in ctx) ctx.filter = filter;
  ctx.drawImage(src, sx, sy, cw, ch, -l.width / 2, -l.height / 2, l.width, l.height);
}

// ---------- shapes ----------

/** Builds the path for a closed shape centred on the origin, filling a w×h box. */
export function shapePath(ctx: Ctx, shape: ShapeKind, w: number, h: number) {
  const hw = w / 2;
  const hh = h / 2;
  ctx.beginPath();
  switch (shape) {
    case 'ellipse':
      ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
      break;
    case 'triangle':
      ctx.moveTo(0, -hh);
      ctx.lineTo(hw, hh);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.moveTo(0, -hh);
      ctx.lineTo(hw, 0);
      ctx.lineTo(0, hh);
      ctx.lineTo(-hw, 0);
      ctx.closePath();
      break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const k = i % 2 === 0 ? 1 : 0.42;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = hw * k * Math.cos(a);
        // Pull the star down slightly so its visual centre sits in the box.
        const y = hh * k * Math.sin(a) * 1.05 + hh * 0.05;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    case 'heart':
      ctx.moveTo(0, hh);
      ctx.bezierCurveTo(-hw * 1.1, hh * 0.15, -hw, -hh * 0.95, -hw * 0.45, -hh * 0.95);
      ctx.bezierCurveTo(-hw * 0.15, -hh * 0.95, 0, -hh * 0.7, 0, -hh * 0.45);
      ctx.bezierCurveTo(0, -hh * 0.7, hw * 0.15, -hh * 0.95, hw * 0.45, -hh * 0.95);
      ctx.bezierCurveTo(hw, -hh * 0.95, hw * 1.1, hh * 0.15, 0, hh);
      ctx.closePath();
      break;
    default:
      ctx.rect(-hw, -hh, w, h);
  }
}

/** The rectangle a layer's `clipRegionId` limits it to, or null when unclipped/unknown. */
export function clipRect(l: Layer, canvas: { width: number; height: number }): Rect | null {
  if (!l.clipRegionId) return null;
  if (l.clipRegionId === CANVAS_REGION_ID) return { x: 0, y: 0, w: canvas.width, h: canvas.height };
  return getRegion(l.clipRegionId) ?? null;
}

// ---------- layers ----------

/** Stroke dash for a shape layer (stitching); solid when it has none. */
export function lineDash(l: Pick<ShapeLayer, 'dash'>): number[] {
  return l.dash ? [l.dash.on, l.dash.off] : [];
}

function applyStroke(ctx: Ctx, l: ShapeLayer) {
  ctx.strokeStyle = l.stroke!;
  ctx.lineWidth = l.strokeWidth;
  if (l.dash) {
    ctx.setLineDash(lineDash(l));
    ctx.lineCap = 'butt';
  }
}

let filterSupport: boolean | null = null;
/** True when canvas `ctx.filter` works (Chrome/Android, Firefox); older Safari ignores it. */
export function canvasFilterSupported(): boolean {
  if (filterSupport === null) filterSupport = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
  return filterSupport;
}
/** Test hook. */
export function setCanvasFilterSupport(v: boolean | null) {
  filterSupport = v;
}

const blurOf = (l: Layer) => Math.min(MAX_BLUR, Math.max(0, l.blur ?? 0));

function withBlur(filter: string, l: Layer): string {
  const b = blurOf(l);
  if (!b || !canvasFilterSupported()) return filter;
  return filter === 'none' ? `blur(${b}px)` : `${filter} blur(${b}px)`;
}

/** Draws the layer's own pixels (no opacity, blend or clipping), in canvas coordinates. */
function drawContent(ctx: Ctx, l: Layer, source: SourceLookup) {
  if (l.type === 'shape' && l.shape === 'line') {
    if (l.stroke && l.strokeWidth > 0) {
      ctx.lineCap = 'round';
      applyStroke(ctx, l);
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x + l.width, l.y + l.height);
      ctx.stroke();
    }
    return;
  }
  const c = layerCenter(l);
  ctx.translate(c.x, c.y);
  if (l.rotation) ctx.rotate(rad(l.rotation));
  const w = l.width;
  const h = l.height;
  switch (l.type) {
    case 'fill':
      ctx.fillStyle = l.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      break;
    case 'image': {
      const src = source(l);
      if (src) drawImageLayer(ctx, l, src);
      break;
    }
    case 'paint': {
      const src = source(l);
      if (src) {
        const f = withBlur('none', l);
        if (f !== 'none') ctx.filter = f;
        ctx.drawImage(src, -w / 2, -h / 2, w, h);
      }
      break;
    }
    case 'text': {
      ctx.font = fontCss(l);
      ctx.fillStyle = l.color;
      ctx.textBaseline = 'top';
      ctx.textAlign = l.align;
      const pad = l.fontSize * 0.1;
      const x = l.align === 'left' ? -w / 2 + pad : l.align === 'right' ? w / 2 - pad : 0;
      l.text.split('\n').forEach((line, i) => ctx.fillText(line, x, -h / 2 + i * l.fontSize * 1.2 + l.fontSize * 0.1));
      break;
    }
    case 'shape': {
      shapePath(ctx, l.shape, Math.abs(w), Math.abs(h));
      if (l.fill) {
        ctx.fillStyle = l.fill;
        ctx.fill();
      }
      if (l.stroke && l.strokeWidth > 0) {
        applyStroke(ctx, l);
        ctx.stroke();
      }
      break;
    }
    case 'pattern':
      drawPattern(ctx, l);
      break;
    case 'gradient':
      drawGradient(ctx, l);
      break;
  }
}

// Blurred vector layers are rasterised once and reused (keyed by the immutable layer object), so a soft fold costs
// one drawImage per frame instead of a blur filter pass.
interface BlurRaster {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
}
const blurCache = new Map<Layer, BlurRaster>();
const MAX_BLUR_CACHE_PIXELS = 6_000_000;
let blurCachePixels = 0;

function rememberBlur(l: Layer, r: BlurRaster) {
  blurCache.set(l, r);
  blurCachePixels += r.canvas.width * r.canvas.height;
  for (const [k, v] of blurCache) {
    if (blurCachePixels <= MAX_BLUR_CACHE_PIXELS || blurCache.size <= 1) break;
    blurCache.delete(k);
    blurCachePixels -= v.canvas.width * v.canvas.height;
  }
}

/** Test hook. */
export function clearRenderCaches() {
  blurCache.clear();
  blurCachePixels = 0;
}

function blurRaster(l: Layer, canvas: { width: number; height: number } | undefined, source: SourceLookup): BlurRaster | null {
  const hit = blurCache.get(l);
  if (hit) {
    // Refresh its place in the LRU order.
    blurCache.delete(l);
    blurCache.set(l, hit);
    return hit;
  }
  const radius = blurOf(l);
  let b = layerBounds(l);
  if (canvas) {
    const pad = Math.ceil(radius * 3);
    b = intersect(b, { x: -pad, y: -pad, w: canvas.width + pad * 2, h: canvas.height + pad * 2 }) ?? { x: 0, y: 0, w: 1, h: 1 };
  }
  const out = createCanvas(b.w, b.h);
  const octx = out.getContext('2d');
  if (!octx) return null;
  if (canvasFilterSupported()) {
    octx.filter = `blur(${radius}px)`;
    octx.translate(-b.x, -b.y);
    drawContent(octx, l, source);
  } else {
    // Fallback: draw at reduced size and scale back up with smoothing (a cheap, soft blur).
    const k = Math.max(1, radius / 2);
    const small = createCanvas(Math.ceil(b.w / k), Math.ceil(b.h / k));
    const sctx = small.getContext('2d');
    if (!sctx) return null;
    sctx.scale(small.width / b.w, small.height / b.h);
    sctx.translate(-b.x, -b.y);
    drawContent(sctx, l, source);
    octx.imageSmoothingEnabled = true;
    octx.drawImage(small, 0, 0, b.w, b.h);
  }
  const r = { canvas: out, x: b.x, y: b.y };
  rememberBlur(l, r);
  return r;
}

export interface DrawOptions {
  /** Multiplies the layer's opacity (adaptive shading). */
  alpha?: number;
  /** Overrides the layer's own blend (used while compositing clipped layers). */
  op?: GlobalCompositeOperation;
}

export function drawLayer(ctx: Ctx, l: Layer, source: SourceLookup, canvas?: { width: number; height: number }, opts: DrawOptions = {}) {
  if (!l.visible || l.opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, l.opacity * (opts.alpha ?? 1));
  const op = opts.op ?? compositeOp(l.blend);
  if (op !== 'source-over') ctx.globalCompositeOperation = op;
  const clip = canvas ? clipRect(l, canvas) : null;
  if (clip) {
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.w, clip.h);
    ctx.clip();
  }
  const raster = blurOf(l) > 0 && l.type !== 'image' && l.type !== 'paint' ? blurRaster(l, canvas, source) : null;
  if (raster) ctx.drawImage(raster.canvas, raster.x, raster.y);
  else drawContent(ctx, l, source);
  ctx.restore();
}

export interface CompositeOptions {
  /** Replace a paint layer's pixels while it's being drawn on (key: layer id). */
  overrides?: Map<string, CanvasImageSource>;
  /** A drawing that isn't a layer yet (first stroke), shown above `aboveId` (or on top). */
  pending?: { aboveId: string | null; source: CanvasImageSource } | null;
  /** Skip the background colour (e.g. when the caller draws a transparency checkerboard instead). */
  skipBackground?: boolean;
}

// Two reusable offscreen canvases for clipping masks (never allocated for designs that don't clip).
const offscreen: { mask: HTMLCanvasElement | null; work: HTMLCanvasElement | null } = { mask: null, work: null };
function scratch(which: 'mask' | 'work', w: number, h: number): CanvasRenderingContext2D | null {
  let c = offscreen[which];
  if (!c || c.width !== w || c.height !== h) {
    c = createCanvas(w, h);
    offscreen[which] = c;
  }
  return c.getContext('2d');
}

/**
 * Draws a clipped layer: into a scratch canvas, masked by `mask` (destination-in), then onto the design with the
 * layer's blend. Only the layer's own bounds are touched, so small details stay cheap.
 */
function drawClipped(ctx: Ctx, l: Layer, mask: CanvasImageSource, lookup: SourceLookup, canvas: { width: number; height: number }, alpha: number) {
  let b = intersect(layerBounds(l), { x: 0, y: 0, w: canvas.width, h: canvas.height });
  const region = clipRect(l, canvas);
  if (b && region) b = intersect(b, { x: Math.floor(region.x), y: Math.floor(region.y), w: Math.ceil(region.w) + 1, h: Math.ceil(region.h) + 1 });
  if (!b) return;
  const w = scratch('work', canvas.width, canvas.height);
  if (!w) return;
  w.save();
  w.clearRect(b.x, b.y, b.w, b.h);
  w.beginPath();
  w.rect(b.x, b.y, b.w, b.h);
  w.clip();
  drawLayer(w, l, lookup, canvas, { alpha, op: 'source-over' });
  w.globalCompositeOperation = 'destination-in';
  w.drawImage(mask, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
  w.restore();
  ctx.save();
  const op = compositeOp(l.blend);
  if (op !== 'source-over') ctx.globalCompositeOperation = op;
  ctx.drawImage(w.canvas, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
  ctx.restore();
}

/** Draws the full design at canvas resolution (the same pixels an export would contain). */
export function renderDesign(ctx: Ctx, doc: ProjectDocument, source: SourceLookup, opts: CompositeOptions = {}) {
  const { width, height } = doc.canvas;
  const { layers } = doc;
  ctx.clearRect(0, 0, width, height);
  const background = doc.canvas.background && !opts.skipBackground ? doc.canvas.background : null;
  // "Clip to the design" masks with what's drawn so far, so the background must not be part of it: it goes in last,
  // behind everything (destination-over). Designs without such layers keep the original order exactly.
  const deferBackground = layers.some((l) => l.visible && l.clip === 'design');
  if (background && !deferBackground) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  const lookup: SourceLookup = (l) => opts.overrides?.get(l.id) ?? source(l);
  const drawPending = () => {
    if (opts.pending) ctx.drawImage(opts.pending.source, 0, 0, width, height);
  };
  let pendingDrawn = false;
  /** Index of the nearest unclipped layer (base of 'layer' clipping masks) and whether its mask is rendered. */
  let baseIndex = -1;
  let maskReady = -1;
  layers.forEach((l, i) => {
    const alpha = adaptiveScale(layers, i, doc.canvas.background);
    if (!l.clip) {
      drawLayer(ctx, l, lookup, doc.canvas, { alpha });
      baseIndex = i;
    } else if (l.visible && l.opacity > 0) {
      if (l.clip === 'design') {
        if (compositeOp(l.blend) === 'source-over') drawLayer(ctx, l, lookup, doc.canvas, { alpha, op: 'source-atop' });
        else if (ctx.canvas) drawClipped(ctx, l, ctx.canvas, lookup, doc.canvas, alpha);
        else drawLayer(ctx, l, lookup, doc.canvas, { alpha });
      } else {
        const base = layers[baseIndex];
        if (!base) drawLayer(ctx, l, lookup, doc.canvas, { alpha });
        else if (base.visible && base.opacity > 0) {
          const m = scratch('mask', width, height);
          if (m && maskReady !== baseIndex) {
            m.save();
            m.clearRect(0, 0, width, height);
            drawLayer(m, base, lookup, doc.canvas, { alpha: adaptiveScale(layers, baseIndex, doc.canvas.background), op: 'source-over' });
            m.restore();
            maskReady = baseIndex;
          }
          if (m) drawClipped(ctx, l, m.canvas, lookup, doc.canvas, alpha);
        }
      }
    }
    if (opts.pending && opts.pending.aboveId === l.id) {
      drawPending();
      pendingDrawn = true;
    }
  });
  // No anchor (or it was removed): the new drawing goes on top.
  if (!pendingDrawn) drawPending();
  if (background && deferBackground) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

// ---------- editor overlays (never part of exports) ----------

/** Template guide: dims unused areas, outlines each face, labels it, and shows the R15 limit lines. Canvas units. */
export function drawTemplateGuide(ctx: Ctx, clothing: ClothingType, canvas: { width: number; height: number }, scale: number) {
  const px = 1 / scale;
  if (!usesClassicTemplate(clothing)) {
    drawTshirtGuide(ctx, canvas, px);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  for (const r of CLASSIC_TEMPLATE.regions) ctx.rect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = 'rgba(20, 18, 31, 0.55)';
  ctx.fill('evenodd');

  for (const r of CLASSIC_TEMPLATE.regions) {
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.lineWidth = 1.25 * px;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    const label = faceShortLabel(r);
    const size = Math.min(r.w / Math.max(2.2, label.length * 0.75), r.h * 0.3, 30);
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.strokeText(label, r.x + r.w / 2, r.y + r.h / 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
  }

  ctx.setLineDash([6 * px, 5 * px]);
  ctx.lineWidth = 1.5 * px;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  for (const line of CLASSIC_TEMPLATE.r15Lines) {
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y + 0.5);
    ctx.lineTo(line.x2, line.y + 0.5);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (clothing === 'pants') drawPantsWaistGuide(ctx, px);
  else ctx.fillText(partLabel('torso', clothing).toUpperCase(), 470, 40);
  ctx.fillText(partLabel('right', clothing).toUpperCase(), 117, 520);
  ctx.fillText(partLabel('left', clothing).toUpperCase(), 470, 520);
  ctx.restore();
}

export const PANTS_TORSO_LABEL = 'Waist & belt area';
export const PANTS_TORSO_NOTE = '(optional — your shirt covers the top)';

/**
 * Pants guide: the torso block is only the waist & belt area. Above the waistline (and the shoulders face) is dimmed
 * and hatched, the waistline is marked, and the legs stay fully emphasised.
 */
function drawPantsWaistGuide(ctx: Ctx, px: number) {
  ctx.save();
  const above = CLASSIC_TEMPLATE.regions
    .filter((r) => r.part === 'torso' && r.face !== 'D')
    .map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.face === 'U' ? r.h : PANTS_WAIST_Y - r.y }));
  ctx.beginPath();
  for (const r of above) ctx.rect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = 'rgba(20, 18, 31, 0.6)';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5 * px;
  ctx.beginPath();
  for (let x = 120; x < 620; x += 12) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 280, 280);
  }
  ctx.stroke();
  ctx.restore();
  ctx.save();
  const sides = CLASSIC_TEMPLATE.regions.filter((r) => r.part === 'torso' && r.face !== 'U' && r.face !== 'D');
  const x1 = Math.min(...sides.map((r) => r.x));
  const x2 = Math.max(...sides.map((r) => r.x + r.w));
  ctx.setLineDash([8 * px, 5 * px]);
  ctx.lineWidth = 2 * px;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
  ctx.beginPath();
  ctx.moveTo(x1, PANTS_WAIST_Y);
  ctx.lineTo(x2, PANTS_WAIST_Y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillText(PANTS_TORSO_LABEL.toUpperCase(), 472, 30);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(PANTS_TORSO_NOTE, 472, 52);
  ctx.font = `700 ${Math.max(10, 11 * px)}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('waistline', x1 + 2, PANTS_WAIST_Y - 2);
  ctx.restore();
}

export const TSHIRT_GUIDE_HINT = 'This square is shown on the front of the torso';

/**
 * T-shirt guide: a faint torso-front silhouette (shoulders, sleeve stubs, waist) around the square, plus a hint, so an
 * empty T-shirt reads as "a picture on the chest" instead of a broken shirt. Drawn outside the design: never exported.
 */
export function drawTshirtGuide(ctx: Ctx, canvas: { width: number; height: number }, px: number) {
  const w = canvas.width;
  const h = canvas.height;
  const m = w * 0.14; // body margin around the square
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.3, -m); // neckline left
  ctx.quadraticCurveTo(w / 2, -m + w * 0.12, w * 0.7, -m); // neckline
  ctx.lineTo(w + m, -m * 0.6); // right shoulder
  ctx.lineTo(w + m * 2.4, h * 0.32); // right sleeve
  ctx.lineTo(w + m * 1.5, h * 0.4);
  ctx.lineTo(w + m, h * 0.22); // right armpit
  ctx.lineTo(w + m * 0.8, h + m); // right waist
  ctx.lineTo(-m * 0.8, h + m); // hem
  ctx.lineTo(-m, h * 0.22); // left armpit
  ctx.lineTo(-m * 1.5, h * 0.4);
  ctx.lineTo(-m * 2.4, h * 0.32); // left sleeve
  ctx.lineTo(-m, -m * 0.6); // left shoulder
  ctx.closePath();
  ctx.fillStyle = 'rgba(168, 139, 250, 0.08)';
  ctx.fill();
  ctx.setLineDash([8 * px, 6 * px]);
  ctx.lineWidth = 1.5 * px;
  ctx.strokeStyle = 'rgba(196, 181, 253, 0.55)';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.9)';
  ctx.lineWidth = 2 * px;
  ctx.strokeRect(0, 0, w, h);
  ctx.font = `600 ${14 * px}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fillText(TSHIRT_GUIDE_HINT, w / 2, h + m + 10 * px);
  ctx.restore();
}

let checker: HTMLCanvasElement | null = null;
/** Grey/white checkerboard for transparent areas (screen-space, so it doesn't scale with zoom). */
export function checkerPattern(ctx: Ctx): CanvasPattern | null {
  if (!checker) {
    checker = createCanvas(16, 16);
    const c = checker.getContext('2d');
    if (c) {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 16, 16);
      c.fillStyle = '#d9d9e3';
      c.fillRect(0, 0, 8, 8);
      c.fillRect(8, 8, 8, 8);
    }
  }
  return ctx.createPattern(checker, 'repeat');
}
