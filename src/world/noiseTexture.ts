import { Constants, RawTexture, Scene, Texture } from '../engine/babylon';
import { Rng } from '../core/rng';

const N = 256, CELLS = 64;
let shared: { scene: Scene; tex: RawTexture } | null = null;

/**
 * One small tiling map that stands in for noise worked out per pixel. It covers 64 cells a side.
 * Red: smooth value noise. Green: scattered round blobs (bushes, wear spots).
 * Blue: the same noise with finer octaves. Alpha: short scratches, all running along x.
 */
export function noiseTexture(scene: Scene): RawTexture {
  if (shared?.scene === scene) return shared.tex;
  const rng = new Rng(4177), data = new Uint8Array(N * N * 4), wrap = (v: number, n: number) => ((v % n) + n) % n;
  const lattice = (n: number) => Float32Array.from({ length: n * n }, () => rng.next());
  const at = (g: Float32Array, n: number, x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
    const p = (i: number, j: number) => g[wrap(j, n) * n + wrap(i, n)]!;
    return (p(xi, yi) * (1 - u) + p(xi + 1, yi) * u) * (1 - v) + (p(xi, yi + 1) * (1 - u) + p(xi + 1, yi + 1) * u) * v;
  };
  const g1 = lattice(CELLS), g2 = lattice(CELLS * 2), g3 = lattice(N);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) {
    const x = (i / N) * CELLS, y = (j / N) * CELLS, a = at(g1, CELLS, x, y);
    data[k] = a * 255; data[k + 2] = (a * 0.5 + at(g2, CELLS * 2, x * 2, y * 2) * 0.3 + g3[j * N + i]! * 0.2) * 255;
  }
  for (let s = 0; s < 760; s++) {
    const cx = rng.next() * N, cy = rng.next() * N, r = 1.6 + rng.next() * rng.next() * 6, tone = 0.55 + 0.45 * rng.next(), m = Math.ceil(r + 1);
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
      const x = wrap(Math.floor(cx) + i, N), y = wrap(Math.floor(cy) + j, N), k = (y * N + x) * 4 + 1, rough = 0.75 + 0.5 * g3[y * N + x]!;
      data[k] = Math.max(data[k]!, 255 * tone * Math.min(1, Math.max(0, (r * rough - Math.hypot(i, j)) * 0.8)));
    }
  }
  for (let s = 0; s < 420; s++) {
    const y0 = rng.next() * N, x0 = rng.next() * N, len = 8 + rng.next() * 46, lean = (rng.next() - 0.5) * 0.35, tone = 60 + 195 * rng.next();
    for (let t = 0; t < len; t++) { const k = (wrap(Math.floor(y0 + t * lean), N) * N + wrap(Math.floor(x0 + t), N)) * 4 + 3; data[k] = Math.max(data[k]!, tone * Math.sin((Math.PI * t) / len)); }
  }
  const tex = RawTexture.CreateRGBATexture(data, N, N, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  tex.name = 'noise'; tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE; tex.anisotropicFilteringLevel = 4;
  shared = { scene, tex }; return tex;
}
