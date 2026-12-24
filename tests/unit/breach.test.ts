import { afterEach, describe, expect, it } from 'vitest';
import { Breach } from '../../src/sim/breach';
import { fortBase, fortTest, fortWorld, footing, POSTS, tops, TOWERS, WALL } from '../../src/sim/castle';

const B = new Breach(), run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) B.update(1 / 60); }, live = () => B.cells.filter((c) => c.live).length;
const shot = (x: number, h: number) => { const y = fortBase(0) + h, a = fortWorld(x, -30), b = fortWorld(x, -4); return fortTest({ x: a.x, y, z: a.z }, { x: b.x, y, z: b.z }, 0); };
afterEach(() => B.reset());
describe('the fort coming apart', () => {
  it('stands by itself, whole', () => { const n = live(); B.strike({ x: -9.6, y: 3, z: WALL.z }, 0.5); const m = live(); run(4); expect(m).toBeLessThan(n); expect(n - live()).toBeLessThan(8); expect(live()).toBeGreaterThan(n - 8); });
  it('lets shots through a breach and stands again next round', () => { expect(shot(-9.2, 3)).not.toBeNull(); B.strike({ x: -9.2, y: 3, z: -5 }, 1.6); expect(shot(-9.2, 3)).toBeNull(); B.reset(); expect(shot(-9.2, 3)).not.toBeNull(); });
  it('wears down under single shots', () => { let n = 0; while (!B.shot({ x: -9.6, y: 3, z: WALL.z - WALL.t / 2 }, 38) && n < 9) n++; expect(n).toBe(2); });
  it('brings down one whole part with the house breaker and leaves the rest', () => { const front = () => B.cells.filter((c) => c.live && c.part === 0).length, keep = () => B.cells.filter((c) => c.live && c.part === 2).length, f = front(), k = keep(); B.raze({ x: 5, y: 2, z: WALL.z - 0.6 }); run(6); expect(front()).toBeLessThan(f * 0.12); expect(keep()).toBeGreaterThan(k * 0.95); expect(B.busy).toBe(false); });
  it('brings down the keep, and a tower in two stages', () => { B.raze({ x: -1, y: 11, z: 1.4 }); run(6); expect(B.cells.filter((c) => c.live && c.part === 2).length).toBeLessThan(25); const t = TOWERS[0]!; B.raze({ x: t.x, y: 5, z: t.z - 3.6 }); run(0.4); expect(tops[0]).toBeCloseTo(t.h * 0.6); run(1); expect(tops[0]).toBeCloseTo(t.h * 0.27); expect(tops[1]).toBe(TOWERS[1]!.h); });
  it('knows what every bandit stands on', () => { for (const p of POSTS) { const f = footing(p); if (Array.isArray(f)) expect(B.cells.some((c) => Math.abs(f[0] - c.x) <= c.w / 2 && Math.abs(f[1] - c.y) <= c.h / 2 && Math.abs(f[2] - c.z) <= c.d / 2), p.id).toBe(true); } });
});
