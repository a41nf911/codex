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
for (const front of [false, true]) test(`the movement stick steps aside while aiming and goes where the player puts it${front ? ' in Tunnel Front' : ''}`, async ({ page }) => {
  test.setTimeout(200_000); const bad: string[] = []; page.on('pageerror', (e) => bad.push(e.message)); await page.setViewportSize({ width: 844, height: 390 }); await page.goto(`/?test&gl${front ? '&front' : ''}`); await page.waitForFunction(() => (window as any).ok, null, { timeout: 80_000 }); const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent' as any, { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }] } as any), go = (n: number) => page.evaluate((k) => { const g = (window as any).g; for (let i = 0; i < k; i++) { if (g.war) g.war.player.hp = 100; g.update(1 / 30); } }, n);
  if (front) { await page.locator('.fnotice .btn.primary').tap(); await page.evaluate(() => (window as any).g.play('train')); } else await page.evaluate(() => { const g = (window as any).g; g.input.device('touch'); g.play('timed'); });
  await go(20); const stick = page.locator('.stick'), stickAt = () => page.evaluate(() => { const m = (window as any).g.input.touchMove; return [m.x, m.y]; }), yaw = () => page.evaluate(() => (window as any).g.yaw as number), set = (o: object) => page.evaluate((v) => { const { settings } = window as any; settings.set({ ...settings.get(), ...v }); }, o);
  // Anywhere on its side it appears under the thumb and walks.
  await expect(stick).toBeVisible(); await touch('touchStart', 150, 200); await touch('touchMove', 150, 150); expect((await stickAt())[1]).toBeGreaterThan(0.5); await touch('touchEnd'); expect(await stickAt()).toEqual([0, 0]);
  // Aiming: gone, and the same drag turns the view instead.
  await page.locator('.tb.aim').tap(); await go(20); await expect(stick).toHaveCount(0); const before = await yaw(); await touch('touchStart', 150, 200); await touch('touchMove', 200, 200); await go(2); expect(await stickAt()).toEqual([0, 0]); await touch('touchEnd'); expect(await yaw()).not.toBe(before);
  await set({ stick: 'always' }); await expect(stick).toBeVisible(); await touch('touchStart', 150, 200); await touch('touchMove', 150, 150); expect((await stickAt())[1]).toBeGreaterThan(0.5); await touch('touchEnd');
  await set({ stick: 'aim' }); await page.locator('.tb.aim').tap(); await go(20); await expect(stick).toBeVisible();
  // Given its own place, it listens there and nowhere else.
  await set({ layout: { [front ? 'front-stick' : 'stick']: { x: 40, y: 30, size: 116 } } }); const b = (await stick.boundingBox())!, cx = b.x + b.width / 2, cy = b.y + b.height / 2; expect(Math.abs(cx - 337.6)).toBeLessThan(4); await touch('touchStart', 80, 150); await touch('touchMove', 80, 100); expect(await stickAt()).toEqual([0, 0]); await touch('touchEnd');
  await touch('touchStart', cx, cy); await touch('touchMove', cx, cy - 50); expect((await stickAt())[1]).toBeGreaterThan(0.5); await touch('touchEnd'); expect(bad).toEqual([]);
});
test('the stick is dragged to a new place like the buttons', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok, null, { timeout: 60_000 }); const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => (window as any).store.set({ panel: 'settings' })); await page.locator('.sheet button', { hasText: /touch|لمس/i }).first().tap(); await page.locator('.sheet .btn', { hasText: /and the stick|وعصا/ }).tap(); const stick = page.locator('.stick.edit'), a = (await stick.boundingBox())!, x = a.x + a.width / 2, y = a.y + a.height / 2, touch = (type: string, px: number, py: number) => cdp.send('Input.dispatchTouchEvent' as any, { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py, id: 0 }] } as any);
  await touch('touchStart', x, y); await touch('touchMove', x + 60, y - 70); await touch('touchMove', x + 120, y - 90); await touch('touchEnd', 0, 0); const b = (await stick.boundingBox())!; expect(Math.abs(b.x - a.x - 120)).toBeLessThan(6); expect(Math.abs(b.y - a.y + 90)).toBeLessThan(6);
  await page.locator('.editbar button').first().tap(); expect(Math.abs((await stick.boundingBox())!.x - a.x)).toBeLessThan(2);
});
