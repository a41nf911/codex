import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, type Mesh, type Scene, type Vector3 } from '../engine/babylon';
import type { Vec3 } from '../core/math';

/** Puffs in one wave along a flight line and in one whirlwind, and loose pieces that circle in it. */
const WAVE = 170, SPIN = 250, BITS = 34, WAVES = 3, SPINS = 3;
/** Seconds the wind hangs in the air, and when the whirlwind pulls at what stands round it. */
const HANG = 1.5, PULLS = [0.3, 0.85, 1.4], LIFE = 3.6;
interface Wave { from: Vec3; dir: Vec3; side: Vec3; up: Vec3; length: number; speed: number; t: number; seed: number }
interface Whirl { at: Vec3; r: number; t: number; pulled: number; seed: number }
/**
 * The wind of the hurricane launcher: a turning tunnel of dust that opens behind
 * the shell from the muzzle on, and a whirlwind where it lands. Places follow from
 * the time alone; all the dust is one mesh and all the loose pieces another. The
 * harm is three sweeps for each whirlwind, asked for through `onPull`.
 */
export class Cyclone {
  private waves: Wave[] = []; private whirls: Whirl[] = []; private dust: Mesh; private bits: Mesh; private dm: Float32Array; private dc: Float32Array; private bm: Float32Array; private tone: [number, number, number] = [0.5, 0.42, 0.33];
  /** The whirlwind pulls once more at everything within `r`. */ onPull: ((at: Vec3, r: number, nth: number) => void) | null = null;
  constructor(scene: Scene, private share = 1) {
    const t = new DynamicTexture('gustArt', 64, scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D; t.hasAlpha = true; c.clearRect(0, 0, 64, 64); for (let i = 0; i < 30; i++) { const a = i * 2.39996, d = Math.sqrt(i / 30) * 18, x = 32 + Math.cos(a) * d * 1.05, y = 32 + Math.sin(a) * d * 0.7, r = 6 + ((i * 7) % 5) * 1.5, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); } t.update();
    const k = new StandardMaterial('gust', scene); k.diffuseTexture = t; k.useAlphaFromDiffuseTexture = true; k.disableLighting = true; k.emissiveColor = new Color3(1, 1, 1); k.backFaceCulling = false; k.disableDepthWrite = true;
    const n = WAVES * WAVE + SPINS * SPIN; this.dm = new Float32Array(n * 16); this.dc = new Float32Array(n * 4); const q = (this.dust = MeshBuilder.CreatePlane('gust', { size: 1 }, scene)); q.material = k; q.hasVertexAlpha = true; q.alphaIndex = 50; q.thinInstanceSetBuffer('matrix', this.dm, 16, false); q.thinInstanceSetBuffer('color', this.dc, 4, false);
    const s = new StandardMaterial('gustBits', scene); s.diffuseColor = new Color3(0.3, 0.25, 0.2); s.specularColor = new Color3(0, 0, 0); this.bm = new Float32Array(SPINS * BITS * 16); const b = (this.bits = MeshBuilder.CreatePolyhedron('gustBits', { type: 1, size: 0.5 }, scene)); b.material = s; b.thinInstanceSetBuffer('matrix', this.bm, 16, false);
    for (const m of [q, b]) { m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.thinInstanceCount = 0; m.setEnabled(false); (m.material as StandardMaterial).forceCompilation(m, undefined, { useInstances: true }); }
  }
  /** Still to pull at something. */ get busy() { return this.whirls.some((w) => w.pulled < PULLS.length); }
  /** Puffs drawn in the last frame. */ get drawn() { return this.dust.thinInstanceCount; } get blowing() { return this.waves.length; } get turning() { return this.whirls.length; }
  /** Colour of the dust. */ tint(c: readonly [number, number, number]) { this.tone = [c[0] * 1.25, c[1] * 1.25, c[2] * 1.25]; }
  /** Wind that opens behind a shell. `reach` is how far the shell will go at most. */
  wave(from: Vector3, dir: Vector3, reach: number, speed: number) { const l = Math.hypot(dir.x, dir.z) || 1, side = { x: dir.z / l, y: 0, z: -dir.x / l }, up = { x: dir.y * side.z, y: dir.z * side.x - dir.x * side.z, z: -dir.y * side.x }; if (this.waves.length >= WAVES) this.waves.shift(); this.waves.push({ from: { x: from.x, y: from.y, z: from.z }, dir: { x: dir.x, y: dir.y, z: dir.z }, side, up, length: reach, speed, t: 0, seed: Math.random() * 50 }); }
  /** The shell went off here: the wind goes no further. */
  stop(at: Vec3) { const w = this.waves.at(-1); if (w) w.length = Math.min(w.length, Math.hypot(at.x - w.from.x, at.y - w.from.y, at.z - w.from.z)); }
  whirl(at: Vec3, r: number) { if (this.whirls.length >= SPINS) { const i = this.whirls.findIndex((w) => w.pulled >= PULLS.length); this.whirls.splice(Math.max(0, i), 1); } this.whirls.push({ at: { x: at.x, y: at.y, z: at.z }, r, t: 0, pulled: 0, seed: Math.random() * 50 }); }
  clear() { this.waves = []; this.whirls = []; for (const m of [this.dust, this.bits]) { m.thinInstanceCount = 0; m.setEnabled(false); } }
  update(dt: number, eye: Vec3, yaw: number, light: number, wind: { x: number; z: number }) {
    if (!this.waves.length && !this.whirls.length) { if (this.dust.isEnabled(false)) this.clear(); return; } if (dt <= 0) return; const sx = Math.sin(yaw), cx = Math.cos(yaw), L = Math.max(0.12, Math.min(1, light)); let n = 0, b = 0;
    const puff = (x: number, y: number, z: number, w: number, h: number, a: number, shade: number, roll: number) => { const near = Math.hypot(x - eye.x, y - eye.y, z - eye.z), k = a * Math.max(0, Math.min(1, (near - w * 0.6 - 0.8) / 3)); if (k < 0.01) return; const o = n * 16, m = this.dm, c = Math.cos(roll), s = Math.sin(roll); m[o] = cx * c * w; m[o + 1] = s * w; m[o + 2] = -sx * c * w; m[o + 3] = 0; m[o + 4] = -cx * s * h; m[o + 5] = c * h; m[o + 6] = sx * s * h; m[o + 7] = 0; m[o + 8] = sx; m[o + 9] = 0; m[o + 10] = cx; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1; const q = n * 4; for (let i = 0; i < 3; i++) this.dc[q + i] = this.tone[i]! * shade * L; this.dc[q + 3] = k; n++; };
    this.waves = this.waves.filter((w) => (w.t += dt) < w.length / w.speed + HANG); const count = Math.round(WAVE * this.share), many = Math.round(SPIN * this.share), loose = Math.round(BITS * this.share);
    // Puffs stand closer together near the muzzle, where they are seen best.
    for (const w of this.waves) for (let i = 0; i < count; i++) { const s = 2 + w.length * ((i + 0.5) / count) ** 1.8, age = w.t - s / w.speed; if (s > w.length || age < 0 || age > HANG) continue; const far = 1 + s / 130, a = w.seed + (i % 3) * 2.094 + s * 0.42 / far - w.t * 9, r = (0.5 + 2.7 * Math.sqrt(age)) * far, c = Math.cos(a) * r, u = Math.sin(a) * r, size = (0.75 + 1.7 * age) * far; puff(w.from.x + w.dir.x * s + w.side.x * c + w.up.x * u, w.from.y + w.dir.y * s + w.up.y * u, w.from.z + w.dir.z * s + w.side.z * c + w.up.z * u, size * 1.7, size, 0.95 * (1 - age / HANG) ** 0.8, 1.75 + 0.45 * Math.sin(a), a + 1.571); }
    for (const w of this.whirls) {
      w.t += dt; while (w.pulled < PULLS.length && w.t >= PULLS[w.pulled]!) this.onPull?.(w.at, w.r, w.pulled++); const T = w.t, grow = Math.min(1, T / 0.35) ** 0.6, fade = Math.min(1, (LIFE - T) / 1.1), H = w.r * 1.9 * grow, X = w.at.x + wind.x * T * 0.3, Z = w.at.z + wind.z * T * 0.3; if (fade <= 0) continue; const lean = (h: number) => Math.sin(T * 2.1 + h * 3 + w.seed) * w.r * 0.13 * h;
      for (let i = 0; i < many; i++) {
        const base = i % 4 === 0, a = w.seed + i * 2.39996 + T * (base ? 3.2 : 8.5 - 3.5 * (i / many)); if (base) { const q = w.r * (0.3 + 0.62 * (((i * 0.618) % 1) + 0.1 * Math.sin(T * 3 + i))) * grow; puff(X + Math.cos(a) * q, w.at.y + w.r * 0.07, Z + Math.sin(a) * q, w.r * 0.42, w.r * 0.2, 0.42 * fade, 0.95 + 0.2 * Math.cos(a - yaw), 0); continue; }
        const h = (i * 0.61803 + T * 0.22) % 1, q = w.r * (0.1 + 0.4 * h ** 1.5) * grow, size = w.r * (0.15 + 0.32 * h); puff(X + Math.cos(a) * q + lean(h), w.at.y + h * H, Z + Math.sin(a) * q + lean(h + 0.4), size * 1.45, size, 0.85 * fade * Math.min(1, (1 - h) * 5), 1 + 0.45 * Math.cos(a + 0.8 - yaw) + 0.2 * h, Math.sin(a) * 0.22);
      }
      for (let i = 0; i < loose; i++) { const h = (i * 0.37 + T * 0.3) % 1, a = w.seed * 2 + i * 1.7 + T * (7 - 3 * h), q = w.r * (0.16 + 0.5 * h + 0.1 * Math.sin(i)) * grow, s = w.r * 0.022 * (0.6 + (i % 5) * 0.28) * fade, o = b++ * 16, m = this.bm, u = T * 6 + i, c = Math.cos(u) * s, d = Math.sin(u) * s; m.fill(0, o, o + 16); m[o] = c; m[o + 1] = d; m[o + 4] = -d; m[o + 5] = c; m[o + 10] = s * 1.5; m[o + 12] = X + Math.cos(a) * q; m[o + 13] = w.at.y + 0.3 + h * H * 0.85; m[o + 14] = Z + Math.sin(a) * q; m[o + 15] = 1; }
    }
    this.whirls = this.whirls.filter((w) => w.t < LIFE); this.dust.thinInstanceCount = n; this.bits.thinInstanceCount = b; this.dust.setEnabled(n > 0); this.bits.setEnabled(b > 0); if (n) { this.dust.thinInstanceBufferUpdated('matrix'); this.dust.thinInstanceBufferUpdated('color'); } if (b) this.bits.thinInstanceBufferUpdated('matrix');
  }
}
