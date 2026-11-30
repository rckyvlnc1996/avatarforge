import { expect, test } from '@playwright/test';
import { centerOf, createShirt, expectSaved, setColour, storedProject, tapTemplate, TORSO_BACK, TORSO_FRONT, watchErrors } from './helpers';

// Spec §16 Journey A: create a shirt → colours → add something → save → reopen unchanged.
test('Journey A: first shirt keeps its colours and text after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E first shirt';
  await createShirt(page, name);

  // Fill → Whole part: front in red, back in blue.
  await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Fill' }).click();
  await page.getByRole('group', { name: 'Fill mode' }).getByRole('button', { name: 'Whole part' }).click();
  await setColour(page, '#ff0000');
  const front = centerOf(TORSO_FRONT);
  await tapTemplate(page, front.x, front.y);
  await setColour(page, '#0000ff');
  const back = centerOf(TORSO_BACK);
  await tapTemplate(page, back.x, back.y);

  // + Add → Text (placed on the front by default).
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Text', exact: true }).click();
  const textDialog = page.getByRole('dialog', { name: 'Add text' });
  await textDialog.getByLabel('Text').fill('FORGE E2E');
  await textDialog.getByRole('button', { name: 'Add' }).click();
  await expect(textDialog).toBeHidden();

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expectSaved(page);

  await expect
    .poll(async () => (await storedProject(page, name))?.layers.length ?? 0, { message: 'all three layers stored in IndexedDB' })
    .toBe(3);
  const saved = await storedProject(page, name);
  const fills = saved!.layers.filter((l) => l.type === 'fill');
  expect(fills.map((l) => [l.regionId, l.color]).sort()).toEqual([
    ['torso-B', '#0000ff'],
    ['torso-F', '#ff0000'],
  ]);
  expect(saved!.layers.find((l) => l.type === 'text')?.text).toBe('FORGE E2E');

  // Reload, then reopen from the Library.
  await page.goto('/');
  await page.reload();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
  await page.getByRole('link', { name: new RegExp(name) }).first().click();
  await expect(page).toHaveURL(new RegExp(`#/edit/${saved!.id}`));
  await expectSaved(page);

  // The Layers list shows the same layers (Guided mode keeps Layers in the ⋯ menu).
  await page.getByRole('button', { name: 'Editor options' }).click();
  await page.getByRole('dialog', { name: 'Editor options' }).getByRole('button', { name: /Layers/ }).click();
  const layers = page.getByRole('dialog', { name: 'Layers' });
  await expect(layers.getByRole('button', { name: /FORGE E2E/ }).first()).toBeVisible();
  await expect(layers.getByRole('listitem')).toHaveCount(3);

  const reopened = await storedProject(page, name);
  expect(reopened!.layers.map((l) => [l.type, l.color ?? null, l.text ?? null])).toEqual(saved!.layers.map((l) => [l.type, l.color ?? null, l.text ?? null]));
  expect(errors).toEqual([]);
});
