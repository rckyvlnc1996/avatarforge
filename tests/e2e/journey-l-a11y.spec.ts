import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Accessibility smoke test: axe-core with the WCAG 2.0/2.1/2.2 A and AA rules on the main screens. Fails on serious
 * or critical violations (minor/moderate ones are reported in the test output only).
 *
 * Excluded: <canvas> elements. The 3D avatar renders (WebGL) and drawing surfaces are pictures with an aria-label;
 * axe can't see inside them and its colour-contrast rule can't compute a background behind them, so any finding
 * there is a false positive. Everything else on the page is checked.
 */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const SCREENS: { name: string; path: string; heading: string }[] = [
  { name: 'Home', path: '/', heading: 'AvatarForge' },
  { name: 'Templates', path: '/#/templates', heading: 'Templates' },
  { name: 'Library', path: '/#/projects', heading: 'My Library' },
  { name: 'Create', path: '/#/create', heading: 'Create' },
  { name: 'Profile', path: '/#/profile', heading: 'Profile' },
];

test.describe('Journey L: accessibility (axe, WCAG 2.2 AA)', () => {
  for (const screen of SCREENS) {
    test(`${screen.name} has no serious or critical violations`, async ({ page }, testInfo) => {
      await page.goto(screen.path);
      await expect(page.getByRole('heading', { name: screen.heading, level: 1 })).toBeVisible();
      // Let lazy content (template thumbnails, avatar pictures) settle so axe sees the finished screen.
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).exclude('canvas').analyze();
      const all = results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} → ${n.failureSummary?.split('\n').slice(1).join(' ').trim() ?? ''}`),
      }));
      await testInfo.attach('axe-violations.json', { body: JSON.stringify(all, null, 2), contentType: 'application/json' });
      const blocking = all.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
    });
  }
});

// Was an app bug (axe "label-content-name-mismatch", serious, WCAG 2.5.3 Label in Name): template cards had the aria-label
// "Star Baby, Y2K Classic Shirt" while showing "Star Baby" + "Y2K · Shirt", so voice control ("tap Y2K Shirt") missed
// them. Cards now take their name from the visible text. The screen checks above run this rule too; this one names it.
test('template cards: the accessible name contains the visible text (WCAG 2.5.3)', async ({ page }) => {
  for (const path of ['/', '/#/templates']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const results = await new AxeBuilder({ page }).withRules(['label-content-name-mismatch']).exclude('canvas').analyze();
    expect(results.violations.map((v) => v.nodes.map((n) => n.target.join(' '))).flat(), path).toEqual([]);
  }
});
