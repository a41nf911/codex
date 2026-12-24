import { expect, test, type Page } from '@playwright/test';

/* The weapons that came from Tunnel Front, the fort coming apart, endless ammunition and the marks over targets. `?test` stops the automatic loop. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any, step: any, hold: any, fire: any;
async function open(page: Page) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const w = window as any; settings.set({ sway: 0, bulletCam: false }); w.step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
    w.hold = (id: string) => { for (let i = 0; i < 20; i++) { g.equip(i, 0); if (g.gear.spec.id === id) break; } step(60); return g.gear.spec.id === id; };
    w.fire = (x: number, y: number, z: number) => { const n = g.modeRun.shots; for (let i = 0; i < 400 && g.modeRun.shots === n; i++) { const c = g.camera.position; g.yaw = Math.atan2(x - c.x, z - c.z); g.pitch = -Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); step(1); g.act('fire'); } return g.modeRun.shots - n; };
  }); return errors;
}
test('the fire cannon, the house breaker and the cluster shell work in every place', async ({ page }) => {
  test.setTimeout(200_000); const errors = await open(page); const r = await page.evaluate(() => ['mountain', 'desert', 'akhdar', 'dhofar', 'night', 'indoor', 'arena'].map((p) => {
    g.setPlace(p); g.play('free'); step(30); const out: any = { p }; hold('lahab'); fire(-2, 0.5, 70); step(80); out.fire = g.wild.patches.length; step(1100); out.out = g.wild.patches.length; hold('wabil'); const left = g.targetsLeft(); fire(6.4, 0.6, 98); let most = 0, booms = 0; const b = g.burst.bind(g); g.burst = (...a: any[]) => { booms++; return b(...a); }; for (let i = 0; i < 420; i++) { step(1); most = Math.max(most, g.bombs.length); } delete g.burst; out.most = most; out.booms = booms; out.bombs = g.bombs.length; hold('haddad'); out.shot = fire(0, 1.2, 100); step(120); out.fell = left - g.targetsLeft(); return out;
  }));
  for (const q of r) { expect(q.fire, q.p).toBeGreaterThan(5); expect(q.out, q.p).toBe(0); expect(q.most, q.p).toBeGreaterThan(12); expect(q.booms, q.p).toBeGreaterThan(q.most); expect(q.bombs, q.p).toBe(0); expect(q.shot, q.p).toBe(1); expect(q.fell, q.p).toBeGreaterThan(0); } expect(errors).toEqual([]);
});
test('the fort breaks, drops who stood on it, stays broken for the round and stands again in the next', async ({ page }) => {
  test.setTimeout(120_000); const errors = await open(page); const r = await page.evaluate(() => {
    g.play('free'); step(60); const B = g.castle.breach, gone = () => B.cells.filter((c: any) => !c.live).length, foot = (id: string) => g.crew.boards.find((b: any) => b.post.id === id), whole = g.castle.whole.isEnabled(false); hold('haddad');
    // The left tower takes its watchman down with it.
    const t = foot('th8'), high = t.pos.y; fire(t.pos.x, high - 5, t.pos.z); step(400); const tower = { down: t.down, fell: high - t.pos.y }; const up = g.crew.standing(); const a = foot('th5').home ?? foot('th5').pos, w = foot('th6').pos; fire(a.x + (w.x - a.x) * 0.8, w.y - 2.2, a.z + (w.z - a.z) * 0.8); step(500); const wall = gone(), left = g.crew.standing(), parts = g.castle.parts.size, busy = B.busy; step(600); const later = gone(); g.freshRound(); step(30); return { whole, tower, wall, later, up, left, parts, busy, again: gone(), stands: g.castle.whole.isEnabled(false), crew: g.crew.standing(), after: g.castle.parts.size };
  });
  expect(r.whole).toBe(true); expect(r.tower.down).toBe(true); expect(r.tower.fell).toBeGreaterThan(4); expect(r.wall).toBeGreaterThan(30); expect(r.left).toBeLessThan(r.up); expect(r.parts).toBeGreaterThan(2); expect(r.busy).toBe(false); expect(r.later).toBe(r.wall); expect(r.again).toBe(0); expect(r.stands).toBe(true); expect(r.after).toBe(0); expect(r.crew).toBe(16); expect(errors).toEqual([]);
});
test('endless ammunition reloads at once and keeps challenge scores out of the best list', async ({ page }) => {
  test.setTimeout(120_000); const errors = await open(page); const r = await page.evaluate(() => {
    g.play('free'); hold('haddad'); const salvo = () => { const n = g.modeRun.shots; for (let i = 0; i < 600; i++) { g.pitch = -0.7; g.act('fire'); step(1); } return g.modeRun.shots - n; }, slow = salvo(); settings.set({ endless: true }); const fast = salvo();
    g.play('timed'); step(60); g.modeRun.score = 9999; g.act('fire'); step(60 * 64); const a = { screen: store.get().screen, eased: store.get().result?.eased, best: g.bestScores.timed ?? 0 }; settings.set({ endless: false }); g.play('timed'); step(60); g.act('fire'); g.modeRun.score = 77; step(60 * 64); return { slow, fast, a, best: g.bestScores.timed };
  });
  expect(r.slow).toBeGreaterThan(3); expect(r.slow).toBeLessThanOrEqual(6); expect(r.fast).toBeGreaterThan(12); expect(r.a).toEqual({ screen: 'results', eased: true, best: 0 }); expect(r.best).toBeGreaterThanOrEqual(77); expect(r.best).toBeLessThan(9999); expect(errors).toEqual([]);
});
test('marks show what is left to hit, arrows show what is out of view, and both can be turned off', async ({ page }) => {
  const errors = await open(page); await page.evaluate(() => g.play('free')); await page.locator('.spots').waitFor({ state: 'attached' }); await page.evaluate(() => { g.yaw = -0.2; step(40); }); const n = (s: string) => page.locator(`${s} i:not([hidden])`).count(); expect(await n('.spots')).toBeGreaterThan(5); await page.evaluate(() => { g.yaw = 2.4; step(5); }); expect(await n('.ways')).toBeGreaterThan(0); await page.evaluate(() => { settings.set({ aimMarks: false, spotter: false }); step(5); }); expect(await n('.ways')).toBe(0); expect(await n('.spots')).toBe(0);
  // In a challenge only its own targets are marked.
  await page.evaluate(() => { settings.set({ aimMarks: true }); g.play('castle'); }); const kinds = await page.evaluate(() => { step(120); let seen = 0; const f = g.onSpots; g.onSpots = (l: any[]) => { seen = l.length; }; g.yaw = 1.2; step(3); const away = seen; g.yaw = -0.33; step(3); g.onSpots = f; return { away, seen }; }); expect(kinds.away).toBeLessThanOrEqual(3); expect(kinds.seen).toBeGreaterThan(0); expect(errors).toEqual([]);
});
