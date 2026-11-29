// Generates AvatarForge PWA icons with no dependencies: a tiny PNG encoder
// (Node zlib + CRC32) and a supersampled rasterizer for a shirt silhouette.
// Run: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Shirt silhouette in a 0..1 unit square (clockwise polygon).
const SHIRT = [
  [0.36, 0.2], [0.44, 0.2], [0.5, 0.27], [0.56, 0.2], [0.64, 0.2],
  [0.84, 0.32], [0.77, 0.45], [0.69, 0.41], [0.69, 0.8], [0.31, 0.8],
  [0.31, 0.41], [0.23, 0.45], [0.16, 0.32],
];
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inRoundedRect(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const TOP = [124, 77, 255];
const BOTTOM = [56, 189, 248];
const SPARK = [255, 209, 102];

function render(size, { maskable }) {
  const ss = 4; // supersampling factor per axis
  const buf = Buffer.alloc(size * size * 4);
  // Maskable icons need a full-bleed background and content within the 80% safe zone.
  const scale = maskable ? 0.72 : 1;
  const off = (1 - scale) / 2;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) / size;
          const y = (py + (sy + 0.5) / ss) / size;
          const bg = maskable ? true : inRoundedRect(x, y, 0.22);
          if (!bg) continue;
          const t = (x + y) / 2;
          let c = TOP.map((v, i) => v + (BOTTOM[i] - v) * t);
          const ux = (x - off) / scale;
          const uy = (y - off) / scale;
          if (inPoly(ux, uy, SHIRT)) c = [255, 255, 255];
          // small star on the chest
          const dx = ux - 0.5, dy = uy - 0.55;
          const ang = Math.atan2(dy, dx);
          const rad = Math.hypot(dx, dy);
          const star = 0.05 + 0.045 * Math.cos(5 * ang);
          if (rad < star) c = SPARK;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = ss * ss;
      const i = (py * size + px) * 4;
      const cov = a / n;
      // un-premultiply colour by coverage
      buf[i] = cov ? Math.round((r / n) * (255 / cov)) : 0;
      buf[i + 1] = cov ? Math.round((g / n) * (255 / cov)) : 0;
      buf[i + 2] = cov ? Math.round((b / n) * (255 / cov)) : 0;
      buf[i + 3] = Math.round(cov);
    }
  }
  return encodePng(size, buf);
}

const targets = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
];
for (const [name, size, maskable] of targets) {
  writeFileSync(join(outDir, name), render(size, { maskable }));
  console.log('wrote', name);
}

const pts = SHIRT.map(([x, y]) => `${x * 100},${y * 100}`).join(' ');
writeFileSync(
  join(outDir, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgb(${TOP})"/><stop offset="1" stop-color="rgb(${BOTTOM})"/></linearGradient></defs><rect width="100" height="100" rx="22" fill="url(#g)"/><polygon points="${pts}" fill="#fff"/><circle cx="50" cy="55" r="6" fill="rgb(${SPARK})"/></svg>\n`,
);
console.log('wrote icon.svg');
