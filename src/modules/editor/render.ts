import type { ClothingType } from '../core/clothing';
import type { GradientLayer, ImageAdjust, ImageLayer, Layer, PatternKind, PatternLayer, ProjectDocument, ShapeKind } from '../core/schema';
import { CANVAS_REGION_ID, CLASSIC_TEMPLATE, faceShortLabel, getRegion, partLabel, usesClassicTemplate, type Rect } from '../templates/geometry';
import { fontCss, layerCenter } from './layers';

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
  const pattern = ctx.createPattern(patternTile(l.pattern, l.size, l.color), 'repeat');
  if (!pattern) return;
  const reach = Math.hypot(w, h) / 2 + l.size * 2;
  ctx.rotate(rad(l.angle));
  // Anchor the repeat at the layer's top-left corner so a band exactly one cell tall shows one clean row.
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = pattern;
  ctx.fillRect(-reach + w / 2, -reach + h / 2, reach * 2, reach * 2);
}

function drawGradient(ctx: Ctx, l: GradientLayer) {
  const w = l.width;
  const h = l.height;
  let g: CanvasGradient;
  if (l.kind === 'radial') {
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(w, h) / 2);
  } else {
    const dx = Math.cos(rad(l.angle));
    const dy = Math.sin(rad(l.angle));
    const half = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy);
    g = ctx.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
  }
  g.addColorStop(0, l.from);
  g.addColorStop(1, l.to);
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
  const filter = adjustFilter(l.adjust);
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

export function drawLayer(ctx: Ctx, l: Layer, source: SourceLookup, canvas?: { width: number; height: number }) {
  if (!l.visible || l.opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha = l.opacity;
  const clip = canvas ? clipRect(l, canvas) : null;
  if (clip) {
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.w, clip.h);
    ctx.clip();
  }
  if (l.type === 'shape' && l.shape === 'line') {
    if (l.stroke && l.strokeWidth > 0) {
      ctx.strokeStyle = l.stroke;
      ctx.lineWidth = l.strokeWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x + l.width, l.y + l.height);
      ctx.stroke();
    }
    ctx.restore();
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
      if (src) ctx.drawImage(src, -w / 2, -h / 2, w, h);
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
        ctx.strokeStyle = l.stroke;
        ctx.lineWidth = l.strokeWidth;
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

/** Draws the full design at canvas resolution (the same pixels an export would contain). */
export function renderDesign(ctx: Ctx, doc: ProjectDocument, source: SourceLookup, opts: CompositeOptions = {}) {
  const { width, height } = doc.canvas;
  ctx.clearRect(0, 0, width, height);
  if (doc.canvas.background && !opts.skipBackground) {
    ctx.fillStyle = doc.canvas.background;
    ctx.fillRect(0, 0, width, height);
  }
  const lookup: SourceLookup = (l) => opts.overrides?.get(l.id) ?? source(l);
  const drawPending = () => {
    if (opts.pending) ctx.drawImage(opts.pending.source, 0, 0, width, height);
  };
  let pendingDrawn = false;
  for (const l of doc.layers) {
    drawLayer(ctx, l, lookup, doc.canvas);
    if (opts.pending && opts.pending.aboveId === l.id) {
      drawPending();
      pendingDrawn = true;
    }
  }
  // No anchor (or it was removed): the new drawing goes on top.
  if (!pendingDrawn) drawPending();
}

// ---------- editor overlays (never part of exports) ----------

/** Template guide: dims unused areas, outlines each face, labels it, and shows the R15 limit lines. Canvas units. */
export function drawTemplateGuide(ctx: Ctx, clothing: ClothingType, canvas: { width: number; height: number }, scale: number) {
  const px = 1 / scale;
  if (!usesClassicTemplate(clothing)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(139, 92, 246, 0.9)';
    ctx.lineWidth = 2 * px;
    ctx.strokeRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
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
  ctx.fillText(partLabel('torso', clothing).toUpperCase(), 470, 40);
  ctx.fillText(partLabel('right', clothing).toUpperCase(), 117, 520);
  ctx.fillText(partLabel('left', clothing).toUpperCase(), 470, 520);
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
