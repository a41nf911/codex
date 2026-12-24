import { clamp } from '../core/math';
import { currentLand, RANGE } from '../sim/terrain';

/** Eye height for standing, seated and prone views, metres. */
export const STANCES = [1.64, 1.18, 0.44] as const;
export const STANCE_SWAY = [1, 0.5, 0.2] as const;
export const STANCE_SPEED = [1, 0, 0.22] as const;
const POSTS: [number, number, number][] = [[-4.7, -3.3, 0.3], [4.7, -3.3, 0.3], [-4.7, 1.35, 0.3], [4.7, 1.35, 0.3], [2.9, -0.75, 0.4], [-2.7, -1.2, 0.4], [4.3, 27, 1.0]];
const BOXES: [number, number, number, number][] = [[0.62, 2.88, 0.45, 1.45], [-6.95, -6.05, -4.8, 4.8], [6.05, 6.95, -4.8, 4.8]];

/** Keeps the player inside the walkable area and out of solid furniture. */
export function constrain(x: number, z: number): [number, number] {
  x = clamp(x, RANGE.walk.minX, RANGE.walk.maxX); z = clamp(z, RANGE.walk.minZ, currentLand() === 6 ? 8 : RANGE.walk.maxZ);
  for (const [px, pz, r] of POSTS) { const d = Math.hypot(x - px, z - pz); if (d < r) { const k = r / Math.max(d, 1e-4); x = px + (x - px) * k; z = pz + (z - pz) * k; } }
  const m = 0.24;
  for (const [x0, x1, z0, z1] of BOXES) if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) { const d = [x - (x0 - m), x1 + m - x, z - (z0 - m), z1 + m - z], i = d.indexOf(Math.min(...d)); if (i === 0) x = x0 - m; else if (i === 1) x = x1 + m; else if (i === 2) z = z0 - m; else z = z1 + m; }
  return [x, z];
}
export const underRoof = (x: number, z: number) => Math.abs(x) < 5 && z > -3.7 && z < 1.9;
export const onSlab = (x: number, z: number) => Math.abs(x) < 5.2 && z > -3.7 && z < 1.9;
