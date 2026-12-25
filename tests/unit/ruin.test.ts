import { describe, expect, it } from 'vitest';
import { Machines } from '../../src/front/Machines';
import { Campaign } from '../../src/front/Campaign';
import { EXITS, HOUSES, STOREY, Town, Ways } from '../../src/front/plan';
import { LOADOUT } from '../../src/front/Arsenal';
import { KIT } from '../../src/front/state';
import { Blaze } from '../../src/front/Blaze';
import { War } from '../../src/front/War';

const town = new Town(), sheets = town.plan.sheets, S = sheets.findIndex((s) => s.of === 1 && s.role === 's'), wall = sheets[S]!;
/** Middle of a stretch of wall with nothing open in it. */
const solid = (() => { for (let i = 8; i < wall.nu; i++) if ([-1, 0, 1].every((a) => [1, 2, 3, 4].every((j) => wall.cell[j * wall.nu + i + a]))) return { x: wall.u + (i + 0.5) * wall.s, y: 1.25, z: wall.at }; throw new Error('no whole wall'); })();
const live = () => town.plan.solids.filter((s) => s.live).length, holes = () => wall.cell.reduce((n, c) => n + (c ? 0 : 1), 0);
/** Runs a breach to its end, as the game does over a second or two. */
const settle = (from: number[], slack: number) => { let n = 0; const todo = new Set(from); for (let g = 0; todo.size && g < 900; g++) { const i = [...todo][0]!; todo.delete(i); const l = town.settle(i, slack); if (l.length) { n += l.length; town.mend(i); todo.add(i); } for (const m of town.above(i)) if (l.length) todo.add(m); for (const m of town.undermine(i)) { town.mend(m); todo.add(m); } } return n; };
const arm = (k: string) => LOADOUT.find((a) => a.key === k)!;

describe('walls that give way', () => {
  it('opens after several rifle rounds, and after one heavy one', () => {
    town.reset(); const g = arm('gun'); expect(town.strike(S, solid, g.wall, g.gap)).toBe(false); expect(town.strike(S, solid, g.wall, g.gap)).toBe('worn'); expect(town.strike(S, solid, g.wall, g.gap)).toBe('open'); town.mend(S); const a = { ...solid, z: solid.z - 3 }, b = { ...solid, z: solid.z + 1.5 }; expect(town.sees(a, b)).toBe(true);
    town.reset(); expect(town.sees(a, b)).toBe(false); const h = arm('heavy'); expect(town.strike(S, solid, h.wall, h.gap)).toBe('open');
  });
  it('comes down after big bursts but not after single rounds, and is whole again next round', () => {
    town.reset(); const was = [holes(), live()]; town.strike(S, solid, 200, 0.4); town.mend(S); expect(settle([S], 6)).toBe(0); town.reset(); expect([holes(), live()]).toEqual(was);
    let fell = 0; for (const x of [-33, -30, -27]) { const l = town.breach({ x, y: 1.5, z: wall.at }, 3); expect(l).toContain(S); for (const i of l) town.mend(i); fell += settle(l, 3); } expect(fell).toBeGreaterThan(150); expect(town.sees({ x: -30, y: 4.8, z: wall.at - 4 }, { x: -30, y: 4.8, z: wall.at + 2 })).toBe(true); town.reset(); expect([holes(), live()]).toEqual(was);
  });
  it('keeps stairs, and a floor to step onto, through any amount of fire', () => {
    town.reset(); const r = town.plan.ramps.filter((q) => q.x0 > -39 && q.x1 < -20 && q.z0 > 9 && q.z1 < 21); for (let n = 0; n < 60; n++) { const l = town.breach({ x: -39 + (n * 7.3) % 19, y: 0.8 + (n % 5) * 3, z: 9 + (n * 3.7) % 12 }, 3.3); for (const i of l) town.mend(i); settle(l, 3); }
    expect(r.length).toBeGreaterThan(3); for (const q of r) { const top = Math.max(q.a, q.b), x = q.b > q.a ? q.x1 + 0.95 : q.x0 - 0.95, z = (q.z0 + q.z1) / 2; expect(town.floor(x, z, top + 0.2), `landing at ${top}`).toBeCloseTo(top, 1); } expect(town.floor(-37, 17, 4 * STOREY + 0.2)).toBeCloseTo(4 * STOREY, 1); town.reset();
  });
  it('never opens the place of the hidden sniper', () => { town.reset(); town.spared = { x: -31, y: 0.1, z: 10 }; for (let n = 0; n < 9; n++) { town.strike(S, { x: -31, y: 1.3, z: wall.at }, 300, 1); for (const i of town.breach({ x: -36 + n, y: 1.3, z: wall.at }, 3)) town.mend(i); } const u = Math.floor((-31 - wall.u) / wall.s); expect([1, 2, 3].map((j) => wall.cell[j * wall.nu + u])).toEqual([1, 2, 3].map((j) => { const k = j * wall.nu + u, c = wall.cell[k]; town.spared = null; return c; })); expect(town.spared).toBeNull(); town.reset(); });
  it('gives solids a bounded number of names, however often a wall is hit', () => { town.reset(); for (let n = 0; n < 400; n++) { town.strike(S, { x: -38 + (n * 1.7) % 17, y: 0.6 + (n % 9), z: wall.at }, 60, 0.4); town.mend(S); } let top = 0; for (const s of town.near(-30, 10, 12)) top = Math.max(top, s.id); expect(top).toBeLessThan(town.plan.solids.length + 2000); town.reset(); });
});
describe('soldiers behind walls', () => {
  it('stand inside houses in every kind of round, clear of tunnel exits', () => {
    for (const id of ['free', 'train', 'snipe', 'roofs', 'convoy', 'district'] as const) { town.reset(); const war = new War(town, new Ways(town), 5), cars = new Machines(war), c = new Campaign(id, 1, { war, cars, say() {}, spare() {} }, { men: 16, cars: 0, drones: 0, helis: 0, team: 0, arms: KIT }); c.start(); const inside = war.men.filter((m) => m.side === 'army' && HOUSES.some((h) => m.p.x > h.x0 && m.p.x < h.x1 && m.p.z > h.z0 && m.p.z < h.z1) && m.role !== 'sniper'); expect(inside.length, id).toBeGreaterThan(1); for (const m of inside) expect(Math.min(...EXITS.map((e) => Math.hypot(e.x - m.p.x, e.z - m.p.z)))).toBeGreaterThan(2); }
  });
  it('notice when the wall is gone, and fall with the floor', () => {
    town.reset(); const war = new War(town, new Ways(town), 3); war.player.under = false; war.player.p = { x: -30, y: 0, z: 0 }; const a = war.add('army', 'guard', -30, 11), b = war.add('army', 'guard', -30, 11, { y: STOREY + 0.2, fixed: true }); war.exposed(a, { x: -30, y: 1, z: 9 }); expect(a.mood).toBe('alert'); expect(a.path.length + (a.cover ? 1 : 0)).toBeGreaterThan(0); war.tumble(b, STOREY, 0.1); expect(b.down).toBe(true);
  });
});
describe('fire on the ground', () => {
  const run = (b: Blaze, n: number, each = () => {}) => { for (let i = 0; i < n; i++) { b.update(1 / 20); each(); } };
  it('burns those who stand in it, spreads a little, spares the team, and goes out', () => {
    town.reset(); const war = new War(town, new Ways(town), 3), b = new Blaze(town, war); war.player.under = true; const a = war.add('army', 'guard', -10, 2, { fixed: true }), c = war.add('army', 'guard', 12, 2), m = war.add('ours', 'assault', -10.5, 1.4, { fixed: true }), hp = m.hp; b.light({ x: -10, y: 0.2, z: 2 }, 4.6, 16); const n = b.patches.length; expect(n).toBeGreaterThan(8); let most = n; run(b, 100, () => (most = Math.max(most, b.patches.length))); expect(most).toBeLessThanOrEqual(b.most); expect(a.down).toBe(true); expect(c.hp).toBe(100); expect(m.hp).toBe(hp); run(b, 420); expect(b.patches.length).toBe(0);
  });
  it('does not pass through a wall, nor burn in the tunnels', () => { town.reset(); let n = 0.3; const war = new War(town, new Ways(town), 3), b = new Blaze(town, war, null, 16, () => (n = (n * 7.13 + 0.17) % 1)); b.light({ x: solid.x, y: 0.3, z: solid.z - 0.6 }, 2, 12); run(b, 60); expect(b.patches.some((p) => p.z < solid.z)).toBe(true); expect(b.patches.some((p) => p.z > solid.z + 0.3 && Math.abs(p.x - solid.x) < 1)).toBe(false); b.clear(); b.light({ x: -28.5, y: -4.5, z: -13 }, 4, 12); expect(b.patches.length).toBe(0); });
});
