import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { storedProjects, watchErrors } from './helpers';

const TABS: { label: string; heading: string }[] = [
  { label: 'Home', heading: 'AvatarForge' },
  { label: 'Library', heading: 'My Library' },
  { label: 'Create', heading: 'Create' },
  { label: 'Publish', heading: 'Export & publish' },
  { label: 'Profile', heading: 'Profile' },
];

test('every bottom-nav tab loads without console errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const { label, heading } of TABS) {
    const link = nav.getByRole('link', { name: label, exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  }
  // Let late work (avatar thumbnails, lazy chunks) report its errors before checking.
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

test('Templates → Sets → Use this set creates a linked shirt and pants', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/templates');
  await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
  const setsChip = page.getByRole('group', { name: 'Clothing type' }).getByRole('button', { name: 'Sets', exact: true });
  test.skip((await setsChip.count()) === 0, 'Outfit sets are not in this build yet (no "Sets" filter on the Templates screen).');

  await setsChip.click();
  await page.getByRole('button', { name: / shirt \+ .+ pants/ }).first().click();
  await page.getByRole('button', { name: 'Use this set' }).click();
  await expect(page).toHaveURL(/#\/edit\//);
  await expect(page.getByRole('button', { name: /Switch to pants/ })).toBeVisible();

  await expect.poll(async () => (await storedProjects(page)).length).toBe(2);
  const [a, b] = await storedProjects(page);
  expect([a!.clothingType, b!.clothingType].sort()).toEqual(['pants', 'shirt']);
  expect(a!.product.outfitId).toBeTruthy();
  expect(a!.product.outfitId).toBe(b!.product.outfitId);
  expect(errors).toEqual([]);
});

test('3D Accessory: add a preset and download a GLB', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' }).click();
  await page.getByRole('button', { name: /^3D Accessory\b/ }).click();
  const dialog = page.getByRole('dialog', { name: 'New 3D Accessory' });
  await dialog.getByLabel('Project name').fill('E2E accessory');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/#\/accessory\//);

  // A new accessory opens with the preset sheet.
  const presets = page.getByRole('dialog', { name: 'Start from a preset' });
  await presets.getByRole('list', { name: 'Presets' }).getByRole('button').first().click();
  await expect(presets).toBeHidden();
  await expect.poll(async () => (await storedProjects(page))[0]?.accessory?.parts.length ?? 0, { message: 'preset parts saved' }).toBeGreaterThan(0);

  await page.getByRole('tablist', { name: 'Studio panels' }).getByRole('tab', { name: 'Export' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download GLB' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.glb$/);
  const glb = await readFile(await download.path());
  expect(glb.subarray(0, 4).toString('ascii')).toBe('glTF');
  expect(glb.readUInt32LE(4)).toBe(2); // glTF 2.0
  expect(glb.readUInt32LE(8)).toBe(glb.length);
});
