import { expect, test, type Page } from '@playwright/test';

/* Equipment, breakable things and reactions. `?test` stops the automatic loop, so each check advances time itself. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any, step: any, heard: any, face: any, straight: any;
async function open(page: Page) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/?test&gl'); await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const w = window as any, V = g.camera.position.constructor; settings.set({ sway: 0 }); g.play('free'); w.heard = []; for (const k of ['ricochet', 'boom', 'smash', 'fling']) { const f = g.audio[k].bind(g.audio); g.audio[k] = (...a: any[]) => { w.heard.push(k); return f(...a); }; }
    w.step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
    w.face = (p: any) => { for (let i = 0; i < 3; i++) { const c = g.camera.position; g.yaw = Math.atan2(p.x - c.x, p.z - c.z); g.pitch = -Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z)); step(1); } };
    /** One flat shot from a few metres in front of a point, to test what happens on contact. */
    w.straight = (p: any) => { const d = new V(0, 0, 1); g.flying.push(g.launch(new V(p.x, p.y, p.z - 4), d, 300, g.camera.position.clone(), d, g.gear.spec)); step(4); };
  }); return errors;
}
test('holding fire empties an automatic, heats it and reloads', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => { g.equip(5, 0); step(30); g.input.touchFire(true); step(60); const mid = { ammo: g.gear.ammo, heat: g.gear.heat, shots: store.get().shots }; step(200); g.input.touchFire(false); step(200); const shots = store.get().shots; step(60); return { mid, shots, after: store.get().shots, ammo: g.gear.ammo }; });
  expect(r.mid.shots).toBeGreaterThan(6); expect(r.mid.heat).toBeGreaterThan(0.05); expect(r.shots).toBeGreaterThanOrEqual(30); expect(r.after).toBe(r.shots); expect(r.ammo).toBeGreaterThan(0); expect(errors).toEqual([]);
});
test('a target that was hit stays down until the next round', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => {
    const T = g.targets, down = (id: string) => { const l = T.live.find((x: any) => x.spec.id === id); return l.down || !!l.fly; }, all = g.targetsLeft(), ids = ['p25a', 's100a', 'g75a', 'e100', 'm122', 'r0', 'r1', 'r2', 'r3', 'r4']; T.moverOn = false; step(1);
    for (const id of ids) { const p = T.position(id).clone(); straight({ x: p.x + 0.06, y: p.y, z: p.z }); } const pot = g.props.props.find((p: any) => p.kind === 'pot'); straight({ x: pot.home.x, y: pot.home.y + pot.h / 2, z: pot.home.z });
    const hit = ids.filter(down); step(60 * 40); const later = ids.filter(down), left = g.targetsLeft(), score = store.get().score; g.freshRound(); step(60); return { all, hit, later, pot: pot.alive, left, back: ids.filter(down), again: g.targetsLeft(), kept: store.get().score === score };
  });
  expect(r.hit).toHaveLength(10); expect(r.later).toEqual(r.hit); expect(r.left).toBe(r.all - 11); expect(r.back).toEqual([]); expect(r.again).toBe(r.all); expect(r.pot).toBe(true); expect(r.kept).toBe(true);
});
test('clearing everything ends a challenge early, and practice waits for the player', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => {
    const fell = () => { for (const l of g.targets.live) g.targets.fling(l, new g.camera.position.constructor(0, 0, 1), 1, { x: 0, y: 1 }); for (const p of g.props.props) p.alive = false; for (const b of g.blocks.blocks) b.hit = true; for (const b of [...g.crew.boards, ...g.beasts.beasts]) b.down = true; }, out: any = {};
    for (const id of ['precision', 'environment', 'timed', 'gallery', 'siege']) { g.play(id); step(70); g.act('fire'); step(30); const t = store.get().timeLeft; fell(); step(300); out[id] = [store.get().screen, store.get().result?.cleared, store.get().score > 0, t]; }
    g.play('free'); step(60); const all = g.targetsLeft(); fell(); step(30); store.set({ hits: 1 }); step(60 * 60 * 15); return { out, all, empty: g.targetsLeft(), screen: store.get().screen };
  });
  for (const [id, v] of Object.entries(r.out) as [string, any[]][]) expect(v.slice(0, 3), id).toEqual(['results', true, true]); expect(r.empty).toBe(0); expect(r.screen).toBe('play'); await expect(page.locator('.timer')).toHaveCount(0);
  await page.locator('.notice.again button').click(); const next = await page.evaluate(() => { step(20); return { left: g.targetsLeft(), screen: store.get().screen }; }); expect(next.left).toBeGreaterThanOrEqual(r.all); expect(next.screen).toBe('play'); await expect(page.locator('.notice.again')).toHaveCount(0);
});
test('the controls survive a burst that knocks over every kind of target', async ({ page }) => {
  const errors = await open(page); for (const id of ['p25a', 'e100', 's100a', 'g75a', 'r0', 'm122']) { await page.evaluate((k) => { const p = g.targets.position(k).clone(); for (const h of g.targets.blast(p, 0.3, 1)) g.award(h); }, id); await expect(page.locator('.last')).toBeVisible(); await page.waitForTimeout(60); }
  await expect(page.locator('.rack')).toBeVisible(); expect(errors).toEqual([]);
});
test('the scope shows the distance to whatever is under the reticle', async ({ page }) => {
  const errors = await open(page); for (const id of ['s100a', 's300b', 'far', 'ground', 'sky']) {
    const r = await page.evaluate((k) => {
      g.input.touchAim = true; g.targets.moverOn = false; const f = g.props.props.filter((x: any) => x.kind === 'far').sort((a: any, b: any) => b.home.z - a.home.z)[0], p = k === 'far' ? { x: f.home.x, y: f.home.y + f.h / 2, z: f.home.z } : k === 'ground' ? { x: 0, y: 0, z: 14 } : k === 'sky' ? { x: 0, y: 900, z: 300 } : g.targets.position(k); step(60); face(p); step(12); const c = g.camera.position; return { want: Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), sight: store.get().sight, on: store.get().sightOn, score: store.get().score };
    }, id);
    if (id === 'sky') { expect(r.sight).toBe(0); await expect(page.locator('.sight')).toContainText('---'); } else { expect(Math.abs(r.sight - r.want), id).toBeLessThan(id === 'ground' ? 3 : 4); expect(r.on, id).toBe(id !== 'ground'); await expect(page.locator('.sight')).toContainText(r.sight.toLocaleString('en-US')); } expect(r.score).toBe(0);
  } expect(errors).toEqual([]);
});
test('energy beams reach the farthest drum at once and burst', async ({ page }) => {
  const errors = await open(page); const r = await page.evaluate(() => {
    const out: any = {}; settings.set({ bulletCam: false }); for (const [i, id] of [[13, 'shuaa'], [14, 'wamid'], [15, 'saiqa'], [16, 'tayf']] as const) {
      g.play('free'); g.equip(i, 0); g.input.touchAim = true; step(90); const p = g.props.props.filter((x: any) => x.kind === 'far').sort((a: any, b: any) => b.home.z - a.home.z)[0], booms = heard.length; face({ x: p.home.x, y: p.home.y + p.h / 2, z: p.home.z }); g.act('fire'); step(1); const early = p.alive; step(90); out[id] = { id: g.gear.spec.id, early, alive: p.alive, dist: Math.hypot(p.home.x, p.home.z), booms: heard.slice(booms).filter((h: string) => h === 'boom').length, shots: store.get().shots, score: store.get().score };
    } g.equip(15, 0); return out;
  });
  for (const id of ['shuaa', 'wamid', 'saiqa', 'tayf']) { expect(r[id]).toMatchObject({ id, alive: false, shots: 1 }); expect(r[id].dist).toBeGreaterThan(900); expect(r[id].booms).toBeGreaterThan(0); expect(r[id].score).toBeGreaterThan(60); } expect(r.shuaa.early).toBe(false); expect(r.saiqa.early).toBe(true); expect(r.tayf.booms).toBeGreaterThanOrEqual(5); expect(errors).toEqual([]);
});
test('rocks ricochet, jars and drums break', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => {
    const rocks: any[] = [...new Set([...g.plants.rocks.cells.values()].flat())]; let glanced = 0; for (const k of rocks.filter((x) => x.z > 20 && x.z < 200).slice(0, 12)) { straight({ x: k.x, y: k.y, z: k.z }); step(10); }
    glanced = heard.filter((h: string) => h === 'ricochet').length; const pot = g.props.props.find((p: any) => p.kind === 'pot'), drum = g.props.props.find((p: any) => p.kind === 'barrel'), before = store.get().score; for (const p of [pot, drum]) straight({ x: p.home.x, y: p.home.y + p.h / 2, z: p.home.z }); return { rocks: rocks.length, glanced, pot: pot.alive, drum: drum.alive, gained: store.get().score - before, heard };
  });
  expect(r.rocks).toBeGreaterThan(10); expect(r.glanced).toBeGreaterThan(5); expect(r.pot).toBe(false); expect(r.drum).toBe(false); expect(r.gained).toBeGreaterThan(5); expect(r.heard).toContain('smash'); expect(r.heard).toContain('boom');
});
test('a launcher reaches a far drum and the camera follows', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => {
    g.equip(9, 0); let cine = false, tries = 0; const p = g.props.props.find((x: any) => x.id === 'far0'); while (p.alive && tries++ < 6) { step(200); g.input.touchAim = true; step(60); face({ x: p.home.x, y: p.home.y + p.h / 2, z: p.home.z }); g.act('fire'); step(1); cine ||= !!g.cine; for (let i = 0; i < 1500 && (g.flying.length || g.fuses.length || g.cine); i++) step(1); }
    return { alive: p.alive, cine, still: !!g.cine, dist: Math.hypot(p.home.x, p.home.z), score: store.get().score, hud: store.get().cine };
  });
  expect(r.dist).toBeGreaterThan(400); expect(r.alive).toBe(false); expect(r.cine).toBe(true); expect(r.still).toBe(false); expect(r.hud).toBe(false); expect(r.score).toBeGreaterThan(20);
});
test('equipment can be changed on the range', async ({ page }) => {
  await open(page); await page.keyboard.press('KeyG'); await expect(page.locator('.sheet')).toContainText('Change equipment'); await expect(page.locator('.gear li')).toHaveCount(17); await expect(page.locator('.gear li').first()).toContainText('Laser'); await page.locator('.gear button').nth(15).click(); await expect(page.locator('.rack')).toContainText('Nathr');
  const r = await page.evaluate(() => { step(60); g.act('fire'); step(200); return { shots: store.get().shots, id: g.gear.spec.id }; }); expect(r).toEqual({ shots: 1, id: 'nathr' });
});
test('the new challenges start with their own equipment and finish', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => { const out: any = {}; for (const id of ['storm', 'gallery', 'siege']) { g.play(id); step(60); const gear = g.gear.spec.id; for (let i = 0; i < 4500 && store.get().screen === 'play'; i++) { if ((id === 'siege' && g.gear.ready) || i === 5) g.act('fire'); step(1); } out[id] = [gear, store.get().screen]; } return out; });
  expect(r).toEqual({ storm: ['barq', 'results'], gallery: ['khanjar', 'results'], siege: ['burkan', 'results'] });
});
