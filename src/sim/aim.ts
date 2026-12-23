import type { Vec3 } from '../core/math';
import { MAX_AGE, STEP, stepProjectile, type ProjectileState, type ShotTuning, type WindAt } from './projectile';

/**
 * Practice aim helper. It fires imaginary shots through the game's own
 * invented flight rules and turns the sight line until one of them meets the
 * target. It holds no tables and knows nothing about real equipment.
 */
export interface AimInput {
  eye: Vec3; target: Vec3; /** Target movement, metres per second. */ move: Vec3;
  tuning: ShotTuning; wind: WindAt; /** Height of the sight over the line of departure, and how far ahead the shot starts. */ sight: number; ahead: number;
  /** Upward launch angle for a given sight line. */ lift: (yaw: number, pitch: number) => number; life?: number;
}
export interface AimResult { /** Turn from the target to the aiming point, radians: right and up are positive. */ dx: number; dy: number; /** Flight time, seconds. */ time: number; /** Distance left between the imagined shot and the target, metres. */ miss: number }

const dirOf = (yaw: number, up: number): Vec3 => ({ x: Math.sin(yaw) * Math.cos(up), y: Math.sin(up), z: Math.cos(yaw) * Math.cos(up) });
/** Runs one imaginary shot to a given distance. Returns where it is then, or null if it never gets there. */
export function imagine(i: AimInput, yaw: number, up: number, range: number): { at: Vec3; time: number } | null {
  const d = dirOf(yaw, up), u = dirOf(yaw, up + Math.PI / 2), l = i.lift(yaw, up), c = Math.cos(l), k = Math.sin(l), v = { x: d.x * c + u.x * k, y: d.y * c + u.y * k, z: d.z * c + u.z * k }, n = i.tuning.speed / Math.hypot(v.x, v.y, v.z);
  const p: ProjectileState = { pos: { x: i.eye.x - u.x * i.sight + d.x * i.ahead, y: i.eye.y - u.y * i.sight + d.y * i.ahead, z: i.eye.z - u.z * i.sight + d.z * i.ahead }, vel: { x: v.x * n, y: v.y * n, z: v.z * n }, age: 0 };
  const flat = (q: Vec3) => Math.hypot(q.x - i.eye.x, q.z - i.eye.z), life = i.life ?? MAX_AGE; let before = { ...p.pos }, r0 = flat(p.pos);
  while (p.age < life) { before = { ...p.pos }; stepProjectile(p, i.tuning, i.wind(p.pos.z)); const r = flat(p.pos); if (r >= range) { const f = (range - r0) / (r - r0 || 1); return { at: { x: before.x + (p.pos.x - before.x) * f, y: before.y + (p.pos.y - before.y) * f, z: before.z + (p.pos.z - before.z) * f }, time: p.age - STEP * (1 - f) }; } r0 = r; }
  return null;
}
export function solveAim(i: AimInput, start: { dx: number; dy: number } = { dx: 0, dy: 0 }, rounds = 5): AimResult | null {
  let { dx, dy } = start, time = Math.hypot(i.target.x - i.eye.x, i.target.z - i.eye.z) / i.tuning.speed, miss = Infinity; const T = i.target, yaw0 = Math.atan2(T.x - i.eye.x, T.z - i.eye.z), up0 = Math.atan2(T.y - i.eye.y, Math.hypot(T.x - i.eye.x, T.z - i.eye.z));
  for (let n = 0; n < rounds; n++) {
    const P = { x: T.x + i.move.x * time, y: T.y + i.move.y * time, z: T.z + i.move.z * time }, X = P.x - i.eye.x, Z = P.z - i.eye.z, range = Math.hypot(X, Z), s = imagine(i, yaw0 + dx, up0 + dy, range); if (!s) return null;
    time = s.time; const ex = Math.atan2(s.at.x - i.eye.x, s.at.z - i.eye.z) - Math.atan2(X, Z), ey = Math.atan2(s.at.y - i.eye.y, range) - Math.atan2(P.y - i.eye.y, range); miss = Math.hypot(ex, ey) * range; if (miss < 0.004) break; dx -= ex; dy -= ey;
  }
  return Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6 ? null : { dx, dy, time, miss };
}
