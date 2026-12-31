import { expect, test } from '@playwright/test';

/* The place across the gorge: nothing near, every far target in sight and within reach. `?test` stops the automatic loop. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any;
test('across the gorge only far targets stand, each can be hit, and a new round brings them back', async ({ page }) => {
  test.setTimeout(240_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Select environment' }).click(); await page.getByRole('button', { name: /Far peaks/ }).click(); await expect(page.locator('.sheet')).toHaveCount(0);
  const r = await page.evaluate(() => {
    const step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); }, V = g.camera.position.constructor; settings.set({ sway: 0, bulletCam: false, aimHelp: true }); g.play('free'); step(60); g.rng.gauss = () => 0; g.weather.setTargets({ wind: 5, gust: 0, windDir: 1.2 }, true);
    const marks = () => [...g.marksInView()], d = (m: any) => Math.hypot(m.at.x, m.at.z), all = marks(), out: any = { place: settings.get().place, gear: g.gear.spec.id, left: g.targetsLeft(), near: Math.min(...all.map(d)), far: Math.max(...all.map(d)), missed: [] };
    g.input.touchAim = true; step(80); const ids = all.map((m: any) => m.id); let shots = 0;
    for (const id of ids) for (let go = 0; go < 14 && marks().some((m: any) => m.id === id); go++) {
      while (!g.gear.ready) { if (g.gear.ammo <= 0) g.act('reload'); step(5); } const live = () => marks().find((m: any) => m.id === id);
      for (let k = 0; k < 80; k++) { const m = live(); if (!m) break; const q = g.guide?.id === id ? g.guide : { dx: 0, dy: 0 }, c = g.camera.position; g.yaw = Math.atan2(m.at.x - c.x, m.at.z - c.z) + q.dx; g.pitch = -(Math.atan2(m.at.y - c.y, Math.hypot(m.at.x - c.x, m.at.z - c.z)) + q.dy); step(1); }
      if (!live()) break; shots++; g.act('fire'); for (let i = 0; i < 500 && (g.flying.length || g.fuses.length || i < 5); i++) step(1); if (go === 13 && live()) out.missed.push([id, Math.round(d(live()))]);
    }
    out.shots = shots; out.after = g.targetsLeft(); g.freshRound(); step(30); out.again = g.targetsLeft(); void V;
    // The large rocket and the beam reach the farthest drum too.
    const far = g.props.props.filter((p: any) => p.kind === 'far').sort((a: any, b: any) => b.home.z - a.home.z)[0]; out.others = ['sahm', 'shuaa', 'haddad'].map((id) => { g.freshRound(); step(30); for (let i = 0; i < 20; i++) { g.equip(i, 0); if (g.gear.spec.id === id) break; } step(70); g.weather.setTargets({ wind: 0, gust: 0 }, true); for (let i = 0; i < 90; i++) { const c = g.camera.position; g.yaw = Math.atan2(far.home.x - c.x, far.home.z - c.z); g.pitch = -Math.atan2(far.home.y + far.h / 2 - c.y, Math.hypot(far.home.x - c.x, far.home.z - c.z)); step(1); if (i === 60) g.act('fire'); } step(700); return far.alive; });
    // Challenges of the lane go back to the lane; those for far targets stay.
    g.play('hunt'); step(5); const hunt = settings.get().place; g.play('siege'); step(5); const siege = settings.get().place, drums = g.targetsLeft(); g.play('precision'); step(5); return { ...out, hunt, siege, drums, lane: settings.get().place, paper: g.targetsLeft(), dr0: g.props.props.find((p: any) => p.id === 'dr0').home.z };
  });
  console.log(JSON.stringify(r)); expect(r).toMatchObject({ place: 'peaks', gear: 'jabal', left: 43, after: 0, again: 43, missed: [], others: [false, false, false], hunt: 'peaks', siege: 'peaks', drums: 18, lane: 'mountain', dr0: 44 }); expect(r.near).toBeGreaterThan(400); expect(r.far).toBeGreaterThan(1000); expect(r.paper).toBeGreaterThan(3); expect(errors).toEqual([]);
});
test('the game can start at the far peaks and move back to the lane', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('prx.settings.v1', JSON.stringify({ place: 'peaks' }))); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 }); await page.waitForFunction(() => g.blocks.ready, null, { timeout: 30_000 });
  const r = await page.evaluate(() => { const at = settings.get().place; g.play('free'); for (let i = 0; i < 30; i++) g.update(1 / 60); const left = g.targetsLeft(); g.setPlace('mountain'); g.play('free'); for (let i = 0; i < 30; i++) g.update(1 / 60); return { at, left, lane: g.targetsLeft(), paper: g.targets.position('p25a').y }; });
  expect(r.at).toBe('peaks'); expect(r.left).toBe(43); expect(r.lane).toBeGreaterThan(80); expect(r.paper).toBeGreaterThan(1); expect(r.paper).toBeLessThan(2.5);
});
test('gangs steal across the slopes, scatter from a shot, and stay down once hit', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.addInitScript(() => localStorage.setItem('prx.settings.v1', JSON.stringify({ place: 'peaks' }))); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 }); await page.waitForFunction(() => g.raiders.men[0].body, null, { timeout: 30_000 });
  const r = await page.evaluate(() => {
    /* One fixed draw: in about one round in eight the gangs happen to wander away. */ const R = g.raiders, seed = R.seed.bind(R); R.seed = () => seed(1); const d = (m: any) => Math.hypot(m.x, m.z), step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); }, spread = () => Math.max(...[0, 1, 2, 3].map((k) => { const l = R.men.filter((m: any) => m.gang === k); return Math.max(...l.map((m: any) => Math.hypot(m.x - l[0].x, m.z - l[0].z))); })); g.play('free'); step(1);
    const from = R.men.map(d), at = R.men.map((m: any) => [m.x, m.z]), moods = new Set<string>(); let top = 0, wide = 0; for (let i = 0; i < 90; i++) { step(60); R.gangs.forEach((q: any) => moods.add(q.mood)); for (const m of R.men) top = Math.max(top, m.move.speed); wide = Math.max(wide, spread()); }
    const moved = R.men.filter((m: any, i: number) => Math.hypot(m.x - at[i][0], m.z - at[i][1]) > 10).length, nearer = R.men.reduce((a: number, m: any, i: number) => a + from[i] - d(m), 0) / 16, seen = R.men.filter((m: any) => m.clear).length, gap = Math.min(...R.men.map(d)); let ran = false; for (let i = 0; i < 8 && !ran; i++) { const m = R.men[0]; g.alarm({ x: m.x + 4, y: m.y, z: m.z }, 22); step(90); ran = m.move.speed > 3; }
    const m = R.men[6], left = R.standing(), hit = R.near(R.centre(m), 0.3)[0].hit; g.breakBoard(hit, { x: 0, y: 0, z: 1 }, g.gear.spec, 1); step(240); const lies = Math.abs(m.tip) > 0.7, down = left - R.standing(); step(600); const still = m.down, score = g.run.score; g.play('siege'); step(5); const siege = R.standing(); g.setPlace('mountain'); g.play('free'); step(5); return { moved, nearer, moods: [...moods].sort(), top, wide, seen, gap, ran, lies, down, still, score, siege, lane: R.standing(), kind: hit.kind };
  });
  console.log(JSON.stringify(r)); expect(r).toMatchObject({ moods: ['creep', 'hide'], ran: true, lies: true, down: 1, still: true, siege: 0, lane: 0, kind: 'thief' }); expect(r.moved).toBeGreaterThan(8); expect(r.nearer).toBeGreaterThan(5); expect(r.top).toBeLessThan(2.4); expect(r.wide).toBeLessThan(20); expect(r.seen).toBeGreaterThan(11); expect(r.gap).toBeGreaterThan(380); expect(r.score).toBeGreaterThan(30); expect(errors).toEqual([]);
});
