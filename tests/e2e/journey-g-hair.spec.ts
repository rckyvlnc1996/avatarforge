import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createAccessory, headerSaveStatus, parseGlb, storedProject, watchErrors } from './helpers';

// Hair: a hair preset, a new hair colour that survives a reload, and a GLB that's one textured "Handle" mesh.
test('Journey G: hair preset, hair colour persists, GLB is one textured Handle mesh', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E hair';
  const presets = await createAccessory(page, name);
  await presets.getByRole('group', { name: 'Preset categories' }).getByRole('button', { name: 'Hair', exact: true }).click();
  await expect(presets.getByRole('group', { name: 'Hair styles' })).toBeVisible();
  await presets.getByRole('list', { name: 'Presets' }).getByRole('button').first().click();
  await expect(presets).toBeHidden();

  const hairColour = page.getByRole('group', { name: 'Hair colour' });
  await expect(hairColour).toBeVisible();
  const swatch = hairColour.getByRole('button', { name: 'Teal to violet', exact: true });
  await swatch.click();
  await expect(swatch).toHaveAttribute('aria-pressed', 'true');
  await expect(headerSaveStatus(page, '.acc-header')).toHaveText('Saved', { timeout: 15_000 });
  await expect
    .poll(async () => (await storedProject(page, name))?.accessory?.hairColor, { message: 'hair colour stored' })
    .toEqual({ root: '#0f766e', tip: '#a78bfa', highlight: null });
  expect((await storedProject(page, name))?.accessory?.parts.some((p) => p.kind.startsWith('hair'))).toBe(true);

  await page.reload();
  await expect(page.getByRole('group', { name: 'Hair colour' }).getByRole('button', { name: 'Teal to violet', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('tablist', { name: 'Studio panels' }).getByRole('tab', { name: 'Export' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download GLB' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.glb$/);
  const json = parseGlb(await readFile(await download.path()));
  expect(json.meshes?.map((m) => m.name)).toEqual(['Handle']);
  expect(json.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture).toBeTruthy();
  for (const prim of json.meshes![0]!.primitives) expect(Object.keys(prim.attributes)).not.toContain('COLOR_0');
  expect(errors).toEqual([]);
});
