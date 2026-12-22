import type { Vec3 } from '../core/math';

/**
 * Fictional projectile engine.
 *
 * The motion model is a deliberately simple game rule: constant downward pull,
 * linear slow-down and a gentle push from the simulated wind. Every constant
 * is a gameplay tuning value. None of it is derived from, or intended to
 * match, any real equipment.
 */
export interface ShotTuning {
  /** Launch speed in game metres per second. */
  speed: number;
  /** Share of speed lost per second. */
  slowdown: number;
  /** Downward pull in game metres per second squared. */
  pull: number;
  /** How strongly the simulated wind moves the projectile. */
  drift: number;
}
export interface ProjectileState { pos: Vec3; vel: Vec3; age: number }
export type WindAt = (z: number) => { x: number; z: number };

export const STEP = 1 / 240;
export const MAX_AGE = 4;

/** Advances one fixed step in place. Identical inputs give identical flight. */
export function stepProjectile(p: ProjectileState, t: ShotTuning, wind: { x: number; z: number }, h = STEP): void {
  const k = 1 - t.slowdown * h;
  p.vel.x = p.vel.x * k + wind.x * t.drift * h;
  p.vel.y = p.vel.y * k - t.pull * h;
  p.vel.z = p.vel.z * k + wind.z * t.drift * h;
  p.pos.x += p.vel.x * h; p.pos.y += p.vel.y * h; p.pos.z += p.vel.z * h;
  p.age += h;
}

/** Height lost at a distance when launched level, in still air. */
export function dropAt(t: ShotTuning, distance: number): number {
  const p: ProjectileState = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: t.speed }, age: 0 };
  while (p.pos.z < distance && p.age < MAX_AGE) stepProjectile(p, t, { x: 0, z: 0 });
  return -p.pos.y;
}

/** Upward launch angle that brings the arc back to the sight line at the home distance. */
export function launchLift(t: ShotTuning, homeDistance: number, sightHeight: number): number {
  return Math.atan((dropAt(t, homeDistance) + sightHeight) / homeDistance);
}
