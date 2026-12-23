import { describe, expect, it } from 'vitest';
import { FORT, fortBase, fortLocal, fortTest, fortWorld, POSTS } from '../../src/sim/castle';
import { solveAim } from '../../src/sim/aim';
import { airThickness, launchLift } from '../../src/sim/projectile';
import { setLand, terrainHeight } from '../../src/sim/terrain';
import { WEATHER_PRESETS } from '../../src/sim/weather';
import { EQUIPMENT } from '../../src/equipment/catalog';
import { MODES, ModeRun } from '../../src/modes/modes';

describe('fort', () => {
  it('converts between local and world positions', () => { const w = fortWorld(3, -4), p = fortLocal(w.x, w.z); expect(p.x).toBeCloseTo(3); expect(p.z).toBeCloseTo(-4); });
  it('stands on level ground outdoors and leaves the lane alone', () => { for (const l of [0, 1, 2, 3] as const) { setLand(l); for (const [x, z] of [[-14, -9], [0, 0], [14, -9], [0, 9]] as const) { const w = fortWorld(x, z); expect(terrainHeight(w.x, w.z)).toBeCloseTo(fortBase(l), 3); } for (let z = 0; z < 300; z += 10) expect(terrainHeight(-15, z)).toBeLessThan(6); } setLand(0); expect(fortBase(4)).toBe(0); });
  it('stops a path at the front wall but lets it through a window', () => {
    const y = fortBase(0), go = (x: number, h: number) => { const a = fortWorld(x, -30), b = fortWorld(x, -3.8); return fortTest({ x: a.x, y: y + h, z: a.z }, { x: b.x, y: y + h, z: b.z }, 0); };
    const wall = go(-9.2, 3); expect(wall).not.toBeNull(); expect(fortLocal(wall!.at.x, wall!.at.z).z).toBeCloseTo(-5.05, 1); expect(Math.hypot(wall!.normal.x, wall!.normal.z)).toBeCloseTo(1); expect(go(-7.7, 3)).toBeNull(); expect(fortTest({ x: 0, y: 2, z: 0 }, { x: FORT.x, y: 60, z: FORT.z }, 4)).toBeNull();
  });
  it('has sixteen boards with their own names, all worth points in the castle challenge', () => { expect(new Set(POSTS.map((p) => p.id)).size).toBe(16); const r = new ModeRun(MODES.castle); expect(r.hit('thief', 15)).toBe(15); expect(r.hit('steel', 15)).toBe(0); });
});
describe('aim helper', () => {
  const e = EQUIPMENT[0]!, base = { eye: { x: 0, y: 1.6, z: 0 }, target: { x: 0, y: 4, z: 250 }, move: { x: 0, y: 0, z: 0 }, tuning: e.shot, sight: 0.058, ahead: 0.35, lift: () => launchLift(e.shot, e.homeDistance, 0.058) };
  it('holds into the wind and meets the target', () => { const r = solveAim({ ...base, wind: () => ({ x: 8, z: 0 }) })!; expect(r.dx).toBeLessThan(0); expect(r.miss).toBeLessThan(0.02); expect(solveAim({ ...base, wind: () => ({ x: -8, z: 0 }) })!.dx).toBeGreaterThan(0); });
  it('leads a moving target', () => expect(solveAim({ ...base, move: { x: 3, y: 0, z: 0 }, wind: () => ({ x: 0, z: 0 }) })!.dx).toBeGreaterThan(0));
  it('works in air that is thicker in rain than on a clear day', () => { expect(airThickness(WEATHER_PRESETS.clear)).toBeCloseTo(1, 1); expect(airThickness(WEATHER_PRESETS.rainy)).toBeGreaterThan(1.2); });
});
