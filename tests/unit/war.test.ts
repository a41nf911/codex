import { describe, expect, it } from 'vitest';
import { EXITS, Town, Ways } from '../../src/front/plan';
import { ROUTES, War } from '../../src/front/War';

const town = new Town(), ways = new Ways(town);
const fresh = (seed = 3) => { const w = new War(town, ways, seed); return w; };
const run = (w: War, sec: number, each?: () => void) => { for (let t = 0; t < sec; t += 1 / 30) { w.update(1 / 30); each?.(); } };
const stand = (w: War, x: number, z: number) => { const y = town.floor(x, z, 0.3); w.player = { p: { x, y, z }, eye: { x, y: y + 1.6, z }, chest: { x, y: y + 1.2, z }, speed: 0, crouch: 0, hp: 100, under: false, dead: false }; };

describe('soldiers', () => {
  it('walk their rounds without meeting a wall for good', () => { const w = fresh(); for (const r of ROUTES) w.add('army', 'patrol', r[0]!.x, r[0]!.z, { route: r }); const far = w.men.map(() => 0), last = w.men.map((s) => ({ ...s.p })); run(w, 90, () => w.men.forEach((s, i) => { far[i]! += Math.hypot(s.p.x - last[i]!.x, s.p.z - last[i]!.z); last[i] = { ...s.p }; })); for (const f of far) expect(f).toBeGreaterThan(25); });
  it('do not know where an unseen player is', () => { const w = fresh(); w.player.under = true; for (const r of ROUTES) w.add('army', 'patrol', r[0]!.x, r[0]!.z, { route: r }); let shots = 0; w.on = { ...w.on, shot: () => { shots++; } }; run(w, 60); expect(shots).toBe(0); expect(w.men.every((s) => s.mood === 'calm')).toBe(true); });
  it('notice, fight and miss sometimes', () => { const w = fresh(); stand(w, 0, 0); w.add('army', 'patrol', 24, 0, { yaw: -Math.PI / 2 }); let shots = 0, hurt = 0; w.on = { ...w.on, shot: () => { shots++; }, hurt: () => { hurt++; } }; run(w, 14); expect(shots).toBeGreaterThan(5); expect(hurt).toBeGreaterThan(0); expect(hurt).toBeLessThan(shots); });
  it('go to a sound, then search and give up', () => { const w = fresh(); w.player.under = true; const s = w.add('army', 'guard', 20, 2); w.hear({ x: 0, y: 1, z: 0 }, 60, 'ours'); expect(s.mood).toBe('alert'); let close = 99; run(w, 100, () => { close = Math.min(close, Math.hypot(s.p.x, s.p.z)); }); expect(close).toBeLessThan(9); expect(s.mood).toBe('calm'); });
  it('watch and finally close an exit the player was seen to use, but never all', () => { const w = fresh(5); const e = EXITS.find((q) => q.id === 'tailor')!; stand(w, e.x + 1, e.z - 1); w.player.p.y = -2; const s = w.add('army', 'patrol', -19, 6); run(w, 0.1); w.player.under = true; run(w, 0.1); w.notice(s, w.player.p, 1); w.player.p = { x: 30, y: -5, z: -14 }; const seen = new Set<string>(); w.on = { ...w.on, exit: (id, st) => { seen.add(`${id}:${st}`); } }; run(w, 110); expect([...seen]).toContain('tailor:watched'); expect(w.exits.get('tailor')).toBe('blocked'); });
  it('stay down once hit', () => { const w = fresh(); const s = w.add('army', 'patrol', 3, 0); expect(w.hit(s, 160, 'body', { x: 1, y: 0, z: 0 }, 1, s.p, 'me')).toBe(true); run(w, 30); expect(s.down).toBe(true); expect(w.alive('army')).toBe(0); });
  it('teammates climb out of another exit and help', () => { const w = fresh(9); stand(w, -10, 6); const m = w.add('ours', 'assault', -24, 13, { away: true }); w.emerge(m); expect(m.away).toBe(false); run(w, 5); expect(m.climbing).toBe(null); expect(m.p.y).toBeGreaterThan(-0.3); w.add('army', 'guard', -8, 0); run(w, 40); expect(w.alive('army')).toBe(0); });
  it('leaves the scene when told to withdraw', () => { const w = fresh(2); stand(w, -10, 6); const m = w.add('ours', 'assault', -14, 8); w.order = 'withdraw'; run(w, 40); expect(m.away).toBe(true); });
});
