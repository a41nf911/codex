import { expect, test, type Page } from '@playwright/test';
/* eslint-disable @typescript-eslint/no-explicit-any */
const errors = (page: Page) => { const l: string[] = []; page.on('pageerror', (e) => l.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') l.push(m.text()); }); return l; };
const steps = (page: Page, n: number, js = '') => page.evaluate(([k, c]) => { const w = window as any, f = new Function('g', c as string); for (let i = 0; i < (k as number); i++) { f(w.g); w.g.update(1 / 30); } }, [n, js] as const);
const front = async (page: Page) => { await page.goto('/?test&gl&front'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 80_000 }); expect(await page.evaluate(() => (window as any).fail)).toBeUndefined(); await page.locator('.fnotice .btn.primary').click(); await expect(page.locator('.fmenu')).toBeVisible(); };

test('opens from the main menu after a notice, and goes back to the range', async ({ page }) => {
  test.setTimeout(200_000); const bad = errors(page); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok, null, { timeout: 80_000 }); await page.locator('.fresh-mode').click(); await expect(page.locator('.fnotice')).toBeVisible({ timeout: 80_000 }); expect(await page.locator('canvas.world').count()).toBe(1);
  await page.locator('.fnotice .btn:not(.primary)').click(); await expect(page.locator('.fresh-mode')).toBeVisible({ timeout: 80_000 }); await page.evaluate(() => (window as any).g.play('free')); await expect(page.locator('.hud-tl')).toBeVisible(); await page.evaluate(() => (window as any).g.frame(1 / 60)); expect(bad).toEqual([]);
});
test('the first mission runs from the tunnel to the street and back', async ({ page }) => {
  test.setTimeout(200_000); const bad = errors(page); await front(page); await page.locator('.fmenu .lead').click(); await page.locator('.sheet .btn.primary').click(); await expect(page.locator('.fobj')).toBeVisible();
  await steps(page, 6, 'g.war.men.forEach(m=>{if(m.side==="army")m.foe=-1})'); expect(await page.evaluate(() => (window as any).g.war.player.under)).toBe(true);
  // To the ladder, up it, and out by the player's own key.
  await page.evaluate(() => { const g = (window as any).g; g.walker.place(-24.5, 12, -5, 0); g.yaw = 0; }); await steps(page, 4); await expect(page.locator('.prompt')).toContainText('F'); await page.keyboard.press('f'); await steps(page, 6); expect(await page.evaluate(() => (window as any).g.walker.gait)).toBe('climb'); await steps(page, 240, 'g.war.player.hp=100'); expect(await page.evaluate(() => (window as any).g.walker.pos.y)).toBeGreaterThan(-0.3);
  await page.evaluate(() => { const g = (window as any).g; for (const m of g.war.men) if (m.side === 'army') g.war.hit(m, 400, 'body', { x: 1, y: 0, z: 0 }, 1, m.p, 'me'); }); await steps(page, 40, 'g.war.player.hp=100');
  await page.evaluate(() => (window as any).g.use()); await steps(page, 240, 'g.war.player.hp=100'); await expect(page.locator('.fres')).toBeVisible(); await expect(page.locator('.fres .stars')).toBeVisible(); await page.evaluate(() => (window as any).g.frame(1 / 60));
  await page.locator('.fres .btn.primary').click(); await expect(page.locator('.sheet')).toContainText('Silent Rooftops'); expect(bad).toEqual([]);
});
test('every mission draws and fires without a fault', async ({ page }) => {
  test.setTimeout(240_000); const bad = errors(page); await front(page);
  for (const id of ['roofs', 'convoy', 'district', 'free', 'waves']) { await page.evaluate((m) => { const g = (window as any).g; g.play(m); g.walker.place(-16, 3, 0.2, 1.4); g.yaw = 1.4; }, id); for (let i = 0; i < 5; i++) { await page.evaluate((k) => (window as any).g.arm(k), i); await steps(page, 34, 'g.war.player.hp=100;g.war.player.dead=false'); await page.evaluate(() => { const g = (window as any).g; g.shoot(); g.frame(1 / 30); }); } expect(await page.evaluate(() => (window as any).g.shots)).toBeGreaterThan(3); }
  await page.evaluate(() => (window as any).g.harm(500, { x: 0, y: 0, z: 0 })); await steps(page, 120); await expect(page.locator('.fres')).toBeVisible(); expect(bad).toEqual([]);
});
test('the map shows exits and guides to the chosen one', async ({ page }) => {
  await front(page); await page.evaluate(() => { const g = (window as any).g; g.play('exit'); g.war.exits.set('yard', 'blocked'); g.war.on.exit('yard', 'blocked'); }); await steps(page, 6); await page.keyboard.press('m'); await expect(page.locator('.tmap .ex')).toHaveCount(9); await expect(page.locator('.tmap .ex.blocked')).toHaveCount(1); await page.locator('.tmap .ex').nth(2).click(); await expect(page.locator('.tmap .wy')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.tmap')).toHaveCount(0); await expect(page.locator('.fobj')).toBeVisible();
});
test('training: opponents are marked, the player cannot fall, and a new group comes on request', async ({ page }) => {
  test.setTimeout(200_000); const bad = errors(page); await front(page); await page.locator('.fmenu nav button', { hasText: 'Training' }).click(); await page.locator('.sheet .btn.primary').click(); await expect(page.locator('.fobj')).toBeVisible();
  await page.evaluate(() => { const g = (window as any).g; g.walker.place(-16, 3, 0.2, 1.4); g.yaw = 1.4; g.war.add('army', 'guard', 4, 3, { yaw: 0, fixed: true }); g.war.add('army', 'guard', -30, 3, { yaw: 0, fixed: true }); }); await steps(page, 12); await expect(page.locator('.foes i.clear:not([hidden])').first()).toBeVisible(); expect(await page.locator('.round i:not([hidden])').count()).toBeGreaterThan(0);
  await page.evaluate(() => { const w = window as any; w.settings.set({ foeMarks: false }); }); await steps(page, 6); expect(await page.locator('.foes i:not([hidden]),.round i:not([hidden])').count()).toBe(0);
  await page.evaluate(() => { const g = (window as any).g; for (let i = 0; i < 5; i++) g.harm(400, { x: 0, y: 1, z: 0 }); }); await steps(page, 120); expect(await page.evaluate(() => { const g = (window as any).g; return [g.war.player.dead, g.war.player.hp >= 25, (window as any).store.get().screen]; })).toEqual([false, true, 'play']);
  await page.evaluate(() => { const g = (window as any).g; g.war.reserve = 0; for (const m of g.war.men) if (m.side === 'army') g.war.hit(m, 400, 'body', { x: 1, y: 0, z: 0 }, 1, m.p, 'me'); for (const c of g.cars.list) c.dead = true; }); await steps(page, 8); await page.locator('.notice.again .btn').click(); await steps(page, 8); expect(await page.evaluate(() => { const g = (window as any).g; return g.war.reserve + g.war.alive('army'); })).toBeGreaterThan(5); expect(bad).toEqual([]);
});
