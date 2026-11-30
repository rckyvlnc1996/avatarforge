import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the acceptance journeys (docs/PRODUCT_SPEC.md §16). They run only on GitHub Actions
 * (.github/workflows/e2e.yml): a phone can't run a headless browser. The app is built first (`npm run build`)
 * and served from dist/ by `vite preview`, so the real service worker and production bundle are tested.
 */
const PORT = 4173;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: 'test-results',
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : [['list']],
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://localhost:${PORT}`,
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
    // Short action timeouts keep CI error annotations readable (the call log instead of browser launch logs).
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    // Only the offline journey needs the service worker; elsewhere its one-time "works offline" banner would
    // appear mid-test and shift the editor.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'pixel7-chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
