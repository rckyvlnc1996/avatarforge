import { expect, test, type Page } from '@playwright/test';
import { designCanvas, literal, storedProjects, watchErrors } from './helpers';

const editorTitle = (page: Page) => page.locator('.af-editor-header').getByRole('heading', { level: 1 });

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
  await expect(editorTitle(page)).toHaveText(shirt!.name);
  await expect(editorTitle(page)).toBeVisible();
  await page.getByRole('button', { name: /Switch to pants/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/edit/${pants!.id}`));
  await expect(editorTitle(page)).toHaveText(pants!.name);
  await expect(page.getByRole('button', { name: /Switch to shirt/ })).toBeVisible();

  // Reload: still the pants, still linked, both in the Library.
  await page.reload();
  await expect(editorTitle(page)).toHaveText(pants!.name);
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

// Was an app bug: on a Pixel 7 (412 px) the set's header ("👖 Switch to pants", mode chip, 3D, ⋯, Save) squeezed
// .af-editor-title to zero width, so the project name and Saved status were invisible. The title now keeps a minimum
// width (ellipsis), the switch shows "👖 Pants" (name "Switch to pants") and the mode chip moves into ⋯ on phones.
test('set editor header shows which half (shirt or pants) is open', async ({ page }) => {
  await page.goto('/#/templates?type=set');
  await page.getByRole('button', { name: / shirt \+ .+ pants/ }).first().click();
  await page.getByRole('button', { name: 'Use this set' }).click();
  await expect(page.getByRole('button', { name: /Switch to pants/ })).toBeVisible();
  await expect(editorTitle(page)).toBeVisible();
  expect((await editorTitle(page).boundingBox())?.width ?? 0).toBeGreaterThan(70);
  await expect(page.locator('.af-editor-title').getByRole('status')).toBeVisible();
  // Every header button stays a 44 px touch target and nothing spills past the screen edge.
  const viewport = page.viewportSize()!;
  for (const button of await page.locator('.af-editor-header').getByRole('button').all()) {
    if (!(await button.isVisible())) continue;
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height), await button.getAttribute('aria-label') ?? await button.innerText()).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  }

  // A 360 px phone: the switch moves into ⋯, the title still shows.
  await page.setViewportSize({ width: 360, height: viewport.height });
  await expect(page.locator('.af-editor-header').getByRole('button', { name: /Switch to pants/ })).toBeHidden();
  await expect(editorTitle(page)).toBeVisible();
  expect((await editorTitle(page).boundingBox())?.width ?? 0).toBeGreaterThan(70);
  const shirtUrl = page.url();
  await page.getByRole('button', { name: 'Editor options' }).click();
  await page.getByRole('dialog', { name: 'Editor options' }).getByRole('button', { name: /Switch to pants/ }).click();
  await expect(page).not.toHaveURL(shirtUrl);
  await expect(editorTitle(page)).toBeVisible();
});
