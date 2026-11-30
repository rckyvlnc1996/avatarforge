import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { centerOf, createShirt, expectSaved, tapTemplate, TEMPLATE, TORSO_FRONT, watchErrors } from './helpers';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Spec §16 Journey C: a validated PNG with Roblox's exact size.
test('Journey C: export a shirt as a 585 × 559 PNG', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E export shirt';
  await createShirt(page, name);
  const front = centerOf(TORSO_FRONT);
  await tapTemplate(page, front.x, front.y); // Fill → Whole part (the default) colours the front
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expectSaved(page);

  // Reopen the project from the Library, then Export.
  await page.getByRole('button', { name: 'Close editor' }).click();
  await page.getByRole('link', { name: new RegExp(name) }).first().click();
  await page.getByRole('button', { name: 'Editor options' }).click();
  await page.getByRole('dialog', { name: 'Editor options' }).getByRole('button', { name: /Export PNG/ }).click();

  await expect(page.getByRole('heading', { name: `Export “${name}”` })).toBeVisible();
  const checks = page.getByRole('list', { name: 'Export checks' });
  await expect(checks.getByRole('listitem').first()).toBeVisible();
  await expect(checks.getByLabel('Problem')).toHaveCount(0);

  await page.getByRole('button', { name: 'Create PNG file' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Ready:` }).filter({ hasText: `${TEMPLATE.width} × ${TEMPLATE.height} px` })).toBeVisible();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: /Save to phone/ }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  const png = await readFile(await download.path());

  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), 'PNG signature').toBe(true);
  expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
  expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual({ width: TEMPLATE.width, height: TEMPLATE.height });
  // Colour type 6 = RGBA: transparent areas stay transparent.
  expect(png[25]).toBe(6);
  expect(errors).toEqual([]);
});
