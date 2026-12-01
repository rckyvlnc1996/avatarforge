import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createAccessory, parseGlb, storedProject, watchErrors } from './helpers';

// Aura: a glowing preset warns about Roblox's 500 Robux emissive upload fee and exports an emissive mask.
test('Journey H: aura preset shows the 500 Robux glow note and exports an emissive texture', async ({ page }) => {
  const errors = watchErrors(page);
  const name = 'E2E aura';
  const presets = await createAccessory(page, name);
  await presets.getByRole('group', { name: 'Preset categories' }).getByRole('button', { name: 'Aura', exact: true }).click();
  const first = presets.getByRole('list', { name: 'Presets' }).getByRole('listitem').filter({ hasText: 'Glows: 500 Robux upload fee' }).first();
  await expect(first).toBeVisible();
  await first.getByRole('button').click();
  await expect(presets).toBeHidden();
  await expect(page.getByRole('group', { name: 'Glow colour' })).toBeVisible();
  await expect
    .poll(async () => (await storedProject(page, name))?.accessory?.parts.some((p) => p.kind.startsWith('aura') && p.material === 'emissive'), {
      message: 'glowing aura part stored',
    })
    .toBe(true);

  const tabs = page.getByRole('tablist', { name: 'Studio panels' });
  await tabs.getByRole('tab', { name: 'Checks' }).click();
  const checks = page.getByRole('tabpanel', { name: 'Checks' });
  const glow = checks.getByRole('listitem').filter({ hasText: 'Glowing material' });
  await expect(glow).toBeVisible();
  await expect(glow).toContainText('Roblox charges 500 Robux to upload items with an emissive mask');

  await tabs.getByRole('tab', { name: 'Export' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download GLB' }).click();
  const json = parseGlb(await readFile(await (await downloading).path()));
  expect(json.meshes?.map((m) => m.name)).toEqual(['Handle']);
  const material = json.materials?.[0];
  expect(material?.pbrMetallicRoughness?.baseColorTexture).toBeTruthy();
  expect(material?.emissiveTexture, 'emissive mask texture').toBeTruthy();
  expect(errors).toEqual([]);
});
