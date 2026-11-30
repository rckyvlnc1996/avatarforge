import { expect, type CDPSession, type Locator, type Page } from '@playwright/test';

/** Classic Shirt/Pants template size and the front-of-torso part (from src/modules/templates/geometry.ts, Roblox's file). */
export const TEMPLATE = { width: 585, height: 559 };
export const TORSO_FRONT = { x: 231, y: 74, w: 128, h: 128 };
export const TORSO_BACK = { x: 427, y: 74, w: 128, h: 128 };

export interface StoredLayer {
  id: string;
  type: string;
  name: string;
  x: number;
  y: number;
  color?: string;
  text?: string;
  regionId?: string | null;
}
export interface StoredProject {
  id: string;
  name: string;
  clothingType: string;
  projectType?: string;
  layers: StoredLayer[];
  product: { outfitId: string | null };
  accessory?: { parts: unknown[] } | null;
}

/** Reads the saved projects straight from the app's IndexedDB: what a reload would load. */
export async function storedProjects(page: Page): Promise<StoredProject[]> {
  return page.evaluate(
    () =>
      new Promise<StoredProject[]>((resolve, reject) => {
        const open = indexedDB.open('avatarforge');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('projects')) {
            db.close();
            resolve([]);
            return;
          }
          const req = db.transaction('projects', 'readonly').objectStore('projects').getAll();
          req.onsuccess = () => {
            db.close();
            resolve(req.result as StoredProject[]);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

export async function storedProject(page: Page, name: string): Promise<StoredProject | undefined> {
  return (await storedProjects(page)).find((p) => p.name === name);
}

/** Collects console errors and uncaught page errors so a test can fail on them. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

/** Home → Create → Shirt → name it → Create. Ends in the editor. */
export async function createShirt(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'Create', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /^Shirt\b/ }).click();
  const dialog = page.getByRole('dialog', { name: 'New Shirt' });
  await dialog.getByLabel('Project name').fill(name);
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/#\/edit\//);
  await expect(designCanvas(page)).toBeVisible();
}

export function designCanvas(page: Page): Locator {
  return page.getByRole('img', { name: /design canvas/ });
}

/**
 * Editor ⋯ → Fit design to screen. The editor keeps its view when the canvas area changes size (a banner appears,
 * the selected-layer toolbar replaces the hint), so refit before turning template points into screen points.
 */
export async function refit(page: Page) {
  await page.getByRole('button', { name: 'Editor options' }).click();
  const menu = page.getByRole('dialog', { name: 'Editor options' });
  await menu.getByRole('button', { name: /Fit design to screen/ }).click();
  await expect(menu).toBeHidden();
}

/**
 * Screen position of a template point, using the editor's initial "fit" view (src/modules/editor/view.ts fitView,
 * 16 px margin for classic templates). Only valid before the view is zoomed or panned.
 */
export async function canvasPoint(page: Page, x: number, y: number) {
  const box = await designCanvas(page).boundingBox();
  if (!box) throw new Error('Design canvas not visible');
  const margin = 16;
  const scale = Math.min((box.width - margin * 2) / TEMPLATE.width, (box.height - margin * 2) / TEMPLATE.height);
  const tx = (box.width - TEMPLATE.width * scale) / 2;
  const ty = (box.height - TEMPLATE.height * scale) / 2;
  return { x: box.x + tx + x * scale, y: box.y + ty + y * scale, scale };
}

export const centerOf = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Sets the editor's main colour through the Colours sheet. */
export async function setColour(page: Page, hex: string) {
  await page.getByRole('button', { name: /^Colour #[0-9a-f]{6}\. Change colour$/i }).click();
  const sheet = page.getByRole('dialog', { name: 'Colours' });
  await sheet.getByLabel('Custom colour hex code').fill(hex);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: `Colour ${hex}. Change colour` })).toBeVisible();
}

/** Taps a template point with a real touch (Fill tool in "Whole part" mode colours that part). */
export async function tapTemplate(page: Page, x: number, y: number) {
  const p = await canvasPoint(page, x, y);
  await page.touchscreen.tap(p.x, p.y);
}

/** Waits until the editor's save indicator says the design is stored on the device. */
export async function expectSaved(page: Page) {
  await expect(page.locator('.af-editor-title').getByRole('status')).toHaveText('Saved', { timeout: 15_000 });
}

type TouchPoint = { x: number; y: number };

/** Low-level touch input through the Chrome DevTools Protocol (real touch → pointer events, multi-finger). */
export class Touch {
  private constructor(private cdp: CDPSession) {}

  static async attach(page: Page) {
    return new Touch(await page.context().newCDPSession(page));
  }

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', points: TouchPoint[]) {
    return this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y), id: i, radiusX: 4, radiusY: 4, force: 1 })),
    });
  }

  /** One finger: press, move in steps, lift. */
  async drag(from: TouchPoint, to: TouchPoint, steps = 10) {
    await this.send('touchStart', [from]);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await this.send('touchMove', [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }]);
    }
    await this.send('touchEnd', []);
  }

  /** Two fingers spreading apart (factor > 1 zooms in) around a centre point. */
  async pinch(center: TouchPoint, startGap: number, factor: number, steps = 10) {
    const at = (gap: number): TouchPoint[] => [
      { x: center.x - gap / 2, y: center.y },
      { x: center.x + gap / 2, y: center.y },
    ];
    await this.send('touchStart', at(startGap));
    for (let i = 1; i <= steps; i++) await this.send('touchMove', at(startGap * (1 + ((factor - 1) * i) / steps)));
    await this.send('touchEnd', []);
  }
}

/** Taps the editor's Save button and waits for "Saved". */
export async function saveNow(page: Page) {
  const status = page.locator('.af-editor-title').getByRole('status');
  const save = page.locator('.af-editor-header').getByRole('button', { name: 'Save', exact: true });
  await expect(save, `Save button usable (save state: ${await status.textContent()})`).toBeEnabled();
  await save.click();
  await expectSaved(page);
}
