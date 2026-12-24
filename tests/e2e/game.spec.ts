import { expect, test, type Page } from '@playwright/test';

/* `?test` stops the automatic loop and exposes the game, so each check advances time itself. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any;
async function open(page: Page) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 }); expect(await page.evaluate(() => (window as any).fail)).toBeUndefined(); return errors;
}
test('every fixed target can be hit through the scope and scores', async ({ page }) => {
  const errors = await open(page);
  const missed = await page.evaluate(() => {
    settings.set({ sway: 0 }); g.play('free'); g.input.touchAim = true; const step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); }; step(60); const out: string[] = [];
    for (const l of g.targets.live) {
      if (l.spec.kind === 'mover') continue; let ex = 0, ey = 0, ok = false;
      for (let n = 0; n < 6 && !ok; n++) {
        while (!g.gear.ready) { if (g.gear.ammo <= 0) g.act('reload'); step(5); } step(30);
        const p = g.targets.position(l.spec.id), c = g.camera.position, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, h = store.get().hits; g.yaw = Math.atan2(dx, dz) + ex; g.pitch = -Math.atan2(dy, Math.hypot(dx, dz)) + ey; step(1); g.act('fire'); for (let i = 0; i < 300 && g.flying.length; i++) step(1);
        ok = store.get().hits > h; if (!ok) { const P = g.replay.tapes.at(-1).path; for (let i = 0; i < P.length; i += 3) if (P[i + 2] >= p.z || i + 3 >= P.length) { ex -= (P[i] - p.x) / dz; ey += (P[i + 1] - p.y) / dz; break; } }
      }
      if (!ok) out.push(l.spec.id);
    }
    return out;
  });
  expect(missed).toEqual([]); expect(await page.evaluate(() => store.get().score)).toBeGreaterThan(150); expect(errors).toEqual([]);
});
test('a timed challenge finishes, is saved and appears in statistics', async ({ page }) => {
  await open(page); await page.evaluate(() => { g.play('timed'); for (let i = 0; i < 60; i++) g.update(1 / 60); g.act('fire'); for (let i = 0; i < 60 * 62; i++) g.update(1 / 60); });
  await expect(page.locator('.results')).toBeVisible(); await page.getByRole('button', { name: 'Leave the range' }).click(); await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1); await expect(page.locator('.tiles')).toContainText('Shots');
});
test('the scope draws a magnified second view', async ({ page }) => {
  await open(page); const r = await page.evaluate(async () => { g.play('free'); g.input.touchAim = true; for (let i = 0; i < 90; i++) g.update(1 / 60); for (let i = 0; i < 6; i++) { g.frame(1 / 60); await new Promise((x) => setTimeout(x, 60)); } const t = g.scope.target; const px = await t.readPixels(); let sum = 0; for (let i = 0; i < px.length; i += 401) sum += Number.isFinite(px[i]) ? px[i] : 0; return { size: t.getSize().width, sum, main: g.camera.fov, scoped: g.scope.magnification }; });
  expect(r.size).toBeGreaterThanOrEqual(512); expect(r.sum).toBeGreaterThan(0); expect(r.scoped).toBeGreaterThan(2);
});
test('instruments follow the simulated weather and reset', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => { g.play('sandbox'); g.weather.setPreset('dusty', true); g.openDevice('meter'); for (let i = 0; i < 120; i++) g.update(1 / 30); const n = g.weather.stats.wind.n; g.tools.press('reset'); const after = g.weather.stats.wind.n; g.openDevice('chrono'); g.openDevice('chrono'); g.act('fire'); return { hud: store.get().wind, n, after, shots: g.tools.shots.length }; });
  expect(r.hud).toBeGreaterThan(3); expect(r.after).toBeLessThan(r.n); expect(r.shots).toBe(1);
});
test('sound plays below clipping and respects mute', async ({ page }) => {
  await open(page); await page.locator('.menu nav button').nth(2).click();
  const r = await page.evaluate(async () => { const a = g.audio, c = a.master.context as AudioContext; await c.resume(); const an = c.createAnalyser(); an.fftSize = 32768; a.master.connect(an); const peak = async (ms: number) => { let p = 0; const b = new Float32Array(an.fftSize); for (let t = 0; t < ms; t += 100) { await new Promise((x) => setTimeout(x, 100)); an.getFloatTimeDomainData(b); for (const v of b) p = Math.max(p, Math.abs(v)); } return p; }; for (let i = 0; i < 60; i++) g.update(1 / 60); g.act('fire'); const loud = await peak(700); settings.set({ volMaster: 0 }); await peak(1500); const mute = await peak(300); return { state: c.state, loud, mute }; });
  expect(r.state).toBe('running'); expect(r.loud).toBeGreaterThan(0.01); expect(r.loud).toBeLessThan(4); expect(r.mute).toBeLessThan(0.01);
});
test('Arabic turns the interface right to left and is remembered', async ({ page }) => {
  await open(page); await page.getByRole('button', { name: 'العربية' }).click(); await expect(page.locator('html')).toHaveAttribute('dir', 'rtl'); await expect(page.getByRole('button', { name: 'الإعدادات' })).toBeVisible();
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});
test('settings change quality, text size and key bindings', async ({ page }) => {
  await open(page); await page.getByRole('button', { name: 'Settings' }).click(); await page.getByRole('button', { name: 'Medium' }).click(); await page.evaluate(() => { g.update(1 / 60); g.update(1 / 60); }); expect(await page.evaluate(() => g.quality.name)).toBe('medium');
  await page.getByRole('tab', { name: 'Display' }).click(); await page.getByRole('button', { name: '130%' }).click(); expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20.8px');
  await page.getByRole('tab', { name: 'Controls' }).click(); await page.locator('.keys button').nth(5).click(); await page.keyboard.press('KeyT'); await expect(page.locator('.keys button').nth(5)).toHaveText('T');
});
test('replay and photo mode open from a shot', async ({ page }) => {
  await open(page); await page.evaluate(() => { g.play('free'); for (let i = 0; i < 60; i++) g.update(1 / 60); g.act('fire'); for (let i = 0; i < 200; i++) g.update(1 / 60); g.act('pause'); });
  await page.getByRole('button', { name: 'Watch replay' }).click(); await expect(page.locator('.dock')).toContainText('1 / 1'); await page.getByRole('button', { name: 'Back' }).click(); await page.getByRole('button', { name: 'Photo mode' }).click(); await page.evaluate(() => g.frame(1 / 60)); await page.getByRole('button', { name: 'Take photo' }).click(); await expect(page.locator('.photo-out img')).toBeVisible({ timeout: 60_000 });
});
test('works without a connection once saved', async ({ page, context }) => {
  await page.goto('/?gl'); await expect(page.locator('.menu')).toBeVisible({ timeout: 60_000 }); await page.evaluate(() => navigator.serviceWorker.ready); await page.getByRole('button', { name: 'Settings' }).click(); await page.getByRole('tab', { name: 'Storage' }).click(); await page.getByRole('button', { name: 'Save for offline' }).click(); await expect(page.getByText('Saved. The range opens')).toBeVisible({ timeout: 60_000 });
  await context.setOffline(true); await page.reload(); await expect(page.locator('.menu')).toBeVisible({ timeout: 60_000 });
});
test('a simulated controller moves, looks, aims, fires and pauses', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const pad = { connected: true, id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [pad] as any; settings.set({ sway: 0 }); g.play('free');
    const step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); }, hold = (i: number, on: boolean) => { pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; };
    step(60); const from = g.camera.position.clone(), yaw = g.yaw, ammo = g.gear.ammo; pad.axes = [0, -1, 1, 0]; step(20); const moved = g.camera.position.subtract(from).length(), turned = g.yaw - yaw;
    pad.axes = [0, 0, 0, 0]; hold(6, true); step(60); const aim = g.input.aim; hold(7, true); step(2); hold(7, false); const fired = ammo - g.gear.ammo; hold(9, true); step(1);
    return { moved, turned, aim, fired, input: store.get().input, screen: store.get().screen };
  });
  expect(r.moved).toBeGreaterThan(0.1); expect(r.turned).toBeGreaterThan(0.05); expect(r).toMatchObject({ aim: true, fired: 1, input: 'gamepad', screen: 'pause' });
});
