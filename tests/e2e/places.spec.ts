import { expect, test } from '@playwright/test';
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const g: any, store: any, settings: any;
test('each place can be chosen, played and is remembered', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const ready = async () => { await page.waitForFunction(() => (window as any).ok || (window as any).fail, null, { timeout: 60_000 }); };
  await page.goto('/?test&gl'); await ready(); const seen: Record<string, any> = {};
  for (const [name, id] of [['Desert range', 'desert'], ['Dhofar in Khareef', 'dhofar'], ['Jabal Akhdar', 'akhdar'], ['Indoor range', 'indoor'], ['Competition arena', 'arena'], ['Night range', 'night']] as const) {
    await page.getByRole('button', { name: 'Select environment' }).click(); await page.getByRole('button', { name }).click(); await expect(page.locator('.sheet')).toHaveCount(0);
    seen[id] = await page.evaluate(() => {
      const step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); }, V = g.camera.position.constructor; settings.set({ sway: 0 }); g.play('free'); g.targets.moverOn = false; step(60); g.frame(1 / 60); let hits = 0; const list = g.targets.live.filter((l: any) => l.spec.kind !== 'mover');
      for (const l of list) { const p = g.targets.position(l.spec.id), c = g.camera.position, h = store.get().hits, d = p.subtract(c).normalize(); const ray = g.targets.rayDistance(c, d, 400); if (ray && Math.abs(ray.dist - p.subtract(c).length()) < 1.5) hits++; void h; void V; }
      const far = g.props.props.filter((x: any) => x.kind === 'far').map((x: any) => { const c = g.camera.position, e = new V(x.home.x, x.home.y + x.h * 0.7, x.home.z), d = e.subtract(c), r = g.targets.rayDistance(c, d.normalizeToNew(), 1700); return !r || r.dist > d.length() - 8; });
      const r = { place: settings.get().place, open: hits / list.length, far: far.filter(Boolean).length / far.length, night: g.lighting.night, time: g.weather.state.time, wind: g.weather.state.windNow }; g.act('pause'); g.setScreen('menu'); return r;
    });
  }
  console.log(JSON.stringify(seen)); for (const id of ['desert', 'dhofar', 'akhdar', 'indoor', 'arena', 'night']) { expect(seen[id].place).toBe(id); expect(seen[id].open, id).toBeGreaterThan(0.9); expect(seen[id].far, id).toBeGreaterThan(0.7); }
  expect(seen.night.night).toBeGreaterThan(0.8); expect(seen.indoor.wind).toBeLessThan(0.1); expect(seen.arena.wind).toBeGreaterThan(0.3); expect(seen.night.wind).toBeGreaterThan(0.3); expect(seen.desert.night).toBeLessThan(0.3); await page.reload(); await ready(); expect(await page.evaluate(() => settings.get().place)).toBe('night'); expect(errors).toEqual([]);
});
