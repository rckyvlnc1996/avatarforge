import { expect, test, type Page } from '@playwright/test';
import { centerOf, createShirt, designCanvas, expectSaved, storedProject, tapTemplate, TORSO_BACK, TORSO_FRONT, saveNow } from './helpers';

// Spec §16 Journey D (device side): after the first visit the service worker serves the app offline, edits made
// offline are saved on the device and still there after an offline reload and after reconnecting.
// (Cloud reconciliation on reconnect is covered by src/modules/sync/engine.test.ts.)
test.use({ serviceWorkers: 'allow' });

/** The offline banner takes space above the editor; refit so template taps land where expected. */
async function refit(page: Page) {
  await page.getByRole('button', { name: 'Editor options' }).click();
  await page.getByRole('dialog', { name: 'Editor options' }).getByRole('button', { name: /Fit design to screen/ }).click();
  await expect(page.getByRole('dialog', { name: 'Editor options' })).toBeHidden();
}
test('Journey D: edit and reload while offline, edits kept when back online', async ({ page, context }) => {
  const name = 'E2E offline shirt';
  await page.goto('/');
  // Wait for the service worker to install its precache, then reload so it controls the page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'service worker controls the page' }).toBe(true);

  await createShirt(page, name);
  const project = await storedProject(page, name);
  expect(project).toBeTruthy();

  await context.setOffline(true);
  try {
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    await expect(page.getByRole('status').filter({ hasText: 'You’re offline' })).toBeVisible();
    await refit(page);
    const front = centerOf(TORSO_FRONT);
    await tapTemplate(page, front.x, front.y);
    await saveNow(page);
    await expect.poll(async () => (await storedProject(page, name))?.layers.filter((l) => l.type === 'fill').length).toBe(1);

    // Reload with no network: the service worker serves the app shell and every lazy screen.
    await page.reload();
    await expect(designCanvas(page)).toBeVisible();
    await expectSaved(page);
    expect((await storedProject(page, name))?.layers.map((l) => l.regionId)).toEqual(['torso-F']);

    // A second offline edit after the offline reload.
    await refit(page);
    const back = centerOf(TORSO_BACK);
    await tapTemplate(page, back.x, back.y);
    await saveNow(page);
    await expect.poll(async () => (await storedProject(page, name))?.layers.length).toBe(2);
  } finally {
    await context.setOffline(false);
  }

  await page.reload();
  await expect(designCanvas(page)).toBeVisible();
  await expectSaved(page);
  const after = await storedProject(page, name);
  expect(after?.layers.map((l) => l.regionId).sort()).toEqual(['torso-B', 'torso-F']);
});
