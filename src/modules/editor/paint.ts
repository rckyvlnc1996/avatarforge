import type { Point } from './layers';

/**
 * Freehand painting onto a full-canvas raster (a paint layer's pixels). Coordinates are canvas pixels.
 * - brush: smooth anti-aliased round strokes
 * - pencil: hard-edged square pixels (no anti-aliasing) for crisp details
 * - eraser: removes pixels from the drawing layer being edited
 */
export type PaintTool = 'brush' | 'pencil' | 'eraser';

export interface StrokeStyle {
  tool: PaintTool;
  color: string;
  /** Diameter in canvas pixels. */
  size: number;
}

/** Integer pixel positions along a line (Bresenham), endpoints included. */
export function linePixels(a: Point, b: Point): Point[] {
  let x0 = Math.round(a.x);
  let y0 = Math.round(a.y);
  const x1 = Math.round(b.x);
  const y1 = Math.round(b.y);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  const out: Point[] = [];
  for (;;) {
    out.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
  return out;
}

/** Draws one stroke segment from `a` to `b` (pass the same point twice for a dot). */
export function paintSegment(ctx: CanvasRenderingContext2D, style: StrokeStyle, a: Point, b: Point) {
  ctx.save();
  ctx.globalCompositeOperation = style.tool === 'eraser' ? 'destination-out' : 'source-over';
  const color = style.tool === 'eraser' ? '#000000' : style.color;
  if (style.tool === 'pencil') {
    // Square stamps on whole pixels: no anti-aliasing, so edges stay crisp in the 585×559 template.
    const s = Math.max(1, Math.round(style.size));
    const off = Math.floor(s / 2);
    ctx.fillStyle = color;
    for (const p of linePixels(a, b)) ctx.fillRect(p.x - off, p.y - off, s, s);
  } else {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = style.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (a.x === b.x && a.y === b.y) {
      ctx.beginPath();
      ctx.arc(a.x, a.y, style.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Square-ish box from a drag, used for rectangles and circles. Never zero-sized. */
export function dragBox(a: Point, b: Point, min = 1) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(min, Math.abs(b.x - a.x)), height: Math.max(min, Math.abs(b.y - a.y)) };
}
