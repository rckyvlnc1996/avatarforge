import {
  newId,
  NO_ADJUST,
  NO_CROP,
  normalizeCrop,
  isTextureKind,
  type LayerGroupRef,
  type GradientLayer,
  type ImageCrop,
  type ImageLayer,
  type Layer,
  type PatternKind,
  type PatternLayer,
  type ProjectDocument,
  type ShapeLayer,
  type TextLayer,
} from '../core/schema';

/**
 * Pure layer operations. Layers are stored bottom-to-top in `doc.layers`.
 * Every function returns a new array/object (documents are immutable so undo snapshots stay cheap).
 */

export type Box = { x: number; y: number; width: number; height: number };

const base = (name: string, box: Box) => ({
  id: newId(),
  name,
  visible: true,
  locked: false,
  opacity: 1,
  x: box.x,
  y: box.y,
  width: box.width,
  height: box.height,
  rotation: 0,
});

export function makeFill(color: string, box: Box, name = 'Colour block', regionId: string | null = null): Layer {
  return { ...base(name, box), type: 'fill', color, regionId };
}

export const SHAPE_NAMES: Record<ShapeLayer['shape'], string> = {
  rect: 'Rectangle',
  ellipse: 'Circle',
  line: 'Line',
  star: 'Star',
  heart: 'Heart',
  triangle: 'Triangle',
  diamond: 'Diamond',
};

export function makeShape(shape: ShapeLayer['shape'], box: Box, color: string, strokeWidth: number): ShapeLayer {
  const name = SHAPE_NAMES[shape];
  return {
    ...base(name, box),
    type: 'shape',
    shape,
    fill: shape === 'line' ? null : color,
    stroke: shape === 'line' ? color : null,
    strokeWidth,
  };
}

export const FONT_CHOICES = [
  { id: 'sans', label: 'Sans', css: 'system-ui, Roboto, Arial, sans-serif' },
  { id: 'serif', label: 'Serif', css: 'Georgia, "Noto Serif", serif' },
  { id: 'mono', label: 'Mono', css: '"Roboto Mono", "Courier New", monospace' },
  { id: 'display', label: 'Bold display', css: 'Impact, "Arial Black", "Roboto Condensed", sans-serif' },
  { id: 'cursive', label: 'Handwritten', css: '"Comic Sans MS", "Dancing Script", cursive' },
] as const;

export function fontCss(layer: Pick<TextLayer, 'fontFamily' | 'fontSize' | 'fontWeight'>): string {
  const family = FONT_CHOICES.find((f) => f.id === layer.fontFamily)?.css ?? layer.fontFamily;
  return `${layer.fontWeight} ${layer.fontSize}px ${family}`;
}

/** Text box size. Uses real measurement when a 2D context is available, else a conservative estimate. */
export function measureText(
  text: string,
  layer: Pick<TextLayer, 'fontFamily' | 'fontSize' | 'fontWeight'>,
  ctx?: CanvasRenderingContext2D | null,
): { width: number; height: number } {
  const lines = text.split('\n');
  let width = 0;
  if (ctx) {
    ctx.save();
    ctx.font = fontCss(layer);
    for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
    ctx.restore();
  } else {
    for (const line of lines) width = Math.max(width, line.length * layer.fontSize * 0.6);
  }
  return { width: Math.max(8, Math.ceil(width + layer.fontSize * 0.2)), height: Math.ceil(lines.length * layer.fontSize * 1.2) };
}

export function makeText(text: string, center: { x: number; y: number }, color: string, fontSize: number, ctx?: CanvasRenderingContext2D | null): TextLayer {
  const style = { fontFamily: 'sans', fontSize, fontWeight: 700 };
  const size = measureText(text, style, ctx);
  return {
    ...base(text.split('\n')[0]?.slice(0, 24) || 'Text', { x: center.x - size.width / 2, y: center.y - size.height / 2, ...size }),
    type: 'text',
    text,
    ...style,
    color,
    align: 'center',
  };
}

export const PATTERN_NAMES: Record<PatternKind, string> = {
  stripes: 'Stripes',
  checks: 'Checks',
  dots: 'Dots',
  stars: 'Stars',
  zigzag: 'Zigzag',
  hearts: 'Hearts',
  grid: 'Grid',
  noise: 'Fine noise',
  twill: 'Denim twill',
  rib: 'Knit ribs',
  weave: 'Canvas weave',
  grain: 'Leather grain',
};

export function makePattern(pattern: PatternKind, box: Box, color: string, background: string | null): PatternLayer {
  const label = PATTERN_NAMES[pattern];
  if (isTextureKind(pattern)) {
    // Fabric textures: fine scale, no background and a low opacity, so they read as grain over the colour below.
    return { ...base(label, box), type: 'pattern', pattern, color, background: null, size: 8, angle: 0, opacity: 0.18, seed: Math.floor(Math.random() * 100000) };
  }
  return { ...base(label, box), type: 'pattern', pattern, color, background, size: 32, angle: pattern === 'stripes' ? 45 : 0 };
}

export function makeGradient(box: Box, from: string, to: string, kind: GradientLayer['kind'] = 'linear'): GradientLayer {
  return { ...base('Gradient', box), type: 'gradient', kind, from, to, angle: 90 };
}

export function makeImage(assetId: string, box: Box, name = 'Image'): ImageLayer {
  return { ...base(name, box), type: 'image', assetId, crop: { ...NO_CROP }, adjust: { ...NO_ADJUST } };
}

/** Fraction of the source image's width/height that stays visible with this crop. */
export function visibleFraction(c: ImageCrop): { fx: number; fy: number } {
  return { fx: 1 - c.left - c.right, fy: 1 - c.top - c.bottom };
}

/**
 * Changes an image layer's crop without changing how big the remaining pixels appear: the layer box grows or shrinks
 * with the visible part, and the visible part stays where it was on the design.
 */
export function cropPatch(l: ImageLayer, next: ImageCrop): Partial<ImageLayer> {
  const crop = normalizeCrop(next);
  const before = visibleFraction(l.crop);
  const after = visibleFraction(crop);
  // Size of the whole (uncropped) source image in design pixels, in the layer's own (unrotated) frame.
  const fullW = l.width / before.fx;
  const fullH = l.height / before.fy;
  const width = fullW * after.fx;
  const height = fullH * after.fy;
  // Where the new visible box's centre sits relative to the old one, in the layer's frame, then rotated to the design.
  const oldCx = fullW * (l.crop.left + before.fx / 2);
  const oldCy = fullH * (l.crop.top + before.fy / 2);
  const newCx = fullW * (crop.left + after.fx / 2);
  const newCy = fullH * (crop.top + after.fy / 2);
  const shift = rotate({ x: newCx - oldCx, y: newCy - oldCy }, l.rotation);
  const c = layerCenter(l);
  return { crop, width, height, x: c.x + shift.x - width / 2, y: c.y + shift.y - height / 2 };
}

export function makePaint(assetId: string, canvas: { width: number; height: number }, name = 'Drawing'): Layer {
  return { ...base(name, { x: 0, y: 0, width: canvas.width, height: canvas.height }), type: 'paint', assetId };
}

// ---------- list operations ----------

/** Inserts above `aboveId` (or on top). */
export function insertLayer(layers: Layer[], layer: Layer, aboveId?: string | null): Layer[] {
  const idx = aboveId ? layers.findIndex((l) => l.id === aboveId) : -1;
  if (idx < 0) return [...layers, layer];
  return [...layers.slice(0, idx + 1), layer, ...layers.slice(idx + 1)];
}

export function removeLayer(layers: Layer[], id: string): Layer[] {
  return layers.filter((l) => l.id !== id);
}

export function updateLayer(layers: Layer[], id: string, patch: Partial<Layer>): Layer[] {
  return layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l));
}

/** Copy placed directly above the original, nudged so it's visible. Paint/image assets are shared (they're immutable). */
export function duplicateLayer(layers: Layer[], id: string): { layers: Layer[]; copy: Layer | null } {
  const src = layers.find((l) => l.id === id);
  if (!src) return { layers, copy: null };
  const nudge = src.type === 'paint' || (src.type === 'fill' && src.regionId) ? 0 : 12;
  const copy = { ...structuredClone(src), id: newId(), name: `${src.name} copy`.slice(0, 40), locked: false, x: src.x + nudge, y: src.y + nudge } as Layer;
  return { layers: insertLayer(layers, copy, id), copy };
}

/** Moves a layer one step up (+1, towards the top) or down (-1). */
export function moveLayer(layers: Layer[], id: string, direction: 1 | -1): Layer[] {
  const idx = layers.findIndex((l) => l.id === id);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= layers.length) return layers;
  const next = [...layers];
  [next[idx], next[target]] = [next[target]!, next[idx]!];
  return next;
}

// ---------- geometry ----------

export interface Point {
  x: number;
  y: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

export function layerCenter(l: Box): Point {
  return { x: l.x + l.width / 2, y: l.y + l.height / 2 };
}

/** Point in the layer's own unrotated frame, relative to its top-left corner. */
export function toLocal(l: Box & { rotation: number }, p: Point): Point {
  const c = layerCenter(l);
  const a = -rad(l.rotation);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a) + l.width / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + l.height / 2 };
}

/** Canvas position of a point given in the layer's local frame. */
function rotate(p: Point, deg: number): Point {
  const a = rad(deg);
  return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
}
export function toWorld(l: Box & { rotation: number }, local: Point): Point {
  const c = layerCenter(l);
  const a = rad(l.rotation);
  const dx = local.x - l.width / 2;
  const dy = local.y - l.height / 2;
  return { x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) };
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function hitLayer(l: Layer, p: Point, tolerance = 0): boolean {
  if (l.type === 'shape' && l.shape === 'line') {
    return distToSegment(p, { x: l.x, y: l.y }, { x: l.x + l.width, y: l.y + l.height }) <= Math.max(l.strokeWidth / 2, tolerance);
  }
  const q = toLocal(l, p);
  return q.x >= -tolerance && q.y >= -tolerance && q.x <= l.width + tolerance && q.y <= l.height + tolerance;
}

/**
 * Topmost visible, unlocked layer under the point. Drawings (paint layers) cover the whole canvas, so they're only
 * picked when nothing else is there — otherwise one drawing would block selecting everything below it.
 */
export function hitTest(layers: Layer[], p: Point, tolerance = 0): Layer | null {
  let paint: Layer | null = null;
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i]!;
    if (!l.visible || l.locked || !hitLayer(l, p, tolerance)) continue;
    if (l.type === 'paint') {
      paint ??= l;
      continue;
    }
    return l;
  }
  return paint;
}

/** Layers that can be moved/resized/rotated with the select tool. Drawings stay pixel-aligned to the template. */
export function isTransformable(l: Layer): boolean {
  return l.type !== 'paint';
}

/** Image and text scale proportionally; other shapes resize freely. */
export function keepsAspect(l: Layer): boolean {
  return l.type === 'image' || l.type === 'text';
}

export const MIN_SIZE = 4;

/**
 * Resize by dragging the bottom-right handle: the top-left corner stays fixed in the layer's rotated frame.
 * Lines resize by moving their end point instead.
 */
export function resizeFromHandle(l: Layer, p: Point): Partial<Layer> {
  if (l.type === 'shape' && l.shape === 'line') return { width: p.x - l.x, height: p.y - l.y };
  const topLeft = toWorld(l, { x: 0, y: 0 });
  const a = -rad(l.rotation);
  const dx = p.x - topLeft.x;
  const dy = p.y - topLeft.y;
  let w = Math.max(MIN_SIZE, dx * Math.cos(a) - dy * Math.sin(a));
  let h = Math.max(MIN_SIZE, dx * Math.sin(a) + dy * Math.cos(a));
  if (keepsAspect(l)) {
    const s = Math.max(MIN_SIZE / Math.min(l.width, l.height), (w / l.width + h / l.height) / 2);
    w = l.width * s;
    h = l.height * s;
  }
  const b = rad(l.rotation);
  const center = { x: topLeft.x + (w / 2) * Math.cos(b) - (h / 2) * Math.sin(b), y: topLeft.y + (w / 2) * Math.sin(b) + (h / 2) * Math.cos(b) };
  const patch: Partial<Layer> = { x: center.x - w / 2, y: center.y - h / 2, width: w, height: h };
  if (l.type === 'text') (patch as Partial<TextLayer>).fontSize = Math.max(6, Math.round(l.fontSize * (h / l.height) * 10) / 10);
  return patch;
}

/** Rotation from the handle above the layer; snaps to 15° steps when close. */
export function rotationFromHandle(l: Box, p: Point): number {
  const c = layerCenter(l);
  let deg = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90;
  deg = ((deg % 360) + 360) % 360;
  const snapped = Math.round(deg / 15) * 15;
  if (Math.abs(snapped - deg) < 4) deg = snapped % 360;
  return Math.round(deg * 10) / 10;
}

/** Axis-aligned bounds of a (possibly rotated, possibly negative-size line) layer. */
export function layerBounds(l: Layer): Box {
  if (l.type === 'shape' && l.shape === 'line') {
    return { x: Math.min(l.x, l.x + l.width), y: Math.min(l.y, l.y + l.height), width: Math.abs(l.width), height: Math.abs(l.height) };
  }
  const corners = [
    toWorld(l, { x: 0, y: 0 }),
    toWorld(l, { x: l.width, y: 0 }),
    toWorld(l, { x: 0, y: l.height }),
    toWorld(l, { x: l.width, y: l.height }),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/** True when the project has nothing drawn on it. */
export function isEmptyDesign(doc: ProjectDocument): boolean {
  return doc.layers.every((l) => !l.visible || l.opacity === 0);
}

// ---------- groups (schema v9) ----------

export type LayerRow =
  | { kind: 'layer'; layer: Layer; inGroup: boolean }
  | { kind: 'group'; group: LayerGroupRef; layers: Layer[]; expanded: boolean };

/**
 * Rows of the layers panel, top layer first. Consecutive layers of one group become a group row, followed by its
 * layers only when the group is expanded (groups start collapsed).
 */
export function layerRows(layers: readonly Layer[], expanded: ReadonlySet<string>): LayerRow[] {
  const rows: LayerRow[] = [];
  const top = [...layers].reverse();
  for (let i = 0; i < top.length; ) {
    const l = top[i]!;
    if (!l.group) {
      rows.push({ kind: 'layer', layer: l, inGroup: false });
      i++;
      continue;
    }
    const members: Layer[] = [];
    while (i < top.length && top[i]!.group?.id === l.group.id) members.push(top[i++]!);
    const open = expanded.has(l.group.id);
    rows.push({ kind: 'group', group: l.group, layers: members, expanded: open });
    if (open) for (const m of members) rows.push({ kind: 'layer', layer: m, inGroup: true });
  }
  return rows;
}

/** Hides/shows or locks/unlocks every layer of a group at once (all on if any is off, else all off). */
export function toggleGroup(layers: Layer[], groupId: string, key: 'visible' | 'locked'): Layer[] {
  const members = layers.filter((l) => l.group?.id === groupId);
  const value = key === 'visible' ? !members.some((l) => l.visible) : !members.every((l) => l.locked);
  return layers.map((l) => (l.group?.id === groupId ? ({ ...l, [key]: value } as Layer) : l));
}

/** Takes a layer out of its group. */
export function ungroupLayer(layers: Layer[], id: string): Layer[] {
  return layers.map((l) => {
    if (l.id !== id || !l.group) return l;
    const { group: _drop, ...rest } = l;
    void _drop;
    return rest as Layer;
  });
}
