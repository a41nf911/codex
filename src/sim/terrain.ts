import { Noise2 } from '../core/rng';
import { clamp, lerp, smoothstep } from '../core/math';

/**
 * Shape of the Oman Mountain Range map: a gravel wadi floor running down
 * range (+Z) between stratified limestone slopes, closed by a high ridge.
 * Pure functions, so the renderer, the projectile engine and the tests all
 * read the same ground.
 */
export const RANGE = {
  /** Far end of the flat floor, metres from the firing line. */
  length: 335,
  halfWidth: 27,
  /** Area the player may walk in. */
  walk: { minX: -24, maxX: 24, minZ: -14, maxZ: 312 },
} as const;

const n = new Noise2(7411);

export function terrainHeight(x: number, z: number): number {
  const bend = 14 * Math.sin(z * 0.006) * smoothstep(380, 760, z);
  const half = RANGE.halfWidth + 0.03 * Math.max(z, 0) + 5 * n.at(z * 0.021, 3.7) * smoothstep(20, 70, z);
  const side = Math.max(0, Math.abs(x - bend) - half);
  const end = Math.max(0, z - RANGE.length);
  const back = Math.max(0, -z - 42);
  const dist = Math.sqrt(side * side + end * end * 0.8 + back * back * 0.35);

  // Wadi floor: nearly level around the firing line, rising slightly down range.
  const pad = smoothstep(13, 34, Math.hypot(x, z * 1.1));
  let h = 0.016 * Math.max(0, z - 16) + pad * (0.32 * n.fbm(x * 0.035, z * 0.035, 3) + 0.09 * n.at(x * 0.22, z * 0.22));

  // Earth backstop at the end of the lane.
  const berm = Math.exp(-(((z - 326) / 7) ** 2)) * smoothstep(40, 28, Math.abs(x));
  h += berm * (5.2 + 0.7 * n.at(x * 0.12, 9));

  if (dist > 0) {
    const m = smoothstep(0, 150, dist);
    const ridge = n.ridged(x * 0.00185 + 4.2, z * 0.00185 - 1.3, z > 900 ? 4 : 6);
    const broad = 0.5 + 0.5 * n.fbm(x * 0.0011 - 8, z * 0.0011 + 5, 2);
    const reach = 1 - Math.exp(-dist / 310);
    const far = lerp(1, 1.3, smoothstep(700, 1900, z));
    let hill = reach * (55 + 390 * ridge * (0.45 + 0.75 * broad)) * far;
    hill += smoothstep(0, 45, dist) * (4.5 * n.fbm(x * 0.03, z * 0.03, 4) + 2.2);
    // Bedded strata: soften the slope into ledges, tilted like folded limestone.
    const tilt = hill + 0.16 * x + 0.05 * z, step = 15;
    const f = tilt / step, k = Math.floor(f), t = f - k;
    const ledge = (k + smoothstep(0.42, 0.9, t)) * step - (tilt - hill);
    hill = lerp(hill, ledge, 0.5 * m * clamp(0.35 + n.at(x * 0.006, z * 0.006), 0, 1));
    h += Math.max(hill, 0.2 * dist * (1 - m));
  }
  return h;
}

export function terrainNormal(x: number, z: number, e = 0.5): { x: number; y: number; z: number } {
  const dx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const dz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz);
  return { x: -dx / l, y: 1 / l, z: -dz / l };
}

/** 0..1: how much raked range gravel covers the floor here. */
export function gravelMask(x: number, z: number): number {
  const wobble = 1.6 * n.at(x * 0.11, z * 0.09);
  const pad = smoothstep(11, 7.5, Math.hypot(x * 0.8, z + 1.5) + wobble);
  const lane = smoothstep(4.2, 2.2, Math.abs(x + 15.5 + 2 * Math.sin(z * 0.018)) + wobble) * smoothstep(-6, 4, z) * smoothstep(318, 300, z);
  let bay = 0;
  for (const d of [25, 50, 75, 100, 150, 200, 300]) bay = Math.max(bay, smoothstep(3.6, 1.6, Math.abs(z - d) + wobble * 0.6) * smoothstep(21, 16, Math.abs(x)));
  return clamp(Math.max(pad, lane, bay), 0, 1);
}
