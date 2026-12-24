import type { Vec3 } from '../core/math';
import type { Scene } from '../engine/babylon';
import { Fires, type Burning } from '../front/Fires';

interface Patch extends Vec3 { age: number; life: number; spread: number; size: number }
const TICK = 0.4;
/** Burning ground left by the fire cannon on the range. It creeps outward for a while, stops at walls, and dies down. */
export class Wildfire {
  readonly patches: Patch[] = []; private seat: (Vec3 & { r: number }) | null = null; private tick = 0; private hiss = 0; private flames: Fires;
  /** Whatever stands within reach of a flame, asked twice a second. */ onBurn: ((at: Vec3, r: number) => void) | null = null; onHiss: ((at: Vec3, k: number) => void) | null = null;
  constructor(scene: Scene, private floor: (x: number, y: number, z: number) => number, private open: (a: Vec3, b: Vec3) => boolean, readonly most: number) { this.flames = new Fires(scene, 170, 0.13, true); }
  clear() { this.patches.length = 0; this.seat = null; this.flames.clear(); }
  /** `far` makes the patches larger for hits a long way off, as the bursts are. */
  light(at: Vec3, r: number, secs: number, far = 1) {
    const p = { x: at.x, y: at.y + 0.4, z: at.z }; r *= far; this.seat = { ...p, r: r * 1.6 }; this.tick = 0.15; this.put(p, p, secs, far); for (let i = 0; i < 18; i++) { const a = i * 2.4, d = r * Math.sqrt((i + 1) / 18); this.put(p, { x: at.x + Math.cos(a) * d, y: p.y, z: at.z + Math.sin(a) * d }, secs * (0.7 + 0.3 * Math.random()), far); }
  }
  private put(from: Vec3, to: Vec3, life: number, size: number) {
    const y = this.floor(to.x, to.y + 1, to.z); if (Math.abs(to.y - y) > 9 || this.patches.some((p) => Math.abs(p.y - y) < 1 && Math.hypot(p.x - to.x, p.z - to.z) < 1.05 * size) || (from !== to && !this.open({ x: from.x, y: from.y + 0.3, z: from.z }, { x: to.x, y: Math.max(to.y, y) + 0.3, z: to.z }))) return;
    if (this.patches.length >= this.most) { const old = this.patches.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a)); if (old.age < 3) return; this.patches.splice(this.patches.indexOf(old), 1); } this.patches.push({ x: to.x, y, z: to.z, age: 0, life, spread: 0.8 + Math.random() * 1.6, size: size * (0.9 + Math.random() * 0.5) });
  }
  update(dt: number) {
    if (dt > 0 && this.patches.length) {
      for (const p of [...this.patches]) { p.age += dt; const y = this.floor(p.x, p.y + 0.3, p.z); if (y < p.y - 0.3) p.y = y; if ((p.spread -= dt) <= 0) { p.spread = 1.6 + Math.random() * 1.8; const s = this.seat, a = Math.random() * 6.283, k = p.size / 1.15, d = (1.2 + Math.random() * 0.6) * k, q = { x: p.x + Math.cos(a) * d, y: p.y + 0.3, z: p.z + Math.sin(a) * d }; if (s && p.age < p.life * 0.65 && Math.hypot(q.x - s.x, q.z - s.z) < s.r) this.put({ x: p.x, y: p.y + 0.3, z: p.z }, q, (p.life - p.age) * 0.9, Math.max(1, k)); } }
      for (let i = this.patches.length - 1; i >= 0; i--) if (this.patches[i]!.age > this.patches[i]!.life) this.patches.splice(i, 1);
      if ((this.hiss -= dt) <= 0 && this.patches.length) { this.hiss = 0.16; this.onHiss?.(this.patches[Math.floor(Math.random() * this.patches.length)]!, this.patches.length / this.most); } if ((this.tick -= dt) <= 0) { this.tick = TICK; for (const p of [...this.patches]) this.onBurn?.(p, 0.95 * p.size); }
    }
    this.flames.update(dt, this.shown());
  }
  private shown(): Burning[] { return this.patches.map((p) => ({ x: p.x, y: p.y, z: p.z, size: p.size * 1.75 * Math.min(1, 0.35 + p.age * 2), flame: Math.min(1, (p.life - p.age) / 3), dark: 0.85 })); }
}
