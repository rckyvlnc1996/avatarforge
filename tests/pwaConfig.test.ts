import { describe, expect, it } from 'vitest';
import type { Rollup } from 'vite';
import config, { ASSET_CACHE, ASSET_URL_PATTERN, keepInPrecache, leanPrecache, staticClosure, warmScript, workboxOptions } from '../vite.config';

const chunk = (fileName: string, imports: string[] = [], isEntry = false, css: string[] = []) =>
  ({ type: 'chunk', fileName, imports, isEntry, viteMetadata: { importedCss: new Set(css), importedAssets: new Set() } }) as unknown as Rollup.OutputChunk;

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
    const rule = wb.runtimeCaching[0]!;
    expect(rule.handler).toBe('CacheFirst');
    expect(rule.options.cacheName).toBe(ASSET_CACHE);
    expect(ASSET_CACHE).toMatch(/-v\d+$/);
    expect(rule.options.expiration.purgeOnQuotaError).toBe(true);
    expect(rule.options.expiration.maxEntries).toBeGreaterThanOrEqual(80);
    expect(ASSET_URL_PATTERN.test('/assets/scene-e.js')).toBe(true);
    expect(ASSET_URL_PATTERN.test('/assets/x.css')).toBe(true);
    expect(ASSET_URL_PATTERN.test('/index.html')).toBe(false);
  });

  it('the warm-up script lists the editor chunks and drops old asset caches', () => {
    const editor = [...staticClosure(bundle, ['assets/EditorScreen-c.js'])].filter((f) => !shell.has(f));
    expect(editor.sort()).toEqual(['assets/EditorScreen-c.css', 'assets/EditorScreen-c.js', 'assets/render-d.js']);
    const js = warmScript(editor);
    expect(js).toContain('"assets/render-d.js"');
    expect(js).toContain(`"${ASSET_CACHE}"`);
    expect(js).toContain("key.startsWith('af-assets-')");
  });
});
