/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin, type Rollup } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vite and Vitest run from the project root.
const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };

// BASE_PATH lets the same build run at "/" (local, custom domain) or
// "/avatarforge/" (GitHub Pages project site).
const base = process.env.BASE_PATH ?? '/';

/**
 * Content Security Policy as a <meta> tag (GitHub Pages can't send headers). Added to production builds only:
 * the dev server needs inline scripts. Network access is limited to this site and the configured Supabase project.
 */
function contentSecurityPolicy(): Plugin {
  let connect = "'self' blob: data:";
  return {
    name: 'avatarforge-csp',
    apply: 'build',
    configResolved(config) {
      const env = loadEnv(config.mode, process.cwd(), 'VITE_');
      const supabase = (process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '').trim();
      try {
        if (supabase) connect += ` ${new URL(supabase).origin}`;
      } catch {
        // Invalid URL: the app runs in local mode anyway.
      }
    },
    transformIndexHtml(html) {
      const policy = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        `connect-src ${connect}`,
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

/**
 * Offline caching (see docs/ARCHITECTURE.md, "PWA and offline caching"):
 * - The precache holds only the app shell: index.html, the entry chunk with its static imports and CSS, the font,
 *   icons and the manifest. Lazy chunks (Three.js, the editor, template library, accessory studio, GLB export…)
 *   are not downloaded at install.
 * - Every same-origin /assets/ file is cached on first use (CacheFirst; file names are content-hashed), so screens
 *   opened once keep working offline.
 * - The runtime cache is versioned per build (`af-assets-<buildId>`). After a version is active, the service worker
 *   warms the static import closure of every lazy route chunk into it, in the background (copied from the previous
 *   version's cache when unchanged, else fetched at low priority; network fetches are skipped on Save-Data/2g), then
 *   deletes the older af-assets-* caches and trims the cache to ASSET_CACHE_MAX_ENTRIES.
 */
/** Build identifier: BUILD_ID, else the commit on GitHub Actions, else the build time. */
export const BUILD_ID = (process.env.BUILD_ID ?? process.env.GITHUB_SHA?.slice(0, 12) ?? Date.now().toString(36)).replace(/[^\w.-]/g, '').slice(0, 40) || 'dev';
export const ASSET_CACHE_PREFIX = 'af-assets-';
export function assetCacheName(buildId: string): string {
  return `${ASSET_CACHE_PREFIX}${buildId}`;
}
export const ASSET_CACHE = assetCacheName(BUILD_ID);
export const ASSET_CACHE_MAX_ENTRIES = 160;
/** Same-origin hashed build files that are cached on first use. */
export const ASSET_URL_PATTERN = /\/assets\/[^/]+\.(?:js|css|woff2|png|svg|webp)$/;
/** The route warm-up list the build emits and the service worker reads. */
export const WARM_MANIFEST = 'sw-warm.json';
/** The module whose lazy() imports are the app's screens. */
export const ROUTES_MODULE = '/src/App.tsx';

/** Files the entry chunk needs to start: itself, its static imports (recursively) and their CSS/assets. */
export function staticClosure(bundle: Rollup.OutputBundle, roots: string[]): Set<string> {
  const out = new Set<string>();
  const visit = (file: string) => {
    if (out.has(file)) return;
    const item = bundle[file];
    if (!item) return;
    out.add(file);
    if (item.type !== 'chunk') return;
    for (const f of item.imports) visit(f);
    const meta = (item as { viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> } }).viteMetadata;
    for (const f of meta?.importedCss ?? []) out.add(f);
    for (const f of meta?.importedAssets ?? []) out.add(f);
  };
  roots.forEach(visit);
  return out;
}

/** Chunks that hold the given lazily imported modules (the app's screens), the editor first. */
export function routeChunks(bundle: Rollup.OutputBundle, routeModuleIds: Iterable<string>): string[] {
  const ids = new Set(routeModuleIds);
  const out: string[] = [];
  for (const item of Object.values(bundle)) {
    if (item.type !== 'chunk' || item.isEntry) continue;
    if ((item.facadeModuleId && ids.has(item.facadeModuleId)) || (item.moduleIds ?? []).some((m) => ids.has(m))) out.push(item.fileName);
  }
  const editorFirst = (f: string) => (/(?:^|\/)EditorScreen-/.test(f) ? 0 : 1);
  return out.sort((a, b) => editorFirst(a) - editorFirst(b));
}

/** What the service worker warms: the static import closure of every route chunk, minus the precached shell. */
export function warmList(bundle: Rollup.OutputBundle, routes: string[], shell: ReadonlySet<string>): string[] {
  return [...staticClosure(bundle, routes)].filter((f) => !shell.has(f));
}

/** Whether a precache manifest URL (relative to the build output) belongs in the lean precache. */
export function keepInPrecache(url: string, shell: ReadonlySet<string>): boolean {
  const m = /(?:^|\/)(assets\/[^?#]+)/.exec(url);
  if (!m) return true; // index.html, icons, manifest, sw helpers
  const path = m[1]!;
  if (path.endsWith('.woff2')) return true;
  return shell.has(path);
}

/** The lean precache: shell files only, each URL once (icons are listed by both the glob and includeAssets). */
export function leanPrecache<T extends { url: string }>(entries: T[], shell: ReadonlySet<string>): T[] {
  const seen = new Set<string>();
  return entries.filter((e) => {
    if (seen.has(e.url) || !keepInPrecache(e.url, shell)) return false;
    seen.add(e.url);
    return true;
  });
}

// The next three functions run inside the service worker (serialised into sw-warm.js): keep them self-contained.

/** Asset caches of older builds (deleted once the current build's warm-up is done). */
export function staleAssetCaches(keys: string[], current: string): string[] {
  return keys.filter((k) => k.startsWith('af-assets-') && k !== current);
}

/** Oldest entries to delete so the cache holds at most `max`; entries in `keep` (the warm list) are deleted last. */
export function cacheEvictions(keys: string[], keep: string[], max: number): string[] {
  const excess = keys.length - max;
  if (excess <= 0) return [];
  const pinned = new Set(keep);
  const order = keys.filter((k) => !pinned.has(k)).concat(keys.filter((k) => pinned.has(k)));
  return order.slice(0, excess);
}

/**
 * Whether the warm-up may use the network. Skipped when the user asked to save data or the connection is 2g;
 * without the Network Information API (Firefox, Safari) it warms. Skipped screens are cached on first use instead.
 */
export function shouldWarmNetwork(connection: { saveData?: boolean; effectiveType?: string } | null | undefined): boolean {
  if (!connection) return true;
  if (connection.saveData) return false;
  return connection.effectiveType !== '2g' && connection.effectiveType !== 'slow-2g';
}

/**
 * Service-worker add-on (imported by sw.js). On activation, and whenever a page asks (`{ type: 'AF_WARM' }`, sent in
 * an idle moment after load), it fills this build's asset cache with every screen's chunks, then removes older
 * af-assets-* caches and trims the cache. Never part of `activate`'s waitUntil, so page loads are not held up.
 * On Save-Data/2g it skips downloads and stays "not done" (older caches kept, retried next start); `force: true` downloads anyway.
 */
export function warmScript(cacheName: string, buildId: string, maxEntries: number): string {
  return `// Generated by vite.config.ts (avatarforge-pwa-assets). Best effort: failures are ignored.
const AF_ASSET_CACHE = ${JSON.stringify(cacheName)};
const AF_BUILD_ID = ${JSON.stringify(buildId)};
const AF_MAX_ENTRIES = ${maxEntries};
${staleAssetCaches.toString()}
${cacheEvictions.toString()}
${shouldWarmNetwork.toString()}
let afWarming = null;
let afWarmed = false;
// Last outcome, for diagnostics: a page can ask with { type: 'AF_WARM_STATUS' } and a MessageChannel port.
let afStatus = { state: 'never-ran' };
async function afWarmOnce(force) {
  afStatus = { state: 'running', force: !!force };
  const scope = self.registration.scope;
  const res = await fetch(new URL(${JSON.stringify(WARM_MANIFEST)} + '?v=' + encodeURIComponent(AF_BUILD_ID), scope).href, { cache: 'no-cache' });
  if (!res.ok) { afStatus = { state: 'manifest-' + res.status }; return false; }
  const urls = (await res.json()).urls.map((u) => new URL(u, scope).href);
  const cache = await caches.open(AF_ASSET_CACHE);
  const old = await Promise.all(staleAssetCaches(await caches.keys(), AF_ASSET_CACHE).map((name) => caches.open(name)));
  const network = force || shouldWarmNetwork(self.navigator && self.navigator.connection);
  let failed = 0;
  let lastError = '';
  for (const url of urls) {
    try {
      if (await cache.match(url, { ignoreVary: true })) continue;
      let hit;
      // Unchanged file names mean unchanged content: reuse the previous version's copy.
      for (const c of old) if (!hit) hit = await c.match(url, { ignoreVary: true });
      if (!hit && network) {
        const r = await fetch(url, { priority: 'low', credentials: 'same-origin' });
        if (r.ok) hit = r;
        else { failed++; lastError = url + ' HTTP ' + r.status; }
      }
      if (hit) await cache.put(url, hit);
      else if (!network) failed++; // Skipped on a slow link: not done, so older caches stay and it retries later.
    } catch (e) {
      lastError = url + ' ' + String(e);
      failed++; // Offline or over quota: retried on the next start.
    }
  }
  // Older caches stay until this version's warm-up succeeded, so offline keeps working mid-update.
  afStatus = { state: failed > 0 ? 'incomplete' : 'done', force: !!force, network, total: urls.length, failed, lastError };
  if (failed > 0) return false;
  for (const name of staleAssetCaches(await caches.keys(), AF_ASSET_CACHE)) await caches.delete(name);
  const keys = (await cache.keys()).map((r) => r.url);
  for (const url of cacheEvictions(keys, urls, AF_MAX_ENTRIES)) await cache.delete(url);
  return true;
}
function afWarm(force) {
  if (afWarmed) return Promise.resolve();
  if (!afWarming) {
    afWarming = afWarmOnce(force)
      .then((done) => { afWarmed = done; })
      .catch((e) => { afStatus = { state: 'error', error: String(e) }; })
      .finally(() => { afWarming = null; });
  }
  return afWarming;
}
self.addEventListener('activate', () => { afWarm(); });
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'AF_WARM') event.waitUntil(afWarm(event.data.force === true));
  if (event.data && event.data.type === 'AF_WARM_STATUS' && event.ports && event.ports[0]) event.ports[0].postMessage(afStatus);
});
`;
}

/** Filled at build time: the app shell (entry closure), used by the precache manifest transform. */
const shellFiles = new Set<string>();

function pwaAssetGraph(): Plugin {
  return {
    name: 'avatarforge-pwa-assets',
    // After Vite's CSS step, which deletes the empty .js of CSS-only chunks: listing those made the warm-up 404 forever.
    enforce: 'post',
    apply: 'build',
    generateBundle(_options, bundle) {
      shellFiles.clear();
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
      const entries = chunks.filter((c) => c.isEntry).map((c) => c.fileName);
      for (const f of staticClosure(bundle, entries)) shellFiles.add(f);
      const appId = [...this.getModuleIds()].find((id) => id.endsWith(ROUTES_MODULE));
      const screens = appId ? (this.getModuleInfo(appId)?.dynamicallyImportedIds ?? []) : [];
      if (screens.length === 0) this.warn('No lazy screens found in src/App.tsx: the offline warm-up list is empty.');
      const urls = warmList(bundle, routeChunks(bundle, screens), shellFiles);
      this.emitFile({ type: 'asset', fileName: WARM_MANIFEST, source: JSON.stringify({ buildId: BUILD_ID, cache: ASSET_CACHE, urls }) });
      this.emitFile({ type: 'asset', fileName: 'sw-warm.js', source: warmScript(ASSET_CACHE, BUILD_ID, ASSET_CACHE_MAX_ENTRIES) });
    },
  };
}

/** Workbox (generateSW) options; exported for tests. */
export const workboxOptions: NonNullable<Parameters<typeof VitePWA>[0]>['workbox'] = {
  globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
  // Lean precache: only the app shell (see the comment above ASSET_CACHE).
  manifestTransforms: [async (entries) => ({ manifest: leanPrecache(entries, shellFiles), warnings: [] })],
  importScripts: ['sw-warm.js'],
  navigateFallback: 'index.html',
  // Static pages published next to the app (the Graphify code map at <base>graph/) must not get the app shell.
  navigateFallbackDenylist: [/\/graph\//],
  runtimeCaching: [
    {
      urlPattern: ASSET_URL_PATTERN,
      handler: 'CacheFirst',
      options: {
        cacheName: ASSET_CACHE,
        expiration: { maxEntries: ASSET_CACHE_MAX_ENTRIES, purgeOnQuotaError: true },
        cacheableResponse: { statuses: [200] },
      },
    },
  ],
};

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    contentSecurityPolicy(),
    pwaAssetGraph(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // Workbox minifies sw.js with terser worker threads, which never finish on Android
      // (VSCodroid). Minify only on CI (GitHub Actions sets CI=true); the phone build gets a
      // readable, fully working sw.js.
      mode: process.env.CI ? 'production' : 'development',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'AvatarForge',
        short_name: 'AvatarForge',
        description: 'Mobile-first creative studio for Roblox clothing creators.',
        theme_color: '#0e0a1f',
        background_color: '#0e0a1f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: workboxOptions,
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
    // The only chunk over Vite's 500 kB default is Three.js (~560 kB, ~140 kB gzipped), which loads on demand
    // when a 3D preview or avatar picture is first needed — never at startup. Anything else this big is a regression.
    chunkSizeWarningLimit: 600,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    // Generous per-test limit for slow phones under load (CI is much faster; real hangs still fail).
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
