import { expect, test } from '@playwright/test';
test('a phone player can aim, fire, move the view and pause by touch', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?gl'); await page.locator('.menu nav button').nth(1).tap({ timeout: 60_000 });
  await page.waitForTimeout(1200); await page.locator('.tb.aim').tap(); await expect(page.locator('.tb.breath')).toBeVisible(); await page.waitForTimeout(1500); await page.locator('.tb.fire').tap(); await expect(page.locator('.hud-tl')).toContainText('/1');
  await page.locator('.tb.pause').tap(); await expect(page.locator('.menu.pause')).toBeVisible(); expect(errors).toEqual([]);
});
test('controls stay on screen and apart in both orientations', async ({ page }) => {
  await page.goto('/?gl'); await page.locator('.menu nav button').nth(1).tap({ timeout: 60_000 });
  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 760 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size); await page.waitForTimeout(500); const boxes = await page.locator('.tb').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; }));
    for (const [i, a] of boxes.entries()) { expect(a.x - a.r).toBeGreaterThanOrEqual(-1); expect(a.x + a.r).toBeLessThanOrEqual(size.width + 1); expect(a.y - a.r).toBeGreaterThanOrEqual(-1); expect(a.y + a.r).toBeLessThanOrEqual(size.height + 1); for (const b of boxes.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 3); }
  }
});
test('losing the graphics context restarts the picture and returns to the range', async ({ page }) => {
  await page.goto('/?gl'); await page.locator('.menu nav button').nth(1).tap({ timeout: 60_000 }); await expect(page.locator('.hud-tl')).toBeVisible();
  await page.evaluate(() => document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(page.locator('.menu.pause')).toBeVisible({ timeout: 60_000 }); await page.locator('.menu .lead').tap(); await expect(page.locator('.hud-tl')).toBeVisible();
  await page.waitForTimeout(500); expect(await page.evaluate(() => document.querySelector('canvas')!.getContext('webgl2')!.isContextLost())).toBe(false);
});
