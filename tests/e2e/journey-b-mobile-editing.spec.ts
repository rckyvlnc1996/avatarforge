import { expect, test, type Page } from '@playwright/test';
import { canvasPoint, centerOf, createShirt, designCanvas, expectSaved, storedProject, refit, Touch, TORSO_FRONT, watchErrors, saveNow } from './helpers';

const name = 'E2E touch shirt';

async function blockX(page: Page) {
  return (await storedProject(page, name))?.layers.find((l) => l.name.startsWith('Colour block'))?.x;
}

async function pageScroll(page: Page) {
  return page.evaluate(() => ({ y: window.scrollY, x: window.scrollX, zoom: window.visualViewport?.scale ?? 1 }));
}

// Spec §16 Journey B: pinch, move, layer, undo/redo, no accidental scroll; the change persists.
test('Journey B: touch drag, undo/redo and pinch-zoom without scrolling the page', async ({ page }) => {
  const errors = watchErrors(page);
  // Diagnostics: what the canvas actually receives from the touch input.
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __ptr: string[] }).__ptr = log;
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
      document.addEventListener(type, (e) => {
        const p = e as PointerEvent;
        if (log.length < 60) log.push(`${type.replace('pointer', '')}#${p.pointerId}@${Math.round(p.clientX)},${Math.round(p.clientY)}+${Math.round(p.timeStamp)}`);
      }, true);
    }
  });
  await createShirt(page, name);

  // + Add → Colour block lands on the front and is selected with the Move tool.
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Colour block', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Move' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => blockX(page)).toBe(TORSO_FRONT.x);

  // One-finger drag on the block moves it.
  await refit(page); // the selected-layer toolbar changed the canvas height
  const touch = await Touch.attach(page);
  const c = centerOf(TORSO_FRONT);
  const from = await canvasPoint(page, c.x, c.y);
  const dxScreen = 60;
  await page.evaluate(() => ((window as unknown as { __ptr: string[] }).__ptr.length = 0));
  await touch.drag(from, { x: from.x + dxScreen, y: from.y + 30 });
  const expectedX = TORSO_FRONT.x + dxScreen / from.scale;
  try {
    await expect.poll(() => blockX(page)).toBeCloseTo(expectedX, -1);
  } catch (e) {
    const log = await page.evaluate(() => (window as unknown as { __ptr: string[] }).__ptr.join(' '));
    const dialogs = await page.getByRole('dialog').allTextContents();
    throw new Error(`Drag didn't move the block: x=${await blockX(page)}, want ≈${expectedX.toFixed(1)}; touch from ${Math.round(from.x)},${Math.round(from.y)}; dialogs=${JSON.stringify(dialogs).slice(0, 80)}; events: ${log}`, { cause: e });
  }
  const movedX = (await blockX(page))!;
  expect(await pageScroll(page)).toEqual({ x: 0, y: 0, zoom: 1 });

  // Undo puts it back, Redo moves it again.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => blockX(page)).toBe(TORSO_FRONT.x);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect.poll(() => blockX(page)).toBe(movedX);

  // Two-finger pinch zooms the view: the canvas picture changes, the layer and the page don't move.
  const canvas = designCanvas(page);
  const before = await canvas.screenshot();
  const box = (await canvas.boundingBox())!;
  await touch.pinch({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, 80, 2.2);
  await expect.poll(async () => (await canvas.screenshot()).equals(before), { message: 'view zoomed' }).toBe(false);
  expect(await blockX(page)).toBe(movedX);
  expect(await pageScroll(page)).toEqual({ x: 0, y: 0, zoom: 1 });

  // The moved block survives a reload.
  await saveNow(page);
  await page.reload();
  await expect(canvas).toBeVisible();
  await expectSaved(page);
  expect(await blockX(page)).toBe(movedX);
  expect(await pageScroll(page)).toEqual({ x: 0, y: 0, zoom: 1 });
  expect(errors).toEqual([]);
});
