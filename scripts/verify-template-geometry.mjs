#!/usr/bin/env node
// Re-verifies src/modules/templates/geometry.ts against Roblox's official classic clothing templates.
// Downloads the official PNGs at run time (needs internet; not part of normal tests), decodes them with a tiny
// zlib PNG decoder and checks that every region's edges line up with the coloured faces in the images.
// Usage: npm run verify:template
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const SOURCES = [
  'https://prod.docsiteassets.roblox.com/assets/accessories/classic-clothing/Template-Shirts-R15.png',
  'https://prod.docsiteassets.roblox.com/assets/accessories/classic-clothing/Template-Pants-R15.png',
];

/** Reads the region table straight from geometry.ts so the script checks exactly what the app ships. */
function loadRegions() {
  const src = readFileSync(new URL('../src/modules/templates/geometry.ts', import.meta.url), 'utf8');
  const regions = [...src.matchAll(/r\('(torso|right|left)', '([UDLRFB])', (\d+), (\d+), (\d+), (\d+)\)/g)].map((m) => ({
    id: `${m[1]}-${m[2]}`,
    x: +m[3], y: +m[4], w: +m[5], h: +m[6],
  }));
  if (regions.length !== 18) throw new Error(`Expected 18 regions in geometry.ts, found ${regions.length}`);
  return regions;
}

function decodePng(buf) {
  let o = 8, W, H, ct, bd;
  const idat = [];
  let plte;
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('latin1', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); bd = d[8]; ct = d[9]; if (d[12]) throw new Error('Interlaced PNG not supported'); }
    if (type === 'PLTE') plte = d;
    if (type === 'IDAT') idat.push(d);
    o += 12 + len;
  }
  if (bd !== 8) throw new Error(`Unsupported bit depth ${bd}`);
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = inflateSync(Buffer.concat(idat));
  const st = W * bpp, out = Buffer.alloc(H * st);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (st + 1)];
    for (let x = 0; x < st; x++) {
      const r = raw[y * (st + 1) + 1 + x], a = x >= bpp ? out[y * st + x - bpp] : 0, u = y ? out[(y - 1) * st + x] : 0, c = x >= bpp && y ? out[(y - 1) * st + x - bpp] : 0;
      let v;
      if (f === 0) v = r;
      else if (f === 1) v = r + a;
      else if (f === 2) v = r + u;
      else if (f === 3) v = r + ((a + u) >> 1);
      else { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? u : c); }
      out[y * st + x] = v & 255;
    }
  }
  const px = (x, y) => {
    const i = y * st + x * bpp;
    if (ct === 3) { const k = out[i] * 3; return [plte[k], plte[k + 1], plte[k + 2]]; }
    if (ct === 0 || ct === 4) return [out[i], out[i], out[i]];
    return [out[i], out[i + 1], out[i + 2]];
  };
  return { width: W, height: H, px };
}

// The official template paints each face in a saturated colour; gaps and background are grey.
const saturated = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) > 60;
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 40);

function checkRegion(img, reg) {
  const { x, y, w, h } = reg;
  // Dominant colour sampled a few pixels in from the top-left corner.
  const colour = img.px(x + 3, y + 3);
  const problems = [];
  if (!saturated(colour)) problems.push('corner is not a coloured face');
  const ring = (coords) => coords.filter(([cx, cy]) => cx >= 0 && cy >= 0 && cx < img.width && cy < img.height);
  const inside = ring([
    ...Array.from({ length: w }, (_, i) => [x + i, y]), ...Array.from({ length: w }, (_, i) => [x + i, y + h - 1]),
    ...Array.from({ length: h }, (_, i) => [x, y + i]), ...Array.from({ length: h }, (_, i) => [x + w - 1, y + i]),
  ]);
  const outside = ring([
    ...Array.from({ length: w }, (_, i) => [x + i, y - 1]), ...Array.from({ length: w }, (_, i) => [x + i, y + h]),
    ...Array.from({ length: h }, (_, i) => [x - 1, y + i]), ...Array.from({ length: h }, (_, i) => [x + w, y + i]),
  ]);
  const insideOk = inside.filter(([cx, cy]) => same(img.px(cx, cy), colour)).length / inside.length;
  const outsideLeak = outside.filter(([cx, cy]) => same(img.px(cx, cy), colour)).length / Math.max(1, outside.length);
  if (insideOk < 0.85) problems.push(`only ${(insideOk * 100).toFixed(0)}% of the inner edge matches the face colour`);
  if (outsideLeak > 0.05) problems.push(`${(outsideLeak * 100).toFixed(0)}% of the outer edge still has the face colour (region too small?)`);
  return problems;
}

const regions = loadRegions();
let failed = false;
for (const url of SOURCES) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
  const img = decodePng(Buffer.from(await res.arrayBuffer()));
  const name = url.split('/').pop();
  if (img.width !== 585 || img.height !== 559) {
    console.error(`✗ ${name}: size is ${img.width}×${img.height}, expected 585×559`);
    failed = true;
    continue;
  }
  for (const reg of regions) {
    const problems = checkRegion(img, reg);
    if (problems.length) {
      failed = true;
      console.error(`✗ ${name} ${reg.id}: ${problems.join('; ')}`);
    }
  }
  if (!failed) console.log(`✓ ${name}: 585×559, all ${regions.length} regions match`);
}
if (failed) {
  console.error('Template geometry does NOT match the official files. Do not ship; update geometry.ts after checking the new template.');
  process.exit(1);
}
