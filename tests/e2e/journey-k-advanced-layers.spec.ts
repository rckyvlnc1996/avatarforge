import { expect, test } from '@playwright/test';
import { centerOf, createShirt, expectSaved, storedProject, tapTemplate, TORSO_BACK, TORSO_FRONT, watchErrors } from './helpers';

// Editor phase 2 (Advanced mode): a layer's blend mode and clipping survive a reload.
test('Journey K: Advanced mode blend Multiply and clip persist after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E advanced layers';
  await createShirt(page, name);
  // Two fills (Fill → Whole part is the default tool): the top one gets Multiply and clips to the one below.
  const front = centerOf(TORSO_FRONT);
  await tapTemplate(page, front.x, front.y);
  const back = centerOf(TORSO_BACK);
  await tapTemplate(page, back.x, back.y);
  await expect.poll(async () => (await storedProject(page, name))?.layers.length, { message: 'two fills autosaved' }).toBe(2);

  await page.getByRole('button', { name: /^Editor mode: .*\. Change mode$/ }).click();
  const menu = page.getByRole('dialog', { name: 'Editor options' });
  const advanced = menu.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: /\bAdvanced\b/ });
  await advanced.click();
  await expect(advanced).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByRole('button', { name: 'Editor mode: Advanced. Change mode' })).toBeVisible();

  // Layers → the top layer → Edit → Blend and effects.
  await page.getByRole('toolbar', { name: 'Design panels' }).getByRole('button', { name: 'Layers', exact: true }).click();
  const layers = page.getByRole('dialog', { name: 'Layers' });
  await layers.getByRole('button', { name: /^Edit / }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Layer', exact: true });
  await expect(sheet).toBeVisible();
  const layerName = await sheet.getByLabel('Name').inputValue();
  await sheet.getByText('Blend and effects').click();
  await sheet.getByLabel('Blend', { exact: true }).selectOption('multiply');
  await sheet.getByLabel('Show only on').selectOption('layer');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await expect
    .poll(async () => (await storedProject(page, name))?.layers.find((l) => l.name === layerName), { message: 'blend and clip stored' })
    .toMatchObject({ blend: 'multiply', clip: 'layer' });
  await expectSaved(page);

  await page.reload();
  await expectSaved(page);
  await expect(page.getByRole('button', { name: 'Editor mode: Advanced. Change mode' })).toBeVisible();
  await page.getByRole('toolbar', { name: 'Design panels' }).getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('dialog', { name: 'Layers' }).getByRole('button', { name: `Edit ${layerName}` }).first().click();
  const again = page.getByRole('dialog', { name: 'Layer', exact: true });
  await expect(again.getByLabel('Blend', { exact: true })).toHaveValue('multiply');
  await expect(again.getByLabel('Show only on')).toHaveValue('layer');
  expect(errors).toEqual([]);
});
