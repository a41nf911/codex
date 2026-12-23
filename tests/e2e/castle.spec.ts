import { expect, test, type Page } from '@playwright/test';

/* The fort, its painted wooden boards, far-flying pieces and the practice aim helper. `?test` stops the automatic loop. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any, step: any, turn: any, raise: any;
async function open(page: Page) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const w = window as any; settings.set({ sway: 0, bulletCam: false }); w.step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
    w.turn = (p: any) => { for (let i = 0; i < 3; i++) { const c = g.camera.position; g.yaw = Math.atan2(p.x - c.x, p.z - c.z); g.pitch = -Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z)); step(1); } };
    w.raise = () => { for (const b of g.crew.boards) { b.up = true; b.wait = 999; if (b.post.move === 'cross') b.phase = 0; } step(60); };
  }); return errors;
}
test('every thief board can be seen from the firing line, breaks once and stays down', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    g.play('free'); step(60); raise(); const all = g.crew.standing(), left = g.targetsLeft(), missed: string[] = [];
    // One fast, straight shot from the eye to each medallion.
    for (const b of g.crew.boards) { b.wait = 999; if (b.post.move === 'cross') b.phase = 0; step(1); const h = store.get().score, e = g.camera.position.clone(), d = g.crew.centre(b).subtract(e).normalize(); g.flying.push(g.launch(e, d, 6000, e, d, g.gear.spec)); step(6); if (!b.down || store.get().score < h + b.post.points) missed.push(b.post.id); }
    const pieces = g.debris.bits.length; step(60 * 30); return { all, missed, pieces, later: g.crew.standing(), left, now: g.targetsLeft(), fresh: (g.freshRound(), g.crew.standing()) };
  });
  expect(r.all).toBe(16); expect(r.missed).toEqual([]); expect(r.pieces).toBeGreaterThan(30); expect(r.later).toBe(0); expect(r.now).toBeLessThanOrEqual(r.left - 16); expect(r.fresh).toBe(16); expect(errors).toEqual([]);
});
test('walls stop a shot, and a powder drum breaks the boards beside it', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    g.play('free'); step(30); raise(); const down = () => g.crew.boards.filter((b: any) => b.down).map((b: any) => b.post.id), V = g.camera.position.constructor, c = g.crew.centre(g.crew.boards[0]), from = new V(-20, 9, 60), aim = new V(c.x, c.y - 1.05, c.z).subtract(from).normalize(); g.flying.push(g.launch(from, aim, 300, from, aim, g.gear.spec)); step(60); const walled = down();
    const drum = g.props.props.find((p: any) => p.id === 'fd0'); g.breakProp('fd0', new V(0, 0, 1)); let far = 0; const at = drum.home; for (let i = 0; i < 240; i++) { step(1); for (const b of g.debris.bits) far = Math.max(far, Math.hypot(b.m.position.x - at.x, b.m.position.z - at.z)); } return { walled, after: down(), far, burns: g.marks.burns.filter((m: any) => m.isEnabled()).length, pits: g.marks.holes.isEnabled() };
  });
  expect(r.walled).toEqual([]); expect(r.pits).toBe(true); expect(r.after.length).toBeGreaterThan(1); expect(r.far).toBeGreaterThan(18); expect(r.burns).toBeGreaterThan(0); expect(errors).toEqual([]);
});
test('the castle challenge plays, ends early when all boards are down, and moves outdoors', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => { g.setPlace('indoor'); const hidden = g.crew.standing(); g.play('castle'); step(60); const place = settings.get().place, n = g.targetsLeft(); g.act('fire'); step(60); for (const b of g.crew.boards) g.breakBoard(g.crew.hit(b, g.crew.centre(b), 0, 0.5), new g.camera.position.constructor(0, 0, 1), g.gear.spec); step(200); return { hidden, place, n, screen: store.get().screen, res: store.get().result }; });
  expect(r.hidden).toBe(0); expect(r.place).toBe('mountain'); expect(r.n).toBe(16); expect(r.screen).toBe('results'); expect(r.res).toMatchObject({ mode: 'castle', cleared: true, stars: 3 });
});
test('practice offers the aim helper, and its ring leads to hits in a strong wind', async ({ page }) => {
  const errors = await open(page); await page.getByRole('button', { name: 'Practice' }).click(); await page.getByRole('button', { name: /With aim helper/ }).click(); expect(await page.evaluate(() => [store.get().screen, store.get().mode, settings.get().aimHelp])).toEqual(['play', 'free', true]); await expect(page.locator('.guide')).toHaveCount(1);
  const r = await page.evaluate(() => {
    const out: any = {}; g.rng.gauss = () => 0; for (const b of g.crew.boards) { b.up = true; b.wait = 9999; } g.targets.moverOn = true; g.weather.setTargets({ wind: 9, gust: 0, windDir: 1.57, rain: 0.4, temp: 12, humidity: 80 }, true);
    const at = (id: string) => { const m = [...g.marksInView()].find((x: any) => x.id === id); return m?.at.clone(); }, standing = (id: string) => !!at(id);
    for (const [gear, ids] of [[0, ['p25a', 'e100', 's150b', 's200b', 's300b', 'm122', 'dr5', 'th2']], [9, ['dr8', 'far0']]] as const) {
      g.equip(gear, 0); for (const id of ids) {
        while (!g.gear.ready) { if (g.gear.ammo <= 0) g.act('reload'); step(5); } g.input.touchAim = true; step(70); turn(at(id)); step(30); let bare = 0;
        for (let k = 0; k < 90; k++) { const q = g.guide; if (!q) break; const p = at(q.id), c = g.camera.position; g.yaw = Math.atan2(p.x - c.x, p.z - c.z) + q.dx; g.pitch = -(Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z)) + q.dy); bare = Math.hypot(q.dx, q.dy) * p.subtract(c).length(); step(1); }
        const chosen = g.guide?.id; g.act('fire'); for (let i = 0; i < 900 && (g.flying.length || g.fuses.length || i < 5); i++) step(1); out[id] = [chosen, standing(id), Math.round(bare * 100) / 100];
      }
    } g.play('timed'); step(30); g.input.touchAim = true; step(60); return { out, challenge: g.guide };
  });
  console.log(JSON.stringify(r.out)); for (const [id, v] of Object.entries(r.out) as [string, any[]][]) expect(v.slice(0, 2), id).toEqual([id, false]); expect(r.out.s300b[2]).toBeGreaterThan(0.3); expect(r.challenge).toBeNull(); expect(errors).toEqual([]);
});
