import { VertexData } from '../engine/babylon';
import { Rng, Noise2 } from '../core/rng';
import { clamp, lerp, smoothstep } from '../core/math';
import { BAKED } from './light';
import { lamp, LAMPS, sky } from './bake';
import { bore, CUTS, DEEP, earth, EXITS, hollow, HOUSES, land, LEGS, litter, STOREY, TOWN, type Sheet, type Town } from './plan';

export type Skin = 'render' | 'cinder' | 'cast' | 'rust' | 'rubble' | 'planks' | 'ground' | 'dug' | 'dark' | 'sack' | 'armour';
type V = [number, number, number];
const noise = new Noise2(911);
/** House paints: sun-bleached and dusty. */
const PAINT: V[] = [[0.98, 0.9, 0.78], [0.86, 0.87, 0.86], [1.0, 0.86, 0.72], [0.84, 0.9, 0.92], [0.95, 0.95, 0.86]];
/** Corners and triangles waiting to become one mesh. */
export class Buf {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = [];
  vert(p: V, n: V, u: number, v: number, c: V, a: number) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u, v); this.c.push(c[0], c[1], c[2], a); return this.p.length / 3 - 1; }
  /** Triangle that faces along n, whichever way its corners run. */
  tri(a: number, b: number, c: number, n: V) { const p = this.p, A = a * 3, B = b * 3, C = c * 3, x1 = p[B]! - p[A]!, y1 = p[B + 1]! - p[A + 1]!, z1 = p[B + 2]! - p[A + 2]!, x2 = p[C]! - p[A]!, y2 = p[C + 1]! - p[A + 1]!, z2 = p[C + 2]! - p[A + 2]!; if ((y1 * z2 - z1 * y2) * n[0] + (z1 * x2 - x1 * z2) * n[1] + (x1 * y2 - y1 * x2) * n[2] > 0) this.i.push(a, c, b); else this.i.push(a, b, c); }
  add(o: Buf) { const k = this.p.length / 3; for (const x of o.p) this.p.push(x); for (const x of o.n) this.n.push(x); for (const x of o.u) this.u.push(x); for (const x of o.c) this.c.push(x); for (const x of o.i) this.i.push(x + k); }
  data() { const v = new VertexData(); v.positions = new Float32Array(this.p); v.normals = new Float32Array(this.n); v.uvs = new Float32Array(this.u); v.colors = new Float32Array(this.c); v.indices = this.p.length / 3 < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i); return v; }
}
export type Bufs = Partial<Record<Skin, Buf>>;
const get = (b: Bufs, s: Skin) => (b[s] ??= new Buf());
/** Street dirt on the lower walls, soot and streaks above. */
const grime = (x: number, y: number, z: number, t: V): V => { const g = land(x, z), low = smoothstep(1.6, 0, y - g), st = 0.86 + 0.16 * noise.at(x * 0.6 + z * 0.6, y * 0.22) + 0.1 * noise.at(x * 1.9 + z * 1.9, y * 1.7), k = clamp(st, 0.55, 1.1); return [t[0] * k * lerp(1, 0.68, low), t[1] * k * lerp(1, 0.62, low), t[2] * k * lerp(1, 0.54, low)]; };
const CELL: Record<Exclude<Skin, 'ground' | 'dug'>, number> = { render: 0.42, cinder: 0.5, cast: 0.4, rust: 0.6, rubble: 0.4, planks: 0.7, dark: 1, sack: 1.4, armour: 0.7 };

/** Flat piece with four corners; the baked light and dirt are worked out per corner. */
function quad(b: Bufs, skin: Exclude<Skin, 'ground' | 'dug'>, q: [V, V, V, V], n: V, tint: V, town: Town | null, a?: number) {
  const m = get(b, skin), s = CELL[skin], id = q.map((p) => { const [U, W] = Math.abs(n[0]) > 0.6 ? [p[2], p[1]] : Math.abs(n[1]) > 0.6 ? [p[0], p[2]] : [p[0], p[1]]; const light = a ?? (town ? sky(town, p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02, n[0], n[1], n[2]) : 1); return m.vert(p, n, U * s, W * s, grime(p[0], p[1], p[2], tint), light); }); m.tri(id[0]!, id[1]!, id[2]!, n); m.tri(id[0]!, id[2]!, id[3]!, n);
}
/** Box with light at every corner. Lengths over two metres are split, so shade stays soft. */
export function box(b: Bufs, skin: Exclude<Skin, 'ground' | 'dug'>, lo: V, hi: V, tint: V, town: Town | null, o: { yaw?: number; at?: V; a?: number; skip?: string } = {}) {
  const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0), t = o.at ?? [0, 0, 0], P = (x: number, y: number, z: number): V => [t[0] + x * c + z * s, t[1] + y, t[2] - x * s + z * c], N = (x: number, y: number, z: number): V => [x * c + z * s, y, -x * s + z * c];
  for (const [ax, sg, k] of [[0, 1, 'e'], [0, -1, 'w'], [1, 1, 't'], [1, -1, 'b'], [2, 1, 'n'], [2, -1, 's']] as const) {
    if (o.skip?.includes(k)) continue; const i = (ax + 1) % 3, j = (ax + 2) % 3, L = hi[i]! - lo[i]!, M = hi[j]! - lo[j]!, ni = Math.max(1, Math.round(L / 2.2)), nj = Math.max(1, Math.round(M / 2.2)), n = N(ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0);
    for (let u = 0; u < ni; u++) for (let v = 0; v < nj; v++) { const at = (a: number, e: number): V => { const p: V = [0, 0, 0]; p[ax] = sg > 0 ? hi[ax]! : lo[ax]!; p[i] = lo[i]! + (L * a) / ni; p[j] = lo[j]! + (M * e) / nj; return P(...p); }; quad(b, skin, [at(u, v), at(u + 1, v), at(u + 1, v + 1), at(u, v + 1)], n, tint, town, o.a); }
  }
}
/** Bent bar with three sides. */
export function bar(b: Bufs, skin: 'rust' | 'dark', path: V[], r: number, tint: V, a: number) {
  const m = get(b, skin); let prev: number[] | null = null; for (let k = 0; k < path.length; k++) { const p = path[k]!, q = path[Math.min(k + 1, path.length - 1)]!, o = path[Math.max(0, k - 1)]!, d: V = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...d) || 1, up: V = Math.abs(d[1] / l) > 0.8 ? [1, 0, 0] : [0, 1, 0], x: V = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], xl = Math.hypot(...x) || 1, X: V = [x[0] / xl, x[1] / xl, x[2] / xl], Y: V = [(X[1] * d[2] - X[2] * d[1]) / l, (X[2] * d[0] - X[0] * d[2]) / l, (X[0] * d[1] - X[1] * d[0]) / l];
    const ring = [0, 1, 2].map((i) => { const w = (i / 3) * 6.283, c = Math.cos(w), s = Math.sin(w), n: V = [X[0] * c + Y[0] * s, X[1] * c + Y[1] * s, X[2] * c + Y[2] * s]; return m.vert([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, i, k, tint, a); });
    if (prev) for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, n: V = [0, 1, 2].map((e) => m.n[ring[i]! * 3 + e]! + m.n[ring[j]! * 3 + e]!) as V; m.tri(prev[i]!, prev[j]!, ring[j]!, n); m.tri(prev[i]!, ring[j]!, ring[i]!, n); } prev = ring; }
}

/** One wall or floor: smooth where whole, bare block where chipped, ragged where torn. */
export function sheetMesh(town: Town, index: number, s: Sheet): Bufs {
  const out: Bufs = {}, rng = new Rng(index * 77 + 5), floor = s.axis === 'y', paint = PAINT[s.tint]!, W = s.nu + 1; const cell = (i: number, j: number) => (i < 0 || j < 0 || i >= s.nu || j >= s.nv ? 0 : s.cell[j * s.nu + i]!), torn = (i: number, j: number) => i >= 0 && j >= 0 && i < s.nu && j < s.nv && !!s.torn[j * s.nu + i];
  // Corners beside damage move, so broken edges are never straight.
  const du = new Float32Array(W * (s.nv + 1)), dv = new Float32Array(W * (s.nv + 1)), loose = new Uint8Array(W * (s.nv + 1)); for (let j = 0; j <= s.nv; j++) for (let i = 0; i <= s.nu; i++) if (torn(i - 1, j - 1) || torn(i, j - 1) || torn(i - 1, j) || torn(i, j)) { const k = j * W + i; loose[k] = 1; du[k] = (rng.next() - 0.5) * s.s * 0.75; dv[k] = (rng.next() - 0.5) * s.s * 0.75; }
  const P = (i: number, j: number, side: number): V => { const k = j * W + i, u = s.u + i * s.s + du[k]!, v = s.v + j * s.s + dv[k]!, w = s.at + (side ? s.t : 0); return s.axis === 'x' ? [w, v, u] : s.axis === 'y' ? [u, w, v] : [u, v, w]; }, N = (g: number): V => (s.axis === 'x' ? [g, 0, 0] : s.axis === 'y' ? [0, g, 0] : [0, 0, g]);
  const seen = new Uint8Array(s.nu * s.nv), wild = (i: number, j: number) => loose[j * W + i]! | loose[j * W + i + 1]! | loose[(j + 1) * W + i]! | loose[(j + 1) * W + i + 1]!, bare: V = [0.94, 0.92, 0.88], conc: V = [0.96, 0.94, 0.9], big = floor ? 4 : 4;
  for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) {
    const c = cell(i, j), k = j * s.nu + i; if (!c || seen[k]) continue; let w = 1, h = 1; if (!wild(i, j)) { const ok = (a: number, b: number) => a < s.nu && b < s.nv && cell(a, b) === c && !seen[b * s.nu + a] && !wild(a, b); while (w < big && ok(i + w, j)) w++; grow: while (h < big) { for (let a = i; a < i + w; a++) if (!ok(a, j + h)) break grow; h++; } } for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) seen[b * s.nu + a] = 1;
    for (const side of [0, 1]) quad(out, floor ? 'cast' : c === 2 ? 'cinder' : 'render', [P(i, j, side), P(i + w, j, side), P(i + w, j + h, side), P(i, j + h, side)], N(side ? 1 : -1), floor ? conc : c === 2 ? bare : paint, town);
  }
  // Edges of openings and breaks.
  for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) { if (!cell(i, j)) continue; for (const [a, b, i0, j0, i1, j1] of [[1, 0, i + 1, j, i + 1, j + 1], [-1, 0, i, j, i, j + 1], [0, 1, i, j + 1, i + 1, j + 1], [0, -1, i, j, i + 1, j]] as const) {
    if (cell(i + a, j + b) || (j + b < 0 && !floor && s.v <= 0.01)) continue; const n: V = s.axis === 'x' ? [0, b, a] : s.axis === 'y' ? [a, 0, b] : [a, b, 0], t = torn(i + a, j + b); quad(out, t ? 'cinder' : floor ? 'cast' : 'render', [P(i0, j0, 0), P(i1, j1, 0), P(i1, j1, 1), P(i0, j0, 1)], n, t ? [0.8, 0.77, 0.72] : floor ? conc : paint, town);
    if (t && rng.next() < (floor ? 0.62 : 0.24)) { const A = P(i0, j0, 0), B = P(i1, j1, 1), m: V = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], L = rng.range(0.35, floor ? 1.5 : 0.9), dr = rng.range(-0.25, 0.7), w: V = [rng.range(-0.25, 0.25), rng.range(-0.25, 0.25), rng.range(-0.25, 0.25)]; bar(out, 'rust', [0, 0.35, 0.7, 1].map((e): V => [m[0] + (n[0] + w[0] * e) * L * e, m[1] + (n[1] * L + w[1]) * e - dr * L * e * e, m[2] + (n[2] + w[2] * e) * L * e]), 0.013, [0.75, 0.6, 0.5], 0.7); } } }
  return out;
}
/** Which part of the town something is drawn with. */
export const CHUNKS = 12; export const chunkOf = (x: number, z: number) => clamp(Math.floor((x + TOWN.x) / (TOWN.x / 2)), 0, 3) + 4 * clamp(Math.floor((z + TOWN.z) / ((TOWN.z * 2) / 3)), 0, 2);
export const sheetChunk = (s: Sheet) => { const u = s.u + (s.nu * s.s) / 2; return s.axis === 'x' ? chunkOf(s.at, u) : s.axis === 'y' ? chunkOf(u, s.v + (s.nv * s.s) / 2) : chunkOf(u, s.at); };

/** Everything of the houses that is not a sheet: stairs, sills, balconies, tanks, wires, plus the loose rubble. */
export function trim(town: Town): Bufs[] {
  const out: Bufs[] = Array.from({ length: CHUNKS }, () => ({})), rng = new Rng(404), P = town.plan, conc: V = [0.95, 0.93, 0.89];
  for (const r of P.ramps) { const n = 18, up = r.b > r.a, H = Math.abs(r.b - r.a) / n, L = (r.x1 - r.x0) / n, b = out[chunkOf((r.x0 + r.x1) / 2, r.z0)]!, base = Math.min(r.a, r.b); for (let i = 0; i < n; i++) { const k = up ? i : n - 1 - i, x = r.x0 + i * L, y = base + (k + 1) * H; box(b, 'cast', [x, y - 0.34, r.z0 + 0.04], [x + L, y, r.z1 - 0.04], conc, town, { a: 0.24 + 0.1 * (k / n), skip: k ? '' : '' }); } }
  for (const s of P.solids) if (s.own === 'lintel' || s.own === 'kerb') box(out[chunkOf((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2)]!, s.own === 'kerb' ? 'cinder' : 'cast', [s.x0, s.y0, s.z0], [s.x1, s.y1, s.z1], conc, town);
  HOUSES.forEach((h, n) => {
    const sheets = P.sheets.filter((s) => s.axis !== 'y' && s.v === 0 && s.t === 0.3 && ((s.axis === 'z' && s.u === h.x0 && (s.at === h.z0 || Math.abs(s.at - h.z1 + 0.3) < 0.01)) || (s.axis === 'x' && s.u === h.z0 && (s.at === h.x0 || Math.abs(s.at - h.x1 + 0.3) < 0.01))));
    for (const s of sheets) { const outw = s.axis === 'z' ? (s.at === h.z0 ? -1 : 1) : s.at === h.x0 ? -1 : 1, face = outw < 0 ? s.at : s.at + s.t, per = STOREY * 2, b = (u: number) => out[s.axis === 'z' ? chunkOf(u, s.at) : chunkOf(s.at, u)]!;
      const slab = (u0: number, u1: number, y0: number, y1: number, d: number, skin: 'cast' | 'rust' | 'render', tint: V) => { const a = face, c = face + outw * d, lo: V = s.axis === 'z' ? [u0, y0, Math.min(a, c)] : [Math.min(a, c), y0, u0], hi: V = s.axis === 'z' ? [u1, y1, Math.max(a, c)] : [Math.max(a, c), y1, u1]; box(b(u0), skin, lo, hi, tint, town); };
      for (let f = 0; f < h.floors; f++) { const j = f * per + 1; for (let i = 0; i < s.nu; i++) { const open = (q: number) => q >= 0 && q < s.nu && !s.cell[(j + 1) * s.nu + q] && !s.torn[(j + 1) * s.nu + q] && s.cell[j * s.nu + q]; if (!open(i) || open(i - 1)) continue; let e = i; while (open(e)) e++; const u0 = s.u + i * s.s, u1 = s.u + e * s.s, y = (j + 1) * 0.5, v = rng.next(); slab(u0 - 0.1, u1 + 0.1, y - 0.1, y, 0.12, 'cast', conc);
        if (f > 0 && v < 0.2 && s.cell[(j - 1) * s.nu + i]) { const y0 = f * STOREY; slab(u0 - 0.6, u1 + 0.6, y0 - 0.14, y0 + 0.04, 1.15, 'cast', conc); if (rng.next() < 0.75) { const p = face + outw * 1.1, at = (u: number, yy: number, d = p): V => (s.axis === 'z' ? [u, yy, d] : [d, yy, u]); for (const yy of [0.95, 0.5]) bar(b(u0), 'rust', [at(u0 - 0.55, y0 + yy), at((u0 + u1) / 2, y0 + yy + rng.range(-0.08, 0.02)), at(u1 + 0.55, y0 + yy)], 0.022, [0.5, 0.5, 0.52], 0.9); for (let u = u0 - 0.55; u <= u1 + 0.56; u += 0.42) bar(b(u0), 'rust', [at(u, y0), at(u, y0 + 0.95)], 0.014, [0.5, 0.5, 0.52], 0.9); } }
        else if (v < 0.36) { const y1 = y - 0.75; slab(u0 + 0.1, u0 + 0.95, y1, y1 + 0.58, 0.34, 'rust', [1.7, 1.75, 1.7]); }
        // What is left of a frame.
        if (rng.next() < 0.6) { const mid = face - outw * 0.14, at = (u: number, yy: number): V => (s.axis === 'z' ? [u, yy, mid] : [mid, yy, u]), wood: V = [0.62, 0.6, 0.56]; bar(b(u0), 'dark', [at(u0 + 0.04, y), at(u0 + 0.04, y + 1.5)], 0.035, wood, 0.4); if (rng.next() < 0.6) bar(b(u0), 'dark', [at((u0 + u1) / 2, y), at((u0 + u1) / 2 + rng.range(-0.1, 0.1), y + 1.5)], 0.03, wood, 0.4); } } }
      // Drain pipe.
      if (rng.next() < 0.5 && h.ruin < 0.5) { const u = s.u + (rng.next() < 0.5 ? 0.5 : s.nu * s.s - 0.5), p = face + outw * 0.1; bar(b(u), 'dark', [0.1, 0.5, 1].map((k): V => (s.axis === 'z' ? [u, h.floors * STOREY * k * 0.95, p] : [p, h.floors * STOREY * k * 0.95, u])), 0.055, [0.7, 0.68, 0.62], 0.75); }
    }
    // Roof mast and wires to the next house.
    if (h.ruin < 0.5) { const x = h.x0 + 2 + rng.next() * 3, z = h.z0 + 2 + rng.next() * 3, y = h.floors * STOREY; bar(out[chunkOf(x, z)]!, 'dark', [[x, y, z], [x + 0.1, y + 2.6, z]], 0.02, [0.5, 0.5, 0.5], 1); for (let k = 0; k < 4; k++) bar(out[chunkOf(x, z)]!, 'dark', [[x + 0.1 - 0.4, y + 1.8 + k * 0.2, z], [x + 0.5, y + 1.8 + k * 0.2, z]], 0.009, [0.5, 0.5, 0.5], 1); }
    const next = HOUSES[(n + 1) % HOUSES.length]!; if (Math.hypot(next.x0 - h.x0, next.z0 - h.z0) < 42) for (let k = 0; k < 2; k++) { const a: V = [(h.x0 + h.x1) / 2 + k, 5.6 + k * 0.7, h.z0 - 0.05], c: V = [(next.x0 + next.x1) / 2 - k, 6 + k * 0.5, next.z0 - 0.05], sag = 1.1 + k * 0.5; bar(out[chunkOf((a[0] + c[0]) / 2, (a[2] + c[2]) / 2)]!, 'dark', Array.from({ length: 12 }, (_, i): V => { const t = i / 11; return [lerp(a[0], c[0], t), lerp(a[1], c[1], t) - sag * 4 * t * (1 - t), lerp(a[2], c[2], t)]; }), 0.012, [0.3, 0.3, 0.3], 1); }
  });
  // Broken blocks, thickest where the ground is broken.
  const LOOK: [Skin, V][] = [['cinder', [0.95, 0.92, 0.86]], ['cast', [0.9, 0.88, 0.84]], ['render', [0.96, 0.9, 0.8]], ['cinder', [0.82, 0.8, 0.76]]];
  for (let k = 0; k < 9000; k++) { const x = rng.range(-TOWN.x, TOWN.x), z = rng.range(-TOWN.z, TOWN.z), l = litter(x, z); if (rng.next() > l * l * 0.62 || CUTS.some((c) => x > c.x0 - 0.6 && x < c.x1 + 0.6 && z > c.z0 - 0.6 && z < c.z1 + 0.6)) continue; const y = land(x, z), s = 0.08 + 0.5 * rng.next() ** 3.2, slab = s > 0.24 && rng.next() < 0.4, [skin, t] = LOOK[rng.int(4)]!, b = out[chunkOf(x, z)]!; chunk(b, skin as 'cast', x, y + s * 0.18, z, slab ? [s * 1.9, s * 0.35, s * 1.4] : [s, s * 0.7, s * 0.85], rng, t, 0.62 + 0.3 * rng.next()); if (slab && rng.next() < 0.7) for (let q = 0; q < 3; q++) { const a = rng.next() * 6.28, L = rng.range(0.4, 1.3); bar(b, 'rust', [[x, y + s * 0.3, z], [x + Math.cos(a) * L * 0.6, y + s * 0.4 + L * 0.35, z + Math.sin(a) * L * 0.6], [x + Math.cos(a) * L, y + s * 0.3 + L * rng.range(0.1, 0.7), z + Math.sin(a) * L]], 0.012, [0.75, 0.6, 0.5], 0.85); } }
  return out;
}
/** Uneven block: a box whose corners have been pushed about. */
export function chunk(b: Bufs, skin: Exclude<Skin, 'ground' | 'dug'>, x: number, y: number, z: number, s: V, rng: Rng, tint: V, a: number) {
  const yw = rng.next() * 6.283, pt = rng.range(-0.5, 0.5), rl = rng.range(-0.5, 0.5), c: V[] = []; for (let i = 0; i < 8; i++) { let px = (i & 1 ? 0.5 : -0.5) * s[0] * rng.range(0.65, 1.1), py = (i & 2 ? 0.5 : -0.5) * s[1] * rng.range(0.7, 1.1), pz = (i & 4 ? 0.5 : -0.5) * s[2] * rng.range(0.65, 1.1); [py, pz] = [py * Math.cos(pt) - pz * Math.sin(pt), py * Math.sin(pt) + pz * Math.cos(pt)]; [px, py] = [px * Math.cos(rl) - py * Math.sin(rl), px * Math.sin(rl) + py * Math.cos(rl)]; c.push([x + px * Math.cos(yw) + pz * Math.sin(yw), y + py, z - px * Math.sin(yw) + pz * Math.cos(yw)]); }
  for (const f of [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [4, 5, 7, 6], [0, 2, 3, 1]] as const) { const q = f.map((i) => c[i]!) as [V, V, V, V], m: V = [0, 1, 2].map((e) => (q[0][e]! + q[1][e]! + q[2][e]! + q[3][e]!) / 4 - [x, y, z][e]!) as V, l = Math.hypot(...m) || 1; quad(b, skin, q, [m[0] / l, m[1] / l, m[2] / l], tint, null, a); }
}

/** Streets and yards. The two weights say how much earth and rubble shows. */
export function groundMesh(town: Town): Bufs[] {
  const out: Bufs[] = Array.from({ length: CHUNKS }, () => ({})); const cut = (x0: number, z0: number, x1: number, z1: number) => CUTS.some((c) => x0 < c.x1 - 0.01 && x1 > c.x0 + 0.01 && z0 < c.z1 - 0.01 && z1 > c.z0 + 0.01) || EXITS.some((e) => e.kind === 'ladder' && Math.abs((x0 + x1) / 2 - e.x) < 0.6 && Math.abs((z0 + z1) / 2 - e.z) < 0.6);
  const line = (a: number, b: number, cuts: number[]) => { const l: number[] = []; for (let v = a; v <= b; v++) l.push(v); for (const c of cuts) if (!l.some((v) => Math.abs(v - c) < 0.01)) l.push(c); return l.sort((p, q) => p - q); };
  const shafts = EXITS.filter((e) => e.kind === 'ladder'), xs = line(-TOWN.x - 1, TOWN.x + 1, [...CUTS.flatMap((c) => [c.x0, c.x1]), ...shafts.flatMap((e) => [e.x - 0.55, e.x + 0.55])]), zs = line(-TOWN.z - 1, TOWN.z + 1, [...CUTS.flatMap((c) => [c.z0, c.z1]), ...shafts.flatMap((e) => [e.z - 0.55, e.z + 0.55])]), W = xs.length, H = zs.length, light = new Float32Array(W * H), id = new Map<number, number>();
  const Y = (x: number, z: number) => land(x, z), nrm = (x: number, z: number): V => { const e = 0.35, a = (Y(x + e, z) - Y(x - e, z)) / (2 * e), b = (Y(x, z + e) - Y(x, z - e)) / (2 * e), l = Math.hypot(a, 1, b); return [-a / l, 1 / l, -b / l]; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = xs[i]!, z = zs[j]!, inn = HOUSES.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1); light[j * W + i] = inn ? Math.max(0.2, sky(town, x, Y(x, z) + 0.05, z, 0, 1, 0)) : sky(town, x, Y(x, z) + 0.05, z, 0, 1, 0); }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    if (cut(xs[i]!, zs[j]!, xs[i + 1]!, zs[j + 1]!)) continue; const ch = chunkOf((xs[i]! + xs[i + 1]!) / 2, (zs[j]! + zs[j + 1]!) / 2), b = get(out[ch]!, 'ground');
    const v = (a: number, c: number) => { const key = (c * W + a) * CHUNKS + ch; let k = id.get(key); if (k === undefined) { const x = xs[a]!, z = zs[c]!, inn = HOUSES.some((h) => x > h.x0 + 0.1 && x < h.x1 - 0.1 && z > h.z0 + 0.1 && z < h.z1 - 0.1), n = nrm(x, z), rub = litter(x, z) * (inn ? 0.55 : 1), t = inn ? 0.78 : 0.95 + 0.08 * noise.at(x * 0.2, z * 0.2); k = b.vert([x, Y(x, z), z], n, inn ? 0.32 : earth(x, z), Math.max(rub, clamp((1 - n[1]) * 7, 0, 1)), [t, t * 0.98, t * 0.95], light[c * W + a]!); id.set(key, k); } return k; };
    const a = v(i, j), c = v(i + 1, j), d = v(i + 1, j + 1), e = v(i, j + 1); if ((i + j) % 2) { b.tri(a, c, d, [0, 1, 0]); b.tri(a, d, e, [0, 1, 0]); } else { b.tri(a, c, e, [0, 1, 0]); b.tri(c, d, e, [0, 1, 0]); }
  }
  // Farther out the streets go on in larger steps.
  const far = get(out[0]!, 'ground'), hs = (x: number, z: number) => land(x, z) - 0.02; for (let z = -140; z < 140; z += 4) for (let x = -150; x < 150; x += 4) { if (x + 4 > -TOWN.x - 1 && x < TOWN.x + 1 && z + 4 > -TOWN.z - 1 && z < TOWN.z + 1) { if (x >= -TOWN.x && x + 4 <= TOWN.x + 1 && z >= -TOWN.z && z + 4 <= TOWN.z + 1) continue; } const inside = (px: number, pz: number) => Math.abs(px) < TOWN.x && Math.abs(pz) < TOWN.z, q = [[x, z], [x + 4, z], [x + 4, z + 4], [x, z + 4]].map(([a, c]) => far.vert([a!, hs(a!, c!) - (inside(a!, c!) ? 0.5 : 0), c!], [0, 1, 0], 0.7, 0.3, [0.95, 0.93, 0.9], 0.8)); far.tri(q[0]!, q[1]!, q[2]!, [0, 1, 0]); far.tri(q[0]!, q[2]!, q[3]!, [0, 1, 0]); }
  return out;
}

/** Skin of the dug spaces, drawn where the hollow meets solid earth. */
export function tunnelMesh(): Bufs {
  const out: Bufs = {}, b = get(out, 'dug'), S = 0.34, X = -57, Z = -41, nx = Math.ceil(115 / S), nz = Math.ceil(83 / S), y0 = DEEP - 0.36, ny = Math.ceil(6.1 / S), idx = new Map<number, number>(), key = (i: number, j: number, k: number) => (j * nz + k) * nx + i;
  // Only columns near a tunnel are looked at.
  const near = new Uint8Array(nx * nz); for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const x = X + i * S, z = Z + k * S; for (const l of LEGS) { const dx = l.b.x - l.a.x, dz = l.b.z - l.a.z, t = clamp(((x - l.a.x) * dx + (z - l.a.z) * dz) / (dx * dx + dz * dz), 0, 1); if (Math.hypot(x - l.a.x - dx * t, z - l.a.z - dz * t) < 2.4) { near[k * nx + i] = 1; break; } } if (!near[k * nx + i] && ((Math.abs(x + 30) < 5.6 && Math.abs(z + 14) < 4.6) || (Math.abs(x - 38) < 4.4 && Math.abs(z + 14) < 4) || (Math.abs(x + 8.5) < 4 && Math.abs(z - 23.5) < 3.6))) near[k * nx + i] = 1; }
  const F = new Float32Array(nx * nz * (ny + 1)).fill(1); for (let j = 0; j <= ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) if (near[k * nx + i]) F[key(i, j, k)] = hollow(X + i * S, y0 + j * S, Z + k * S);
  const grad = (x: number, y: number, z: number): V => { const e = 0.09, g: V = [hollow(x + e, y, z) - hollow(x - e, y, z), hollow(x, y + e, z) - hollow(x, y - e, z), hollow(x, y, z + e) - hollow(x, y, z - e)], l = Math.hypot(...g) || 1; return [-g[0] / l, -g[1] / l, -g[2] / l]; };
  const vert = (i: number, j: number, k: number) => { const id = key(i, j, k), old = idx.get(id); if (old !== undefined) return old; let n = 0, px = 0, py = 0, pz = 0; const v = (a: number, c: number, d: number) => F[key(i + a, j + c, k + d)]!; for (const [a, c] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const) { const A = v(a & 1, (a >> 1) & 1, a >> 2), C = v(c & 1, (c >> 1) & 1, c >> 2); if (A < 0 === C < 0) continue; const t = A / (A - C); px += lerp(a & 1, c & 1, t); py += lerp((a >> 1) & 1, (c >> 1) & 1, t); pz += lerp(a >> 2, c >> 2, t); n++; }
    n ||= 1; const x = X + (i + px / n) * S, z = Z + (k + pz / n) * S, y = Math.min(y0 + (j + py / n) * S, land(x, z) + 0.02), g = grad(x, y, z), bot = smoothstep(0.75, 0.95, g[1]), d = 0.82 + 0.25 * noise.at(x * 0.8, z * 0.8 + y), top = y > -2.6 ? probeSky(x, y, z) : 0; const id2 = b.vert([x, y, z], g, x, z, bot > 0.5 ? [0.72 * d, 0.68 * d, 0.62 * d] : [0.98 * d, 0.93 * d, 0.86 * d], top > 0.02 ? top : -lamp(x + g[0] * 0.1, y + g[1] * 0.1, z + g[2] * 0.1, g[0], g[1], g[2])); idx.set(id, id2); return id2; };
  for (let j = 1; j < ny; j++) for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { if (!near[k * nx + i]) continue; const a = F[key(i, j, k)]! < 0; for (const [e, p, q] of [[1, [0, 1, 0], [0, 0, 1]], [2, [1, 0, 0], [0, 0, 1]], [4, [1, 0, 0], [0, 1, 0]]] as const) { const o = F[key(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2))]! < 0; if (a === o) continue; const x = X + i * S, z = Z + k * S, y = y0 + j * S; if (y > land(x, z) + 0.1 && y > -0.3) continue; const A = vert(i - p[0] - q[0], j - p[1] - q[1], k - p[2] - q[2]), B = vert(i - q[0], j - q[1], k - q[2]), C = vert(i, j, k), D = vert(i - p[0], j - p[1], k - p[2]), g = a ? -1 : 1, n: V = [(e & 1) * g, ((e >> 1) & 1) * g, (e >> 2) * g]; b.tri(A, B, C, n); b.tri(A, C, D, n); } }
  // Frames of rough concrete, a cable and bulbs.
  const conc: V = [0.86, 0.84, 0.8]; for (const l of LEGS) { const dx = l.b.x - l.a.x, dz = l.b.z - l.a.z, L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz); for (let s = 1.6; s < L - 1.2; s += 3.3) { const t = s / L, x = l.a.x + dx * t, z = l.a.z + dz * t, y = l.a.y + (l.b.y - l.a.y) * t; if (y > -2.3) break; const side = (g: number) => { let e = 0.4; while (e < 1.9 && bore(x + Math.cos(yaw) * e * g, z - Math.sin(yaw) * e * g, y).d < -0.05) e += 0.05; return e; }, r = side(1), m = side(-1); if (r > 1.6 || m > 1.6) continue; const f = bore(x, z, y), at: V = [x, f.floor, z], k = -lamp(x, y + 1.5, z) * 0.8; box(out, 'cast', [r - 0.12, 0, -0.14], [r + 0.16, f.h - 0.5, 0.14], conc, null, { yaw, at, a: k }); box(out, 'cast', [-m - 0.16, 0, -0.14], [-m + 0.12, f.h - 0.5, 0.14], conc, null, { yaw, at, a: k }); box(out, 'cast', [-m - 0.1, f.h - 0.42, -0.14], [r + 0.1, f.h - 0.16, 0.14], conc, null, { yaw, at, a: k }); for (const [p, q] of [[-m, -m + 0.45], [r - 0.45, r]] as const) box(out, 'cast', [p, f.h - 0.62, -0.12], [q, f.h - 0.4, 0.12], conc, null, { yaw, at, a: k }); } }
  for (const l of LAMPS) { bar(out, 'dark', [[l.x, l.y + 0.3, l.z], [l.x, l.y + 0.08, l.z]], 0.012, [0.3, 0.3, 0.3], -0.6); bar(out, 'dark', [[l.x, l.y + 0.08, l.z], [l.x, l.y - 0.03, l.z]], 0.032, [1, 0.95, 0.85], -9); const c = Math.sin(l.yaw), d = Math.cos(l.yaw); bar(out, 'dark', Array.from({ length: 9 }, (_, i): V => { const t = i / 4 - 1; return [l.x + c * 3.3 * t + d * 0.12, l.y + 0.16 - 0.12 * (1 - Math.abs(t)) * Math.abs(t) * 4 * 0.5, l.z + d * 3.3 * t - c * 0.12]; }), 0.009, [0.05, 0.045, 0.04], -0.35); }
  // Ladders: two rails and rungs, from the floor to above the street.
  for (const e of EXITS) if (e.kind === 'ladder') { const c = Math.sin(e.yaw), d = Math.cos(e.yaw), at = (r: number, y: number): V => [e.x + c * 0.44 + d * r, y, e.z + d * 0.44 - c * r]; for (const r of [-0.24, 0.24]) bar(out, 'rust', [at(r, DEEP), at(r, -2.5), at(r, 1.05)], 0.028, [1.1, 1, 0.9], -0.3); for (let y = DEEP + 0.3; y < 0.9; y += 0.31) bar(out, 'rust', [at(-0.24, y), at(0.24, y)], 0.019, [1.1, 1, 0.9], y > -1 ? 0.35 : -lamp(e.x, y, e.z) - 0.05);
    for (const [p, q, r, s] of [[-0.75, -0.75, -0.55, 0.75], [0.55, -0.75, 0.75, 0.75], [-0.55, -0.75, 0.55, -0.55], [-0.55, 0.55, 0.55, 0.75]] as const) box(out, 'cast', [p, -0.7, q], [r, 0.16, s], [0.8, 0.78, 0.74], null, { at: [e.x, 0, e.z], a: 0.35 }); }
  return out;
}
/** Daylight reaching down a shaft or a slope. */
function probeSky(x: number, y: number, z: number): number { const f = bore(x, z, y - 0.8); if (f.floor > DEEP + 0.5) return Math.max(0, 1 - (land(x, z) - Math.min(y, 0)) / 3.6) * 0.75; for (const e of EXITS) if (e.kind === 'ladder' && Math.hypot(e.x - x, e.z - z) < 1.3) return Math.max(0, 0.42 * (1 + (y - 0.2) / 3)); return 0; }

/** Streets beyond the play area: plain housefronts with dark windows and broken tops. */
export function backdrop(): Bufs {
  const out: Bufs = {}, rng = new Rng(61); const front = (x: number, z: number, w: number, fl: number, axis: 'x' | 'z', dir: number, tint: V) => { const n = Math.max(2, Math.round(w / 1.6)), rows = fl * 3, st = rng.next() * 99, top = (i: number) => rows - Math.round(Math.max(0, noise.at(i * 0.3 + st, 1) - 0.1) * rows * 0.9); for (let i = 0; i < n; i++) for (let j = 0; j < top(i); j++) { const u0 = (i / n) * w, u1 = ((i + 1) / n) * w, y0 = (j / 3) * STOREY, y1 = ((j + 1) / 3) * STOREY, win = i % 2 === 1 && j % 3 === 1, P = (u: number, y: number): V => (axis === 'z' ? [x + u, y, z] : [x, y, z + u]), N: V = axis === 'z' ? [0, 0, dir] : [dir, 0, 0]; quad(out, win ? 'dark' : 'render', [P(u0, y0), P(u1, y0), P(u1, y1), P(u0, y1)], N, win ? [0.12, 0.11, 0.1] : tint, null, win ? 0.12 : 0.7); } };
  const tint = () => PAINT[rng.int(5)]!.map((v) => v * 0.72) as V; for (const s of [-1, 1]) { for (let x = -92; x < 90; ) { const w = rng.range(11, 19), d = rng.range(4, 15); if (Math.abs(x + w / 2) > 9) { const t = tint(), f = 2 + rng.int(4), z = s * (TOWN.z + 3 + d); front(x, z, w, f, 'z', -s, t); front(x, Math.min(z, z + s * 12), 12, f, 'x', -1, t); front(x + w, Math.min(z, z + s * 12), 12, f, 'x', 1, t); } x += w + rng.range(1, 5); } for (let z = -60; z < 60; ) { const w = rng.range(11, 18), d = rng.range(5, 16); if (Math.abs(z + w / 2) > 10) { const t = tint(), f = 2 + rng.int(4), x = s * (TOWN.x + 3 + d); front(x, z, w, f, 'x', -s, t); front(Math.min(x, x + s * 12), z, 12, f, 'z', -1, t); front(Math.min(x, x + s * 12), z + w, 12, f, 'z', 1, t); } z += w + rng.range(1, 5); } }
  for (let k = 0; k < 46; k++) { const a = (k / 46) * 6.283 + rng.range(-0.05, 0.05), r = rng.range(105, 145), w = rng.range(12, 24), x = Math.cos(a) * r, z = Math.sin(a) * r, t = tint(), f = 3 + rng.int(5); if (Math.abs(x) > Math.abs(z)) front(x, z - w / 2, w, f, 'x', -Math.sign(x), t); else front(x - w / 2, z, w, f, 'z', -Math.sign(z), t); } return out;
}
export const skinName = (s: Skin) => `${BAKED}${s}`;
