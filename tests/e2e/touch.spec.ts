import { expect, test } from '@playwright/test';
/* eslint-disable @typescript-eslint/no-explicit-any */
test('a phone player can aim, fire, move the view and pause by touch', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?gl'); await page.locator('.menu nav button').nth(2).tap({ timeout: 60_000 }); await page.locator('.sheet .cards button').nth(1).tap();
  await page.waitForTimeout(1200); await page.locator('.tb.aim').tap(); await expect(page.locator('.tb.breath')).toBeVisible(); await page.waitForTimeout(1500); await page.locator('.tb.fire').tap(); await expect(page.locator('.hud-tl')).toContainText('/1');
  await page.locator('.tb.pause').tap(); await expect(page.locator('.menu.pause')).toBeVisible(); expect(errors).toEqual([]);
});
test('controls stay on screen and apart in both orientations', async ({ page }) => {
  await page.goto('/?gl'); await page.locator('.menu nav button').nth(2).tap({ timeout: 60_000 }); await page.locator('.sheet .cards button').nth(1).tap();
  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 760 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size); await page.waitForTimeout(500); const boxes = await page.locator('.tb').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; }));
    for (const [i, a] of boxes.entries()) { expect(a.x - a.r).toBeGreaterThanOrEqual(-1); expect(a.x + a.r).toBeLessThanOrEqual(size.width + 1); expect(a.y - a.r).toBeGreaterThanOrEqual(-1); expect(a.y + a.r).toBeLessThanOrEqual(size.height + 1); for (const b of boxes.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 3); }
  }
});
test('losing the graphics context restarts the picture and returns to the range', async ({ page }) => {
  await page.goto('/?gl'); await page.locator('.menu nav button').nth(2).tap({ timeout: 60_000 }); await page.locator('.sheet .cards button').nth(1).tap(); await expect(page.locator('.hud-tl')).toBeVisible();
  await page.evaluate(() => document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(page.locator('.menu.pause')).toBeVisible({ timeout: 60_000 }); await page.locator('.menu .lead').tap(); await expect(page.locator('.hud-tl')).toBeVisible();
  await page.waitForTimeout(500); expect(await page.evaluate(() => document.querySelector('canvas')!.getContext('webgl2')!.isContextLost())).toBe(false);
});
test('Restart works while a thumb still rests on the screen when the round ends', async ({ page }) => {
  await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok, null, { timeout: 60_000 }); const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: object[]) => cdp.send('Input.dispatchTouchEvent' as any, { type, touchPoints } as any); const mid = async (s: string, id: number) => { const r = (await page.locator(s).first().boundingBox())!; return { x: r.x + r.width / 2, y: r.y + r.height / 2, id }; };
  await page.evaluate(() => { const w = window as any; w.g.input.device('touch'); w.g.play('storm'); for (let i = 0; i < 60; i++) w.g.update(1 / 60); }); const view = page.viewportSize()!, stick = { x: view.width * 0.15, y: view.height * 0.6, id: 0 }, fire = await mid('.tb.fire', 1);
  await touch('touchStart', [stick]); await touch('touchStart', [stick, fire]); await page.evaluate(() => { const w = window as any; for (let i = 0; i < 30; i++) w.g.update(1 / 60); w.g.run.elapsed = w.g.run.def.seconds - 0.1; for (let i = 0; i < 90; i++) w.g.update(1 / 60); });
  await expect(page.locator('.results')).toBeVisible(); await touch('touchEnd', [fire]); const again = await mid('.results .btn.primary', 2); await touch('touchStart', [stick, again]); await touch('touchEnd', [again]);
  await expect(page.locator('.hud')).toBeVisible(); expect(await page.evaluate(() => { const w = window as any; return [w.store.get().screen, w.store.get().shots, w.g.input.fire]; })).toEqual(['play', 0, false]);
});
