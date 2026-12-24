import { describe, expect, it } from 'vitest';
import { BELOW, Guide, type Place } from '../../src/front/Guide';
import { EXITS, HOUSES, land, STOREY, Town, Ways } from '../../src/front/plan';
import { Walker } from '../../src/front/Walker';
import type { ExitState } from '../../src/front/War';

const town = new Town(), ways = new Ways(town), shut = new Map<string, ExitState>(), exits = (id: string) => shut.get(id) ?? 'safe';
/** Follows the guide to the end and checks that the view never jumps. */
function travel(from: [number, number, number], to: Place, open = false, sec = 150, t2 = town, w2 = ways) {
  const w = new Walker(t2), g = new Guide(t2, w2, exits); w.place(from[0], from[2], from[1], 0); let deep = 0, jump = 0, t = 0; if (!g.start(w, to, open)) return { end: 'none', w, t, deep, jump };
  for (; t < sec; t += 1 / 30) { const r = g.step(1 / 30, w); if (typeof r === 'string') return { end: r, w, t, deep, jump }; const o = { ...w.pos }; if (!r.climb) w.yaw = Math.atan2(r.x, r.z); w.step(1 / 30, { x: 0, y: 1, run: true, crouch: false, pace: 1 }); jump = Math.max(jump, Math.hypot(w.pos.x - o.x, w.pos.z - o.z)); if (w.under) deep++; } return { end: 'late', w, t, deep, jump };
}
const exit = (id: string): Place => { const e = EXITS.find((q) => q.id === id)!; return { id, x: e.x, z: e.z }; };
describe('going to a place chosen on the map', () => {
  it('leads from the base to every exit, and from every exit to the next', () => { let at: [number, number, number] = [-28.5, -5, -13]; for (const e of [...EXITS, ...EXITS.filter((_, i) => i % 2)]) { const r = travel(at, exit(e.id)); expect(r.end, `${at} to ${e.id}`).toBe('there'); expect(Math.hypot(r.w.pos.x - e.x, r.w.pos.z - e.z), e.id).toBeLessThan(3.2); expect(r.w.pos.y, e.id).toBeGreaterThan(-0.4); expect(r.jump).toBeLessThan(0.3); at = [r.w.pos.x, r.w.pos.y, r.w.pos.z]; } });
  it('goes below for a long way under watch, and straight there when nobody looks', () => { const to = { id: null, x: 40, z: 3 }, a = travel([-40, 0.2, 2], to), b = travel([-40, 0.2, 2], to, true); expect([a.end, b.end]).toEqual(['there', 'there']); expect(a.deep).toBeGreaterThan(100); expect(b.deep).toBe(0); });
  it('leads home and to the stores from the street', () => { for (const id of ['base', 'stores']) { const r = travel([5, 0.2, 8], { id, x: BELOW[id]![0], z: BELOW[id]![1] }); expect(r.end, id).toBe('there'); expect(r.w.pos.y).toBeLessThan(-4); } });
  it('finds the stairs down from every floor and roof', () => { for (const h of HOUSES) for (let f = 1; f <= h.floors; f++) { const x = h.x0 + 6.5, z = h.z1 - 7; const y = town.floor(x, z, f * STOREY + 0.3); if (Math.abs(y - f * STOREY) > 0.5) continue; const r = travel([x, y + 0.05, z], { id: null, x: 0, z: 0 }, true); expect(r.end, `${h.name}${f}`).toBe('there'); } });
  it('takes another way when an exit is closed', () => { shut.set('tailor', 'blocked'); const r = travel([-28.5, -5, -13], { id: null, x: -20, z: 5 }); shut.clear(); expect(r.end).toBe('there'); expect(r.w.pos.y).toBeGreaterThan(-0.4); });
  it('crosses the ruins of a house, and gives up rather than walk on the spot for ever', () => { const T = new Town(), W = new Ways(T); for (let x = -38; x < -20; x += 2.5) for (const z of [9.1, 20.9]) T.breach({ x, y: 1.5, z }, 3); W.refresh(-61, -46, 61, 46); const r = travel([-30, 0.2, 2], { id: null, x: -30, z: 24.5 }, true, 150, T, W); expect(r.end).toBe('there'); const w = new Walker(T), g = new Guide(T, W, exits); w.place(-30, 2, 0.2, 0); expect(g.start(w, { id: null, x: 30, z: 0 })).toBe(true); let e: unknown = null, t = 0; for (; t < 60 && typeof e !== 'string'; t += 1 / 30) e = g.step(1 / 30, w); expect(e).toBe('lost'); expect(land(0, 0)).toBeLessThan(1); });
});
