import { describe, expect, it } from 'vitest';
import { Campaign } from '../../src/front/Campaign';
import { Machines } from '../../src/front/Machines';
import { land, Town, Ways } from '../../src/front/plan';
import { War } from '../../src/front/War';
import { word } from '../../src/front/words';

const town = new Town(), ways = new Ways(town), dt = 1 / 20;
function scene(seed: number) { town.reset(); const war = new War(town, ways, seed), cars = new Machines(war); cars.clear(); war.player = { p: { x: 0, y: 0.1, z: 0 }, eye: { x: 0, y: 1.7, z: 0 }, chest: { x: 0, y: 1.3, z: 0 }, speed: 0, crouch: 0, hp: 100, under: false, dead: false }; return { war, cars }; }
describe('helicopters', () => {
  it('come in over the roofs, lower every soldier to the street and leave', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { war, cars } = scene(seed), m = cars.lift(6)!; expect(m).not.toBeNull(); let low = 99, hung = 0; const seen = new Set<number>();
      for (let t = 0; t < 60 && cars.list.includes(m); t += dt) { war.update(dt); cars.update(dt); low = Math.min(low, m.p.y); if (m.phase === 1) hung += dt; for (const s of war.men) if (s.rope) { seen.add(s.id); expect(s.p.y).toBeLessThan(m.p.y + 1); } if (m.phase < 2 || cars.list.includes(m)) expect(m.p.y, `${m.p.x} ${m.p.z}`).toBeGreaterThan(town.floor(m.p.x, m.p.z, 40)); }
      expect(cars.list).toEqual([]); expect(seen.size).toBe(6); expect(war.alive('army')).toBe(6); expect(low).toBeGreaterThan(6); expect(hung).toBeLessThan(9); for (const s of war.men) { expect(s.rope).toBe(false); expect(s.p.y - land(s.p.x, s.p.z)).toBeLessThan(1.5); }
    }
  });
  it('go down with whoever is still inside, and burst where they fall', () => {
    const { war, cars } = scene(4), m = cars.lift(6)!, bursts: number[] = []; let stage = ''; cars.on = { stage: (_m, s) => { stage = s; }, shell() {}, shot() {}, burst: (p) => bursts.push(p.y), unload() {}, spotted() {} };
    for (let t = 0; t < 30 && war.men.length < 2; t += dt) { war.update(dt); cars.update(dt); } expect(m.phase).toBe(1); const p = m.p, hit = cars.test({ x: p.x - 20, y: p.y + 1.2, z: p.z }, { x: p.x + 20, y: p.y + 1.2, z: p.z })!; expect(hit).not.toBeNull(); hit.hurt(0, 'rocket'); expect(m.dead).toBe(true); expect(stage).toBe('wreck'); expect(cars.lost).toBe(4); expect(cars.working()).toBe(0);
    for (let t = 0; t < 8; t += dt) { war.update(dt); cars.update(dt); } expect(war.men.length).toBe(2); expect(bursts.length).toBe(2); expect(bursts[1]!).toBeLessThan(bursts[0]!); expect(m.p.y).toBeCloseTo(town.floor(m.p.x, m.p.z, m.p.y + 0.5), 1);
  });
  it('can be worn down by rifle fire, and by a burst close by', () => { const { cars } = scene(2), m = cars.lift(5)!; for (let i = 0; i < 20; i++) cars.hurt(m, 'hull', 'round'); expect(m.smoking).toBe(true); expect(m.dead).toBe(false); for (let i = 0; i < 20; i++) cars.hurt(m, 'hull', 'round'); expect(m.dead).toBe(true); const b = cars.lift(5)!; cars.blast({ x: b.p.x, y: b.p.y - 1.5, z: b.p.z }, 9, 2.5); expect(b.left.hull).toBeLessThan(340); });
  it('bring the promised number in a free battle, which is won only when they are done', () => {
    const { war, cars } = scene(7), said: string[] = [], c = new Campaign('free', 1, { war, cars, say: (k) => said.push(k), spare() {} }, { men: 8, cars: 0, drones: 0, helis: 3, team: 0, arms: [0] }); c.start(); const total = c.step!.now!()[1]; expect(total).toBeGreaterThanOrEqual(8 + 15); let seen = 0, shot = false, last = 0;
    for (let t = 0; t < 260 && !c.over; t += dt) { war.player.hp = 100; war.update(dt); cars.update(dt); c.update(dt); const h = cars.list.filter((m) => m.kind === 'heli' && !m.dead); seen = Math.max(seen, h.length); if (!shot && h[0]?.phase === 1) { shot = true; cars.hurt(h[0], 'hull', 'rocket'); } if (t > 20 && t - last > 1) { last = t; const s = war.men.find((q) => q.side === 'army' && !q.down); if (s) war.hit(s, 400, 'body', { x: 1, y: 0, z: 0 }, 1, s.p, 'me'); } if (!c.over) expect(c.step!.now!()[1]).toBe(total); }
    expect(shot).toBe(true); expect(c.over).toBe('won'); expect(seen).toBeLessThanOrEqual(2); expect(said).toContain('heli'); for (const k of ['heli', 'heli_down', 'helis']) expect(word(k, 'ar')).not.toBe('');
  });
});
