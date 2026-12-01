import { describe, expect, it } from 'vitest';
import type { Rollup } from 'vite';
import config, {
  ASSET_CACHE,
  ASSET_URL_PATTERN,
  assetCacheName,
  BUILD_ID,
  cacheEvictions,
  keepInPrecache,
  leanPrecache,
  routeChunks,
  shouldWarmNetwork,
  staleAssetCaches,
  staticClosure,
  warmList,
  warmScript,
  workboxOptions,
} from '../vite.config';

const chunk = (fileName: string, imports: string[] = [], isEntry = false, css: string[] = []) =>
  ({ type: 'chunk', fileName, imports, isEntry, facadeModuleId: `/app/src/${fileName.slice(7, fileName.lastIndexOf('-'))}.tsx`, moduleIds: [], viteMetadata: { importedCss: new Set(css), importedAssets: new Set() } }) as unknown as Rollup.OutputChunk;

const bundle: Rollup.OutputBundle = Object.fromEntries(
  [
    chunk('assets/index-a.js', ['assets/react-b.js'], true, ['assets/index-a.css']),
    chunk('assets/react-b.js'),
    chunk('assets/EditorScreen-c.js', ['assets/render-d.js', 'assets/react-b.js'], false, ['assets/EditorScreen-c.css']),
    chunk('assets/render-d.js'),
    chunk('assets/scene-e.js', ['assets/three.core-f.js']),
    chunk('assets/three.core-f.js'),
    chunk('assets/AccessoryStudio-g.js', ['assets/scene-e.js']),
    chunk('assets/exportGlb-h.js'),
    chunk('assets/library-i.js'),
  ].map((c) => [c.fileName, c]),
);

describe('lean service-worker precache', () => {
  const shell = staticClosure(bundle, ['assets/index-a.js']);

  it('the shell is the entry chunk, its static imports and CSS', () => {
    expect([...shell].sort()).toEqual(['assets/index-a.css', 'assets/index-a.js', 'assets/react-b.js']);
  });

  it('excludes Three.js, the accessory studio, GLB export, the library and the editor from the precache', () => {
    const manifest = [
      'index.html',
      'manifest.webmanifest',
      'icons/icon-192.png',
      'icons/icon-192.png',
      'sw-warm.js',
      'assets/outfit-latin-wght-normal-x.woff2',
      ...Object.keys(bundle),
      'assets/index-a.css',
      'assets/EditorScreen-c.css',
    ].map((url) => ({ url, revision: null }));
    const kept = leanPrecache(manifest, shell).map((e) => e.url);
    expect(kept).toEqual([
      'index.html',
      'manifest.webmanifest',
      'icons/icon-192.png',
      'sw-warm.js',
      'assets/outfit-latin-wght-normal-x.woff2',
      'assets/index-a.js',
      'assets/react-b.js',
      'assets/index-a.css',
    ]);
    for (const heavy of ['scene', 'three', 'AccessoryStudio', 'exportGlb', 'library', 'EditorScreen']) expect(kept.join()).not.toContain(heavy);
  });

  it('handles URLs with a base path', () => {
    expect(keepInPrecache('/avatarforge/assets/scene-e.js', shell)).toBe(false);
    expect(keepInPrecache('/avatarforge/assets/index-a.js', shell)).toBe(true);
  });

  it('the vite config wires the transform and a versioned CacheFirst runtime cache for lazy chunks', () => {
    const plugins = (config.plugins ?? []).flat(3) as { name?: string }[];
    expect(plugins.some((p) => p?.name === 'avatarforge-pwa-assets')).toBe(true);
    const wb = workboxOptions as unknown as {
      manifestTransforms: unknown[];
      importScripts: string[];
      runtimeCaching: { urlPattern: RegExp; handler: string; options: { cacheName: string; expiration: { maxEntries: number; purgeOnQuotaError: boolean } } }[];
    };
    expect(wb.manifestTransforms).toHaveLength(1);
    expect(wb.importScripts).toEqual(['sw-warm.js']);
    const deny = (workboxOptions as { navigateFallbackDenylist: RegExp[] }).navigateFallbackDenylist;
    expect(deny.some((r) => r.test('/avatarforge/graph/'))).toBe(true);
    expect(deny.some((r) => r.test('/avatarforge/graph/index.html'))).toBe(true);
    expect(deny.some((r) => r.test('/avatarforge/'))).toBe(false);
    const rule = wb.runtimeCaching[0]!;
    expect(rule.handler).toBe('CacheFirst');
    expect(rule.options.cacheName).toBe(ASSET_CACHE);
    expect(ASSET_CACHE).toBe(`af-assets-${BUILD_ID}`);
    expect(rule.options.expiration.purgeOnQuotaError).toBe(true);
    expect(rule.options.expiration.maxEntries).toBeGreaterThanOrEqual(80);
    expect(ASSET_URL_PATTERN.test('/assets/scene-e.js')).toBe(true);
    expect(ASSET_URL_PATTERN.test('/assets/x.css')).toBe(true);
    expect(ASSET_URL_PATTERN.test('/index.html')).toBe(false);
  });
});

describe('route warm-up list (build plugin)', () => {
  const shell = staticClosure(bundle, ['assets/index-a.js']);
  const screens = ['/app/src/AccessoryStudio.tsx', '/app/src/EditorScreen.tsx', '/app/src/exportGlb.tsx'];

  it('finds the chunk of every lazy screen, the editor first, and never the entry', () => {
    expect(routeChunks(bundle, screens)).toEqual(['assets/EditorScreen-c.js', 'assets/AccessoryStudio-g.js', 'assets/exportGlb-h.js']);
    expect(routeChunks(bundle, ['/app/src/index.tsx'])).toEqual([]);
  });

  it('finds a screen whose module was merged into another chunk', () => {
    const merged = { ...bundle, 'assets/shared-z.js': { ...chunk('assets/shared-z.js'), facadeModuleId: null, moduleIds: ['/app/src/Academy.tsx'] } as unknown as Rollup.OutputChunk };
    expect(routeChunks(merged, ['/app/src/Academy.tsx'])).toEqual(['assets/shared-z.js']);
  });

  it('warms the static import closure of every screen (CSS and shared chunks included), minus the precached shell', () => {
    const urls = warmList(bundle, routeChunks(bundle, screens), shell);
    expect(urls).toEqual([
      'assets/EditorScreen-c.js',
      'assets/render-d.js',
      'assets/EditorScreen-c.css',
      'assets/AccessoryStudio-g.js',
      'assets/scene-e.js',
      'assets/three.core-f.js',
      'assets/exportGlb-h.js',
    ]);
    expect(urls).not.toContain('assets/react-b.js');
  });
});

describe('versioned asset cache and cleanup', () => {
  it('names the cache after the build', () => {
    expect(assetCacheName('abc123')).toBe('af-assets-abc123');
    expect(BUILD_ID).toMatch(/^[\w.-]+$/);
  });

  it('lists older af-assets-* caches for deletion, never the current one or unrelated caches', () => {
    const keys = ['af-assets-v1', 'af-assets-old', 'af-assets-new', 'workbox-precache-v2-x', 'avatarforge-other'];
    expect(staleAssetCaches(keys, 'af-assets-new')).toEqual(['af-assets-v1', 'af-assets-old']);
  });

  it('trims the oldest entries over the limit, keeping warm-list files longest', () => {
    expect(cacheEvictions(['a', 'b', 'c'], [], 5)).toEqual([]);
    expect(cacheEvictions(['a', 'b', 'c', 'd', 'e'], ['a', 'c'], 3)).toEqual(['b', 'd']);
    expect(cacheEvictions(['a', 'b', 'c'], ['a', 'b', 'c'], 2)).toEqual(['a']);
  });

  it('skips network warm-up on Save-Data and 2g, warms otherwise or without the Network Information API', () => {
    expect(shouldWarmNetwork(undefined)).toBe(true);
    expect(shouldWarmNetwork({ effectiveType: '4g' })).toBe(true);
    expect(shouldWarmNetwork({ effectiveType: '3g' })).toBe(true);
    expect(shouldWarmNetwork({ saveData: true, effectiveType: '4g' })).toBe(false);
    expect(shouldWarmNetwork({ effectiveType: '2g' })).toBe(false);
    expect(shouldWarmNetwork({ effectiveType: 'slow-2g' })).toBe(false);
  });
});

/** Runs the generated sw-warm.js against in-memory caches and a fake network. */
function runWarmScript(opts: { caches: Record<string, string[]>; online?: boolean; connection?: { saveData?: boolean }; max?: number; cache?: string }) {
  const scope = 'https://x.test/avatarforge/';
  const store = new Map(Object.entries(opts.caches).map(([name, urls]) => [name, new Map(urls.map((u) => [u, { ok: true, from: name }]))]));
  const open = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name)!;
    return {
      match: async (u: string) => m.get(u),
      put: async (u: string, r: unknown) => void m.set(u, r as { ok: boolean; from: string }),
      delete: async (u: string) => m.delete(u),
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
  };
  const fakeCaches = { open: async (n: string) => open(n), keys: async () => [...store.keys()], delete: async (n: string) => store.delete(n) };
  const fetched: string[] = [];
  const manifest = { urls: ['assets/EditorScreen-c.js', 'assets/AccessoryStudio-g.js', 'assets/three.core-f.js'] };
  const fakeFetch = async (url: string) => {
    if (opts.online === false) throw new TypeError('Failed to fetch');
    if (url.includes('sw-warm.json')) return { ok: true, json: async () => manifest };
    fetched.push(url);
    return { ok: true, from: 'network' };
  };
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = { registration: { scope }, navigator: { connection: opts.connection }, addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] = fn) };
  const cacheName = opts.cache ?? 'af-assets-new';
  new Function('self', 'caches', 'fetch', warmScript(cacheName, 'new', opts.max ?? 100))(self, fakeCaches, fakeFetch);
  const warm = async (force = false) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.message!({ data: { type: 'AF_WARM', force }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  const abs = (f: string) => scope + f;
  return { store, fetched, warm, abs, listeners };
}

describe('generated sw-warm.js', () => {
  it('copies unchanged files from the previous version, fetches the rest, then deletes the old cache', async () => {
    const sw = runWarmScript({ caches: { 'af-assets-old': ['https://x.test/avatarforge/assets/three.core-f.js', 'https://x.test/avatarforge/assets/Old-1.js'], 'workbox-precache-v2': [] } });
    expect(Object.keys(sw.listeners).sort()).toEqual(['activate', 'message']);
    await sw.warm();
    const cache = sw.store.get('af-assets-new')!;
    expect([...cache.keys()].sort()).toEqual(['assets/AccessoryStudio-g.js', 'assets/EditorScreen-c.js', 'assets/three.core-f.js'].map(sw.abs));
    expect((cache.get(sw.abs('assets/three.core-f.js')) as { from: string }).from).toBe('af-assets-old');
    expect(sw.fetched).toEqual([sw.abs('assets/EditorScreen-c.js'), sw.abs('assets/AccessoryStudio-g.js')]);
    expect([...sw.store.keys()].sort()).toEqual(['af-assets-new', 'workbox-precache-v2']);
  });

  it('keeps the old cache while offline, so the previous version still works mid-update', async () => {
    const sw = runWarmScript({ online: false, caches: { 'af-assets-old': ['https://x.test/avatarforge/assets/Old-1.js'] } });
    await sw.warm();
    expect(sw.store.has('af-assets-old')).toBe(true);
  });

  it('on Save-Data, downloads nothing, reuses old copies and keeps the old cache (warm-up not complete)', async () => {
    const sw = runWarmScript({ connection: { saveData: true }, caches: { 'af-assets-old': ['https://x.test/avatarforge/assets/three.core-f.js'] } });
    await sw.warm();
    expect(sw.fetched).toEqual([]);
    expect([...sw.store.get('af-assets-new')!.keys()]).toEqual([sw.abs('assets/three.core-f.js')]);
    expect(sw.store.has('af-assets-old')).toBe(true);
    // Not marked done: the next request tries again.
    await sw.warm(true);
    expect(sw.fetched.length).toBe(2);
    expect(sw.store.has('af-assets-old')).toBe(false);
  });

  it('enforces the entry limit on warm-up writes', async () => {
    const visited = ['assets/Visited-1.js', 'assets/Visited-2.js'].map((f) => 'https://x.test/avatarforge/' + f);
    const sw = runWarmScript({ max: 3, caches: { 'af-assets-new': visited } });
    await sw.warm();
    expect([...sw.store.get('af-assets-new')!.keys()].sort()).toEqual(['assets/AccessoryStudio-g.js', 'assets/EditorScreen-c.js', 'assets/three.core-f.js'].map(sw.abs));
  });
});
