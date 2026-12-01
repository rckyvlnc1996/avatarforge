import { expect, test } from '@playwright/test';
import { createShirt, watchErrors } from './helpers';

// 3D preview body scale: R15 presets move the sliders; R6 disables them and says why.
test('Journey J: 3D preview Tall preset on R15, sliders disabled on R6', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E body scale';
  await createShirt(page, name);
  await page.getByRole('button', { name: 'View on 3D avatar' }).click();
  const preview = page.getByRole('dialog', { name: `3D preview · ${name}` });
  await expect(preview).toBeVisible();

  const bodyType = preview.getByRole('group', { name: 'Body type' });
  const r15 = bodyType.getByRole('button', { name: 'Jointed (R15)' });
  await r15.click();
  await expect(r15).toHaveAttribute('aria-pressed', 'true');
  const shape = bodyType.getByRole('button', { name: /^Shape/ });
  await shape.click();
  await expect(shape).toHaveAttribute('aria-expanded', 'true');

  const tall = preview.getByRole('group', { name: 'Body presets' }).getByRole('button', { name: 'Tall', exact: true });
  await tall.click();
  await expect(tall).toHaveAttribute('aria-pressed', 'true');
  const height = preview.getByRole('slider', { name: /^Height/ });
  const width = preview.getByRole('slider', { name: /^Width/ });
  const head = preview.getByRole('slider', { name: /^Head/ });
  await expect(height).toHaveValue('1.05');
  await expect(width).toHaveValue('0.9');
  await expect(head).toHaveValue('0.95');
  for (const s of [height, width, head]) await expect(s).toBeEnabled();

  // Classic (R6) ignores body scaling: the sliders are disabled and a note explains it.
  const r6 = bodyType.getByRole('button', { name: 'Classic (R6)' });
  await r6.click();
  await expect(r6).toHaveAttribute('aria-pressed', 'true');
  await expect(preview.getByRole('note').filter({ hasText: 'Classic (R6) bodies ignore Height, Width, Head, Proportions and Body Type' })).toBeVisible();
  for (const s of [height, width, head, preview.getByRole('slider', { name: /^Proportions/ }), preview.getByRole('slider', { name: /^Body Type/ })]) {
    await expect(s).toBeDisabled();
  }
  await expect(preview.getByRole('button', { name: 'Switch to R15' })).toBeVisible();
  expect(errors).toEqual([]);
});
