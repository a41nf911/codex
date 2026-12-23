import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EQUIPMENT } from '../../src/equipment/catalog';
import { ModeRun, MODES } from '../../src/modes/modes';
import { BEASTS, gap, PACK, PARTS, spots, type BeastKind } from '../../src/sim/beasts';
import { blank, gaitOf, poseBeast, turn, type BeastShape } from '../../src/sim/pose';
import { highLift, stepProjectile, type ProjectileState } from '../../src/sim/projectile';
import { setLand } from '../../src/sim/terrain';

const shapes = JSON.parse(readFileSync('public/assets/models/beasts.json', 'utf8')) as Record<BeastKind, BeastShape>;
describe('predators', () => {
  it('have room to roam in every outdoor place and never stand among the fixed targets', () => {
    for (const l of [0, 1, 2, 3] as const) { setLand(l); const s = spots(); expect(s.length, `land ${l}`).toBeGreaterThan(8); for (const p of s) { expect(p.d).toBeGreaterThan(160); if (p.z < 345) expect(Math.abs(p.x)).toBeGreaterThanOrEqual(19); } } for (const l of [4, 5] as const) { setLand(l); expect(spots()).toHaveLength(0); } setLand(0);
  });
  it('keep their feet at the ground while standing, walking and running', () => {
    for (const k of Object.keys(BEASTS) as BeastKind[]) for (const speed of [0, BEASTS[k].walk, BEASTS[k].trot, BEASTS[k].run]) {
      const s = shapes[k], pose = blank(19); let low = 9, high = -9; for (let i = 0; i < 24; i++) { poseBeast(s, { speed, phase: i / 24, offs: [...gaitOf(speed).offs] as never, lie: 0, nod: 0, look: 0, t: 1, tail: 0, limp: 0 }, pose); let lowest = 9; for (let f = 0; f < 4; f++) { const a = 9 + f * 3, t = f < 2 ? s.toes.front : s.toes.hind, J = s.joints[a]!, r = turn(pose[a]!.q, [0, t[0] - J[1], t[1] - J[2]]); lowest = Math.min(lowest, pose[a]!.p[1] + r[1]); } low = Math.min(low, lowest); high = Math.max(high, lowest); }
      expect(low, `${k} at ${speed}`).toBeGreaterThan(-0.12); if (speed < 5) expect(high, `${k} at ${speed}`).toBeLessThan(0.14);
    }
  });
  it('come apart into parts that cover every bone once', () => { expect(PARTS.flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 19 }, (_, i) => i)); expect(PACK).toHaveLength(9); });
  it('are worth points in their own challenge only', () => { const r = new ModeRun(MODES.hunt); expect(r.hit('beast', 30)).toBe(30); expect(r.hit('steel', 9)).toBe(0); expect(new ModeRun(MODES.castle).hit('beast', 30)).toBe(0); });
  it('measures how near a shot passes', () => { const g = gap([0, 0, 0], [0, 0, 10], [-1, 0.5, 5], [1, 0.5, 5]); expect(g.d).toBeCloseTo(0.5); expect(g.s).toBeCloseTo(0.5); expect(gap([0, 0, 0], [0, 0, 1], [0, 3, 5], [0, 3, 5]).d).toBeCloseTo(5); });
});
describe('mortar', () => {
  it('drops on the chosen place from a high arc', () => {
    const t = EQUIPMENT.find((e) => e.launcher?.high)!.shot; for (const [x, y] of [[60, 0], [200, 10], [450, 40], [650, -5]] as const) { const a = highLift(t, x, y), p: ProjectileState = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: Math.sin(a) * t.speed, z: Math.cos(a) * t.speed }, age: 0 }; let top = 0; while (p.vel.y > 0 || p.pos.y > y) { stepProjectile(p, t, { x: 0, z: 0 }); top = Math.max(top, p.pos.y); } expect(Math.abs(p.pos.z - x)).toBeLessThan(3); expect(top).toBeGreaterThan(180); expect(p.age).toBeLessThan(8); }
  });
});
