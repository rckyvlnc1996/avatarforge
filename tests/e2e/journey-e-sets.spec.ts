import { expect, test } from '@playwright/test';
import { designCanvas, literal, storedProjects, watchErrors } from './helpers';

// Templates → Sets → Use this set: a shirt and pants linked as one outfit; the editor switches between them.
test('Journey E: an outfit set makes a linked shirt and pants that survive a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/templates');
  await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
  await page.getByRole('group', { name: 'Clothing type' }).getByRole('button', { name: 'Sets', exact: true }).click();
  await page.getByRole('button', { name: / shirt \+ .+ pants/ }).first().click();
  await page.getByRole('button', { name: 'Use this set' }).click();
  await expect(page).toHaveURL(/#\/edit\//);
  await expect(designCanvas(page)).toBeVisible();

  await expect.poll(async () => (await storedProjects(page)).length, { message: 'both projects stored' }).toBe(2);
  const projects = await storedProjects(page);
  const shirt = projects.find((p) => p.clothingType === 'shirt');
  const pants = projects.find((p) => p.clothingType === 'pants');
  expect(shirt && pants, 'one shirt and one pants').toBeTruthy();
  expect(shirt!.product.outfitId).toBeTruthy();
  expect(pants!.product.outfitId).toBe(shirt!.product.outfitId);

  // The shirt opens first; the header jumps to the pants.
  await expect(page).toHaveURL(new RegExp(`#/edit/${shirt!.id}`));
  await expect(page.getByRole('heading', { name: shirt!.name, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /Switch to pants/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/edit/${pants!.id}`));
  await expect(page.getByRole('heading', { name: pants!.name, level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch to shirt/ })).toBeVisible();

  // Reload: still the pants, still linked, both in the Library.
  await page.reload();
  await expect(page.getByRole('heading', { name: pants!.name, level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch to shirt/ })).toBeVisible();
  const after = await storedProjects(page);
  expect(after).toHaveLength(2);
  expect(new Set(after.map((p) => p.product.outfitId))).toEqual(new Set([shirt!.product.outfitId]));

  await page.getByRole('button', { name: 'Close editor' }).click();
  await expect(page.getByRole('heading', { name: 'My Library', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: literal(shirt!.name) })).toBeVisible();
  await expect(page.getByRole('link', { name: literal(pants!.name) })).toBeVisible();
  // Reopening the shirt from the Library still offers the pants.
  await page.getByRole('link', { name: literal(shirt!.name) }).click();
  await expect(page.getByRole('button', { name: /Switch to pants/ })).toBeVisible();
  expect(errors).toEqual([]);
});
