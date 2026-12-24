import { clamp } from '../core/math';
import { FORT, fortBase, fortLocal, fortShadow } from './castle';
import { currentLand, SHELF, shownHeight, shownNormal } from './terrain';

/** Wild predators of the far range. Speeds and points are gameplay values. */
export const BEASTS = {
  wolf: { points: 20, walk: 1.4, trot: 3.4, run: 11, reach: 1.3, body: 0.155, coat: 'fur', bold: 0.55, rest: 0.15 },
  hyena: { points: 18, walk: 1.3, trot: 3.2, run: 10, reach: 1.35, body: 0.165, coat: 'dots', bold: 0.5, rest: 0.2 },
  leopard: { points: 26, walk: 1.2, trot: 3, run: 12.5, reach: 1.6, body: 0.135, coat: 'spots', bold: 0.35, rest: 0.45 },
  lion: { points: 24, walk: 1.3, trot: 3.3, run: 11.5, reach: 2, body: 0.21, coat: 'fur', bold: 0.7, rest: 0.55 },
} as const;
export type BeastKind = keyof typeof BEASTS;
/** One round's animals. */
export const PACK: BeastKind[] = ['wolf', 'wolf', 'wolf', 'hyena', 'hyena', 'leopard', 'leopard', 'lion', 'lion'];
/** Loose parts: body, head with neck, tail, then the four legs. Bones as in tools/creatures/beasts.mjs. */
export const PARTS: readonly (readonly number[])[] = [[0, 1], [2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14, 15], [16, 17, 18]];

export interface Spot { x: number; z: number; d: number }
/** Bearing limits, degrees, and distances of the ground the animals use. */
const NEAREST = 165, FARTHEST = 600;
/** Flat enough to walk on, and beside or beyond the lane, never between the player and a scored target. */
export function roamable(x: number, z: number): boolean {
  if (z < 120 || (z < 345 && Math.abs(x) < 19)) return false; if (fortBase(currentLand())) { const p = fortLocal(x, z); if (Math.abs(p.x) < FORT.half + 5 && p.z > FORT.front - 6 && p.z < FORT.back + 12) return false; } return shownNormal(x, z, 1.5).y > 0.8;
}
/** True where an animal standing here shows above the ground in between. */
export function inSight(x: number, z: number): boolean {
  const d = Math.hypot(x, z), eye = shownHeight(0, 0) + 1.6, top = shownHeight(x, z) + 0.35, land = currentLand(); for (let q = 20; q < d - 5; q += q < 320 ? 8 : 14) { const f = q / d; if (Math.max(shownHeight(x * f, z * f) + 0.15, fortShadow(x * f, z * f, land)) > eye + (top - eye) * f) return false; } return true;
}
/** Every place the animals may stop. None indoors. */
export function spots(): Spot[] {
  const out: Spot[] = [], land = currentLand(), high = land === 6, side = high ? 25 : 21; if (land === 4 || land === 5) return out;
  for (let d = high ? SHELF.near : NEAREST; d <= (high ? 980 : FARTHEST); d += d < 340 ? 16 : 24) for (let a = -side; a <= side; a += Math.max(1.4, 640 / d)) { const r = (a * Math.PI) / 180, x = Math.sin(r) * d, z = Math.cos(r) * d; if (roamable(x, z) && inSight(x, z)) out.push({ x, z, d }); }
  return out;
}
/** Whether a straight walk between two places stays on good ground. */
export function passable(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6); for (let i = 1; i < n; i++) { const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n; if ((z < 340 && Math.abs(x) < 18) || shownNormal(x, z, 1.5).y < 0.77) return false; if (fortBase(currentLand())) { const p = fortLocal(x, z); if (Math.abs(p.x) < FORT.half + 3 && p.z > FORT.front - 4 && p.z < FORT.back + 10) return false; } } return true;
}
/** Distance from a segment a-b to a segment c-d, with how far along a-b the closest point lies. */
export function gap(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): { s: number; t: number; d: number } {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]] as const, w = [a[0] - c[0], a[1] - c[1], a[2] - c[2]] as const, dot = (p: readonly [number, number, number], q: readonly [number, number, number]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), det = A * C - B * B; let s = det > 1e-9 ? clamp((B * E - C * D) / det, 0, 1) : 0; const t = C > 1e-9 ? clamp((B * s + E) / C, 0, 1) : 0; s = A > 1e-9 ? clamp((B * t - D) / A, 0, 1) : 0;
  return { s, t, d: Math.hypot(w[0] + u[0] * s - v[0] * t, w[1] + u[1] * s - v[1] * t, w[2] + u[2] * s - v[2] * t) };
}
