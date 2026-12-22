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
test('a precise hit sends the target flying and it returns', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => { const out: any = {}; for (const id of ['p25a', 's100a']) { const p = g.targets.position(id).clone(), l = g.targets.live.find((x: any) => x.spec.id === id); straight(p); step(20); out[id] = { fly: !!l.fly, moved: g.targets.position(id).subtract(p).length() }; step(900); out[id].back = !l.fly && g.targets.position(id).subtract(p).length() < 0.05; } return out; });
  for (const id of ['p25a', 's100a']) { expect(r[id].fly, id).toBe(true); expect(r[id].moved, id).toBeGreaterThan(0.3); expect(r[id].back, id).toBe(true); }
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
  await open(page); await page.keyboard.press('KeyG'); await expect(page.locator('.sheet')).toContainText('Change equipment'); await expect(page.locator('.gear li')).toHaveCount(11); await page.locator('.gear button').nth(7).click(); await expect(page.locator('.rack')).toContainText('Nathr');
  const r = await page.evaluate(() => { step(60); g.act('fire'); step(200); return { shots: store.get().shots, id: g.gear.spec.id }; }); expect(r).toEqual({ shots: 1, id: 'nathr' });
});
test('the new challenges start with their own equipment and finish', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => { const out: any = {}; for (const id of ['storm', 'gallery', 'siege']) { g.play(id); step(60); const gear = g.gear.spec.id; for (let i = 0; i < 4500 && store.get().screen === 'play'; i++) { if ((id === 'siege' && g.gear.ready) || i === 5) g.act('fire'); step(1); } out[id] = [gear, store.get().screen]; } return out; });
  expect(r).toEqual({ storm: ['barq', 'results'], gallery: ['khanjar', 'results'], siege: ['burkan', 'results'] });
});
