import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { headerSaveStatus, literal, parseGlb, storedProject, watchErrors } from './helpers';

const R15 = [
  'Head',
  'UpperTorso',
  'LowerTorso',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
];

// Body Morph Studio: a Tank character, a slider change that persists, the Library filter, and an R15 GLB.
test('Journey I: game character from the Tank preset, slider persists, R15 GLB', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E tank';
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' }).click();
  await page.getByRole('link', { name: /^Game character/ }).click();
  await expect(page.getByRole('heading', { name: 'Body Morph Studio', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'New character' }).click();
  const dialog = page.getByRole('dialog', { name: 'New character' });
  await dialog.getByLabel('Name').fill(name);
  const tank = dialog.getByRole('group', { name: 'Start from' }).getByRole('button', { name: /Tank/ });
  await tank.click();
  await expect(tank).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/#\/body\//);

  // Tank: torso width 3.4. Move the slider to its maximum with the keyboard (fires real input events).
  const torso = page.getByRole('slider', { name: /^Torso width/ });
  await expect(torso).toHaveValue('3.4');
  const max = await torso.getAttribute('max');
  expect(max).toBeTruthy();
  await torso.focus();
  await page.keyboard.press('End');
  await expect(torso).toHaveValue(String(Number(max)));
  await expect(headerSaveStatus(page, '.body-header')).toHaveText('Saved', { timeout: 15_000 });
  await expect.poll(async () => (await storedProject(page, name))?.body?.shape.torsoWidth, { message: 'slider value stored' }).toBe(Number(max));

  // Library → Game characters → reopen.
  await page.goto('/#/projects');
  await expect(page.getByRole('heading', { name: 'My Library', level: 1 })).toBeVisible();
  await page.getByRole('group', { name: 'Filter projects' }).getByRole('button', { name: 'Game characters' }).click();
  const card = page.getByRole('link', { name: literal(name) });
  await expect(card).toHaveCount(1);
  await card.click();
  await expect(page).toHaveURL(/#\/body\//);
  await expect(page.getByRole('slider', { name: /^Torso width/ })).toHaveValue(String(Number(max)));

  await page.getByRole('tablist', { name: 'Body Morph Studio' }).getByRole('tab', { name: 'Export' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download GLB' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.glb$/);
  const json = parseGlb(await readFile(await download.path()));
  expect(json.meshes).toHaveLength(15);
  expect(json.meshes!.map((m) => m.name).sort()).toEqual([...R15].sort());
  expect(errors).toEqual([]);
});
