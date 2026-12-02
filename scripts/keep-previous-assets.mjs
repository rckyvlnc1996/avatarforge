// Copies the live site's current hashed files into dist/assets before a deploy, so a browser still running the
// previous version (an update waits for the user's OK) can open screens it has not loaded yet instead of 404ing.
// Best effort: any failure leaves the new build as it is.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const site = process.argv[2]; // e.g. https://user.github.io/avatarforge/
const dist = process.argv[3] ?? 'dist';
if (!site) throw new Error('usage: keep-previous-assets.mjs <live site url> [dist]');

async function text(url) {
  const r = await fetch(url, { cache: 'no-store' });
  return r.ok ? r.text() : '';
}

try {
  const names = new Set();
  const warm = await text(new URL('sw-warm.json', site));
  if (warm) for (const u of JSON.parse(warm).urls ?? []) names.add(u);
  for (const page of ['index.html', 'sw.js']) for (const m of (await text(new URL(page, site))).matchAll(/assets\/[\w.-]+\.(?:js|css)/g)) names.add(m[0]);
  let kept = 0;
  for (const name of names) {
    if (!/^assets\/[\w.-]+$/.test(name)) continue;
    const out = join(dist, name);
    if (existsSync(out)) continue;
    const r = await fetch(new URL(name, site));
    if (!r.ok) continue;
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    kept++;
  }
  console.log(`kept ${kept} file(s) from the live version`);
} catch (e) {
  console.log(`could not keep the live version's files: ${e}`);
}
