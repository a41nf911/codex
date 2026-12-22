import { Matrix, Vector3, type Mesh } from '../engine/babylon';

interface Rock { inv: Matrix; m: Matrix; x: number; y: number; z: number; r: number; shape: Shape }
interface Shape { pos: Float32Array; idx: ArrayLike<number>; r: number; cy: number }
export interface RockHit { at: Vector3; t: number; normal: Vector3 }
const CELL = 14, key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

/** Finds where a projectile meets a boulder or outcrop, against the same shapes that are drawn. */
export class RockField {
  private cells = new Map<number, Rock[]>(); private shapes = new Map<Mesh, Shape>();
  private p = new Vector3(); private q = new Vector3();
  clear() { this.cells.clear(); }
  private shape(mesh: Mesh): Shape {
    let s = this.shapes.get(mesh); if (s) return s; const pos = Float32Array.from(mesh.getVerticesData('position') ?? []), idx = mesh.getIndices() ?? []; let lo = Infinity, hi = -Infinity, r = 0;
    for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]!); hi = Math.max(hi, pos[i]!); } const cy = (lo + hi) / 2; for (let i = 0; i < pos.length; i += 3) r = Math.max(r, Math.hypot(pos[i]!, pos[i + 1]! - cy, pos[i + 2]!));
    this.shapes.set(mesh, (s = { pos, idx, r, cy })); return s;
  }
  add(mesh: Mesh, m: Matrix, scale: number) {
    const shape = this.shape(mesh), c = Vector3.TransformCoordinates(new Vector3(0, shape.cy, 0), m), r = shape.r * scale, rock: Rock = { m, inv: m.clone().invert(), x: c.x, y: c.y, z: c.z, r, shape };
    for (let x = c.x - r; x < c.x + r + CELL; x += CELL) for (let z = c.z - r; z < c.z + r + CELL; z += CELL) { const k = key(Math.min(x, c.x + r), Math.min(z, c.z + r)); let l = this.cells.get(k); if (!l) this.cells.set(k, (l = [])); if (!l.includes(rock)) l.push(rock); }
  }
  test(a: Vector3, b: Vector3): RockHit | null {
    const l = this.cells.get(key(b.x, b.z)); if (!l) return null; let best = 1.0001, hit: Rock | null = null, tri = 0;
    for (const k of l) {
      const reach = k.r + 1.2; if ((b.x - k.x) ** 2 + (b.y - k.y) ** 2 + (b.z - k.z) ** 2 > reach * reach) continue;
      Vector3.TransformCoordinatesToRef(a, k.inv, this.p); Vector3.TransformCoordinatesToRef(b, k.inv, this.q); const { pos, idx } = k.shape, ox = this.p.x, oy = this.p.y, oz = this.p.z, dx = this.q.x - ox, dy = this.q.y - oy, dz = this.q.z - oz;
      for (let i = 0; i < idx.length; i += 3) {
        const A = idx[i]! * 3, B = idx[i + 1]! * 3, C = idx[i + 2]! * 3, ax = pos[A]!, ay = pos[A + 1]!, az = pos[A + 2]!, e1x = pos[B]! - ax, e1y = pos[B + 1]! - ay, e1z = pos[B + 2]! - az, e2x = pos[C]! - ax, e2y = pos[C + 1]! - ay, e2z = pos[C + 2]! - az;
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-12) continue; const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue; const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t >= 0 && t < best) { best = t; hit = k; tri = i; }
      }
    }
    if (!hit) return null; const { pos, idx } = hit.shape, P = (i: number) => Vector3.TransformCoordinates(Vector3.FromArray(pos, idx[tri + i]! * 3), hit!.m), o = P(0), normal = Vector3.Cross(P(1).subtract(o), P(2).subtract(o)).normalize(); if (Vector3.Dot(normal, b.subtract(a)) > 0) normal.scaleInPlace(-1);
    return { at: Vector3.Lerp(a, b, best), t: best, normal };
  }
}
