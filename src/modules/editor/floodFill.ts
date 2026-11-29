/** Minimal ImageData shape so the algorithm is testable without a browser canvas. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Contiguous-area flood fill mask (4-way scanline). Compares RGBA against the seed colour; `tolerance` is the
 * maximum per-channel difference (0–255). Returns 1 for pixels to fill. `limit` optionally restricts filling to a
 * rectangle (e.g. one template face) so paint can't leak into neighbouring parts.
 */
export function floodFillMask(
  img: Pixels,
  sx: number,
  sy: number,
  tolerance = 32,
  limit?: { x: number; y: number; w: number; h: number },
): Uint8Array {
  const { width, height, data } = img;
  const mask = new Uint8Array(width * height);
  const x0 = Math.max(0, limit?.x ?? 0);
  const y0 = Math.max(0, limit?.y ?? 0);
  const x1 = Math.min(width, limit ? limit.x + limit.w : width) - 1;
  const y1 = Math.min(height, limit ? limit.y + limit.h : height) - 1;
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < x0 || sy < y0 || sx > x1 || sy > y1) return mask;
  const si = (sy * width + sx) * 4;
  const r = data[si]!, g = data[si + 1]!, b = data[si + 2]!, a = data[si + 3]!;
  const matches = (i: number) => {
    const p = i * 4;
    // Fully transparent pixels match each other regardless of their hidden RGB.
    if (a === 0 && data[p + 3]! <= tolerance) return true;
    return (
      Math.abs(data[p]! - r) <= tolerance &&
      Math.abs(data[p + 1]! - g) <= tolerance &&
      Math.abs(data[p + 2]! - b) <= tolerance &&
      Math.abs(data[p + 3]! - a) <= tolerance
    );
  };
  const stack: number[] = [sx, sy];
  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    let i = y * width + x;
    while (x > x0 && !mask[i - 1] && matches(i - 1)) {
      x--;
      i--;
    }
    let up = false;
    let down = false;
    for (; x <= x1 && !mask[i] && matches(i); x++, i++) {
      mask[i] = 1;
      if (y > y0) {
        const ui = i - width;
        const m = !mask[ui] && matches(ui);
        if (m && !up) stack.push(x, y - 1);
        up = m;
      }
      if (y < y1) {
        const di = i + width;
        const m = !mask[di] && matches(di);
        if (m && !down) stack.push(x, y + 1);
        down = m;
      }
    }
  }
  return mask;
}

export function hexToRgba(hex: string, alpha = 255): [number, number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  if (!/^[0-9a-f]{6}$/i.test(full) || Number.isNaN(n)) return [0, 0, 0, alpha];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Writes `color` into every masked pixel of `target`. Returns the number of pixels changed. */
export function applyMask(target: Pixels, mask: Uint8Array, color: string): number {
  const [r, g, b, a] = hexToRgba(color);
  let n = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const p = i * 4;
    target.data[p] = r;
    target.data[p + 1] = g;
    target.data[p + 2] = b;
    target.data[p + 3] = a;
    n++;
  }
  return n;
}
