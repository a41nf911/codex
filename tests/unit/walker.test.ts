import { describe, expect, it } from 'vitest';
import { EXITS, land, NODES, Town, LINKS } from '../../src/front/plan';
import { Walker, type Wish } from '../../src/front/Walker';

const town = new Town(), still: Wish = { x: 0, y: 0, run: false, crouch: false, pace: 1 }, go: Wish = { ...still, y: 1 };
/** Walks straight at a point; gives up after a while. */
function walk(w: Walker, x: number, z: number, run = false, sec = 40) { let far = 0; for (let t = 0; t < sec; t += 1 / 60) { const dx = x - w.pos.x, dz = z - w.pos.z; if (Math.hypot(dx, dz) < 0.5) return true; w.yaw = Math.atan2(dx, dz); const o = { ...w.pos }; w.step(1 / 60, { ...go, run }); far = Math.max(far, Math.hypot(w.pos.x - o.x, w.pos.y - o.y, w.pos.z - o.z)); expect(far).toBeLessThan(0.2); } return false; }

describe('walking the tunnels', () => {
  it('passes every tunnel from end to end', () => { const w = new Walker(town); for (const [a, b] of LINKS) { const p = NODES[a]!, q = NODES[b]!; w.place(p[0], p[1], -5, 0); expect(walk(w, q[0], q[1]), `${a} to ${b}`).toBe(true); expect(w.pos.y).toBeLessThan(-4); } });
  it('climbs every ladder up and down without a jump in the view', () => {
    for (const e of EXITS) { if (e.kind !== 'ladder') continue; const w = new Walker(town); w.place(e.x, e.z, -5, 0); const n = w.near(); expect(n?.up, e.id).toBe(true); for (const up of [true, false]) { const m = w.near()!; expect(m, `${e.id} ${up}`).toBeTruthy(); w.climb(m.exit, up); for (let i = 0; i < 600 && w.gait === 'climb'; i++) { const o = { ...w.pos }; w.step(1 / 60, still); expect(Math.hypot(w.pos.x - o.x, w.pos.y - o.y, w.pos.z - o.z)).toBeLessThan(0.09); } expect(w.gait).toBe('walk'); if (up) { expect(w.pos.y, e.id).toBeGreaterThan(-0.2); for (let i = 0; i < 20; i++) w.step(1 / 60, still); expect(Math.hypot(w.pos.x - e.x, w.pos.z - e.z)).toBeLessThan(1.7); } else expect(w.pos.y).toBeLessThan(-4.8); } }
  });
  it('walks up both slopes into the street', () => { for (const [n, x, z, X, Z] of [['yard1', -34, -38, -20.5, -38], ['garage1', -53, 28, -53, 40.2]] as const) { const w = new Walker(town); w.place(x, z, -5, 0); expect(walk(w, X, Z), n).toBe(true); expect(w.pos.y).toBeGreaterThan(land(X, Z) - 0.3); expect(walk(w, x, z), `${n} back`).toBe(true); expect(w.pos.y).toBeLessThan(-4); } });
});
describe('over low walls', () => {
  it('vaults a street barrier', () => { const s = town.plan.solids.find((q) => q.own && q.y0 < 0.6 && q.y1 - land((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) > 0.6 && q.y1 - land((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) < 1.2 && q.z1 - q.z0 < 1.2 && Math.abs(q.x0) < 40)!; expect(s).toBeTruthy(); const w = new Walker(town), x = (s.x0 + s.x1) / 2; w.place(x, s.z0 - 1.2, 0.3, 0); w.yaw = 0; let v = false; for (let i = 0; i < 240; i++) { w.step(1 / 60, go); v ||= w.gait === 'vault'; if (w.pos.z > s.z1 + 0.3) break; } expect(v).toBe(true); expect(w.pos.z).toBeGreaterThan(s.z1); });
});
describe('pace', () => {
  it('reaches the full walk and run in the open, at any frame rate', () => { for (const fps of [30, 60, 120]) for (const [run, want] of [[false, 3.3], [true, 6.2]] as const) { const w = new Walker(town); w.place(-16, 0, 0.2, Math.PI / 2); for (let i = 0; i < fps * 1.6; i++) w.step(1 / fps, { ...go, run }); expect(w.speed, `${fps} ${run}`).toBeGreaterThan(want * 0.95); expect(w.speed).toBeLessThan(want * 1.02); } });
});
