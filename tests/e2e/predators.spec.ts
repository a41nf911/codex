import { expect, test, type Page } from '@playwright/test';

/* Far predators, their falls, blood and loose parts, and the two long-range launchers. `?test` stops the automatic loop. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any, step: any, straight: any, aimAt: any;
async function open(page: Page) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const w = window as any; settings.set({ sway: 0, bulletCam: false }); w.step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
    w.straight = (at: any, i = 0) => { const e = g.camera.position.clone(), d = at.subtract(e).normalize(); g.equip(i, 0); g.flying.push(g.launch(e, d, 6000, e, d, g.gear.spec)); step(20); };
    w.aimAt = (p: any) => { for (let i = 0; i < 4; i++) { const c = g.camera.position; g.yaw = Math.atan2(p.x - c.x, p.z - c.z); g.pitch = -Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z)); step(1); } };
  }); return errors;
}
test.setTimeout(90_000);
test('every predator can be hit from the firing line, falls and stays down for the round', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    const out: any = {}; for (const p of ['mountain', 'desert', 'dhofar', 'akhdar']) { g.setPlace(p); g.play('free'); step(5); const n = g.beasts.standing(), missed: string[] = []; for (const b of g.beasts.beasts) { const s = store.get().score; /* one that ran behind a hill comes back out */ for (let k = 0; k < 12 && !b.down; k++) { straight(g.beasts.centre(b)); if (!b.down) step(150); } if (!b.down || store.get().score <= s) missed.push(`${b.id} ${b.kind} ${b.x | 0} ${b.z | 0}`); } step(60 * 30); out[p] = { n, missed, later: g.beasts.standing(), text: store.get().lastHit.text, fresh: (g.freshRound(), g.beasts.standing()) }; } return out;
  });
  for (const [k, v] of Object.entries(r) as [string, any][]) { expect(v.n, k).toBe(9); expect(v.missed, k).toEqual([]); expect(v.later, k).toBe(0); expect(v.fresh, k).toBe(9); expect(['wolf', 'hyena', 'leopard', 'lion']).toContain(v.text); } expect(errors).toEqual([]);
});
test('heavy hits throw parts and blood, the switch turns both off, and bandits never bleed', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    const V = g.camera.position.constructor, pools = () => g.marks.pools.filter((m: any) => m.isEnabled()).length, one = (blood: boolean, spec: number) => { settings.set({ blood }); g.play('free'); step(5); const b = g.beasts.beasts[0], at = g.beasts.centre(b); g.fell(g.beasts.mark(b, at, 0, 0, 0.2), new V(0, 0, 1), g.gear.constructor && g.gear.spec && (g.equip(spec, 0), g.gear.spec)); step(300); return { down: b.down, parts: b.parts.filter(Boolean).length, still: b.parts.every((p: any) => !p || p.still), pools: pools(), whole: b.body.mesh.isEnabled(), torn: b.torn.mesh.isEnabled() }; };
    const light = one(true, 0), heavy = one(true, 9), off = one(false, 9); settings.set({ blood: true }); g.play('free'); step(5); for (const b of g.crew.boards) g.crew.smash(b.post.id, new V(0, 0, 1), 1.6); step(500); return { light, heavy, off, bandits: { pools: pools(), standing: g.crew.standing(), settled: g.crew.boards.filter((b: any) => b.settled).length } };
  });
  expect(r.light).toMatchObject({ down: true, whole: true, torn: true, still: true }); expect(r.light.parts).toBeGreaterThan(0); expect(r.light.pools).toBeGreaterThan(0); expect(r.heavy).toMatchObject({ down: true, parts: 7, whole: false, still: true }); expect(r.off).toMatchObject({ down: true, parts: 0, pools: 0, whole: true, torn: false }); expect(r.bandits).toEqual({ pools: 0, standing: 0, settled: 16 }); expect(errors).toEqual([]);
});
test('the predator challenge starts outdoors, brings some closer and ends early when all are down', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => {
    g.setPlace('indoor'); const hidden = g.beasts.standing(); g.play('hunt'); step(60); const place = settings.get().place, n = g.targetsLeft(), far = (b: any) => Math.hypot(b.x, b.z), before = g.beasts.beasts.map(far); g.act('fire'); step(60 * 25); const closer = g.beasts.beasts.filter((b: any, i: number) => far(b) < before[i] - 25).length; for (const b of g.beasts.visible()) g.fell(g.beasts.mark(b, g.beasts.centre(b), 0, 0, 0.3), new g.camera.position.constructor(0, 0, 1), g.gear.spec); step(200); return { hidden, place, n, closer, screen: store.get().screen, res: store.get().result };
  });
  expect(r.hidden).toBe(0); expect(r.place).toBe('mountain'); expect(r.n).toBe(9); expect(r.closer).toBeGreaterThan(0); expect(r.screen).toBe('results'); expect(r.res).toMatchObject({ mode: 'hunt', cleared: true });
});
test('the rocket and the mortar both reach a far animal, the mortar from above', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    const out: any = {}; for (const [name, i] of [['sahm', 10], ['nayzak', 11]] as const) { g.play('free'); g.beasts.seed(4); g.beasts.reset(); g.weather.setTargets({ wind: 2, gust: 0, windDir: 1 }, true); g.rng.gauss = () => 0; g.equip(i, 0); step(60); const b = [...g.beasts.beasts].sort((p: any, q: any) => q.z - p.z)[0]; b.mood = 'stand'; b.wait = 999; b.goal = null; step(60); aimAt(g.beasts.centre(b)); const d = Math.hypot(b.x, b.z); g.shoot(); let top = 0, whistled = false, steps = 0; while (g.flying.length && steps++ < 900) { step(1); for (const f of g.flying) { top = Math.max(top, f.pos.y); whistled ||= f.sung; } } out[name] = { id: g.gear.spec.id, d, top, whistled, down: b.down, apart: b.parts.filter(Boolean).length }; } return out;
  });
  expect(r.sahm).toMatchObject({ id: 'sahm', down: true, apart: 7 }); expect(r.sahm.d).toBeGreaterThan(300); expect(r.nayzak).toMatchObject({ id: 'nayzak', down: true, apart: 7, whistled: true }); expect(r.nayzak.top).toBeGreaterThan(200); expect(errors).toEqual([]);
});
