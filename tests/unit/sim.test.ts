import { describe, expect, it } from 'vitest';
import { dropAt, launchLift, MAX_AGE, STEP, stepProjectile, type ProjectileState } from '../../src/sim/projectile';
import { insideShape, isInnerTen, ringScore } from '../../src/sim/shapes';
import { sunDirection, TIME_PRESETS, WEATHER_PRESETS, WeatherSim, type WeatherPreset } from '../../src/sim/weather';
import { setLand, terrainHeight, terrainNormal, type Land } from '../../src/sim/terrain';
import { EQUIPMENT } from '../../src/equipment/catalog';
import { farPlaces } from '../../src/targets/PropField';
import { ModeRun, MODES } from '../../src/modes/modes';
import { fineGain } from '../../src/core/math';
import { TARGETS } from '../../src/targets/layout';

const shot = EQUIPMENT[0]!.shot, calm = { x: 0, z: 0 };
const fly = (wind = calm, seconds = 0.5) => { const p: ProjectileState = { pos: { x: 0, y: 1.6, z: 0 }, vel: { x: 0, y: 0, z: shot.speed }, age: 0 }; for (let t = 0; t < seconds; t += STEP) stepProjectile(p, shot, wind); return p; };

describe('fictional projectile', () => {
  it('repeats exactly for the same input', () => expect(fly({ x: 3, z: 1 })).toEqual(fly({ x: 3, z: 1 })));
  it('falls, slows and drifts with the wind', () => { const a = fly(), b = fly({ x: 5, z: 0 }); expect(a.pos.y).toBeLessThan(1.6); expect(a.vel.z).toBeLessThan(shot.speed); expect(a.pos.x).toBe(0); expect(b.pos.x).toBeGreaterThan(0.05); });
  it('drops more with distance and has a finite life', () => { expect(dropAt(shot, 200)).toBeGreaterThan(dropAt(shot, 100)); expect(MAX_AGE).toBeLessThan(10); });
  it('gives every item a small upward launch angle', () => { for (const e of EQUIPMENT.filter((q) => !q.launcher?.high)) { const l = launchLift(e.shot, e.homeDistance, 0.05); expect(l).toBeGreaterThan(0); expect(l).toBeLessThan(0.05); } });
});
describe('target shapes', () => {
  it('scores rings from ten to zero', () => { expect(ringScore(0, 0.2)).toBe(10); expect(ringScore(0.199, 0.2)).toBe(1); expect(ringScore(0.21, 0.2)).toBe(0); expect(isInnerTen(0, 0.2)).toBe(true); });
  it('tests circles, rectangles and polygons', () => {
    expect(insideShape({ kind: 'circle', r: 1 }, 0.9, 0)).toBe(true); expect(insideShape({ kind: 'circle', r: 1 }, 0.9, 0.9)).toBe(false);
    expect(insideShape({ kind: 'rect', w: 2, h: 1 }, 0.9, 0.4)).toBe(true); expect(insideShape({ kind: 'rect', w: 2, h: 1 }, 0.9, 0.6)).toBe(false);
    const tri = { kind: 'poly', r: 1, sides: 3, turn: Math.PI / 2 } as const; expect(insideShape(tri, 0, 0)).toBe(true); expect(insideShape(tri, 0.8, 0.8)).toBe(false);
  });
  it('has unique targets that all stand above the ground', () => { expect(new Set(TARGETS.map((t) => t.id)).size).toBe(TARGETS.length); for (const t of TARGETS) { expect(t.h).toBeGreaterThan(0.5); expect(Number.isFinite(terrainHeight(t.x, t.z))).toBe(true); } });
});
describe('weather', () => {
  it('is deterministic and stays within believable limits', () => {
    for (const p of Object.keys(WEATHER_PRESETS) as WeatherPreset[]) { const a = new WeatherSim(5, p), b = new WeatherSim(5, p); for (let i = 0; i < 600; i++) { a.update(1 / 30); b.update(1 / 30); expect(a.state.windNow).toBeGreaterThanOrEqual(0); expect(a.state.windNow).toBeLessThan(25); } expect(a.state).toEqual(b.state); }
  });
  it('moves toward a new preset gradually', () => { const w = new WeatherSim(1, 'clear'); w.setPreset('rainy'); w.update(1 / 60); expect(w.state.rain).toBeLessThan(0.1); for (let i = 0; i < 60 * 90; i++) w.update(1 / 60); expect(w.state.rain).toBeGreaterThan(0.6); });
  it('puts the sun up at midday and down at night', () => { expect(sunDirection(TIME_PRESETS.midday).elevation).toBeGreaterThan(0.5); expect(sunDirection(TIME_PRESETS.night).elevation).toBeLessThan(0); });
});
it('returns unit terrain normals', () => { for (const [x, z] of [[0, 0], [60, 120], [-90, 300]] as const) { const n = terrainNormal(x, z); expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 5); } });
describe('equipment and challenges', () => {
  it('places every far drum beyond the fixed targets on open ground', () => { const l = farPlaces(); expect(l.length).toBeGreaterThan(6); expect(Math.max(...l.map((p) => Math.hypot(p.x, p.z)))).toBeGreaterThan(900); for (const p of l) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(300); });
  it('keeps the lane level in every place and finds far drums there', () => {
    const flat = TARGETS.map((t) => terrainHeight(t.x, t.z)); for (const l of [1, 2, 3, 4, 5] as Land[]) { setLand(l); TARGETS.forEach((t, i) => expect(terrainHeight(t.x, t.z)).toBeCloseTo(flat[i]!, 6)); const far = farPlaces(); expect(far.length).toBeGreaterThan(6); for (const p of far) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(300); expect(terrainHeight(150, 200)).toBeGreaterThan(l === 5 ? 1 : 8); } setLand(0);
  });
  it('pays a burst on one target once a second', () => { const r = new ModeRun(MODES.free); expect(r.hit('steel', 8, 'a', true)).toBe(8); expect(r.hit('steel', 8, 'a', true)).toBe(1); expect(r.hit('steel', 8, 'b', true)).toBe(8); r.tick(1.1); expect(r.hit('steel', 8, 'a', true)).toBe(8); });
  it('only gives challenges equipment that exists', () => { for (const m of Object.values(MODES)) if (m.gear) expect(EQUIPMENT.some((e) => e.id === m.gear)).toBe(true); });
});
it('turns slow aiming movement into finer adjustment without ever reversing it', () => { let last = 0; for (let v = 0; v < 3; v += 0.05) { const out = v * fineGain(v); expect(out).toBeGreaterThanOrEqual(last); last = out; } expect(fineGain(0.05)).toBeCloseTo(0.45, 5); expect(fineGain(2)).toBe(1); });
