import { describe, expect, it } from 'vitest';
import { Campaign } from '../../src/front/Campaign';
import { Machines } from '../../src/front/Machines';
import { EXITS, LINKS, NODES, Town, tunnelWay, Ways } from '../../src/front/plan';
import type { MissionId } from '../../src/front/state';
import { War } from '../../src/front/War';
import { word, WORDS } from '../../src/front/words';

const town = new Town(), ways = new Ways(town), free = { men: 10, cars: 1, drones: 1, team: 2, arms: [0, 1] };
/** Plays the course with a player who is where the step asks and whose shots never miss: only the rules are on trial. */
function course(id: MissionId, limit = 400) {
  const war = new War(town, ways, 7), cars = new Machines(war), said: string[] = [], c = new Campaign(id, 1, { war, cars, say: (k) => said.push(k), spare: () => said.push('spare') }, free), steps: string[] = [], at = (x: number, y: number, z: number) => { war.player = { p: { x, y, z }, eye: { x, y: y + 1.6, z }, chest: { x, y: y + 1.2, z }, speed: 0, crouch: 0, hp: 100, under: y < -1.2, dead: false }; };
  at(c.begin.x, c.begin.y, c.begin.z); c.start(); let t = 0, wait = 0; for (; t < limit && !c.over; t += 1 / 20) {
    const k = c.step?.key ?? ''; if (steps.at(-1) !== k) { steps.push(k); wait = 0; } wait += 1 / 20; war.player.hp = 100; if (wait > 1) { if (k === 'emerge') at(-24, 0.1, 6); else if (k === 'climb_roof') at(-30, 14.1, 14); else if (k === 'hold_post') at(36, 0.2, 31); else if (k === 'withdraw') at(-24.5, -5.2, 0); }
    if (wait > 2 && k !== 'hold_post') { const s = war.men.find((q) => q.side === 'army' && !q.down); if (s) war.hit(s, 300, 'body', { x: 1, y: 0, z: 0 }, 1, s.p, 'me'); const m = cars.list.find((q) => !q.dead); if (m) cars.hurt(m, 'hull', 'rocket', 9); wait = 1.5; } war.update(1 / 20); cars.update(1 / 20); c.update(1 / 20); }
  return { c, steps, said, war, t };
}
describe('missions', () => {
  for (const id of ['exit', 'roofs', 'convoy', 'district', 'free'] as const) it(`${id} can be finished, with every line written`, () => { const r = course(id); expect(r.c.over).toBe('won'); for (const k of [...r.steps, ...r.said].filter((x) => x && x !== 'spare')) expect(word(k, 'ar').length, k).toBeGreaterThan(0); });
  it('are lost when the player falls', () => { const war = new War(town, ways, 3), c = new Campaign('exit', 1, { war, cars: new Machines(war), say: () => {}, spare: () => {} }, free); c.start(); war.player.dead = true; c.update(0.1); expect(c.over).toBe('lost'); });
  it('training never ends by itself, and brings a new group only when asked', () => { const r = course('train', 120); expect(r.c.over).toBe(null); expect(r.c.clear).toBe(true); const n = r.war.men.length; r.c.more(); expect(r.war.reserve).toBe(10); for (let i = 0; i < 900; i++) r.war.update(1 / 20); expect(r.war.men.length).toBeGreaterThan(n); expect(r.war.men.slice(0, n).filter((s) => s.side === 'army').every((s) => s.down)).toBe(true); expect(word('train_start', 'ar')).not.toBe(''); });
  it('waves grow, with a rest and fresh ammunition between them', () => { const r = course('waves', 200); expect(r.c.over).toBe(null); expect(r.c.wave).toBeGreaterThanOrEqual(3); expect(r.said).toContain('spare'); });
  it('rooftop marksmen stand on roofs and can be seen from the tall house', () => { const war = new War(town, ways, 3), c = new Campaign('roofs', 1, { war, cars: new Machines(war), say: () => {}, spare: () => {} }, free); c.start(); const l = war.men.filter((s) => s.role === 'sniper' && s.side === 'army'); expect(l.length).toBe(4); for (const s of l) { expect(town.floor(s.p.x, s.p.z, s.p.y + 0.3), `${s.p.x}`).toBeGreaterThan(9.5); let seen = false; for (let x = -38; x <= -21 && !seen; x += 0.5) for (let z = 10; z <= 20 && !seen; z += 0.5) { const y = town.floor(x, z, 14.4); if (y > 9.5 && town.sees({ x, y: y + 1.6, z }, war.chest(s))) seen = true; } expect(seen, `from ${s.p.x},${s.p.z}`).toBe(true); } });
});
describe('the way through the tunnels', () => {
  it('leads from every corner to every exit', () => { for (const [x, z] of Object.values(NODES)) for (const e of EXITS) { const r = tunnelWay(x, z, e.id), end = r.way.at(-1)!; expect(end).toEqual([e.x, e.z]); expect(r.m).toBeLessThan(260); } expect(LINKS.length).toBeGreaterThan(20); });
  it('starts forward, not back to the last corner', () => { const r = tunnelWay(-10, -14, 'pharmacy'); expect(r.way[0]![0]).toBeGreaterThan(-10); expect(r.m).toBeCloseTo(37.5, 0); });
});
it('every word is there in both languages', () => { for (const k of WORDS) { expect(word(k, 'en').length, k).toBeGreaterThan(0); expect(word(k, 'ar').length, k).toBeGreaterThan(0); } });
