import { Mesh, Scene, VertexData, type Material } from './babylon';

type P3 = [number, number, number];
export type P2 = [number, number];
type M = number[]; // 3x4 row-major affine

const mul = (a: M, b: M): M => {
  const o = new Array<number>(12);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
    o[r * 4 + c] = a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + (c === 3 ? a[r * 4 + 3]! : 0);
  return o;
};
const ID: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** Rounded-corner outline helper. Points go counter-clockwise; radius per call. */
export function roundRect(w: number, h: number, r: number, seg = 3): P2[] {
  const out: P2[] = [], x = w / 2 - r, y = h / 2 - r;
  for (const [cx, cy, a0] of [[x, y, 0], [-x, y, 90], [-x, -y, 180], [x, -y, 270]] as const)
    for (let i = 0; i <= seg; i++) { const a = ((a0 + (90 * i) / seg) * Math.PI) / 180; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}

/** Catmull-Rom smoothing for organic outlines; points flagged with a third value stay sharp. */
export function smoothOutline(pts: ([number, number] | [number, number, 1])[], seg = 4): P2[] {
  const n = pts.length, out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const p1 = pts[i]!, p2 = pts[(i + 1) % n]!; const p0 = p1[2] ? p1 : pts[(i + n - 1) % n]!, p3 = p2[2] ? p2 : pts[(i + 2) % n]!;
    out.push([p1[0], p1[1]]);
    if (p1[2] && p2[2]) continue;
    for (let k = 1; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

function earcut(p: P2[]): number[] {
  const idx = p.map((_, i) => i), out: number[] = [];
  const area = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = p.length * p.length;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length]!, ib = idx[i]!, ic = idx[(i + 1) % idx.length]!;
      const a = p[ia]!, b = p[ib]!, c = p[ic]!, ar = area(a, b, c);
      if (ar < 0) continue;
      if (ar > 1e-14) {
        let clear = true;
        for (const j of idx) {
          if (j === ia || j === ib || j === ic) continue; const q = p[j]!;
          if (area(a, b, q) > 1e-14 && area(b, c, q) > 1e-14 && area(c, a, q) > 1e-14) { clear = false; break; }
        }
        if (!clear) continue;
        out.push(ia, ib, ic);
      }
      idx.splice(i, 1); cut = true; break;
    }
    if (!cut) idx.splice(0, 1);
  }
  if (idx.length === 3) out.push(idx[0]!, idx[1]!, idx[2]!);
  return out;
}

/**
 * Collects triangles from simple solids, then welds them with crease-aware
 * normals and world-scale texture coordinates. Counter-clockwise faces point
 * outward in the builder's own maths.
 */
export class Geo {
  private tris: number[] = [];
  private stack: M[] = [];
  private m: M = ID;
  constructor(private uvScale = 1, private crease = 38) {}

  at(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    this.stack.push(this.m);
    const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
    const X: M = [1, 0, 0, 0, 0, a, -b, 0, 0, b, a, 0], Y: M = [c, 0, d, 0, 0, 1, 0, 0, -d, 0, c, 0], Z: M = [e, -f, 0, 0, f, e, 0, 0, 0, 0, 1, 0];
    this.m = mul(this.m, mul([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z], mul(Y, mul(X, Z))));
    return this;
  }
  pop(): this { this.m = this.stack.pop() ?? ID; return this; }
  tri(a: P3, b: P3, c: P3): this {
    const m = this.m;
    for (const p of [a, b, c]) this.tris.push(m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2] + m[3]!, m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2] + m[7]!, m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2] + m[11]!);
    return this;
  }
  quad(a: P3, b: P3, c: P3, d: P3): this { return this.tri(a, b, c).tri(a, c, d); }

  /** Outline in the local (z, y) plane pushed along x, with rounded rims. Good for side profiles. */
  extrude(outline: P2[], width: number, bevel = 0, steps = bevel > 0.004 ? 3 : 1): this {
    let area = 0; const n = outline.length;
    for (let i = 0; i < n; i++) { const a = outline[i]!, b = outline[(i + 1) % n]!; area += a[0] * b[1] - b[0] * a[1]; }
    const o = area < 0 ? [...outline].reverse() : outline;
    const dir = o.map((p, i): P2 => {
      const a = o[(i + n - 1) % n]!, b = o[(i + 1) % n]!;
      const n1 = [p[1] - a[1], a[0] - p[0]], n2 = [b[1] - p[1], p[0] - b[0]];
      const l1 = Math.hypot(n1[0]!, n1[1]!) || 1, l2 = Math.hypot(n2[0]!, n2[1]!) || 1;
      let x = n1[0]! / l1 + n2[0]! / l2, y = n1[1]! / l1 + n2[1]! / l2; const l = Math.hypot(x, y) || 1; x /= l; y /= l;
      const c = Math.max(0.5, (x * n1[0]!) / l1 + (y * n1[1]!) / l1);
      return [x / c, y / c];
    });
    const rings: { x: number; p: P2[] }[] = [];
    for (let k = 0; k <= (bevel ? steps : 0); k++) {
      const f = bevel ? (k / steps) * Math.PI / 2 : 0, inset = bevel * (1 - Math.cos(f));
      rings.push({ x: width / 2 - bevel + bevel * Math.sin(f), p: o.map((p, i): P2 => [p[0] - dir[i]![0] * inset, p[1] - dir[i]![1] * inset]) });
    }
    const P = (x: number, p: P2): P3 => [x, p[1], p[0]], r0 = rings[0]!;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad(P(-r0.x, r0.p[i]!), P(r0.x, r0.p[i]!), P(r0.x, r0.p[j]!), P(-r0.x, r0.p[j]!));
      for (let k = 0; k < rings.length - 1; k++) {
        const u = rings[k]!, v = rings[k + 1]!;
        this.quad(P(u.x, u.p[i]!), P(v.x, v.p[i]!), P(v.x, v.p[j]!), P(u.x, u.p[j]!));
        this.quad(P(-v.x, v.p[i]!), P(-u.x, u.p[i]!), P(-u.x, u.p[j]!), P(-v.x, v.p[j]!));
      }
    }
    const last = rings[rings.length - 1]!, t = earcut(last.p), w = last.x;
    for (let i = 0; i < t.length; i += 3) {
      const a = last.p[t[i]!]!, b = last.p[t[i + 1]!]!, c = last.p[t[i + 2]!]!;
      this.tri(P(w, a), P(w, c), P(w, b)); this.tri(P(-w, a), P(-w, b), P(-w, c));
    }
    return this;
  }
  box(w: number, h: number, d: number, bevel = 0): this { return this.extrude([[-d / 2, -h / 2], [d / 2, -h / 2], [d / 2, h / 2], [-d / 2, h / 2]], w, bevel); }
  /** Box with softly rounded vertical profile corners. */
  rbox(w: number, h: number, d: number, r: number, bevel = r * 0.4, seg = 3): this { return this.extrude(roundRect(d, h, r, seg), w, bevel); }

  /** Profile of [z, radius] pairs spun around the z axis. */
  lathe(profile: P2[], seg = 24, start = 0, sweep = Math.PI * 2): this {
    for (let i = 0; i < profile.length - 1; i++) {
      const [z0, r0] = profile[i]!, [z1, r1] = profile[i + 1]!;
      for (let k = 0; k < seg; k++) {
        const a = start + (k / seg) * sweep, b = start + ((k + 1) / seg) * sweep, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const p: P3 = [r0 * ca, r0 * sa, z0], q: P3 = [r0 * cb, r0 * sb, z0], r: P3 = [r1 * cb, r1 * sb, z1], s: P3 = [r1 * ca, r1 * sa, z1];
        if (r0 > 1e-6) this.tri(p, q, r); if (r1 > 1e-6) this.tri(p, r, s);
      }
    }
    return this;
  }
  cyl(r: number, len: number, seg = 20, chamfer = 0): this {
    const h = len / 2;
    return this.lathe(chamfer ? [[-h, 0], [-h, r - chamfer], [-h + chamfer, r], [h - chamfer, r], [h, r - chamfer], [h, 0]] : [[-h, 0], [-h, r], [h, r], [h, 0]], seg);
  }
  /** Round bar following a polyline. */
  tube(path: P3[], r: number, seg = 10, closed = false): this {
    const rings: P3[][] = [], n = path.length;
    for (let i = 0; i < n; i++) {
      const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, p = path[i]!;
      const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(t[0]!, t[1]!, t[2]!) || 1; const d = t.map((v) => v / l) as P3;
      const up: P3 = Math.abs(d[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
      let u: P3 = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; const ul = Math.hypot(...u); u = u.map((v) => v / ul) as P3;
      const v: P3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      rings.push(Array.from({ length: seg }, (_, k): P3 => { const an = (k / seg) * Math.PI * 2, c = Math.cos(an) * r, s = Math.sin(an) * r; return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]; }));
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < seg; k++) { const A = rings[i]!, B = rings[(i + 1) % n]!, j = (k + 1) % seg; this.quad(A[k]!, A[j]!, B[j]!, B[k]!); }
    if (!closed) for (let k = 1; k < seg - 1; k++) { const A = rings[0]!, B = rings[n - 1]!; this.tri(A[0]!, A[k + 1]!, A[k]!); this.tri(B[0]!, B[k]!, B[k + 1]!); }
    return this;
  }
  get empty() { return this.tris.length === 0; }

  data(): VertexData {
    const t = this.tris, nt = t.length / 9, fn = new Float32Array(nt * 3), cos = Math.cos((this.crease * Math.PI) / 180);
    // Corners at the same place get one number, found in two steps so that the keys stay whole numbers.
    const M = 2 ** 25, half = M / 2, columns = new Map<number, number>(), spots = new Map<number, number>(), buckets: number[][] = [], corner = new Int32Array(nt * 3);
    const spot = (o: number) => {
      const a = (Math.round(t[o]! * 2e4) + half) * M + Math.round(t[o + 1]! * 2e4) + half; let c = columns.get(a); if (c === undefined) columns.set(a, (c = columns.size));
      const b = c * M + Math.round(t[o + 2]! * 2e4) + half; let n = spots.get(b); if (n === undefined) { spots.set(b, (n = spots.size)); buckets.push([]); } return n;
    };
    for (let i = 0; i < nt; i++) {
      const o = i * 9, ax = t[o + 3]! - t[o]!, ay = t[o + 4]! - t[o + 1]!, az = t[o + 5]! - t[o + 2]!, bx = t[o + 6]! - t[o]!, by = t[o + 7]! - t[o + 1]!, bz = t[o + 8]! - t[o + 2]!;
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; fn[i * 3] = x; fn[i * 3 + 1] = y; fn[i * 3 + 2] = z;
      for (let k = 0; k < 3; k++) { const n = spot(o + k * 3); corner[i * 3 + k] = n; buckets[n]!.push(i); }
    }
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], seen: number[][] = buckets.map(() => []);
    for (let i = 0; i < nt; i++) {
      const o = i * 9, l = Math.hypot(fn[i * 3]!, fn[i * 3 + 1]!, fn[i * 3 + 2]!); if (l < 1e-12) continue;
      const nx = fn[i * 3]! / l, ny = fn[i * 3 + 1]! / l, nz = fn[i * 3 + 2]! / l, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), face: number[] = [];
      for (let k = 0; k < 3; k++) {
        const q = o + k * 3, s = corner[i * 3 + k]!; let x = 0, y = 0, z = 0;
        for (const j of buckets[s]!) { const jl = Math.hypot(fn[j * 3]!, fn[j * 3 + 1]!, fn[j * 3 + 2]!); if (jl > 1e-12 && (fn[j * 3]! * nx + fn[j * 3 + 1]! * ny + fn[j * 3 + 2]! * nz) / jl > cos) { x += fn[j * 3]!; y += fn[j * 3 + 1]!; z += fn[j * 3 + 2]!; } }
        const nl = Math.hypot(x, y, z) || 1; x /= nl; y /= nl; z /= nl;
        const px = t[q]!, py = t[q + 1]!, pz = t[q + 2]!, u = this.uvScale;
        const [U, V] = ax >= ay && ax >= az ? [pz * u, py * u] : ay >= az ? [pz * u, px * u] : [px * u, py * u];
        // Shares a vertex already made here when its normal and texture place agree. Kept in fours: vertex, normal, texture across and up.
        const a = Math.round(x * 50) * 16384 + Math.round(y * 50) * 128 + Math.round(z * 50), ru = Math.round(U * 500), rv = Math.round(V * 500), l2 = seen[s]!; let vi = -1;
        for (let e = 0; e < l2.length; e += 4) if (l2[e + 1] === a && l2[e + 2] === ru && l2[e + 3] === rv) { vi = l2[e]!; break; }
        if (vi < 0) { vi = pos.length / 3; l2.push(vi, a, ru, rv); pos.push(px, py, pz); nor.push(x, y, z); uv.push(U, V); }
        face.push(vi);
      }
      idx.push(face[0]!, face[2]!, face[1]!);
    }
    const vd = new VertexData(); vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx; return vd;
  }
  mesh(name: string, scene: Scene, material: Material | null): Mesh {
    const m = new Mesh(name, scene); this.data().applyToMesh(m); m.material = material; m.isPickable = false; return m;
  }
}
