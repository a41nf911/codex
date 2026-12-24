import { Noise2 } from '../core/rng';
import { clamp, lerp, smoothstep } from '../core/math';
import { terrace } from './castle';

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

export const PLACES = ['mountain', 'peaks', 'desert', 'dhofar', 'akhdar', 'night', 'indoor', 'arena'] as const;
export type PlaceId = (typeof PLACES)[number];
/** Shape of the land around the lane: 0 folded limestone, 1 dunes, 2 green rolling hills, 3 terraced highland, 4 indoor hall, 5 arena, 6 a high shelf over a gorge. The lane itself never changes, except that the last one has none. */
export type Land = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const LAND: Record<PlaceId, Land> = { mountain: 0, peaks: 6, desert: 1, dhofar: 2, akhdar: 3, night: 0, indoor: 4, arena: 5 };
/** Inside faces of the indoor hall. */
export const HALL = { half: 30, front: -17, back: 346 } as const;
/** Seating either side of the arena lane. */
export const STAND = { x: 31.5, front: -9, back: 175, rows: 14 } as const;
let land: Land = 0;
export function setLand(l: Land) { land = l; }
export function currentLand() { return land; }
/** Runs something as if the usual lane were there: its fixtures are built once and only hidden where there is none. */
export function onLane<T>(f: () => T): T { const was = land; land = 0; try { return f(); } finally { land = was; } }
/** The high shelf: how far it reaches from the firing line, and the nearest and farthest things to hit across the gorge. */
export const SHELF = { edge: 14, near: 420, far: 1250 } as const;
/** A rock shelf with the firing line on it, a deep gorge in front, and long broken slopes that climb to a ring of snowy ridges. */
function heights(x: number, z: number): number {
  const r = Math.hypot(x, z), floor = smoothstep(9, 20, r) * (0.3 * n.fbm(x * 0.035, z * 0.035, 3) + 0.09 * n.at(x * 0.22, z * 0.22)), ahead = Math.max(0, z), out = Math.hypot(x * 0.72, ahead) - SHELF.edge - 3 * n.at(x * 0.05, z * 0.05 + 7);
  const back = Math.max(0, -z - 17 - 3 * n.at(x * 0.09, 4)), behind = back > 0 ? 0.62 * back * smoothstep(0, 12, back) + 16 * n.fbm(x * 0.02, z * 0.02, 4) * smoothstep(0, 60, back) : 0; if (out <= 0) return floor + behind;
  const ridge = n.ridged(x * 0.0016 + 1.7, z * 0.0016 + 6.4, r > 900 ? 4 : 6), broad = 0.5 + 0.5 * n.fbm(x * 0.0013 + 21, z * 0.0013 - 9, 2);
  const climb = smoothstep(300, 1500, r); let far = -118 + 82 * smoothstep(200, 470, r) + 330 * climb * climb * 0.6 + 215 * climb + (30 + 250 * climb) * (ridge - 0.35) * (0.5 + broad) + 15 * n.fbm(x * 0.011, z * 0.011, 3) + 3.2 * n.fbm(x * 0.05, z * 0.05, 3);
  // Beds of rock end in ledges wide enough to stand on.
  const step = 26, tilt = far + 0.07 * x, f = tilt / step, k = Math.floor(f), ledge = (k + smoothstep(0.5, 0.94, f - k)) * step - (tilt - far); far = lerp(far, ledge, 0.62 * smoothstep(200, 420, r) * clamp(0.6 + n.at(x * 0.004, z * 0.004 + 3), 0, 1));
  // The rim breaks off in two steps.
  const fall = 0.32 * smoothstep(0, 16, out) + 0.68 * smoothstep(20, 150, out) * (0.9 + 0.1 * n.at(x * 0.03, z * 0.03)); return lerp(floor, far, Math.min(1, fall)) + behind * (1 - smoothstep(0, 90, ahead));
}

/** Wind-built dunes: long gentle windward faces and short steep lee faces, with smaller dunes riding on them. */
function dunes(x: number, z: number, dist: number): number {
  const wave = (u: number, lee: number) => { const t = u - Math.floor(u); return t < 1 - lee ? smoothstep(-0.12, 1, t / (1 - lee)) : 1 - smoothstep(0, 1.02, (t - 1 + lee) / lee); };
  const bend = 1.5 * n.at(x * 0.0021 + 3, z * 0.0021), big = wave((z * 0.72 - x * 0.35) / 255 + bend, 0.36), mid = wave((z * 0.5 + x * 0.62) / 96 + 1.3 * n.at(x * 0.006, z * 0.006 + 9), 0.38);
  const tall = 0.55 + 0.45 * n.fbm(x * 0.0017 + 11, z * 0.0017 - 4, 2);
  return (1 - Math.exp(-dist / 95)) * (13 + 74 * big * tall + 9 * mid * tall + 26 * (1 - Math.exp(-dist / 700))) + 0.5 * n.at(x * 0.03, z * 0.03) * smoothstep(0, 40, dist);
}
/** Soft green hills that rise to a plateau edge. */
function downs(x: number, z: number, dist: number): number {
  const roll = 0.5 + 0.5 * n.fbm(x * 0.0042 + 2, z * 0.0042 - 6, 4), big = 0.5 + 0.5 * n.fbm(x * 0.0013 - 3, z * 0.0013 + 8, 3);
  return (1 - Math.exp(-dist / 210)) * (34 + 120 * roll * (0.4 + big) + 150 * smoothstep(300, 1400, dist) * big) + smoothstep(0, 40, dist) * (2.6 * n.fbm(x * 0.028, z * 0.028, 3) + 1);
}

let stand: ((x: number, z: number) => number) | null = null;
/** Another ground in place of the range: the town of Tunnel Front. */
export function setGround(f: ((x: number, z: number) => number) | null) { stand = f; if (f) drawn = null; }
export function terrainHeight(x: number, z: number): number {
  if (stand) return stand(x, z); if (land === 6) return heights(x, z);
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

  if (land === 4) return Math.abs(x) > HALL.half + 5 || z > HALL.back + 10 || z < HALL.front - 10 ? h + 12 : h;
  if (land === 5) {
    const out = Math.abs(x) - STAND.x; if (out > 0 && out < STAND.rows * 1.4 && z > STAND.front && z < STAND.back) return h + out * 0.5;
    return h + 0.75 * downs(x, z, Math.max(0, dist - 60)) * smoothstep(0, 160, dist - 60);
  }
  if (dist > 0 && land && land < 3) return terrace(x, z, h + Math.max(land === 1 ? dunes(x, z, dist) : downs(x, z, dist), 0), land);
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
    if (land === 3) {
      // Farmed terraces near the village, limestone above them.
      const slope = 0.42 * dist * (0.75 + 0.5 * broad) + 7 * n.fbm(x * 0.012, z * 0.012, 3) * smoothstep(0, 40, dist), rise = 3.4, u = slope / rise, q = Math.floor(u), tread = (q + smoothstep(0.8, 1, u - q)) * rise;
      hill = lerp(Math.max(0, tread), hill * 0.8 + 20, smoothstep(105, 290, dist + 45 * n.at(x * 0.009, z * 0.009)));
    }
    h += Math.max(hill, land === 3 ? 0 : 0.2 * dist * (1 - m));
  }
  // The hillside fort stands on a levelled terrace.
  return terrace(x, z, h, land);
}

/** What a projectile meets: the ground, or the walls of the indoor hall, whose drawn ground stops short of them. */
export function solidHeight(x: number, z: number): number { return land === 4 && (Math.abs(x) > HALL.half || z > HALL.back || z < HALL.front) ? 15 : shownHeight(x, z); }
let drawn: ((x: number, z: number) => number) | null = null;
/** The terrain hands over the surface it really draws: far away its triangles are wide and cut across small bumps. */
export function setDrawn(f: ((x: number, z: number) => number) | null) { drawn = f; }
/** Height of the ground as seen. Far things stand on this and shots stop at it, so nothing floats or hides. */
export function shownHeight(x: number, z: number): number { return drawn && z > 165 ? drawn(x, z) : terrainHeight(x, z); }
export function shownNormal(x: number, z: number, e = 1.5): { x: number; y: number; z: number } { const dx = (shownHeight(x + e, z) - shownHeight(x - e, z)) / (2 * e), dz = (shownHeight(x, z + e) - shownHeight(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz); return { x: -dx / l, y: 1 / l, z: -dz / l }; }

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
  if (land === 6) return pad;
  const lane = smoothstep(4.2, 2.2, Math.abs(x + 15.5 + 2 * Math.sin(z * 0.018)) + wobble) * smoothstep(-6, 4, z) * smoothstep(318, 300, z);
  let bay = 0;
  for (const d of [25, 50, 75, 100, 150, 200, 300]) bay = Math.max(bay, smoothstep(3.6, 1.6, Math.abs(z - d) + wobble * 0.6) * smoothstep(21, 16, Math.abs(x)));
  return clamp(Math.max(pad, lane, bay), 0, 1);
}
