/** Small sculpting kit: distance fields, surface nets, simplification and packing. Used only while building assets. */
import { MeshoptSimplifier } from 'meshoptimizer';

export const v = (x, y, z) => [x, y, z];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => mul(a, 1 / (len(a) || 1)), mixv = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
/** Smooth union. */
export const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** Tapered capsule, optionally flattened sideways. */
export function cone(a, b, ra, rb, flat = 1) {
  const A = [a[0] / flat, a[1], a[2]], B = [b[0] / flat, b[1], b[2]], d = sub(B, A), l2 = dot(d, d) || 1e-9, s = Math.min(1, flat);
  return (p) => { const q = [p[0] / flat, p[1], p[2]], t = clamp(dot(sub(q, A), d) / l2); return (len(sub(q, add(A, mul(d, t)))) - mix(ra, rb, t)) * s; };
}
export function ball(c, rx, ry = rx, rz = rx) { const s = Math.min(rx, ry, rz); return (p) => { const q = [(p[0] - c[0]) / rx, (p[1] - c[1]) / ry, (p[2] - c[2]) / rz], k = len(q); return k < 1e-6 ? -s : (k * (k - 1)) / (len([q[0] / rx, q[1] / ry, q[2] / rz]) || 1e-9); }; }
/** Repeatable value noise. */
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 91138233); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
export function noise(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), w = f(y - Y), q = f(z - Z); let r = 0; for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, c = i >> 2; r += h3(X + a, Y + b, Z + c) * (a ? u : 1 - u) * (b ? w : 1 - w) * (c ? q : 1 - q); } return r * 2 - 1; }
export const grad = (f, p, e = 0.002) => norm([f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])]);

/** Naive surface nets over a box, then two steps toward the true surface. */
export function nets(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), id = (i, j, k) => i + n[0] * (j + n[1] * k), g = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) g[id(i, j, k)] = f([lo[0] + i * h, lo[1] + j * h, lo[2] + k * h]);
  const at = new Int32Array(g.length).fill(-1), pos = [], tri = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let m = 0, c = [0, 0, 0], e = 0; const s = []; for (let q = 0; q < 8; q++) { s[q] = g[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (s[q] < 0) m |= 1 << q; } if (m === 0 || m === 255) continue;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b) && (s[a] < 0) !== (s[a | b] < 0)) { const t = s[a] / (s[a] - s[a | b]), P = [a & 1, (a >> 1) & 1, a >> 2]; P[b >> 1] += t; c = add(c, P); e++; }
    let p = [lo[0] + (i + c[0] / e) * h, lo[1] + (j + c[1] / e) * h, lo[2] + (k + c[2] / e) * h]; for (let r = 0; r < 2; r++) p = sub(p, mul(grad(f, p), clamp(f(p), -h, h) * 0.8)); at[id(i, j, k)] = pos.length; pos.push(p);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) tri.push(a, b, c, a, c, d); else tri.push(a, c, b, a, d, c); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const a = g[id(i, j, k)] < 0; if (a !== g[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], a); if (a !== g[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], a); if (a !== g[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], a);
  }
  return { pos, tri };
}
/** Fewer triangles while colour borders and creases stay. Per vertex: pos, nor, col [r,g,b,a]. */
export async function simplify(m, tris, weight = 0.5, error = 0.02) {
  await MeshoptSimplifier.ready; const n = m.pos.length, P = new Float32Array(m.pos.flat()), A = new Float32Array(n * 6); for (let i = 0; i < n; i++) { A.set(m.nor[i], i * 6); A.set(m.col[i].slice(0, 3), i * 6 + 3); }
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(m.tri), P, 3, A, 6, [weight, weight, weight, 1, 1, 1], null, Math.min(tris * 3, m.tri.length), error, []); return pick(m, Array.from(idx));
}
/** Keeps only the vertices in use. */
export function pick(m, tri) { const map = new Map(), out = { tri: [] }; for (const k of Object.keys(m)) if (k !== 'tri') out[k] = []; for (const i of tri) { if (!map.has(i)) { map.set(i, map.size); for (const k of Object.keys(m)) if (k !== 'tri') out[k].push(m[k][i]); } out.tri.push(map.get(i)); } return out; }
export function join(...ms) { const out = { tri: [] }; let base = 0; for (const m of ms) { for (const k of Object.keys(m)) if (k !== 'tri') (out[k] ??= []).push(...m[k]); for (const i of m.tri) out.tri.push(i + base); base += m.pos.length; } return out; }
/** How open the surface is to the sky and surroundings, 0..1. */
export function openness(f, p, n, reach = 0.16) { let o = 0, w = 0; for (let i = 1; i <= 5; i++) { const d = (reach * i) / 5, k = 1 / i; o += clamp(f(add(p, mul(n, d))) / d) * k; w += k; } return o / w; }
/** The four strongest influences from distances to bone volumes. */
export function skin(p, bones, soft) { const d = bones.map((b) => b.f(p)), m = Math.min(...d), l = d.map((x, i) => [bones[i].id, Math.exp(-(x - m) / (bones[i].soft ?? soft))]), by = new Map(); for (const [i, w] of l) by.set(i, Math.max(by.get(i) ?? 0, w)); const t = [...by].sort((a, b) => b[1] - a[1]).slice(0, 4).filter((x) => x[1] > 0.02), s = t.reduce((q, x) => q + x[1], 0); return t.map(([i, w]) => [i, w / s]); }

/** Compact little-endian buffers, base64 in JSON so every host serves them. */
export function pack(m, extra = {}) {
  const n = m.pos.length, lo = [0, 1, 2].map((i) => m.pos.reduce((a, p) => Math.min(a, p[i]), 9)), hi = [0, 1, 2].map((i) => m.pos.reduce((a, p) => Math.max(a, p[i]), -9)), b = Buffer.alloc(n * 26); let o = 0;
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { b.writeUInt16LE(Math.round(((m.pos[i][k] - lo[k]) / (hi[k] - lo[k])) * 65535), o); o += 2; } for (let k = 0; k < 3; k++) { b.writeInt8(Math.round(clamp(m.nor[i][k], -1, 1) * 127), o); o++; } b.writeUInt8(0, o++); for (let k = 0; k < 4; k++) b.writeUInt8(Math.round(clamp(m.col[i][k]) * 255), o++); for (let k = 0; k < 2; k++) { b.writeInt16LE(Math.round(clamp(m.uv[i][k], -7.9, 7.9) * 4096), o); o += 2; } const w = m.skin[i], q = [0, 1, 2, 3].map((k) => Math.round((w[k]?.[1] ?? 0) * 255)); q[0] += 255 - q.reduce((a, x) => a + x, 0); for (let k = 0; k < 4; k++) b.writeUInt8(w[k]?.[0] ?? 0, o++); for (let k = 0; k < 4; k++) b.writeUInt8(q[k], o++); }
  if (n > 65535) throw new Error('too many vertices'); return { n, lo: lo.map((x) => +x.toFixed(5)), hi: hi.map((x) => +x.toFixed(5)), v: b.toString('base64'), i: Buffer.from(new Uint16Array(m.tri).buffer).toString('base64'), ...extra };
}
