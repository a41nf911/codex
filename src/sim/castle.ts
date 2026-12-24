import { clamp, smoothstep, type Vec3 } from '../core/math';

/**
 * Plan of the hillside fort: where it stands, its solid parts and its openings.
 * Pure data and functions, shared by the ground, the renderer, the projectile
 * engine and the tests. The design is invented; it follows no real building.
 *
 * Local axes: x runs to the viewer's right along the front wall, y is up from
 * the terrace, z runs away from the firing line.
 */
export const FORT = { x: -43, z: 126, /** Half length and depth of the levelled terrace. */ half: 17.5, front: -11.5, back: 11 } as const;
export const FORT_YAW = Math.atan2(FORT.x, FORT.z);
const FORT_DIST = Math.hypot(FORT.x, FORT.z);
const S = Math.sin(FORT_YAW), C = Math.cos(FORT_YAW);

export const fortLocal = (x: number, z: number) => { const a = x - FORT.x, b = z - FORT.z; return { x: a * C - b * S, z: a * S + b * C }; };
export const fortWorld = (x: number, z: number) => ({ x: FORT.x + x * C + z * S, z: FORT.z - x * S + z * C });
/** Height of the terrace above the zero level, per land. Zero means this land has no fort. */
export const fortBase = (land: number) => [7.6, 6, 6, 6.2][land] ?? 0;

/** Levels the ground under the fort and eases it back into the slope. */
export function terrace(x: number, z: number, h: number, land: number): number {
  const base = fortBase(land); if (!base || x > -8 || x < -100 || z < 24 || z > FORT.z + 40) return h;
  // Hillside between the firing line and the fort is cut back, so the whole front can be seen.
  const r0 = Math.hypot(x, z), side = Math.max(0, (FORT_YAW - 0.165 - Math.atan2(x, z)) * r0), cap = 1.2 + (base - 1.7) * Math.min(1, r0 / (FORT_DIST - 10)) + 1.05 * side + 2.2 * Math.max(0, z - FORT.z + 6) + 0.5 * Math.sin(z * 0.19 + x * 0.1); if (h > cap) h = cap + (h - cap) * smoothstep(4, 22, side);
  const p = fortLocal(x, z), r = Math.max(0, p.x - FORT.half), l = Math.max(0, -p.x - FORT.half), f = Math.max(0, FORT.front - p.z), b = Math.max(0, p.z - FORT.back);
  const d = Math.hypot(r / 6, l / 13, f / 8, b / 14); return d >= 1 ? h : h + (base - h) * (1 - smoothstep(0, 1, d));
}

export interface Box { x: number; y: number; z: number; w: number; h: number; d: number }
export interface Drum { x: number; z: number; h: number; r0: number; r1: number }
export interface Opening { x: number; y: number; w: number; h: number; /** Height of the arch at the top. */ arch: number }
export const WALL = { half: 10.4, h: 6.2, z: -4.5, t: 1.1 } as const;
export const GATE = { half: 2.7, h: 8.3, z: -5.3, t: 2.4 } as const;
export const KEEP = { x: -1.2, half: 5.2, z: 4.6, d: 6.4, h: 14.8, t: 0.7 } as const;
export const TOWERS: Drum[] = [{ x: -12.8, z: -3.6, h: 10, r0: 3.7, r1: 3.1 }, { x: 12.8, z: -3.6, h: 8.4, r0: 3.5, r1: 2.95 }];
export const WINDOWS: Opening[] = [-7.7, -4.3, 4.3, 7.7].map((x) => ({ x, y: 2.1, w: 1.35, h: 2, arch: 0.5 }));
export const GATEWAY: Opening = { x: 0, y: 0, w: 2.9, h: 4, arch: 1.1 };
export const KEEP_WINDOWS: Opening[] = [-4.4, -1.2, 2].map((x) => ({ x, y: 10.7, w: 1.3, h: 1.9, arch: 0.45 }));

/** Splits a wall into solid blocks around its openings. */
export function pierced(x0: number, x1: number, h: number, z: number, t: number, holes: Opening[]): Box[] {
  const out: Box[] = [], put = (a: number, b: number, lo: number, hi: number) => { if (b - a > 1e-3 && hi - lo > 1e-3) out.push({ x: (a + b) / 2, y: (lo + hi) / 2, z, w: b - a, h: hi - lo, d: t }); }; let x = x0;
  for (const o of [...holes].sort((a, b) => a.x - b.x)) { const l = o.x - o.w / 2, r = o.x + o.w / 2; put(x, l, 0, h); put(l, r, 0, o.y); put(l, r, o.y + o.h, h); x = r; }
  put(x, x1, 0, h); return out;
}
/** Heavy masonry. Everything here is drawn and stops a shot. */
export const MASONRY: Box[] = [
  ...pierced(-WALL.half, -GATE.half, WALL.h, WALL.z, WALL.t, WINDOWS.slice(0, 2)), ...pierced(GATE.half, WALL.half, WALL.h, WALL.z, WALL.t, WINDOWS.slice(2)),
  ...pierced(-GATE.half, GATE.half, GATE.h, GATE.z, GATE.t, [GATEWAY]),
  ...pierced(KEEP.x - KEEP.half, KEEP.x + KEEP.half, KEEP.h, KEEP.z - KEEP.d / 2 + KEEP.t / 2, KEEP.t, KEEP_WINDOWS),
  ...[-1, 1].map((k): Box => ({ x: KEEP.x + k * (KEEP.half - KEEP.t / 2), y: KEEP.h / 2, z: KEEP.z + KEEP.t / 2, w: KEEP.t, h: KEEP.h, d: KEEP.d - KEEP.t })),
  { x: KEEP.x, y: KEEP.h / 2, z: KEEP.z + KEEP.d / 2 - KEEP.t / 2, w: KEEP.half * 2 - KEEP.t * 2, h: KEEP.h, d: KEEP.t }, { x: KEEP.x, y: KEEP.h - 0.75, z: KEEP.z, w: KEEP.half * 2 - KEEP.t * 2, h: 0.3, d: KEEP.d - KEEP.t * 2 },
  // Inner floor and back wall of the keep's upper room, so its windows look into shade.
  { x: KEEP.x, y: 10.0, z: KEEP.z, w: KEEP.half * 2 - KEEP.t * 2, h: 0.3, d: KEEP.d - KEEP.t * 2 },
  // Side walls run back to the slope.
  ...[-1, 1].map((k): Box => ({ x: k * 12.6, y: 2.4, z: 3.6, w: 0.9, h: 4.8, d: 10 })),
];
/** Teeth along the tops: position, base height and turn. */
export const TEETH: { x: number; y: number; z: number }[] = [
  ...[-9.6, -6.95, -5.1, -3.25, 3.25, 5.1, 6.95, 9.6].map((x) => ({ x, y: WALL.h, z: WALL.z - WALL.t / 2 + 0.24 })),
  ...[-2.25, -0.95, 0.95, 2.25].map((x) => ({ x, y: GATE.h, z: GATE.z - GATE.t / 2 + 0.24 })),
  ...[-4.75, -3.05, -1.02, 1.02, 3.05, 4.75].map((x) => ({ x: KEEP.x + x, y: KEEP.h, z: KEEP.z - KEEP.d / 2 + 0.24 })),
];
export const TOOTH = { w: 0.72, h: 1.02, d: 0.46 } as const;
/** Teeth around a tower. The gap in front faces the firing line. */
export const towerTeeth = (t: Drum) => Array.from({ length: 11 }, (_, i) => { const a = Math.PI + ((i + 0.5) / 11) * Math.PI * 2; return { x: t.x + Math.sin(a) * (t.r1 - 0.2), z: t.z + Math.cos(a) * (t.r1 - 0.2), a }; });
/** Stacked crates in the forecourt. */
export const CRATES: Box[] = [{ x: -6.6, y: 0.5, z: -8.3, w: 1, h: 1, d: 1 }, { x: -5.5, y: 0.45, z: -8.2, w: 0.9, h: 0.9, d: 0.9 }, { x: 6.9, y: 0.5, z: -8.5, w: 1, h: 1, d: 1 }, { x: 8, y: 0.42, z: -8.3, w: 0.84, h: 0.84, d: 0.84 }];
/** A part of the fort as it stands now. `cells` are the pieces it is split into once some of it is gone. */
export interface Block extends Box { wood: boolean; gone: boolean; cells: (Box & { live: boolean })[] | null }
export const BLOCKS: Block[] = [...MASONRY, ...TEETH.map((t) => ({ x: t.x, y: t.y + TOOTH.h / 2, z: t.z, w: TOOTH.w, h: TOOTH.h, d: TOOTH.d })), ...CRATES].map((b, i, l) => ({ ...b, wood: i >= l.length - CRATES.length, gone: false, cells: null }));
/** Present height of each tower. */
export const tops = TOWERS.map((t) => t.h);

export interface FortHit { at: Vec3; t: number; normal: Vec3; wood: boolean }
/** First solid part of the fort met between two points in world space. */
export function fortTest(a: Vec3, b: Vec3, land: number): FortHit | null {
  const base = fortBase(land); if (!base || Math.max(a.x, b.x) < FORT.x - 30 || Math.min(a.x, b.x) > FORT.x + 30 || Math.min(a.z, b.z) > FORT.z + 24 || Math.max(a.z, b.z) < FORT.z - 24 || Math.min(a.y, b.y) > base + 17) return null;
  const p = fortLocal(a.x, a.z), q = fortLocal(b.x, b.z), o = [p.x, a.y - base, p.z] as const, d = [q.x - p.x, b.y - a.y, q.z - p.z] as const; let best = 1.0001, n: [number, number, number] | null = null, wood = false;
  const enter = (k: Box) => {
    const c = [k.x, k.y, k.z] as const, e = [k.w / 2, k.h / 2, k.d / 2] as const; let t0 = -Infinity, t1 = Infinity, ax = 0;
    for (let j = 0; j < 3; j++) { const D = d[j]!, O = o[j]! - c[j]!; if (Math.abs(D) < 1e-9) { if (Math.abs(O) > e[j]!) return false; continue; } let u = (-e[j]! - O) / D, v = (e[j]! - O) / D; if (u > v) [u, v] = [v, u]; if (u > t0) { t0 = u; ax = j; } t1 = Math.min(t1, v); if (t0 > t1) return false; }
    axis = ax; from = t0; return t1 >= 0 && t0 < best;
  };
  let axis = 0, from = 0; const strike = (k: Box, w: boolean) => { if (!enter(k) || from < 0) return; best = from; n = [0, 0, 0]; n[axis] = -Math.sign(d[axis]!); wood = w; };
  for (const k of BLOCKS) { if (k.gone) continue; if (!k.cells) strike(k, k.wood); else if (enter(k)) for (const c of k.cells) if (c.live) strike(c, k.wood); }
  for (const [i, k] of TOWERS.entries()) {
    const h = tops[i]!;
    // The taper is followed by using the radius at the height where the path meets the drum.
    let r = k.r0, t = 2; const x = o[0] - k.x, z = o[2] - k.z, A = d[0] * d[0] + d[2] * d[2]; if (A < 1e-12) continue;
    for (let i = 0; i < 3; i++) { const B = x * d[0] + z * d[2], disc = B * B - A * (x * x + z * z - r * r); if (disc < 0) { t = 2; break; } t = (-B - Math.sqrt(disc)) / A; r = k.r0 + (k.r1 - k.r0) * clamp((o[1] + d[1] * t) / k.h, 0, 1); }
    const y = o[1] + d[1] * t; if (t >= 0 && t < best && y > -2 && y < h) { best = t; n = [(x + d[0] * t) / r, 0, (z + d[2] * t) / r]; wood = false; }
    const f = d[1] < -1e-6 ? (h - o[1]) / d[1] : 2; if (f >= 0 && f < best && Math.hypot(x + d[0] * f, z + d[2] * f) < k.r1) { best = f; n = [0, 1, 0]; wood = false; }
  }
  if (!n) return null; const [nx, ny, nz] = n as [number, number, number];
  return { at: { x: a.x + (b.x - a.x) * best, y: a.y + (b.y - a.y) * best, z: a.z + (b.z - a.z) * best }, t: best, normal: { x: nx * C + nz * S, y: ny, z: -nx * S + nz * C }, wood };
}
/** Height of the highest flat top below a point, or -Infinity. Falling pieces land on it. */
export function fortFloor(x: number, y: number, z: number, land: number): number {
  const base = fortBase(land); if (!base || Math.abs(x - FORT.x) > 24 || Math.abs(z - FORT.z) > 22) return -Infinity; const p = fortLocal(x, z), h = y - base; let top = -Infinity;
  const over = (k: Box) => { const t = k.y + k.h / 2; if (t > top && t < h + 0.35 && Math.abs(p.x - k.x) < k.w / 2 && Math.abs(p.z - k.z) < k.d / 2) top = t; };
  for (const k of BLOCKS) if (k.gone) continue; else if (k.cells) { if (Math.abs(p.x - k.x) < k.w / 2 && Math.abs(p.z - k.z) < k.d / 2) for (const c of k.cells) if (c.live) over(c); } else over(k); TOWERS.forEach((k, i) => { const y = tops[i]!; if (y > top && y < h + 0.35 && Math.hypot(p.x - k.x, p.z - k.z) < k.r1) top = y; });
  return base + top;
}
/** Rough outline height for checking lines of sight past the fort. */
export function fortShadow(x: number, z: number, land: number): number {
  const base = fortBase(land); if (!base) return -Infinity; const p = fortLocal(x, z); if (Math.abs(p.x) > 16.8 || p.z < -8 || p.z > 9) return -Infinity;
  return base + (Math.abs(p.x - KEEP.x) < KEEP.half + 0.5 ? 16.4 : 11.6);
}

export type PostMove = 'rise' | 'left' | 'right' | 'cross' | 'climb';
export interface Post { id: string; /** Foot of the board in local axes. */ x: number; y: number; z: number; move: PostMove; size: number; look: 0 | 1 | 2 | 3; points: number }
const wz = WALL.z + WALL.t / 2 + 0.25;
/** Where the painted boards hide. */
export const POSTS: Post[] = [
  { id: 'th0', x: WINDOWS[0]!.x, y: 2.1, z: wz, move: 'rise', size: 1.5, look: 0, points: 14 }, { id: 'th1', x: WINDOWS[1]!.x, y: 2.1, z: wz, move: 'left', size: 1.5, look: 2, points: 14 },
  { id: 'th2', x: WINDOWS[2]!.x, y: 2.1, z: wz, move: 'right', size: 1.5, look: 1, points: 14 }, { id: 'th3', x: WINDOWS[3]!.x, y: 2.1, z: wz, move: 'rise', size: 1.5, look: 3, points: 14 },
  { id: 'th4', x: 0, y: 0.35, z: GATE.z + GATE.t / 2 + 1.75, move: 'cross', size: 1.7, look: 0, points: 20 },
  { id: 'th5', x: -8.3, y: WALL.h, z: WALL.z + 0.2, move: 'rise', size: 1.6, look: 1, points: 15 }, { id: 'th6', x: 8.3, y: WALL.h, z: WALL.z + 0.2, move: 'rise', size: 1.6, look: 2, points: 15 },
  { id: 'th7', x: 0, y: GATE.h, z: GATE.z + 0.2, move: 'rise', size: 1.65, look: 3, points: 16 },
  { id: 'th8', x: TOWERS[0]!.x, y: TOWERS[0]!.h, z: TOWERS[0]!.z - 1.9, move: 'rise', size: 1.65, look: 0, points: 18 }, { id: 'th9', x: TOWERS[1]!.x, y: TOWERS[1]!.h, z: TOWERS[1]!.z - 1.8, move: 'rise', size: 1.65, look: 1, points: 18 },
  { id: 'th10', x: KEEP_WINDOWS[0]!.x, y: 10.7, z: KEEP.z - KEEP.d / 2 + KEEP.t + 0.2, move: 'left', size: 1.42, look: 3, points: 18 }, { id: 'th11', x: KEEP_WINDOWS[1]!.x, y: 10.7, z: KEEP.z - KEEP.d / 2 + KEEP.t + 0.2, move: 'rise', size: 1.42, look: 2, points: 18 }, { id: 'th12', x: KEEP_WINDOWS[2]!.x, y: 10.7, z: KEEP.z - KEEP.d / 2 + KEEP.t + 0.2, move: 'right', size: 1.42, look: 0, points: 18 },
  { id: 'th13', x: 6, y: 0.9, z: WALL.z - WALL.t / 2 - 0.36, move: 'climb', size: 1.5, look: 1, points: 20 },
  { id: 'th14', x: -6.1, y: 0.55, z: -7.5, move: 'rise', size: 1.5, look: 2, points: 14 }, { id: 'th15', x: 7.5, y: 0.5, z: -7.6, move: 'rise', size: 1.5, look: 3, points: 14 },
];
/** What a post stands on: a point in the masonry, or a tower by number. */
export const footing = (p: Post): [number, number, number] | number | null => { const t = TOWERS.findIndex((k) => k.x === p.x); if (t >= 0) return t; if (p.z > 0) return [p.x, 10.4, KEEP.z - KEEP.d / 2 + KEEP.t / 2]; if (p.move === 'cross') return [0, 5, GATE.z]; if (p.y >= GATE.h) return [0, GATE.h - 0.3, GATE.z]; if (p.move === 'climb') return [p.x, WALL.h - 0.4, WALL.z]; return p.y >= WALL.h ? [p.x, WALL.h - 0.4, WALL.z] : p.y > 1 ? [p.x, 1, WALL.z] : null; };
/** The bit of wall beside the window that a post hides behind. */
export const cover = (p: Post): [number, number, number] | null => (p.move === 'left' || p.move === 'right' ? [p.x + (p.move === 'left' ? -1.1 : 1.1), p.y + 0.9, p.z > 0 ? KEEP.z - KEEP.d / 2 + KEEP.t / 2 : WALL.z] : null);
/** Powder drums in the forecourt. */
export const FORT_DRUMS: [number, number][] = [[-3.9, -7.6], [3.8, -7.9], [9.4, -7.7]];
