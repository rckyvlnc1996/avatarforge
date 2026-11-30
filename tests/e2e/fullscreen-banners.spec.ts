import { expect, test } from '@playwright/test';
import { createShirt, storedProject } from './helpers';

// App banners (offline, update, sync conflict) are sticky at the top of the app. On full-screen views they used to
// cover the header, so Close/Save couldn't be tapped. This opens the 3D preview route, forces the offline banner and
// taps the preview's close button (Playwright refuses to click an element another one covers).
test('the offline banner never covers the 3D preview’s close button', async ({ page, context }) => {
  const name = 'E2E banner preview';
  await page.goto('/');
  await createShirt(page, name);
  const project = await storedProject(page, name);
  expect(project).toBeTruthy();

  await page.goto(`/#/preview/${project!.id}`);
  const close = page.getByRole('button', { name: 'Close 3D preview' });
  await expect(close).toBeVisible();

  await context.setOffline(true);
  try {
    const banner = page.getByRole('status').filter({ hasText: 'You’re offline' });
    await expect(banner).toBeVisible();
    const b = await banner.boundingBox();
    const c = await close.boundingBox();
    expect(b && c).toBeTruthy();
    // The close button starts below the banner.
    expect(c!.y).toBeGreaterThanOrEqual(b!.y + b!.height - 1);
    await close.click();
    await expect(page).toHaveURL(new RegExp(`#/projects/${project!.id}`));
  } finally {
    await context.setOffline(false);
  }
});
