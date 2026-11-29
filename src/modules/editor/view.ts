import type { Point } from './layers';

/** Screen ↔ canvas mapping. screen = canvas * scale + (tx, ty). Units are CSS pixels. */
export interface View {
  scale: number;
  tx: number;
  ty: number;
}

export function fitView(viewport: { width: number; height: number }, canvas: { width: number; height: number }, margin = 16): View {
  const scale = Math.max(0.01, Math.min((viewport.width - margin * 2) / canvas.width, (viewport.height - margin * 2) / canvas.height));
  return { scale, tx: (viewport.width - canvas.width * scale) / 2, ty: (viewport.height - canvas.height * scale) / 2 };
}

export function toCanvas(v: View, p: Point): Point {
  return { x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale };
}

export function toScreen(v: View, p: Point): Point {
  return { x: p.x * v.scale + v.tx, y: p.y * v.scale + v.ty };
}

/**
 * Two-finger gesture: the canvas point that was under the starting midpoint stays under the current midpoint,
 * scaled by the change in finger distance. Zoom is clamped relative to the fit-to-screen scale.
 */
export function pinchView(start: View, startMid: Point, startDist: number, mid: Point, dist: number, fitScale: number): View {
  const scale = clampScale(start.scale * (dist / Math.max(1, startDist)), fitScale);
  const anchor = toCanvas(start, startMid);
  return { scale, tx: mid.x - anchor.x * scale, ty: mid.y - anchor.y * scale };
}

export function zoomAt(v: View, screenPoint: Point, factor: number, fitScale: number): View {
  const scale = clampScale(v.scale * factor, fitScale);
  const anchor = toCanvas(v, screenPoint);
  return { scale, tx: screenPoint.x - anchor.x * scale, ty: screenPoint.y - anchor.y * scale };
}

export function clampScale(scale: number, fitScale: number): number {
  return Math.min(fitScale * 16, Math.max(fitScale * 0.25, scale));
}
