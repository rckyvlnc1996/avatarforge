import { expect, test } from '@playwright/test';
import { canvasText, createFromCard, designCanvas, recordCanvasText, storedProject, watchErrors } from './helpers';

// The Create screen's choices, and the editor guides that explain a T-shirt and the pants' waist area.
test.describe('Journey F: Create flow', () => {
  test('Create offers Shirt, Pants, Set and T-shirt graphic', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' }).click();
    await expect(page.getByRole('heading', { name: 'Create', level: 1 })).toBeVisible();
    for (const card of [/^Shirt\b/, /^Pants\b/, /^Set \(Shirt \+ Pants\)/, /^T-shirt graphic\b/]) {
      await expect(page.getByRole('button', { name: card })).toBeVisible();
    }
    // A set names both halves before creating them.
    await page.getByRole('button', { name: /^Set \(Shirt \+ Pants\)/ }).click();
    const dialog = page.getByRole('dialog', { name: 'New set: Shirt + Pants' });
    await dialog.getByLabel('Outfit name').fill('E2E outfit');
    await expect(dialog.getByText('Creates “E2E outfit shirt” and “E2E outfit pants”')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('an empty T-shirt shows the chest guide hint', async ({ page }) => {
    const errors = watchErrors(page);
    await recordCanvasText(page);
    const name = 'E2E tee';
    await createFromCard(page, /^T-shirt graphic\b/, 'New T-shirt graphic', name);
    await expect(page).toHaveURL(/#\/edit\//);
    await expect(designCanvas(page)).toBeVisible();
    await expect.poll(() => canvasText(page), { message: 'guide hint drawn on the canvas' }).toContain('This square is shown on the front of the torso');
    const saved = await storedProject(page, name);
    expect(saved?.clothingType).toBe('tshirt');
    expect(saved?.layers).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Pants show the waist & belt area label', async ({ page }) => {
    const errors = watchErrors(page);
    await recordCanvasText(page);
    const name = 'E2E pants guide';
    await createFromCard(page, /^Pants\b/, 'New Pants', name);
    await expect(page).toHaveURL(/#\/edit\//);
    await expect(designCanvas(page)).toBeVisible();
    await expect.poll(() => canvasText(page), { message: 'pants guide labels drawn on the canvas' }).toEqual(expect.arrayContaining(['WAIST & BELT AREA', 'waistline']));
    expect((await storedProject(page, name))?.clothingType).toBe('pants');
    expect(errors).toEqual([]);
  });
});
