import { Color3, MeshBuilder, StandardMaterial, type BaseTexture, type Mesh, type Scene } from '../engine/babylon';
import { PLATE, plate, plateUv } from './plates';
import type { Vec3 } from '../core/math';
import type { Seat } from './Craters';

/** Puffs over a smoking fire. */
const PUFFS = 4;
/** Sheets of flame that run at different moments, so that no two neighbours move alike. */
const SHEETS = 5;
/** Fires lit where the ground could not be torn up. */
const LOOSE = 24;
/**
 * Fires that burn in the craters until the round is over. Nothing is simulated:
 * where a tongue is follows from the time alone, so all of them are six meshes of
 * upright cards, and what lies behind the eye is not drawn.
 */
export class Pyres {
  private flames: Mesh[] = []; private uvs = new Float32Array(8); private smoke: Mesh; private fm: Float32Array[] = []; private fc: Float32Array[] = []; private sm: Float32Array; private sc: Float32Array; private loose: Seat[] = []; private next = 0; private t = 0; private hiss = 0; private n = 0;
  /** Now and then one of the nearest is heard. */ onHiss: ((at: Vec3, k: number) => void) | null = null;
  constructor(scene: Scene, most: number) {
    const make = (name: string, t: BaseTexture, m: Float32Array, col: Float32Array, z: number) => { const k = new StandardMaterial(name, scene); k.diffuseTexture = t; k.useAlphaFromDiffuseTexture = true; k.disableLighting = true; k.emissiveColor = new Color3(1, 1, 1); k.backFaceCulling = false; k.disableDepthWrite = true; const q = MeshBuilder.CreatePlane(name, { size: 1 }, scene); q.material = k; q.isPickable = false; q.alwaysSelectAsActiveMesh = true; q.hasVertexAlpha = true; q.alphaIndex = z; q.thinInstanceSetBuffer('matrix', m, 16, false); q.thinInstanceSetBuffer('color', col, 4, false); q.thinInstanceCount = 0; q.setEnabled(false); k.forceCompilation(q, undefined, { useInstances: true }); return q; };
    const b = (most + LOOSE) * PUFFS, a = most * 3 + LOOSE; this.sm = new Float32Array(b * 16); this.sc = new Float32Array(b * 4); this.smoke = make('soot', plate('smoke', scene), this.sm, this.sc, 40); const fire = plate('fire', scene); this.smoke.setVerticesData('uv', plateUv(6, new Float32Array(8)));
    for (let i = 0; i < SHEETS; i++) { const m = new Float32Array(a * 16), c = new Float32Array(a * 4), q = make(`pyres${i}`, fire, m, c, 41 + i); q.setVerticesData('uv', this.uvs, true); this.fm.push(m); this.fc.push(c); this.flames.push(q); }
  }
  /** Sheets of flame drawn in the last frame. */ get drawn() { return this.n; } get extra() { return this.loose.length; }
  /** A fire on ground that cannot be torn up. */
  light(x: number, y: number, z: number, s: number) { if (this.loose.some((p) => Math.hypot(p.x - x, p.z - z) < s * 1.5)) return; const p = { x, y, z, s, smoky: this.loose.length % 3 === 0 }; if (this.loose.length < LOOSE) this.loose.push(p); else this.loose[this.next++ % LOOSE] = p; }
  clear() { this.loose = []; this.next = 0; this.n = 0; for (const m of [...this.flames, this.smoke]) { m.thinInstanceCount = 0; m.setEnabled(false); } }
  /** `yaw` is the way the eye looks, `wind` how far smoke drifts in a second. */
  update(dt: number, pits: readonly { seats: readonly Seat[] }[], eye: Vec3, yaw: number, wind: { x: number; z: number }) {
    if (!pits.length && !this.loose.length) { if (this.n) this.clear(); return; } this.t += dt; const T = this.t, fx = Math.sin(yaw), fz = Math.cos(yaw), cy = fz, sy = fx; const count = this.flames.map(() => 0); let s = 0, near: Seat | null = null, nd = 65;
    // An upright card turned to the eye: right is (cy, 0, -sy), up leans with the draught.
    const card = (m: Float32Array, i: number, x: number, y: number, z: number, w: number, h: number, lean: number) => { const o = i * 16; m[o] = cy * w; m[o + 1] = 0; m[o + 2] = -sy * w; m[o + 3] = 0; m[o + 4] = cy * lean; m[o + 5] = h; m[o + 6] = -sy * lean; m[o + 7] = 0; m[o + 8] = sy; m[o + 9] = 0; m[o + 10] = cy; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1; };
    const seat = (p: Seat) => {
      const dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz); if (d < nd) { nd = d; near = p; } if (dx * fx + dz * fz < -p.s * 3) return; const k = Math.abs(p.x * 3.7 + p.z * 5.3), many = d > p.s * 60 ? 1 : 3;
      for (let i = 0; i < many; i++) { const a = (Math.floor(k) + i * 2) % SHEETS, n = count[a]!, q = k + i * 2.1, r = i ? p.s * 0.6 : 0, sway = 0.9 + 0.1 * Math.sin(T * 1.9 + q * 3), h = p.s * (i ? 1.25 : 1.8) * sway, w = p.s * (i ? 1.35 : 1.8) * ((Math.floor(k) + i) % 2 ? -1 : 1); if ((n + 1) * 16 > this.fm[a]!.length) continue; card(this.fm[a]!, n, p.x + Math.cos(q) * r, p.y + h * 0.46, p.z + Math.sin(q) * r, w, h, Math.sin(T * 1.3 + q) * h * 0.08); this.fc[a]!.fill(1, n * 4, n * 4 + 4); count[a] = n + 1; }
      if (p.smoky && s + PUFFS <= this.sm.length / 16) for (let i = 0; i < PUFFS; i++) { const u = (T * 0.16 + k * 0.37 + i / PUFFS) % 1, v = u < 0 ? u + 1 : u, w = p.s * (0.9 + v * 2.6), a = Math.min(1, v * 6) * (1 - v) * 0.6, up = p.s * (0.9 + v * 6.5), t = v * 6; card(this.sm, s, p.x + wind.x * t + Math.sin(k + i * 2 + v * 3) * p.s * 0.4, p.y + up, p.z + wind.z * t, i % 2 ? w : -w, w, 0); const c = s++ * 4, g = 0.05 + v * 0.1; this.sc[c] = g; this.sc[c + 1] = g * 0.96; this.sc[c + 2] = g * 0.92; this.sc[c + 3] = a; }
    };
    for (const p of pits) for (const q of p.seats) seat(q); for (const q of this.loose) seat(q); this.n = count.reduce((a, b) => a + b, 0);
    this.flames.forEach((m, i) => { plateUv(Math.floor(T * 20 + i * 3.4) % PLATE.frames, this.uvs); if (count[i]) m.updateVerticesData('uv', this.uvs); });
    [...this.flames, this.smoke].forEach((m, i) => { const c = count[i] ?? s; m.thinInstanceCount = c; m.setEnabled(c > 0); if (c) { m.thinInstanceBufferUpdated('matrix'); m.thinInstanceBufferUpdated('color'); } });
    if (near && dt > 0 && (this.hiss -= dt) <= 0) { this.hiss = 0.24; this.onHiss?.(near, 0.5); }
  }
}
