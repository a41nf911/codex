import { describe, expect, it } from 'vitest';
import { Town, Ways } from '../../src/front/plan';
import { Machines, ROADS, SIZE, type Stage } from '../../src/front/Machines';
import { War } from '../../src/front/War';

const town = new Town(), ways = new Ways(town);
const fresh = () => { const war = new War(town, ways, 4), m = new Machines(war); m.clear(); const stages: Stage[] = []; m.on = { stage: (_, s) => { stages.push(s); }, shell() {}, shot() {}, burst() {}, unload() {}, spotted() {} }; return { war, m, stages }; };
const run = (w: ReturnType<typeof fresh>, sec: number) => { for (let t = 0; t < sec; t += 1 / 30) { w.war.update(1 / 30); w.m.update(1 / 30); } };

describe('vehicles', () => {
  it('have a clear road', () => {
    for (let i = 1; i < ROADS.avenue.length; i++) { const a = ROADS.avenue[i - 1]!, b = ROADS.avenue[i]!, n = 20; for (let k = 0; k <= n; k++) { const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n; for (const s of town.near(x, z, 1.4)) if (s.y1 > 0.6 && s.y0 < 2 && x > s.x0 - 1.4 && x < s.x1 + 1.4 && z > s.z0 - 1.4 && z < s.z1 + 1.4) throw new Error(`blocked near ${x.toFixed(1)},${z.toFixed(1)} by ${s.own ?? s.mat} ${s.x0.toFixed(1)}..${s.x1.toFixed(1)} ${s.z0.toFixed(1)}..${s.z1.toFixed(1)}`); } }
  });
  it('drive the avenue to the end', () => { const w = fresh(), t = w.m.add('tank', [...ROADS.avenue]); run(w, 90); const e = ROADS.avenue.at(-1)!; expect(Math.hypot(t.p.x - e.x, t.p.z - e.z)).toBeLessThan(3); });
  it('fail in stages: track, smoke, fire, wreck', () => {
    const w = fresh(), t = w.m.add('tank', [{ x: 0, z: 8 }, { x: 8, z: 5 }]); run(w, 1); w.m.hurt(t, 'run', 'rocket'); expect(t.stuck).toBe(true); const at = { ...t.p }; run(w, 3); expect(Math.hypot(t.p.x - at.x, t.p.z - at.z)).toBeLessThan(1.5); w.m.hurt(t, 'engine', 'rocket'); expect(t.smoking).toBe(true); run(w, 12); expect(w.stages).toEqual(['track', 'smoke', 'fire', 'wreck']); expect(t.dead).toBe(true); expect(town.extra.length).toBe(3); expect(ways.walkable(t.p.x, t.p.z)).toBe(false);
  });
  it('shrug off small rounds but not rockets', () => { const w = fresh(), t = w.m.add('tank', [{ x: 0, z: 8 }]); for (let i = 0; i < 100; i++) w.m.hurt(t, 'hull', 'round'); expect(t.left.hull).toBe(230); for (let i = 0; i < 3; i++) w.m.hurt(t, 'hull', 'rocket'); run(w, 5); expect(t.dead).toBe(true); });
  it('are struck where the shot meets them', () => { const w = fresh(), t = w.m.add('tank', [{ x: 0, z: 8 }], { yaw: 0 }); const h = w.m.test({ x: 10, y: 1, z: 8 }, { x: -10, y: 1, z: 8 })!; expect(h.at.x).toBeCloseTo(SIZE.tank.w / 2, 1); expect(w.m.area(t, { x: 0, y: 2, z: 0 })).toBe('turret'); expect(w.m.area(t, { x: 0, y: 1, z: -3 })).toBe('engine'); expect(w.m.area(t, { x: 1.5, y: 0.4, z: 0 })).toBe('run'); });
  it('a drone reports whoever it sees and can be brought down', () => { const w = fresh(); let told = 0; w.m.on!.spotted = () => { told++; }; w.war.player = { p: { x: 0, y: 0, z: 2 }, eye: { x: 0, y: 1.6, z: 2 }, chest: { x: 0, y: 1.2, z: 2 }, speed: 3, crouch: 0, hp: 100, under: false, dead: false }; const s = w.war.add('army', 'patrol', 40, 5); const d = w.m.add('drone', [...ROADS.drone]); d.p.x = 0; d.p.z = 10; run(w, 4); expect(told).toBeGreaterThan(0); expect(s.mood).not.toBe('calm'); w.m.hurt(d, 'hull', 'heavy'); run(w, 4); expect(d.dead).toBe(true); expect(d.p.y).toBeLessThan(9); });
});
