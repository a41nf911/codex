import { expect, test, type Page } from '@playwright/test';

/* The weapons that came from Tunnel Front, the fort coming apart, endless ammunition and the marks over targets. `?test` stops the automatic loop. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any, step: any, hold: any, fire: any;
async function open(page: Page) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const w = window as any; settings.set({ sway: 0, bulletCam: false }); w.step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
    w.hold = (id: string) => { for (let i = 0; i < 30; i++) { g.equip(i, 0); if (g.gear.spec.id === id) break; } step(60); return g.gear.spec.id === id; };
    w.fire = (x: number, y: number, z: number) => { const n = g.modeRun.shots; for (let i = 0; i < 400 && g.modeRun.shots === n; i++) { const c = g.camera.position; g.yaw = Math.atan2(x - c.x, z - c.z); g.pitch = -Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); step(1); g.act('fire'); } return g.modeRun.shots - n; };
  }); return errors;
}
test('the fire cannon, the house breaker and the cluster shell work in every place', async ({ page }) => {
  test.setTimeout(200_000); const errors = await open(page); const r = await page.evaluate(() => ['mountain', 'desert', 'akhdar', 'dhofar', 'night', 'indoor', 'arena'].map((p) => {
    g.setPlace(p); g.play('free'); step(30); const out: any = { p }; hold('lahab'); fire(-2, 0.5, 70); step(80); out.fire = g.wild.patches.length; step(1100); out.out = g.wild.patches.length; hold('wabil'); const left = g.targetsLeft(); fire(6.4, 0.6, 98); let most = 0, booms = 0; const b = g.burst.bind(g); g.burst = (...a: any[]) => { booms++; return b(...a); }; for (let i = 0; i < 420; i++) { step(1); most = Math.max(most, g.bombs.length); } delete g.burst; out.most = most; out.booms = booms; out.bombs = g.bombs.length; hold('haddad'); out.shot = fire(0, 1.2, 100); step(120); out.fell = left - g.targetsLeft(); return out;
  }));
  for (const q of r) { expect(q.fire, q.p).toBeGreaterThan(5); expect(q.out, q.p).toBe(0); expect(q.most, q.p).toBeGreaterThan(12); expect(q.booms, q.p).toBeGreaterThan(q.most); expect(q.bombs, q.p).toBe(0); expect(q.shot, q.p).toBe(1); expect(q.fell, q.p).toBeGreaterThan(0); } expect(errors).toEqual([]);
});
test('the airburst cannon bursts before the mark, above it, and covers twice the area of any other weapon', async ({ page }) => {
  test.setTimeout(200_000); const errors = await open(page); const r = await page.evaluate(() => {
    const lane = (z: number) => { g.play('free'); step(30); g.targets.live.forEach((l: any) => { l.down = true; }); g.props.props.forEach((p: any) => { p.alive = false; }); return z; };
    const cluster = (z: number) => { let far = 0; for (let k = 0; k < 6; k++) { lane(z); hold('wabil'); let mid: any = null; const b = g.burst.bind(g); g.burst = (at: any, s: number, reach: number, ...a: any[]) => { if (!mid) mid = at.clone(); else far = Math.max(far, Math.hypot(at.x - mid.x, at.z - mid.z) + reach); return b(at, s, reach, ...a); }; fire(1, 0.2, z); step(420); delete g.burst; } return far; };
    const air = (z: number) => { lane(z); hold('barad'); let s: any = null, wave = 0; const h = g.hail, b = h.burst.bind(h), w = g.sweep.bind(g); h.burst = (f: any, a: any, q: number, k: number, d: number) => { s = { up: f.y - a.y, short: z - f.z, r: q }; b(f, a, q, k, d); }; g.sweep = (at: any, q: number, e: number) => { wave = q; w(at, q, e); }; fire(1, 0.2, z); step(240); delete h.burst; delete g.sweep; return { ...s, wave, left: h.size, busy: h.busy }; };
    const out = [70, 170].map((z) => ({ z, cluster: cluster(z), air: air(z) })); g.play('free'); step(30); hold('barad'); const left = g.targetsLeft(), n = g.modeRun.shots; g.input.touchFire(true); g.yaw = 0; g.pitch = 0.02; for (let i = 0; i < 120; i++) g.frame(1 / 60); g.input.touchFire(false); return { out, shots: g.modeRun.shots - n, fell: left - g.targetsLeft() };
  });
  for (const q of r.out) { expect(q.cluster, `${q.z}`).toBeGreaterThan(10); const best = Math.max(q.cluster, 18); expect(q.air.r ** 2 / best ** 2, `${q.z}`).toBeGreaterThan(1.95); expect(q.air.wave).toBe(q.air.r); expect(q.air.up).toBeGreaterThan(5); expect(q.air.short).toBeGreaterThan(2); expect(q.air.left).toBe(0); expect(q.air.busy).toBe(false); }
  expect(r.shots).toBeGreaterThanOrEqual(6); expect(r.fell).toBeGreaterThan(5); expect(errors).toEqual([]);
});
test('the airburst cannon tears craters that stay for the round, widen under steady fire and leave the firing line whole', async ({ page }) => {
  test.setTimeout(200_000); const errors = await open(page); const r = await page.evaluate(() => {
    const C = () => g.craters, out: any = { places: [] }; for (const p of ['mountain', 'desert', 'dhofar', 'akhdar', 'indoor', 'arena', 'peaks']) { g.setPlace(p); g.play('free'); step(30); hold('barad'); fire(0, p === 'peaks' ? -6 : 0.3, p === 'peaks' ? 470 : 70); step(300); out.places.push({ p, n: C().count, big: Math.max(...C().list.map((q: any) => q.r)), near: Math.min(...C().list.map((q: any) => Math.hypot(q.x - g.pos.x, q.z - g.pos.z) - q.r)) }); }
    g.setPlace('mountain'); g.play('free'); step(30); out.start = C().count; hold('barad'); settings.set({ endless: true }); for (let i = 0; i < 1500; i++) { g.input.touchFire(true); g.yaw = Math.sin(i * 0.02) * 0.4; g.pitch = 0.01; step(1); } g.input.touchFire(false); step(300); out.many = C().count; out.shown = C().mesh.isEnabled(); step(1200); out.kept = C().count; g.yaw = 0; g.frame(1 / 60); out.fires = g.pyres.drawn; out.burning = g.pyres.flames.every((m: any) => m.isEnabled()); g.freshRound(); step(20); out.cold = g.pyres.drawn; out.fresh = C().count; out.hidden = !C().mesh.isEnabled(); settings.set({ endless: false }); return out;
  });
  for (const q of r.places) { expect(q.n, q.p).toBeGreaterThanOrEqual(4); expect(q.big, q.p).toBeGreaterThan(6); expect(q.near, q.p).toBeGreaterThan(5); } expect(r.start).toBe(0); expect(r.many).toBeGreaterThan(25); expect(r.many).toBeLessThanOrEqual(160); expect(r.shown).toBe(true); expect(r.kept).toBe(r.many); expect(r.fires).toBeGreaterThan(30); expect(r.burning).toBe(true); expect(r.cold).toBe(0); expect(r.fresh).toBe(0); expect(r.hidden).toBe(true); expect(errors).toEqual([]);
});
test('the fort breaks, drops who stood on it, stays broken for the round and stands again in the next', async ({ page }) => {
  test.setTimeout(120_000); const errors = await open(page); const r = await page.evaluate(() => {
    g.play('free'); step(60); const B = g.castle.breach, gone = () => B.cells.filter((c: any) => !c.live).length, foot = (id: string) => g.crew.boards.find((b: any) => b.post.id === id), whole = g.castle.whole.isEnabled(false); hold('haddad');
    // The left tower takes its watchman down with it.
    const t = foot('th8'), high = t.pos.y; fire(t.pos.x, high - 5, t.pos.z); step(400); const tower = { down: t.down, fell: high - t.pos.y }; const up = g.crew.standing(); const a = foot('th5').home ?? foot('th5').pos, w = foot('th6').pos; const top = w.y; /* The guard bobs, so the height is corrected like a player would. */ for (let n = 0; n < 4 && gone() < 30; n++) { fire(a.x + (w.x - a.x) * 0.8, top - 2.2 - n * 0.9, a.z + (w.z - a.z) * 0.8); step(500); } const wall = gone(), left = g.crew.standing(), parts = g.castle.parts.size, busy = B.busy; step(600); const later = gone(); g.freshRound(); step(30); return { whole, tower, wall, later, up, left, parts, busy, again: gone(), stands: g.castle.whole.isEnabled(false), crew: g.crew.standing(), after: g.castle.parts.size };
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
test('the flame stream reaches a drum past half a kilometre, burns what it touches and stops with the trigger', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    g.play('free'); hold('tinnin'); step(40); const p = g.props.props.find((q: any) => q.id === 'far3'), e = g.camera.position, lay = () => { const x = p.home.x - e.x, y = p.home.y + 2 - e.y, z = p.home.z - e.z; g.yaw = Math.atan2(x, z); g.pitch = -Math.atan2(y, Math.hypot(x, z)); }; let longest = 0; g.input.touchFire(true); for (let i = 0; i < 240; i++) { lay(); g.frame(1 / 60); longest = Math.max(longest, g.jet.length); } g.input.touchFire(false); const shots = g.modeRun.shots, burning = g.wild.patches.length; for (let i = 0; i < 400; i++) g.frame(1 / 60); return { far: Math.hypot(p.home.x, p.home.z), alive: p.alive, longest, shots, after: g.modeRun.shots, burning, left: g.jet.length, drawn: g.jet.meshes.some((m: any) => m.isEnabled()) };
  });
  expect(r.far).toBeGreaterThan(500); expect(r.alive).toBe(false); expect(r.longest).toBeGreaterThan(15); expect(r.shots).toBeGreaterThan(40); expect(r.after).toBe(r.shots); expect(r.burning).toBeGreaterThan(0); expect(r.left).toBe(0); expect(r.drawn).toBe(false); expect(errors).toEqual([]);
});
test('sound keeps up with explosion after explosion', async ({ page }) => {
  const errors = await open(page); await page.mouse.click(5, 5); const r = await page.evaluate(async () => {
    g.play('free'); const A = g.audio, at = g.camera.position; await new Promise((ok) => setTimeout(ok, 1500)); let top = 0, places = 0; for (let i = 0; i < 160; i++) { for (let k = 0; k < 3; k++) A.boom({ x: k * 9, y: 1, z: 60 + (i % 20) }, at, 7); A.impact('rock', { x: 2, y: 1, z: 20 }, at); A.update(0.016, g.weather.state, 0, 0, 'rock', 0, true); top = Math.max(top, A.live); places = Math.max(places, A.places.size); await new Promise((ok) => setTimeout(ok, 12)); } const mixed = A.blasts.length; await new Promise((ok) => setTimeout(ok, 6500)); for (let i = 0; i < 3; i++) A.update(0.5, g.weather.state, 0, 0, 'rock', 0, false); return { top, most: A.most, mixed, state: A.ctx.state, left: A.live, places: A.places.size };
  });
  expect(r.state).toBe('running'); expect(r.mixed).toBe(3); expect(r.top).toBeLessThanOrEqual(r.most); expect(r.left).toBeLessThan(12); expect(r.places).toBeLessThan(6); expect(errors).toEqual([]);
});

test('the hurricane launcher flies fast, throws down what stands near its path, covers three times the area of the rocket launcher and scars the ground', async ({ page }) => {
  test.setTimeout(200_000); const errors = await open(page); const r = await page.evaluate(() => {
    const spec = (id: string) => { hold(id); return g.gear.spec; }, sahm = spec('sahm'), isar = spec('isar'), out: any = { area: (isar.launcher.radius / sahm.launcher.radius) ** 2, fast: isar.shot.speed / sahm.shot.speed, reload: isar.reload / sahm.reload, places: [] };
    for (const p of ['mountain', 'desert', 'dhofar', 'akhdar', 'indoor', 'arena', 'peaks']) { g.setPlace(p); g.play('free'); step(30); hold('isar'); const left = g.targetsLeft(), far = p === 'peaks'; let brushed = 0; const b = g.brush.bind(g); g.brush = (at: any, q: number) => { brushed++; b(at, q); }; const shot = fire(0, far ? -6 : 0.3, far ? 470 : 70); const wind = g.cyclone.blowing; step(far ? 75 : 25); const spun = g.cyclone.turning; g.frame(1 / 60); const drawn = g.cyclone.drawn; step(400); delete g.brush; out.places.push({ p, shot, wind, spun, drawn, brushed, pits: g.craters.count, fell: left - g.targetsLeft(), calm: g.cyclone.drawn === 0 && !g.cyclone.busy && !g.pending }); }
    g.setPlace('mountain'); g.play('free'); step(30); hold('isar'); fire(0, 0.3, 70); step(20); g.freshRound(); step(3); out.fresh = g.cyclone.turning + g.cyclone.blowing + g.craters.count; return out;
  });
  expect(r.area).toBeGreaterThan(3); expect(r.fast).toBeGreaterThan(2.5); expect(r.reload).toBeLessThan(0.6);
  for (const q of r.places) { expect(q.shot, q.p).toBe(1); expect(q.wind, q.p).toBe(1); expect(q.spun, q.p).toBe(1); expect(q.drawn, q.p).toBeGreaterThan(60); expect(q.brushed, q.p).toBeGreaterThan(5); expect(q.pits, q.p).toBeGreaterThan(0); expect(q.calm, q.p).toBe(true); } expect(r.places.reduce((n: number, q: any) => n + q.fell, 0)).toBeGreaterThan(20); expect(r.fresh).toBe(0); expect(errors).toEqual([]);
});
