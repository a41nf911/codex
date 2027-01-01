import { Constants, RawTexture3D, Scene, Texture, VertexBuffer, type Mesh } from '../engine/babylon';

/** How full the space around a held model is, for its light only: red within a few millimetres, green within about two centimetres. */
export interface Fill { tex: RawTexture3D; lo: [number, number, number]; span: [number, number, number] }

const CELL = 0.0025, PAD = 6;

/** Averages over 2r+1 cells along one axis; the running sum keeps the cost the same for any r. */
function smear(a: Float32Array, n: [number, number, number], axis: 0 | 1 | 2, r: number): Float32Array {
  const step = [1, n[0], n[0] * n[1]] as const, o = new Float32Array(a.length), L = n[axis], s = step[axis], u = ((axis + 1) % 3) as 0 | 1 | 2, v = ((axis + 2) % 3) as 0 | 1 | 2, w = 1 / (2 * r + 1);
  for (let j = 0; j < n[v]; j++) for (let i = 0; i < n[u]; i++) {
    const b = i * step[u] + j * step[v]; let sum = 0; for (let k = 0; k < r; k++) sum += a[b + k * s]!;
    for (let k = 0; k < L; k++) { if (k + r < L) sum += a[b + (k + r) * s]!; if (k - r - 1 >= 0) sum -= a[b + (k - r - 1) * s]!; o[b + k * s] = sum * w; }
  }
  return o;
}

/** Fills a small grid with the model's own shape so that creases can be darkened and true corners rubbed bright. */
export function fillOf(meshes: Mesh[], scene: Scene): Fill {
  const parts = meshes.map((m) => ({ p: m.getVerticesData(VertexBuffer.PositionKind)!, i: m.getIndices()! })).filter((q) => q.p && q.i), lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const { p } of parts) for (let i = 0; i < p.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k]!, p[i]!); hi[k] = Math.max(hi[k]!, p[i]!); }
  const n = [0, 1, 2].map((k) => { lo[k]! -= PAD * CELL; return 2 * Math.ceil((hi[k]! - lo[k]! + PAD * CELL) / CELL / 2); }) as [number, number, number], [X, Y, Z] = n, size = X * Y * Z, cell = new Uint8Array(size);
  const mark = (x: number, y: number, z: number) => { cell[Math.floor((x - lo[0]!) / CELL) + X * (Math.floor((y - lo[1]!) / CELL) + Y * Math.floor((z - lo[2]!) / CELL))] = 1; };
  for (const { p, i } of parts) for (let t = 0; t < i.length; t += 3) {
    const a = i[t]! * 3, b = i[t + 1]! * 3, c = i[t + 2]! * 3, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nu = Math.ceil(Math.hypot(ux, uy, uz) / (CELL * 0.8)), nv = Math.ceil(Math.hypot(vx, vy, vz) / (CELL * 0.8));
    for (let g = 0; g <= nu; g++) { const f = g / (nu || 1); for (let h = 0; h <= nv; h++) { const q = (h / (nv || 1)) * (1 - f); mark(p[a]! + ux * f + vx * q, p[a + 1]! + uy * f + vy * q, p[a + 2]! + uz * f + vz * q); } }
  }
  // Whatever cannot be reached from outside is solid.
  const open = new Int32Array(size); let top = 0; open[top++] = 0; cell[0] = 2;
  while (top) { const c = open[--top]!, x = c % X, y = Math.floor(c / X) % Y, z = Math.floor(c / (X * Y)); const go = (d: number) => { if (!cell[d]) { cell[d] = 2; open[top++] = d; } }; if (x) go(c - 1); if (x < X - 1) go(c + 1); if (y) go(c - X); if (y < Y - 1) go(c + X); if (z) go(c - X * Y); if (z < Z - 1) go(c + X * Y); }
  // Halved before the averages: the finest level is not needed again.
  const h: [number, number, number] = [X / 2, Y / 2, Z / 2], full = new Float32Array(h[0] * h[1] * h[2]);
  for (let c = 0; c < size; c++) if (cell[c] !== 2) full[((c % X) >> 1) + h[0] * (((Math.floor(c / X) % Y) >> 1) + h[1] * (Math.floor(c / (X * Y)) >> 1))]! += 0.125;
  const over = (a: Float32Array, r: number) => smear(smear(smear(a, h, 0, r), h, 1, r), h, 2, r), near = over(full, 1), wide = over(over(full, 1), 2), data = new Uint8Array(full.length * 2);
  for (let c = 0; c < full.length; c++) { data[c * 2] = near[c]! * 255; data[c * 2 + 1] = wide[c]! * 255; }
  const tex = new RawTexture3D(data, h[0], h[1], h[2], Constants.TEXTUREFORMAT_RG, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  tex.name = 'fill'; tex.wrapU = tex.wrapV = tex.wrapR = Texture.CLAMP_ADDRESSMODE;
  return { tex, lo: lo as [number, number, number], span: [X * CELL, Y * CELL, Z * CELL] };
}
