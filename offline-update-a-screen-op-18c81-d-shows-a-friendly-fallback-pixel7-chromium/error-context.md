# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: offline-update.spec.ts >> a screen opened online works offline after a reload; a screen not yet downloaded shows a friendly fallback
- Location: tests/e2e/offline-update.spec.ts:51:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Couldn’t open this accessory' })
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Couldn’t open this accessory' }) with timeout 10000ms
  - waiting for getByRole('heading', { name: 'Couldn’t open this accessory' })

```

```yaml
- status: You’re offline. Your designs still save on this device.
- alert:
  - heading "This screen isn’t available offline yet" [level=1]
  - paragraph: Connect once to download it. Your saved projects are safe on this device.
  - button "Retry"
- status
```

# Test source

```ts
  1   | import { expect, test, type Page } from '@playwright/test';
  2   | 
  3   | // Offline screens across service-worker versions (docs/ARCHITECTURE.md, "PWA and offline caching").
  4   | // After activation the worker copies or downloads every lazy screen's chunks into this build's asset cache
  5   | // (af-assets-<buildId>) and only then deletes older af-assets-* caches.
  6   | // Limitation: a real update (two builds with different BUILD_ID swapped under a running browser) is not simulated
  7   | // here; the copy-from-previous-version and cleanup logic is unit-tested in tests/pwaConfig.test.ts by running the
  8   | // generated sw-warm.js against fake caches.
  9   | test.use({ serviceWorkers: 'allow' });
  10  | 
  11  | async function controlledBySw(page: Page) {
  12  |   await page.goto('/');
  13  |   await page.evaluate(async () => {
  14  |     await navigator.serviceWorker.ready;
  15  |   });
  16  |   await page.reload();
  17  |   await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'service worker controls the page' }).toBe(true);
  18  | }
  19  | 
  20  | /** Waits until the background warm-up has stored every file listed in sw-warm.json; returns the asset cache names. */
  21  | async function warmedUp(page: Page) {
  22  |   const manifest = await page.evaluate(async () => (await (await fetch('sw-warm.json', { cache: 'no-store' })).json()) as { cache: string; urls: string[] });
  23  |   expect(manifest.urls.some((u) => /AccessoryStudio-/.test(u))).toBe(true);
  24  |   await expect
  25  |     .poll(
  26  |       () =>
  27  |         page.evaluate(async ({ cache, urls }) => {
  28  |           // Like each app start: ask again (force: CI's headless connection can read as slow, which skips downloads). A first pass at activation can fail before the page is controlled;
  29  |           // a file that never downloads still fails this check.
  30  |           (await navigator.serviceWorker.ready).active?.postMessage({ type: 'AF_WARM', force: true });
  31  |           const c = await caches.open(cache);
  32  |           const missing: string[] = [];
  33  |           for (const u of urls) if (!(await c.match(new URL(u, location.href).href, { ignoreVary: true }))) missing.push(u);
  34  |           // On failure the diff names the files that never arrive (and which caches exist).
  35  |           if (!missing.length) return null;
  36  |           // The worker's own account of its last run (never-ran / incomplete with the failing file / error).
  37  |           const worker = await new Promise((resolve) => {
  38  |             const ch = new MessageChannel();
  39  |             ch.port1.onmessage = (e) => resolve(e.data);
  40  |             navigator.serviceWorker.controller?.postMessage({ type: 'AF_WARM_STATUS' }, [ch.port2]);
  41  |             setTimeout(() => resolve('no reply'), 1000);
  42  |           });
  43  |           return { worker, missingCount: missing.length, missing: missing.slice(0, 3), caches: await caches.keys() };
  44  |         }, manifest),
  45  |       { message: 'every screen is cached for offline use', timeout: 30_000 },
  46  |     )
  47  |     .toBeNull();
  48  |   return manifest;
  49  | }
  50  | 
  51  | test('a screen opened online works offline after a reload; a screen not yet downloaded shows a friendly fallback', async ({ page, context }) => {
  52  |   await controlledBySw(page);
  53  | 
  54  |   // Open the Accessory Studio online (an unknown id still loads the studio's code and shows its own message).
  55  |   await page.goto('/#/accessory/e2e-missing');
  56  |   await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();
  57  | 
  58  |   const manifest = await warmedUp(page);
  59  |   // One asset cache, named after this build.
  60  |   const assetCaches = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('af-assets-')));
  61  |   expect(assetCaches).toEqual([manifest.cache]);
  62  | 
  63  |   // Simulate a screen whose code is not on the device yet (e.g. warm-up skipped on Save-Data): drop Forge Academy's chunk.
  64  |   const removed = await page.evaluate(async ({ cache, urls }) => {
  65  |     const c = await caches.open(cache);
  66  |     const academy = urls.filter((u) => /(?:^|\/)AcademyScreen-[^/]+\.js$/.test(u));
  67  |     for (const u of academy) await c.delete(new URL(u, location.href).href);
  68  |     return academy.length;
  69  |   }, manifest);
  70  |   expect(removed).toBe(1);
  71  | 
  72  |   await context.setOffline(true);
  73  |   try {
  74  |     await page.reload();
> 75  |     await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();
      |                                                                                       ^ Error: expect(locator).toBeVisible() failed
  76  | 
  77  |     // Leave and come back to the studio offline.
  78  |     await page.evaluate(() => {
  79  |       location.hash = '#/';
  80  |     });
  81  |     await expect(page.getByRole('status').filter({ hasText: 'You’re offline' })).toBeVisible();
  82  |     await page.evaluate(() => {
  83  |       location.hash = '#/accessory/e2e-missing';
  84  |     });
  85  |     await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();
  86  | 
  87  |     // A screen not downloaded yet: friendly message and Retry instead of a blank screen.
  88  |     await page.evaluate(() => {
  89  |       location.hash = '#/academy';
  90  |     });
  91  |     await expect(page.getByRole('heading', { name: 'This screen isn’t available offline yet' })).toBeVisible();
  92  |     await expect(page.getByText(/Connect once to download it\./)).toBeVisible();
  93  |     await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  94  | 
  95  |     // Navigating away resets the message.
  96  |     await page.evaluate(() => {
  97  |       location.hash = '#/accessory/e2e-missing';
  98  |     });
  99  |     await expect(page.getByRole('heading', { name: 'Couldn’t open this accessory' })).toBeVisible();
  100 |   } finally {
  101 |     await context.setOffline(false);
  102 |   }
  103 | 
  104 |   // Back online: the failed screen offers Retry, which loads it.
  105 |   await page.evaluate(() => {
  106 |     location.hash = '#/academy';
  107 |   });
  108 |   const academy = page.getByRole('heading', { name: 'Forge Academy', level: 1 });
  109 |   const retry = page.getByRole('button', { name: 'Retry' });
  110 |   await expect(academy.or(retry)).toBeVisible();
  111 |   if (await retry.isVisible()) await retry.click();
  112 |   await expect(academy).toBeVisible();
  113 | });
  114 | 
```