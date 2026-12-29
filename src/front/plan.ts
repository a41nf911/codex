import { Noise2, Rng } from '../core/rng';
import { clamp, lerp, smoothstep, type Vec3 } from '../core/math';

/**
 * Plan of the Ruined District: an invented quarter of an invented city, and the
 * tunnels below it. Pure data and functions shared by the drawing, walking,
 * sight, shots and tests. Metres; x east, z north, y up, street level near 0.
 *
 * The tunnels are game corridors with no relation to any real work.
 */
export type Mat = 'render' | 'cinder' | 'cast' | 'rubble' | 'rust' | 'armour' | 'planks' | 'sack';
/** A solid block: stops feet, sight and shots. `hp` marks those that a burst can break. */
export interface Solid { id: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; mat: Mat; live: boolean; hp?: number; /** Drawn by something else than the wall sheets. */ own?: string; /** Which wall or floor it belongs to. */ sheet?: number; /** Added during a round, when a wall was broken. */ late?: boolean }
/** A flat wall or floor made of square cells, some of them missing. Axis is the direction it faces. */
export interface Sheet { axis: 'x' | 'y' | 'z'; at: number; t: number; u: number; v: number; s: number; nu: number; nv: number; /** 0 hole, 1 whole, 2 bare block. */ cell: Uint8Array; /** Holes made by damage: their edges are drawn torn. */ torn: Uint8Array; mat: Mat; tint: number; /** House it belongs to, what it is there, and which storey it closes above or stands on. */ of?: number; role?: 'n' | 's' | 'e' | 'w' | 'floor' | 'inner'; f?: number; /** Cells that never fall: round the stairs, so roofs can always be reached. */ fast?: Uint8Array }
/** A sloped way up: height runs from `a` at the low side of its axis to `b` at the high side. */
export interface Ramp { x0: number; z0: number; x1: number; z1: number; axis: 'x' | 'z'; a: number; b: number }
export interface House { name: string; x0: number; z0: number; x1: number; z1: number; floors: number; ruin: number; tint: number }
export interface Exit { id: string; x: number; z: number; /** Yaw the player faces on arrival. */ yaw: number; kind: 'ladder' | 'ramp'; top: number }
export interface Leg { a: Vec3; b: Vec3; /** Half width. */ w: number; h: number }

export const TOWN = { x: 61, z: 46 } as const;
export const DEEP = -5.2;
export const STOREY = 3.5;
const noise = new Noise2(4021);

export const HOUSES: House[] = [
  { name: 'A', x0: -57, z0: 9, x1: -43, z1: 22, floors: 3, ruin: 0.2, tint: 0 }, { name: 'B', x0: -39, z0: 9, x1: -20, z1: 21, floors: 4, ruin: 0.14, tint: 1 },
  { name: 'C', x0: -57, z0: 26, x1: -41, z1: 41, floors: 2, ruin: 0.75, tint: 2 }, { name: 'D', x0: -36, z0: 26, x1: -21, z1: 40, floors: 3, ruin: 0.45, tint: 3 },
  { name: 'E', x0: 20, z0: 9, x1: 35, z1: 21, floors: 3, ruin: 0.22, tint: 3 }, { name: 'F', x0: 39, z0: 9, x1: 57, z1: 20, floors: 2, ruin: 0.55, tint: 0 },
  { name: 'G', x0: 27, z0: 27, x1: 47, z1: 42, floors: 2, ruin: 0.05, tint: 4 }, { name: 'H', x0: 50, z0: 25, x1: 60, z1: 43, floors: 3, ruin: 0.3, tint: 1 },
  { name: 'I', x0: -57, z0: -22, x1: -42, z1: -9, floors: 3, ruin: 0.3, tint: 3 }, { name: 'J', x0: -38, z0: -20, x1: -21, z1: -9, floors: 2, ruin: 0.5, tint: 2 },
  { name: 'K', x0: -57, z0: -42, x1: -40, z1: -27, floors: 4, ruin: 0.15, tint: 0 }, { name: 'L', x0: -36, z0: -42, x1: -20, z1: -25, floors: 1, ruin: 0.9, tint: 1 },
  { name: 'M', x0: 20, z0: -21, x1: 37, z1: -9, floors: 4, ruin: 0.2, tint: 1 }, { name: 'N', x0: 41, z0: -22, x1: 58, z1: -9, floors: 2, ruin: 0.55, tint: 3 },
  { name: 'O', x0: 20, z0: -42, x1: 35, z1: -26, floors: 2, ruin: 0.5, tint: 0 }, { name: 'P', x0: 39, z0: -42, x1: 58, z1: -27, floors: 3, ruin: 0.25, tint: 2 },
  { name: 'Q', x0: -13, z0: -42, x1: 13, z1: -21, floors: 2, ruin: 0.6, tint: 4 }, { name: 'R', x0: -13, z0: 21, x1: 13, z1: 37, floors: 3, ruin: 0.35, tint: 2 },
];
export const house = (n: string) => HOUSES.find((h) => h.name === n)!;
/** Ways between the tunnels and the town. */
export const EXITS: Exit[] = [
  { id: 'tailor', x: -24.5, z: 13, yaw: Math.PI, kind: 'ladder', top: 0.12 }, { id: 'yard', x: -23, z: -38, yaw: Math.PI / 2, kind: 'ramp', top: 0.12 }, { id: 'pharmacy', x: 24.5, z: -17, yaw: 0, kind: 'ladder', top: 0.12 },
  { id: 'bakery', x: 31.5, z: 17, yaw: Math.PI, kind: 'ladder', top: 0.12 }, { id: 'school', x: 8.5, z: -37, yaw: 0, kind: 'ladder', top: 0.12 }, { id: 'garage', x: -53, z: 39, yaw: 0, kind: 'ramp', top: 0.12 },
  { id: 'cinema', x: 43.5, z: -38, yaw: 0, kind: 'ladder', top: 0.12 }, { id: 'depot', x: 54.5, z: 39, yaw: Math.PI, kind: 'ladder', top: 0.12 }, { id: 'library', x: -8.5, z: 33, yaw: Math.PI, kind: 'ladder', top: 0.12 },
];
const P: Record<string, [number, number]> = {
  base: [-30, -14], west: [-24.5, -14], tailor: [-24.5, 13], north: [-24.5, 23.5], yard0: [-34, -14], yard1: [-34, -38], garage0: [-53, 23.5], garage1: [-53, 28], library0: [-8.5, 23.5], library: [-8.5, 33], mid: [17, 23.5], bakery0: [31.5, 23.5], bakery: [31.5, 17],
  depot0: [54.5, 23.5], depot: [54.5, 39], cross: [0, -14], east: [17, -14], pharm0: [24.5, -14], pharmacy: [24.5, -17], school0: [0, -32], school1: [8.5, -32], school: [8.5, -37], stores: [38, -14], cinema0: [38, -32], cinema1: [43.5, -32], cinema: [43.5, -38],
};
const JOIN = 'base-west west-tailor tailor-north base-yard0 yard0-yard1 north-garage0 garage0-garage1 north-library0 library0-library library0-mid mid-bakery0 bakery0-bakery bakery0-depot0 depot0-depot west-cross cross-east east-pharm0 pharm0-pharmacy cross-school0 school0-school1 school1-school pharm0-stores stores-cinema0 cinema0-cinema1 cinema1-cinema mid-east'.split(' ');
const deep = (n: string): Vec3 => ({ x: P[n]![0], y: DEEP, z: P[n]![1] });
export const NODES = P;
export const LINKS = JOIN.map((j) => j.split('-') as [string, string]);
export const LEGS: Leg[] = [
  ...LINKS.map(([a, b]) => ({ a: deep(a), b: deep(b), w: 0.92, h: 2.2 })),
  { a: deep('yard1'), b: { x: -23, y: 0.1, z: -38 }, w: 0.95, h: 2.3 }, { a: deep('garage1'), b: { x: -53, y: 0.1, z: 39 }, w: 0.95, h: 2.3 },
];
/** Shortest way through the tunnels to an exit: the corners still ahead, and the distance left. */
export function tunnelWay(x: number, z: number, exit: string): { way: [number, number][]; m: number } {
  const end = P[exit] ? exit : `${exit}1`, far = new Map<string, number>([[end, 0]]), open = [end]; while (open.length) { const n = open.shift()!, a = P[n]!, d = far.get(n)!; for (const [p, q] of LINKS) { const o = p === n ? q : q === n ? p : ''; if (!o) continue; const b = P[o]!, k = d + Math.hypot(a[0] - b[0], a[1] - b[1]); if (k < (far.get(o) ?? 1e9)) { far.set(o, k); open.push(o); } } }
  let side = 1e9, from = end; for (const [p, q] of LINKS) { const a = P[p]!, b = P[q]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = clamp(((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (l * l), 0, 1), off = Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - z); if (off < side - 0.01) { side = off; from = far.get(p)! + t * l < far.get(q)! + (1 - t) * l ? p : q; } }
  const way: [number, number][] = [P[from]!]; for (let n = from; n !== end;) { const at = P[n]!, d = far.get(n)!, link = LINKS.find(([p, q]) => { const o = p === n ? q : q === n ? p : ''; return o && Math.abs(far.get(o)! + Math.hypot(P[o]![0] - at[0], P[o]![1] - at[1]) - d) < 0.01; }); if (!link) break; n = link[0] === n ? link[1] : link[0]; way.push(P[n]!); }
  if (end !== exit) { const e = EXITS.find((q) => q.id === exit)!; way.push([e.x, e.z]); } while (way.length > 1 && Math.hypot(way[0]![0] - x, way[0]![1] - z) < 1.7) way.shift();
  let m = 0, px = x, pz = z; for (const [a, b] of way) { m += Math.hypot(a - px, b - pz); px = a; pz = b; } return { way, m };
}
export interface Room { id: string; x: number; z: number; w: number; d: number; h: number }
/** Half sizes. */
export const ROOMS: Room[] = [{ id: 'base', x: -30, z: -14, w: 4, d: 3, h: 2.6 }, { id: 'stores', x: 38, z: -14, w: 2.8, d: 2.4, h: 2.5 }, { id: 'library0', x: -8.5, z: 23.5, w: 2.4, d: 2, h: 2.5 }];
/** Openings in the ground above the two slopes. */
export const CUTS = [{ x0: -28.3, z0: -38.95, x1: -23, z1: -37.05 }, { x0: -53.95, z0: 33.7, x1: -52.05, z1: 39 }];
const inCut = (x: number, z: number) => CUTS.some((c) => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1);

/** Rubble heaps and craters: centre, reach, height. */
const HEAPS: [number, number, number, number][] = [
  [-40, 24, 6, 1.5], [-49, 24.4, 4, 0.9], [-30, -23, 5.5, 1.3], [-19, -31, 4.5, 1.5], [14.5, -30, 4.5, 1.7], [-14.6, -36, 4, 1.4], [38, 12, 4, 1.4], [38.6, -16, 4.5, 1.5], [48.5, -8, 5, 1.1], [27, -24, 5, 1.2], [-20.5, 33, 3.6, 1.3], [16, 33, 4, 1.4], [61, 0, 7, 2.9], [-61, 2, 7, 2.9], [0, 46, 7, 2.8], [2, -46, 7, 2.8], [-60, 24, 4, 2.4], [61, 22.6, 4, 2.4], [-60, -24.5, 4, 2.6], [61, -24.5, 4, 2.6], [-38, 44, 4, 2.4], [24, 45, 5, 2.6], [-38, -45, 4, 2.6], [37, -45, 4, 2.6], [17, -45, 5, 2.6], [-17, -45, 4, 2.6], [-18, 45, 5, 2.6],
  [-9, 9, 3.4, -0.55], [11, -9, 4, -0.7], [-33, 3, 2.6, -0.4], [34, -3.4, 2.8, -0.45], [3, 18, 2.4, -0.4], [9, 9, 3, 0.7], [-12, -12, 2.6, 0.6],
];
/** Height of the streets, yards and heaps. */
export function land(x: number, z: number): number {
  let h = 0.05 * noise.at(x * 0.31, z * 0.31), up = 0; for (const [a, b, r, k] of HEAPS) { const d = Math.hypot(x - a, z - b) / r; if (d < 1) { const f = (1 - d * d) ** 1.6 * k * (0.8 + 0.34 * noise.at(x * 0.7 + a, z * 0.7)); if (k > 0) up = Math.max(up, f); else h += f; } }
  for (const b of HOUSES) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) { const e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z); return Math.max(0.1, up * (1 - smoothstep(0, 2.4, e))); }
  return h + up;
}
/** How broken the surface is, and how much of it is earth, 0..1. */
export const litter = (x: number, z: number) => { let k = 0; for (const [a, b, r, h] of HEAPS) k = Math.max(k, smoothstep(1.35, 0.55, Math.hypot(x - a, z - b) / r) * Math.min(1, Math.abs(h) + 0.4)); for (const b of HOUSES) { const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); if (d > 0) k = Math.max(k, smoothstep(2.6, 0.2, d) * (0.35 + b.ruin * 0.7)); } return clamp(k + 0.28 * noise.at(x * 0.4, z * 0.4), 0, 1); };
export const earth = (x: number, z: number) => { const road = Math.min(Math.abs(z) - 5.2, Math.abs(x) - 4.4), sq = Math.max(Math.abs(x), Math.abs(z)) - 14; return smoothstep(-0.4, 1, Math.min(road, sq) + 0.8 * noise.at(x * 0.5, z * 0.5)); };

/* ---------- Tunnels ---------- */
const wob = (x: number, z: number): [number, number] => [0.42 * noise.at(x * 0.17 + 40, z * 0.17), 0.42 * noise.at(x * 0.17 - 60, z * 0.17 + 20)];
/** Signed distance to the walls on the level, negative inside, with the floor and the roof there. Exits stay true to the plan, everything else wanders a little. */
export function bore(px: number, pz: number, py = DEEP): { d: number; floor: number; h: number } {
  let far = 9; for (const e of EXITS) far = Math.min(far, Math.hypot(e.x - px, e.z - pz)); const c = CUTS.reduce((m, q) => Math.min(m, Math.hypot(Math.max(q.x0 - px, 0, px - q.x1), Math.max(q.z0 - pz, 0, pz - q.z1))), 9), k = smoothstep(0.8, 4, Math.min(far, c)), w = wob(px, pz), x = px + w[0] * k, z = pz + w[1] * k; let d = 9, floor = DEEP, h = 2.2;
  for (const l of LEGS) { const dx = l.b.x - l.a.x, dz = l.b.z - l.a.z, t = clamp(((x - l.a.x) * dx + (z - l.a.z) * dz) / (dx * dx + dz * dz), 0, 1), fy = lerp(l.a.y, l.b.y, t); if (Math.abs(fy - py) > 3.4) continue; const e = Math.hypot(x - l.a.x - dx * t, z - l.a.z - dz * t) - l.w; if (e < d) { d = e; floor = fy; h = l.h; } }
  for (const r of ROOMS) { if (py > DEEP + 3) break; const qx = Math.abs(x - r.x) - r.w, qz = Math.abs(z - r.z) - r.d, e = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); if (e < d) { d = e; floor = DEEP; h = r.h; } } return { d, floor, h };
}
/** Signed distance inside the hollow in all directions: straight sides, rounded roof, dug unevenly. */
export function hollow(x: number, y: number, z: number): number {
  const b = bore(x, z, y - 0.9), r = 0.75, up = y - (b.floor + b.h - r), side = b.d, rough = 0.1 * noise.at((x + z) * 1.1, y * 1.3 + x * 0.4) + 0.05 * noise.at((x - z) * 2.7, y * 2.7);
  const arch = up > 0 ? Math.hypot(Math.max(side + r, 0), up) - r + Math.min(side + r, 0) * 0.35 : side; let d = Math.max(arch, b.floor - y); if (side < 0 && y < b.floor + 0.3) d = Math.max(side, b.floor - y);
  for (const e of EXITS) if (e.kind === 'ladder' && y > DEEP - 0.5) { const s = Math.max(Math.abs(x - e.x), Math.abs(z - e.z)) - 0.62; d = Math.min(d, Math.max(s, y - 0.4, DEEP - y)); } return d + (y > b.floor + 0.25 ? rough : 0);
}

/* ---------- Building the blocks ---------- */
export interface Prop { kind: 'crate' | 'drum' | 'bags' | 'block' | 'car' | 'pole' | 'tank' | 'table' | 'shelf' | 'bunk'; x: number; y: number; z: number; yaw: number; size: number; solid: number }
export interface Plan { solids: Solid[]; sheets: Sheet[]; ramps: Ramp[]; props: Prop[] }

function makeSheet(axis: Sheet['axis'], at: number, t: number, u: number, v: number, s: number, nu: number, nv: number, mat: Mat, tint: number): Sheet { return { axis, at, t, u, v, s, nu, nv, cell: new Uint8Array(nu * nv).fill(1), torn: new Uint8Array(nu * nv), mat, tint }; }
const clear = (s: Sheet, i0: number, j0: number, i1: number, j1: number) => { for (let j = Math.max(0, j0); j < Math.min(s.nv, j1); j++) for (let i = Math.max(0, i0); i < Math.min(s.nu, i1); i++) s.cell[j * s.nu + i] = 0; };
/** A ragged hole. Cells just outside it lose their plaster. */
function blast(s: Sheet, u: number, v: number, r: number, seed: number) {
  for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) { const x = (i + 0.5) * s.s - u, y = (j + 0.5) * s.s - v, a = Math.atan2(y, x), q = Math.hypot(x, y) / (r * (0.78 + 0.35 * noise.at(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6))), k = j * s.nu + i; if (q < 1 && s.cell[k]) { s.cell[k] = 0; s.torn[k] = 1; } else if (q < 1.75 && s.cell[k]) s.cell[k] = 2; }
}
/** Covers the whole cells of a sheet with as few blocks as a simple sweep finds. */
function blocks(s: Sheet, out: (u0: number, v0: number, u1: number, v1: number) => void) {
  const seen = new Uint8Array(s.nu * s.nv); for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) { if (seen[j * s.nu + i] || !s.cell[j * s.nu + i]) continue; let w = 1, h = 1; const free = (a: number, b: number) => !seen[b * s.nu + a] && !!s.cell[b * s.nu + a]; while (i + w < s.nu && free(i + w, j)) w++; grow: while (j + h < s.nv) { for (let a = i; a < i + w; a++) if (!free(a, j + h)) break grow; h++; } for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) seen[b * s.nu + a] = 1; out(s.u + i * s.s, s.v + j * s.s, s.u + (i + w) * s.s, s.v + (j + h) * s.s); }
}

/** Corners in the world of a rectangle on a sheet. */
const span = (s: Sheet, u0: number, v0: number, u1: number, v1: number): [[number, number, number], [number, number, number]] => (s.axis === 'y' ? [[u0, s.at, v0], [u1, s.at + s.t, v1]] : s.axis === 'x' ? [[s.at, v0, u0], [s.at + s.t, v1, u1]] : [[u0, v0, s.at], [u1, v1, s.at + s.t]]);

/** Where people walk in: wall side and distance along it. Every house gets at least two ways in. */
const DOORS: Record<string, [('n' | 's' | 'e' | 'w'), number][]> = {
  A: [['s', 5], ['e', 6]], B: [['s', 4], ['s', 13], ['n', 9]], C: [['s', 9], ['e', 5]], D: [['w', 6], ['s', 9], ['e', 8]], E: [['s', 6], ['w', 5], ['n', 4]], F: [['s', 4], ['s', 12], ['w', 5]], G: [['s', 9], ['w', 7]], H: [['w', 4], ['w', 13]], I: [['n', 6], ['e', 7]], J: [['n', 3], ['s', 9]], K: [['e', 8], ['n', 10]], L: [['n', 5], ['e', 8]], M: [['n', 5], ['s', 10], ['w', 5]], N: [['n', 9], ['w', 6]], O: [['n', 6], ['w', 8]], P: [['n', 5], ['n', 13], ['w', 8]], Q: [['n', 6], ['n', 18], ['e', 9]], R: [['s', 5], ['s', 19], ['w', 8]],
};
/** Ragged holes in walls: house, side, along, up, reach. */
const HITS: [string, 'n' | 's' | 'e' | 'w', number, number, number][] = [
  ['A', 's', 11, 6, 2.2], ['B', 's', 9, 8.5, 1.9], ['B', 'w', 6, 5, 1.6], ['D', 's', 4, 6.5, 2.6], ['D', 'w', 11, 3, 1.8], ['E', 's', 11.5, 5, 2.1], ['E', 'w', 9, 7, 1.5], ['F', 's', 8, 3, 2.4], ['H', 'w', 9, 7, 2.4], ['I', 'n', 11, 5.5, 2.4], ['J', 'n', 11, 2.5, 2.4], ['J', 's', 4, 4, 1.7], ['K', 'e', 4, 9, 2], ['L', 'w', 7, 1, 1.9], ['M', 'n', 12, 9, 2.5], ['M', 'w', 8, 5, 1.6], ['N', 'n', 4, 4, 2.2], ['N', 's', 11, 2, 1.8], ['O', 'n', 11, 3, 2.3], ['P', 'n', 9.5, 7, 2.2], ['Q', 'n', 12, 4.5, 3.2], ['Q', 'e', 4, 2, 1.8], ['Q', 'w', 12, 3, 2.2], ['R', 's', 12, 5.5, 3], ['R', 'e', 7, 7, 2.2], ['R', 'w', 3, 2, 1.7],
];
let cached: Plan | null = null;
/** The whole town. Built once; `live` flags are restored by the game between rounds. */
export function plan(): Plan {
  if (cached) return cached; const solids: Solid[] = [], sheets: Sheet[] = [], ramps: Ramp[] = [], props: Prop[] = [], rng = new Rng(88);
  const solid = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Mat, extra: Partial<Solid> = {}) => { const s: Solid = { id: solids.length, x0: Math.min(x0, x1), y0, z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1, z1: Math.max(z0, z1), mat, live: true, ...extra }; solids.push(s); return s; };
  const lay = (s: Sheet) => { const sheet = sheets.push(s) - 1; blocks(s, (u0, v0, u1, v1) => { const [a, b] = span(s, u0, v0, u1, v1); solid(a[0], a[1], a[2], b[0], b[1], b[2], s.mat, { sheet }); }); };
  HOUSES.forEach((b, n) => {
    const W = b.x1 - b.x0, D = b.z1 - b.z0, T = 0.3, per = STOREY / 0.5, rows = b.floors * per + 2, slab = STOREY - 0.25;
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const long = side === 'n' || side === 's' ? W : D, s = makeSheet(side === 'n' || side === 's' ? 'z' : 'x', side === 'n' ? b.z1 - T : side === 's' ? b.z0 : side === 'e' ? b.x1 - T : b.x0, T, side === 'n' || side === 's' ? b.x0 : b.z0, 0, 0.5, long * 2, rows, 'render', b.tint);
      for (let f = 0; f < b.floors; f++) { const count = Math.max(1, Math.floor(long / 3.4)), gap = long / count; for (let k = 0; k < count; k++) { if (b.name === 'G' && f === 0) continue; const w = rng.next() < 0.75 ? 3 : 4, i = Math.round(((k + 0.5) * gap) * 2 - w / 2); clear(s, i, f * per + 2, i + w, f * per + 5); } }
      for (const [d, along] of DOORS[b.name] ?? []) if (d === side) { const i = Math.round(along * 2); clear(s, i - 1, 0, i + 5, 5); for (let j = 0; j < 5; j++) for (const e of [i - 1, i + 4]) if (e >= 0 && e < s.nu) s.cell[j * s.nu + e] = 1; }
      // The ruin eats down from the top, more at one end.
      for (let i = 0; i < s.nu; i++) { const x = s.axis === 'z' ? b.x0 + i / 2 : s.at, z = s.axis === 'z' ? s.at : b.z0 + i / 2, k = b.ruin * (0.85 + 0.9 * noise.at(x * 0.11 + n * 7, z * 0.11)) - 0.12, lost = Math.round(Math.max(0, k) * rows * (0.9 + 0.35 * noise.at(x * 0.55, z * 0.55))); for (let j = Math.max(1, rows - lost); j < rows; j++) { const c = j * s.nu + i; if (s.cell[c]) { s.cell[c] = 0; s.torn[c] = 1; } } for (let j = Math.max(0, rows - lost - 2); lost > 0 && j < rows - lost; j++) if (s.cell[j * s.nu + i]) s.cell[j * s.nu + i] = 2; }
      HITS.forEach(([h, d, u, v, r], q) => { if (h === b.name && d === side) blast(s, u, v, r, q); }); s.of = n; s.role = side; lay(s);
    }
    // Floors, with a stair that turns back on itself along the north wall.
    const sx = b.x0 + 1.2, sz = b.z1 - T - 2.7, run = 5.5;
    for (let f = 1; f <= b.floors; f++) {
      const s = makeSheet('y', f * STOREY - 0.25, 0.25, b.x0 + 0.3, b.z0 + 0.3, 0.6, Math.round((W - 0.6) / 0.6), Math.round((D - 0.6) / 0.6), 'cast', b.tint), lane = (f - 1) % 2, hole = [sx, sz + lane * 1.35, sx + run, sz + lane * 1.35 + 1.35]; const kx = (W - 0.6) / s.nu, kz = (D - 0.6) / s.nv; s.s = Math.min(kx, kz);
      s.nu = Math.floor((W - 0.6) / s.s + 1e-6); s.nv = Math.floor((D - 0.6) / s.s + 1e-6); s.cell = new Uint8Array(s.nu * s.nv).fill(1); s.torn = new Uint8Array(s.nu * s.nv);
      if (b.name !== 'L') for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) {
        const x = s.u + (i + 0.5) * s.s, z = s.v + (j + 0.5) * s.s, c = j * s.nu + i; if (x > hole[0]! && x < hole[2]! && z > hole[1]! && z < hole[3]!) { s.cell[c] = 0; continue; }
        // A floor is lost where the walls that carried it are gone.
        const lost = b.ruin * (0.85 + 0.9 * noise.at(x * 0.11 + n * 7, z * 0.11)) - 0.12, tall = b.floors * per + 2, stairs = x < sx + run + 1.8 && z > sz - 1.6; if (!stairs && f * per > tall - Math.max(0, lost) * tall * 1.02) { s.cell[c] = 0; s.torn[c] = 1; }
      }
      else { s.cell.fill(0); }
      if (b.name === 'C') for (const c of CUTS) for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) { const x = s.u + (i + 0.5) * s.s, z = s.v + (j + 0.5) * s.s; if (x > c.x0 - 1.5 && x < c.x1 + 1.5 && z > c.z0 && z < c.z1 + 2) { s.cell[j * s.nu + i] = 0; s.torn[j * s.nu + i] = 1; } }
      s.of = n; s.role = 'floor'; s.f = f; s.fast = new Uint8Array(s.nu * s.nv); for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) if (s.u + (i + 0.5) * s.s < sx + run + 1.8 && s.v + (j + 0.5) * s.s > sz - 1.6) s.fast[j * s.nu + i] = 1;
      lay(s); if (b.name !== 'L' && (f < b.floors || b.ruin < 0.4)) ramps.push({ x0: sx, x1: sx + run - 0.7, z0: hole[1]!, z1: hole[3]!, axis: 'x', a: lane ? f * STOREY : (f - 1) * STOREY + (f === 1 ? 0.1 : 0), b: lane ? (f - 1) * STOREY : f * STOREY });
    }
    // One inner wall with a wide gap splits the larger floors.
    if (W > 14 && b.name !== 'L' && b.name !== 'C') for (let f = 0; f < b.floors; f++) { if (b.ruin > 0.4 && f > 0) break; const x = b.x0 + Math.round(W * 0.56 * 2) / 2, s = makeSheet('x', x, 0.2, b.z0 + T, f * STOREY, 0.5, Math.round((D - 2 * T) * 2) , Math.round(slab * 2), 'render', b.tint); s.s = 0.5; s.nu = Math.floor((D - 2 * T) * 2); s.nv = 6; s.cell = new Uint8Array(s.nu * s.nv).fill(1); s.torn = new Uint8Array(s.nu * s.nv); const g = 3 + Math.floor(rng.next() * (s.nu - 12)); clear(s, g, 0, g + 4, 5); if (rng.next() < 0.5) blast(s, s.nu * 0.35, 1.6, 1.3, n + f); s.of = n; s.role = 'inner'; s.f = f; lay(s); if (Math.abs(slab - 3) > 0.01) solid(x, f * STOREY + 3, b.z0 + T, x + 0.2, f * STOREY + slab, b.z1 - T, 'cast', { own: 'lintel' }); }
  });
  // Loose cover. Crates and sacks give way to a burst; heavy blocks do not.
  const put = (kind: Prop['kind'], x: number, z: number, yaw = 0, size = 1, y = land(x, z)) => {
    const b: Record<Prop['kind'], [number, number, number, Mat, number?]> = { crate: [1, 1, 1, 'planks', 30], drum: [0.62, 0.92, 0.62, 'armour', 12], bags: [2.4, 1.05, 0.7, 'sack', 90], block: [2.2, 0.95, 0.6, 'cast'], car: [4.1, 1.25, 1.75, 'rust'], pole: [0.2, 6.5, 0.2, 'rust'], tank: [1.3, 1.5, 1.3, 'cast'], table: [1.8, 0.8, 0.8, 'planks'], shelf: [1.7, 1.9, 0.45, 'rust'], bunk: [2, 1.6, 0.8, 'planks'] };
    const [w, h, d, mat, hp] = b[kind], turned = Math.abs(Math.sin(yaw)) > 0.7, hw = ((turned ? d : w) / 2) * size, hd = ((turned ? w : d) / 2) * size, s = solid(x - hw, y - 0.1, z - hd, x + hw, y + h * size, z + hd, mat, { own: kind, ...(hp ? { hp: hp * size } : {}) }); props.push({ kind, x, y, z, yaw, size, solid: s.id });
  };
  const Q = Math.PI / 2; for (const [x, z, y] of [[-8, -5.6, 0], [8, 6.2, 0], [-3, 12.5, Q], [4.5, -13.5, Q], [-15.5, 6.4, 0], [14, -6.6, 0]] as const) put('block', x, z, y);
  // Checkpoint on the avenue.
  for (const [x, z, y] of [[44, -3.6, Q], [44, 3.6, Q], [47, 0.8, Q], [50.5, -4.4, 0], [50.5, 4.6, 0]] as const) put('block', x, z, y); for (const [x, z, y] of [[41.5, -5.8, 0], [41.5, 6, 0], [53, 2.8, Q], [53, -2.8, Q]] as const) put('bags', x, z, y);
  // Command post: a ring of sacks and barriers in front of the doors.
  for (const [x, z, y] of [[32, 24.6, 0], [36, 24.4, 0], [41, 24.6, 0], [24.6, 30, Q], [24.6, 36, Q]] as const) put('bags', x, z, y); for (const [x, z] of [[30, 38.5], [31.2, 38.2], [44, 30], [44.4, 31.2], [29, 31]] as const) put('crate', x, z, 0, 1, 0.1);
  for (const [x, z, y] of [[-34, 4.4, 0], [-47, -4.6, 0], [-14, -3, Q], [12.6, 2.6, 0.02], [26, -5, 0], [3, 27.9 - 40, Q], [-2.8, 41, Q]] as const) put('car', x, z, y);
  for (const [x, z] of [[-11, 15], [-9.9, 15.4], [15, 12], [-26, 6.7], [-46, 7.4], [28, 7.2], [31, -7.3], [-28, -7], [12, -17.5], [-5.5, -18.5], [18, -28], [-38, -31]] as const) put('crate', x, z, 0, 0.8 + rng.next() * 0.35); for (const [x, z] of [[15.6, 14], [-27.4, 6.5], [29.4, 7.4], [43, 6.8], [48.6, 3.3], [48.7, 2.5], [-13.8, -15.6], [35.2, 24.9], [22.9, 33], [-41, 5.8]] as const) put('drum', x, z);
  for (const [x, z] of [[-18.6, 7.6], [18.6, -7.6], [-40.5, -7.6], [38, 7.8], [18.4, 18.4]] as const) put('pole', x, z);
  for (const [n, u, v] of [['B', 5, 4], ['B', 13, 3], ['M', 12, 4], ['K', 5, 4], ['E', 4, 3], ['A', 10, 5], ['I', 11, 4], ['P', 14, 5]] as const) { const h = house(n), y = h.floors * STOREY; put('tank', h.x0 + u, h.z0 + v, 0, 1, y); }
  for (const [n, u, v, f] of [['B', 3, 1.6, 4], ['M', 4, 1.7, 4], ['K', 12, 12.6, 4], ['E', 9, 1.6, 3], ['P', 6, 13, 3]] as const) { const h = house(n); put('bags', h.x0 + u, h.z0 + v, 0, 0.8, f * STOREY); }
  put('table', -31.5, -15.6, 0, 1, DEEP); put('shelf', -28, -16.6, 0, 1, DEEP); put('bunk', -32.6, -11.6, 0, 1, DEEP); put('shelf', 37, -16.1, 0, 1, DEEP); put('crate', 39.8, -12.6, 0, 0.8, DEEP); put('crate', 39.9, -15.4, 0, 0.8, DEEP); put('table', -7, 25, 0, 0.8, DEEP); put('crate', -26.8, -11.7, 0, 0.7, DEEP);
  // Kerbs round the two slopes keep people from stepping off the side.
  for (const c of CUTS) { const along = c.x1 - c.x0 > c.z1 - c.z0; if (along) { solid(c.x0 - 0.25, -0.2, c.z0 - 0.25, c.x1 - 0.6, 0.75, c.z0, 'cinder', { own: 'kerb' }); solid(c.x0 - 0.25, -0.2, c.z1, c.x1 - 0.6, 0.75, c.z1 + 0.25, 'cinder', { own: 'kerb' }); solid(c.x0 - 0.25, -0.2, c.z0, c.x0, 0.75, c.z1, 'cinder', { own: 'kerb' }); } else { solid(c.x0 - 0.25, -0.2, c.z0 - 0.25, c.x0, 0.75, c.z1 - 0.6, 'cinder', { own: 'kerb' }); solid(c.x1, -0.2, c.z0 - 0.25, c.x1 + 0.25, 0.75, c.z1 - 0.6, 'cinder', { own: 'kerb' }); solid(c.x0, -0.2, c.z0 - 0.25, c.x1, 0.75, c.z0, 'cinder', { own: 'kerb' }); } }
  return (cached = { solids, sheets, ramps, props });
}

/* ---------- Questions about the town ---------- */
const CELL = 4, NX = 40, NZ = 32, X0 = -80, Z0 = -64;
export interface Ray { t: number; at: Vec3; n: Vec3; solid: Solid | null; mat: Mat | 'ground' | 'soil' }
/** Answers what is underfoot, what stands in the way and what a line meets. */
export class Town {
  readonly plan = plan(); private grid: Solid[][] = Array.from({ length: NX * NZ }, () => []); /** Moving or added blocks: vehicles and wrecks. */ readonly extra: Solid[] = []; private stamp: Int32Array; private mark = 0;
  constructor() { for (const s of this.plan.solids) this.index(s); this.plan.sheets.forEach((s, i) => { if (s.of !== undefined) (this.byHouse[s.of] ??= []).push(i); }); this.stamp = new Int32Array(32768); }
  private index(s: Solid) { const c = (v: number, o: number, n: number) => clamp(Math.floor((v - o) / CELL), 0, n - 1); for (let k = c(s.z0, Z0, NZ); k <= c(s.z1, Z0, NZ); k++) for (let i = c(s.x0, X0, NX); i <= c(s.x1, X0, NX); i++) this.grid[k * NX + i]!.push(s); }
  private late: Solid[] = []; private pool: number[] = []; private byHouse: number[][] = []; private worn = new Map<number, Float32Array>(); private base = new Map<number, Uint8Array>(); private kept = new Map<number, { cell: Uint8Array; torn: Uint8Array }>();
  /** Puts everything back as it was. Returns the walls that had been broken. */
  reset(): number[] {
    for (const s of this.plan.solids) s.live = true; this.extra.length = 0; if (this.late.length) { for (const g of this.grid) for (let i = g.length - 1; i >= 0; i--) if (g[i]!.late) g.splice(i, 1); this.late.length = 0; this.pool.length = 0; } this.worn.clear();
    const out = [...this.kept.keys()]; for (const [i, k] of this.kept) { const s = this.plan.sheets[i]!; s.cell.set(k.cell); s.torn.set(k.torn); } this.kept.clear(); return out;
  }
  /** A place no burst may open, so that the hidden sniper keeps the wall underfoot. */
  spared: Vec3 | null = null;
  /** Remembers a wall as it was, before the first harm to it. */
  private keep(i: number) { if (this.kept.has(i)) return; const s = this.plan.sheets[i]!; if (!this.base.has(i) && s.of !== undefined) for (const m of this.byHouse[s.of]!) this.base.set(m, this.load(m)); this.kept.set(i, { cell: s.cell.slice(), torn: s.torn.slice() }); }
  /** Middle of a cell in the town. */
  middle(s: Sheet, k: number): Vec3 { const u = s.u + ((k % s.nu) + 0.5) * s.s, v = s.v + (Math.floor(k / s.nu) + 0.5) * s.s, w = s.at + s.t / 2; return s.axis === 'x' ? { x: w, y: v, z: u } : s.axis === 'y' ? { x: u, y: w, z: v } : { x: u, y: v, z: w }; }
  private safe(s: Sheet, k: number) { if (s.fast?.[k]) return true; const h = this.spared; if (!h) return false; const p = this.middle(s, k); return Math.hypot(p.x - h.x, p.z - h.z) < 2.6; }
  /** Wears a wall down where a shot lands: first the plaster goes, then the block behind it. True when it looks different, 'open' when there is a new hole. */
  strike(i: number, at: Vec3, power: number, r: number): false | 'worn' | 'open' {
    const s = this.plan.sheets[i]; if (!s || s.of === undefined) return false; this.keep(i); let w = this.worn.get(i); if (!w) this.worn.set(i, (w = new Float32Array(s.cell.length))); const u = ((s.axis === 'x' ? at.z : at.x) - s.u) / s.s, v = ((s.axis === 'y' ? at.z : at.y) - s.v) / s.s, R = Math.max(0.72, r / s.s), tough = s.axis === 'y' ? 280 : 100; let out: false | 'worn' | 'open' = false;
    const ci = clamp(Math.floor(u), 0, s.nu - 1), cj = clamp(Math.floor(v), 0, s.nv - 1); for (let j = Math.max(0, Math.floor(v - R)); j <= Math.min(s.nv - 1, v + R); j++) for (let q = Math.max(0, Math.floor(u - R)); q <= Math.min(s.nu - 1, u + R); q++) { const k = j * s.nu + q, d = q === ci && j === cj ? 0 : Math.hypot(q + 0.5 - u, j + 0.5 - v); if (!s.cell[k] || d > R || this.safe(s, k)) continue; w[k]! += power * (1 - 0.55 * (d / R)); if (w[k]! >= tough) { s.cell[k] = 0; s.torn[k] = 1; out = 'open'; } else if (w[k]! > tough * 0.4 && s.cell[k] === 1) { s.cell[k] = 2; out ||= 'worn'; } } return out;
  }
  /** Knocks ragged holes into the walls and floors a burst reaches. Returns those that changed; `mend` has to follow. */
  breach(at: Vec3, r: number): number[] {
    const out: number[] = [], h = this.spared; if (h && Math.hypot(at.x - h.x, at.z - h.z) < r + 1.8) return out; this.plan.sheets.forEach((s, i) => {
      const flat = s.axis === 'y', off = (s.axis === 'x' ? at.x : flat ? at.y : at.z) - s.at - s.t / 2, R = flat ? r * 0.8 : r; if (Math.abs(off) > R * 0.8) return; const u = (s.axis === 'x' ? at.z : at.x) - s.u, v = (flat ? at.z : at.y) - s.v, k = Math.sqrt(Math.max(0, R * R - off * off)); if (u < -k || v < -k || u > s.nu * s.s + k || v > s.nv * s.s + k) return;
      this.keep(i); const cell = s.cell.slice(), torn = s.torn.slice(); blast(s, u, v, k, at.x * 3.1 + at.z); for (let q = 0; q < cell.length; q++) if (cell[q] && !s.cell[q] && this.safe(s, q)) { s.cell[q] = cell[q]!; s.torn[q] = torn[q]!; } if (cell.some((c, n) => c !== s.cell[n])) out.push(i);
    }); return out;
  }
  /** How far each cell is from what carries it, in cells: walls stand on the ground, floors lie on walls. A game rule, not engineering. */
  private load(i: number): Uint8Array {
    const s = this.plan.sheets[i]!, n = s.cell.length, cost = new Uint8Array(n).fill(255), ring: number[][] = [[]], floor = s.axis === 'y'; const put = (k: number, c: number) => { if (s.cell[k] && c < cost[k]!) { cost[k] = c; (ring[c] ??= []).push(k); } };
    if (!floor) for (let q = 0; q < s.nu; q++) put(q, 0);
    else {
      const mates = this.byHouse[s.of!]!.map((m) => this.plan.sheets[m]!), row = s.f! * 7 - 1, on = (w: Sheet, along: number) => { const q = clamp(Math.floor((along - w.u) / w.s), 0, w.nu - 1); return [row, row - 1].some((j) => j < w.nv && w.cell[j * w.nu + q]); };
      for (const w of mates) { if (w.role === 'inner' && w.f === s.f! - 1) { const q = clamp(Math.floor((w.at - s.u) / s.s), 0, s.nu - 1); for (let j = 0; j < s.nv; j++) { const e = clamp(Math.floor((s.v + (j + 0.5) * s.s - w.u) / w.s), 0, w.nu - 1); if (w.cell[(w.nv - 1) * w.nu + e]) put(j * s.nu + q, 0); } continue; } if (w.role === 'n' || w.role === 's') { const j = w.role === 'n' ? s.nv - 1 : 0; for (let q = 0; q < s.nu; q++) if (on(w, s.u + (q + 0.5) * s.s)) put(j * s.nu + q, 0); } else if (w.role === 'e' || w.role === 'w') { const q = w.role === 'e' ? s.nu - 1 : 0; for (let j = 0; j < s.nv; j++) if (on(w, s.v + (j + 0.5) * s.s)) put(j * s.nu + q, 0); } }
    }
    for (let c = 0; c < ring.length; c++) for (let a = 0; a < (ring[c]?.length ?? 0); a++) { const k = ring[c]![a]!; if (cost[k] !== c) continue; const q = k % s.nu; if (k + s.nu < n) put(k + s.nu, floor ? c + 1 : c); if (c > 250) continue; if (k >= s.nu) put(k - s.nu, c + 1); if (q) put(k - 1, c + 1); if (q < s.nu - 1) put(k + 1, c + 1); } return cost;
  }
  /** Lets go of what nothing carries any more, lowest rows first, so a wall comes down over several steps. `slack` is how far, in cells, masonry holds itself up sideways: less after a burst. */
  settle(i: number, slack = 3, rows = 5): Vec3[] {
    const s = this.plan.sheets[i]!, out: Vec3[] = []; if (s.of === undefined) return out; this.keep(i); const was = this.base.get(i)!, now = this.load(i), floor = s.axis === 'y'; let low = -1;
    for (let k = 0; k < now.length; k++) { if (!s.cell[k] || was[k] === 255 || now[k]! <= was[k]! + (floor ? 2 : 0) || now[k]! <= slack || this.safe(s, k)) continue; const j = Math.floor(k / s.nu); if (low < 0) low = j; if (!floor && j >= low + rows) break; s.cell[k] = 0; s.torn[k] = 1; out.push(this.middle(s, k)); } return out;
  }
  /** Sheets that lean on this one: a wall carries floors, a floor carries the inner walls on it. */
  above(i: number): number[] { const s = this.plan.sheets[i]!; if (s.of === undefined) return []; return this.byHouse[s.of]!.filter((m) => m !== i && (s.axis === 'y' ? false : this.plan.sheets[m]!.axis === 'y' && (s.role !== 'inner' || this.plan.sheets[m]!.f === s.f! + 1))); }
  /** Inner walls whose floor has gone lose their lowest row. */
  undermine(i: number): number[] { const s = this.plan.sheets[i]!; if (s.axis !== 'y') return []; return this.byHouse[s.of!]!.filter((m) => { const w = this.plan.sheets[m]!; if (w.role !== 'inner' || w.f !== s.f) return false; this.keep(m); let hit = false; const q = clamp(Math.floor((w.at - s.u) / s.s), 0, s.nu - 1); for (let e = 0; e < w.nu; e++) if (w.cell[e] && !s.cell[clamp(Math.floor((w.u + (e + 0.5) * w.s - s.v) / s.s), 0, s.nv - 1) * s.nu + q]) { w.cell[e] = 0; w.torn[e] = 1; hit = true; } return hit; }); }
  /** Makes the solid blocks of a changed wall anew. */
  mend(i: number) {
    const s = this.plan.sheets[i]!; for (const q of this.plan.solids) if (q.sheet === i) q.live = false; const c = (v: number, o: number, n: number) => clamp(Math.floor((v - o) / CELL), 0, n - 1);
    this.late = this.late.filter((q) => { if (q.sheet !== i) return true; q.live = false; this.pool.push(q.id); for (let k = c(q.z0, Z0, NZ); k <= c(q.z1, Z0, NZ); k++) for (let e = c(q.x0, X0, NX); e <= c(q.x1, X0, NX); e++) { const g = this.grid[k * NX + e]!, at = g.indexOf(q); if (at >= 0) { g[at] = g[g.length - 1]!; g.pop(); } } return false; });
    blocks(s, (u0, v0, u1, v1) => { const [a, b] = span(s, u0, v0, u1, v1), q: Solid = { id: this.pool.pop() ?? this.plan.solids.length + 64 + this.late.length, x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2], mat: s.mat, live: true, sheet: i, late: true }; if (q.id >= this.stamp.length) return; this.late.push(q); this.index(q); });
  }
  /** Whether anything solid stands within L along a direction. Quick, for light. */
  blocked(ax: number, ay: number, az: number, dx: number, dy: number, dz: number, L: number): boolean {
    const m = ++this.mark; let i = Math.floor((ax - X0) / CELL), k = Math.floor((az - Z0) / CELL); const si = dx > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1, ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9), tx = CELL * Math.abs(ix), tz = CELL * Math.abs(iz); let ex = ((si > 0 ? i + 1 : i) * CELL + X0 - ax) * ix, ez = ((sk > 0 ? k + 1 : k) * CELL + Z0 - az) * iz, t = 0;
    while (t < L && ay + dy * t < 16) {
      if (i < 0 || k < 0 || i >= NX || k >= NZ) return false; const g = this.grid[k * NX + i]!;
      for (let q = 0; q < g.length; q++) { const s = g[q]!; if (!s.live || this.stamp[s.id] === m) continue; this.stamp[s.id] = m; const a = (s.x0 - ax) * ix, b = (s.x1 - ax) * ix, c = (s.y0 - ay) * iy, d = (s.y1 - ay) * iy, e = (s.z0 - az) * iz, f = (s.z1 - az) * iz, lo = Math.max(Math.min(a, b), Math.min(c, d), Math.min(e, f)), hi = Math.min(Math.max(a, b), Math.max(c, d), Math.max(e, f)); if (hi > 0.02 && lo < hi && lo < L && lo > -0.01) return true; }
      if (ex < ez) { t = ex; ex += tx; i += si; } else { t = ez; ez += tz; k += sk; }
    } return false;
  }
  *near(x: number, z: number, r: number): Generator<Solid> { const c = (v: number, o: number, n: number) => clamp(Math.floor((v - o) / CELL), 0, n - 1), m = ++this.mark; for (let k = c(z - r, Z0, NZ); k <= c(z + r, Z0, NZ); k++) for (let i = c(x - r, X0, NX); i <= c(x + r, X0, NX); i++) for (const s of this.grid[k * NX + i]!) if (s.live && this.stamp[s.id] !== m) { this.stamp[s.id] = m; yield s; } for (const s of this.extra) if (s.live) yield s; }
  /** True when the feet are below the streets. */
  under(x: number, y: number, z: number) { return y < -1.1 || (y < -0.25 && inCut(x, z)); }
  /** Open street or yard for `r` metres round: no house, wall, way down or heavy thing in it. */
  bare(x: number, z: number, r: number): boolean {
    if (Math.abs(x) > TOWN.x - r || Math.abs(z) > TOWN.z - r || CUTS.some((c) => x > c.x0 - r - 0.6 && x < c.x1 + r + 0.6 && z > c.z0 - r - 0.6 && z < c.z1 + r + 0.6) || EXITS.some((e) => Math.hypot(e.x - x, e.z - z) < r + 1.4) || HOUSES.some((b) => x > b.x0 - r * 0.72 && x < b.x1 + r * 0.72 && z > b.z0 - r * 0.72 && z < b.z1 + r * 0.72)) return false;
    return true;
  }
  /** Highest thing the feet can stand on without climbing more than a step. */
  floor(x: number, z: number, y: number, r = 0.18, step = 0.5): number {
    if (this.under(x, y, z)) { let f = bore(x, z, y).floor; for (const s of this.near(x, z, r)) if (s.y1 < -1 && s.y1 <= y + step && x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) f = Math.max(f, s.y1); return f; }
    let f = inCut(x, z) ? bore(x, z, y).floor : land(x, z); for (const s of this.near(x, z, r)) if (s.y1 <= y + step && s.y1 > f && x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) f = s.y1; const h = this.stair(x, z, y); if (h !== null && h > f) f = h; return f;
  }
  /** Height of a stair under the feet, or null. */
  stair(x: number, z: number, y: number): number | null { let best: number | null = null; for (const r of this.plan.ramps) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) { const h = lerp(r.a, r.b, r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0)); if (Math.abs(h - y) < 0.75 && (best === null || h > best)) best = h; } return best; }
  /** Moves an upright round body out of everything it overlaps. */
  push(p: Vec3, r: number, tall: number, step = 0.5): boolean {
    let hit = false; if (this.under(p.x, p.y, p.z)) { const b = bore(p.x, p.z, p.y), e = b.d + r * 0.9; if (e > 0) { const h = 0.05, gx = bore(p.x + h, p.z, p.y).d - bore(p.x - h, p.z, p.y).d, gz = bore(p.x, p.z + h, p.y).d - bore(p.x, p.z - h, p.y).d, l = Math.hypot(gx, gz) || 1; p.x -= (gx / l) * e; p.z -= (gz / l) * e; hit = true; } }
    else { const X = TOWN.x + 1, Z = TOWN.z; if (Math.abs(p.x) > X) { p.x = Math.sign(p.x) * X; hit = true; } if (Math.abs(p.z) > Z) { p.z = Math.sign(p.z) * Z; hit = true; } }
    for (let k = 0; k < 3; k++) { let moved = false; for (const s of this.near(p.x, p.z, r + 0.1)) { if (s.y1 <= p.y + step || s.y0 >= p.y + tall) continue; if (this.stair(p.x, p.z, p.y) !== null && s.y1 - s.y0 < 0.3) continue; const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d >= r) continue; if (d > 1e-5) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; } else { const o = [p.x - s.x0, s.x1 - p.x, p.z - s.z0, s.z1 - p.z], m = Math.min(...o), q = o.indexOf(m); if (q === 0) p.x = s.x0 - r; else if (q === 1) p.x = s.x1 + r; else if (q === 2) p.z = s.z0 - r; else p.z = s.z1 + r; } hit = moved = true; } if (!moved) break; } return hit;
  }
  /** Room above the feet. */
  headroom(x: number, z: number, y: number): number { let h = 9; if (this.under(x, y, z)) { const b = bore(x, z, y); return b.floor + b.h - y; } for (const s of this.near(x, z, 0.2)) if (s.y0 > y + 0.6 && x > s.x0 - 0.15 && x < s.x1 + 0.15 && z > s.z0 - 0.15 && z < s.z1 + 0.15) h = Math.min(h, s.y0 - y); return h; }
  /** First thing on the way from a to b, as a share of the way. */
  cast(a: Vec3, b: Vec3, ground = true): Ray | null {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz) || 1; let best = 1, hit: Solid | null = null, nx = 0, ny = 0, nz = 0, mat: Ray['mat'] = 'ground', found = false;
    const box = (s: Solid) => { let t0 = 0, t1 = best, ax = -1, sg = 0; for (let k = 0; k < 3; k++) { const o = k === 0 ? a.x : k === 1 ? a.y : a.z, d = k === 0 ? dx : k === 1 ? dy : dz, lo = k === 0 ? s.x0 : k === 1 ? s.y0 : s.z0, hi = k === 0 ? s.x1 : k === 1 ? s.y1 : s.z1; if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return; continue; } let p = (lo - o) / d, q = (hi - o) / d, w = -1; if (p > q) { const m = p; p = q; q = m; w = 1; } if (p > t0) { t0 = p; ax = k; sg = w; } if (q < t1) t1 = q; if (t0 > t1) return; } if (ax < 0) return; best = t0; hit = s; found = true; mat = s.mat; nx = ax === 0 ? sg : 0; ny = ax === 1 ? sg : 0; nz = ax === 2 ? sg : 0; };
    const m = ++this.mark, low = this.under(a.x, a.y, a.z) || a.y < -0.3; for (const s of this.extra) if (s.live) box(s);
    // Walk the grid cells along the line.
    let i = Math.floor((a.x - X0) / CELL), k = Math.floor((a.z - Z0) / CELL); const si = Math.sign(dx), sk = Math.sign(dz), tx = dx ? CELL / Math.abs(dx) : 1e9, tz = dz ? CELL / Math.abs(dz) : 1e9; let ex = dx ? ((si > 0 ? (i + 1) * CELL + X0 : i * CELL + X0) - a.x) / dx : 1e9, ez = dz ? ((sk > 0 ? (k + 1) * CELL + Z0 : k * CELL + Z0) - a.z) / dz : 1e9, t = 0;
    for (let g = 0; g < 90; g++) { if (i >= 0 && i < NX && k >= 0 && k < NZ) for (const s of this.grid[k * NX + i]!) if (s.live && this.stamp[s.id] !== m) { this.stamp[s.id] = m; box(s); } if (t > best) break; if (ex < ez) { t = ex; ex += tx; i += si; } else { t = ez; ez += tz; k += sk; } if (t >= 1) break; }
    // Ground above, dug walls below.
    if (low) { let s = 0; for (let g = 0; g < 160 && s < best * L; g++) { const u = s / L, x = a.x + dx * u, y = a.y + dy * u, z = a.z + dz * u; if (y > -0.15 && (inCut(x, z) || y > land(x, z))) break; const d = hollow(x, y, z); if (d > -0.03) { best = u; hit = null; found = true; mat = 'soil'; const e = 0.08, gx = hollow(x + e, y, z) - hollow(x - e, y, z), gy = hollow(x, y + e, z) - hollow(x, y - e, z), gz = hollow(x, y, z + e) - hollow(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1; nx = -gx / l; ny = -gy / l; nz = -gz / l; break; } s += Math.max(0.06, -d * 0.7); } }
    else if (ground && Math.min(a.y, a.y + dy * best) < 3) { const step = 1.2 / L; let last = 0; for (let u = step; ; u += step) { const v = Math.min(u, best), x = a.x + dx * v, y = a.y + dy * v, z = a.z + dz * v; if (y < 3 && y < land(x, z) && !inCut(x, z)) { let lo = last, hi = v; for (let q = 0; q < 7; q++) { const w = (lo + hi) / 2; if (a.y + dy * w < land(a.x + dx * w, a.z + dz * w)) hi = w; else lo = w; } best = lo; hit = null; found = true; mat = 'ground'; nx = 0; ny = 1; nz = 0; break; } last = v; if (u >= best) break; } }
    return found ? { t: best, at: { x: a.x + dx * best, y: a.y + dy * best, z: a.z + dz * best }, n: { x: nx, y: ny, z: nz }, solid: hit, mat } : null;
  }
  sees(a: Vec3, b: Vec3) { const h = this.cast(a, b); return !h || h.t > 0.985; }
}

/* ---------- Finding a way ---------- */
const GX = TOWN.x * 2, GZ = TOWN.z * 2;
/** One-metre map of where a soldier can walk at street level. */
export class Ways {
  private free = new Uint8Array(GX * GZ); private cost = new Float32Array(GX * GZ); private from = new Int32Array(GX * GZ); private run = new Int32Array(GX * GZ); private n = 0;
  constructor(private town: Town) { this.refresh(-TOWN.x, -TOWN.z, TOWN.x, TOWN.z); }
  private id(x: number, z: number) { const i = Math.floor(x + TOWN.x), k = Math.floor(z + TOWN.z); return i < 0 || k < 0 || i >= GX || k >= GZ ? -1 : k * GX + i; }
  spot(id: number) { return { x: (id % GX) - TOWN.x + 0.5, z: Math.floor(id / GX) - TOWN.z + 0.5 }; }
  refresh(x0: number, z0: number, x1: number, z1: number) { for (let z = Math.floor(z0) + 0.5; z < z1; z++) for (let x = Math.floor(x0) + 0.5; x < x1; x++) { const k = this.id(x, z); if (k >= 0) this.free[k] = this.open(x, z) ? 1 : 0; } }
  private open(x: number, z: number) { if (CUTS.some((c) => x > c.x0 - 0.4 && x < c.x1 + 0.4 && z > c.z0 - 0.4 && z < c.z1 + 0.4)) return false; const y = land(x, z), r = 0.36; if (y > 1.9) return false; for (const s of this.town.near(x, z, r)) if (s.y1 > y + 0.5 && s.y0 < y + 1.7 && Math.hypot(x - clamp(x, s.x0, s.x1), z - clamp(z, s.z0, s.z1)) < r) return false; return !this.town.plan.ramps.some((q) => q.a < 1 && x > q.x0 - 0.3 && x < q.x1 && z > q.z0 - 0.3 && z < q.z1 + 0.3); }
  walkable(x: number, z: number) { const k = this.id(x, z); return k >= 0 && this.free[k] === 1; }
  /** Nearest free spot. */
  settle(x: number, z: number): number { for (let r = 0; r < 9; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r) { const k = this.id(x + i, z + j); if (k >= 0 && this.free[k]) return k; } return -1; }
  /** Corners of a way from a to b, or nothing when there is none. */
  path(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] | null {
    const s = this.settle(ax, az), e = this.settle(bx, bz); if (s < 0 || e < 0) return null; if (s === e) return [{ x: bx, z: bz }]; const run = ++this.n, heap: [number, number][] = [], ex = e % GX, ez = Math.floor(e / GX), h = (k: number) => { const a = Math.abs((k % GX) - ex), b = Math.abs(Math.floor(k / GX) - ez); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const up = (f: number, k: number) => { let i = heap.push([f, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= f) break; heap[i] = heap[p]!; i = p; } heap[i] = [f, k]; }, down = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[c]![0] >= last[0]) break; heap[i] = heap[c]!; i = c; } heap[i] = last; } return top[1]; };
    this.run[s] = run; this.cost[s] = 0; this.from[s] = -1; up(h(s), s); let steps = 0;
    while (heap.length && steps++ < 6000) {
      const k = down(); if (k === e) break; const i = k % GX, j = Math.floor(k / GX), g = this.cost[k]!;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const x = i + dx, z = j + dz; if (x < 0 || z < 0 || x >= GX || z >= GZ) continue; const q = z * GX + x; if (!this.free[q] || (dx && dz && (!this.free[j * GX + x] || !this.free[z * GX + i]))) continue; let tight = 0; if (x > 0 && !this.free[q - 1]) tight += 0.25; if (x < GX - 1 && !this.free[q + 1]) tight += 0.25; const c = g + (dx && dz ? 1.414 : 1) + tight; if (this.run[q] !== run || c < this.cost[q]! - 1e-6) { this.run[q] = run; this.cost[q] = c; this.from[q] = k; up(c + h(q), q); } }
    }
    if (this.run[e] !== run) return null; const out: { x: number; z: number }[] = []; for (let k = e; k >= 0; k = this.from[k]!) out.push(this.spot(k)); out.reverse(); return this.straighten(out);
  }
  private straighten(p: { x: number; z: number }[]) { const out = [p[0]!]; let i = 0; while (i < p.length - 1) { let j = Math.min(p.length - 1, i + 14); while (j > i + 1 && !this.clear(p[i]!, p[j]!)) j--; out.push(p[j]!); i = j; } return out; }
  private clear(a: { x: number; z: number }, b: { x: number; z: number }) { const l = Math.hypot(b.x - a.x, b.z - a.z), dx = ((b.z - a.z) / l) * 0.3, dz = ((a.x - b.x) / l) * 0.3; for (let s = 0; s <= l; s += 0.4) { const x = lerp(a.x, b.x, s / l), z = lerp(a.z, b.z, s / l); if (!this.walkable(x + dx, z + dz) || !this.walkable(x - dx, z - dz)) return false; } return true; }
}
