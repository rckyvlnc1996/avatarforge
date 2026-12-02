import { expect, test, type Page } from '@playwright/test';

// Offline screens across service-worker versions (docs/ARCHITECTURE.md, "PWA and offline caching").
// After activation the worker copies or downloads every lazy screen's chunks into this build's asset cache
// (af-assets-<buildId>) and only then deletes older af-assets-* caches.
// Limitation: a real update (two builds with different BUILD_ID swapped under a running browser) is not simulated
// here; the copy-from-previous-version and cleanup logic is unit-tested in tests/pwaConfig.test.ts by running the
// generated sw-warm.js against fake caches.
test.use({ serviceWorkers: 'allow' });

async function controlledBySw(page: Page) {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'service worker controls the page' }).toBe(true);
}

/** Waits until the background warm-up has stored every file listed in sw-warm.json; returns the asset cache names. */
async function warmedUp(page: Page) {
  const manifest = await page.evaluate(async () => (await (await fetch('sw-warm.json', { cache: 'no-store' })).json()) as { cache: string; urls: string[] });
  expect(manifest.urls.some((u) => /AccessoryStudio-/.test(u))).toBe(true);
  await expect
    .poll(
      () =>
        page.evaluate(async ({ cache, urls }) => {
          // Like each app start: ask again (force: CI's headless connection can read as slow, which skips downloads). A first pass at activation can fail before the page is controlled;
          // a file that never downloads still fails this check.
          (await navigator.serviceWorker.ready).active?.postMessage({ type: 'AF_WARM', force: true });
          const c = await caches.open(cache);
          const missing: string[] = [];
          for (const u of urls) if (!(await c.match(new URL(u, location.href).href, { ignoreVary: true }))) missing.push(u);
          // On failure the diff names the files that never arrive (and which caches exist).
          if (!missing.length) return null;
          // The worker's own account of its last run (never-ran / incomplete with the failing file / error).
          const worker = await new Promise((resolve) => {
            const ch = new MessageChannel();
            ch.port1.onmessage = (e) => resolve(e.data);
            navigator.serviceWorker.controller?.postMessage({ type: 'AF_WARM_STATUS' }, [ch.port2]);
            setTimeout(() => resolve('no reply'), 1000);
          });
          return { worker, missingCount: missing.length, missing: missing.slice(0, 3), caches: await caches.keys() };
        }, manifest),
      { message: 'every screen is cached for offline use', timeout: 30_000 },
    )
    .toBeNull();
  return manifest;
}

test('a screen opened online works offline after a reload; a screen not yet downloaded shows a friendly fallback', async ({ page, context }) => {
  await controlledBySw(page);

  // Open the Accessory Studio online (an unknown id still loads the studio's code and shows its own message).
  await page.goto('/#/accessory/e2e-missing');
  await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();

  const manifest = await warmedUp(page);
  // One asset cache, named after this build.
  const assetCaches = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('af-assets-')));
  expect(assetCaches).toEqual([manifest.cache]);

  // Simulate a screen whose code is not on the device yet (e.g. warm-up skipped on Save-Data): drop Forge Academy's chunk.
  const removed = await page.evaluate(async ({ cache, urls }) => {
    const c = await caches.open(cache);
    const academy = urls.filter((u) => /(?:^|\/)AcademyScreen-[^/]+\.js$/.test(u));
    for (const u of academy) await c.delete(new URL(u, location.href).href);
    return academy.length;
  }, manifest);
  expect(removed).toBe(1);

  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();

    // Leave and come back to the studio offline.
    await page.evaluate(() => {
      location.hash = '#/';
    });
    await expect(page.getByRole('status').filter({ hasText: 'You’re offline' })).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#/accessory/e2e-missing';
    });
    await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();

    // A screen not downloaded yet: friendly message and Retry instead of a blank screen.
    await page.evaluate(() => {
      location.hash = '#/academy';
    });
    await expect(page.getByRole('heading', { name: 'This screen isn’t available offline yet' })).toBeVisible();
    await expect(page.getByText(/Connect once to download it\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();

    // Navigating away resets the message.
    await page.evaluate(() => {
      location.hash = '#/accessory/e2e-missing';
    });
    await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }

  // Back online: the failed screen offers Retry, which loads it.
  await page.evaluate(() => {
    location.hash = '#/academy';
  });
  const academy = page.getByRole('heading', { name: 'Forge Academy', level: 1 });
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(academy.or(retry)).toBeVisible();
  if (await retry.isVisible()) await retry.click();
  await expect(academy).toBeVisible();
});
