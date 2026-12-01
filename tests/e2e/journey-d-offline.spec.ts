import { expect, test } from '@playwright/test';
import { centerOf, createShirt, designCanvas, expectSaved, storedProject, tapTemplate, TORSO_BACK, TORSO_FRONT, refit, saveNow } from './helpers';

// Spec §16 Journey D (device side): after the first visit the service worker serves the app offline, edits made
// offline are saved on the device and still there after an offline reload and after reconnecting.
// Lazily loaded screens outside the precached app shell (Templates) are cached on first use, so a screen visited once
// online opens offline too.
// (Cloud reconciliation on reconnect is covered by src/modules/sync/engine.test.ts.)
test.use({ serviceWorkers: 'allow' });

test('Journey D: edit and reload while offline, a visited lazy screen opens offline, edits kept when back online', async ({ page, context }) => {
  const name = 'E2E offline shirt';
  await page.goto('/');
  // Wait for the service worker to install its precache, then reload so it controls the page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'service worker controls the page' }).toBe(true);

  // Visit a lazily loaded screen once while online: its chunk is cached on first use.
  await page.goto('/#/templates');
  await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Clothing type' })).toBeVisible();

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

    // The Templates screen (visited once online, not in the precache) opens offline, then back to the editor.
    await page.evaluate(() => {
      location.hash = '#/templates';
    });
    await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
    await page.getByRole('group', { name: 'Clothing type' }).getByRole('button', { name: 'Pants', exact: true }).click();
    await expect(page.getByRole('button', { name: / Pants$/ }).first()).toBeVisible();
    await page.evaluate((id) => {
      location.hash = `#/edit/${id}`;
    }, project!.id);
    await expect(designCanvas(page)).toBeVisible();
    await expectSaved(page);
  } finally {
    await context.setOffline(false);
  }

  await page.reload();
  await expect(designCanvas(page)).toBeVisible();
  await expectSaved(page);
  const after = await storedProject(page, name);
  expect(after?.layers.map((l) => l.regionId).sort()).toEqual(['torso-B', 'torso-F']);
});
