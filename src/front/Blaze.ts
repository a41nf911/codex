import type { Vec3 } from '../core/math';
import type { AudioManager } from '../audio/AudioManager';
import type { Burning } from './Fires';
import type { Town } from './plan';
import type { War } from './War';

interface Patch { x: number; y: number; z: number; age: number; life: number; spread: number; size: number }
export const BURN = 26, TICK = 0.4;
/** Burning ground left by the fire cannon. It creeps along open floor for a while, never through walls, then dies down. No drawing here. */
export class Blaze {
  readonly patches: Patch[] = []; private seat: { x: number; z: number; r: number } | null = null; private tick = 0; private hiss = 0; /** Boxes, drums and sacks standing in it. */ onWear: ((x: number, z: number, harm: number) => void) | null = null;
  constructor(private town: Town, private war: War, private audio: AudioManager | null = null, readonly most = 16, private rnd: () => number = Math.random) {}
  clear() { this.patches.length = 0; this.seat = null; }
  /** Sets the ground alight round a hit. */
  light(at: Vec3, r: number, secs: number) {
    if (this.town.under(at.x, at.y, at.z)) return; this.seat = { x: at.x, z: at.z, r: r * 1.7 }; const p = { x: at.x, y: at.y + 0.4, z: at.z }; this.put(p, p, secs); for (let i = 0; i < 18; i++) { const a = i * 2.4, d = r * Math.sqrt((i + 1) / 18); this.put(p, { x: at.x + Math.cos(a) * d, y: p.y, z: at.z + Math.sin(a) * d }, secs * (0.7 + 0.3 * this.rnd())); }
  }
  private put(from: Vec3, to: Vec3, life: number): boolean {
    const y = this.town.floor(to.x, to.z, to.y, 0.1); if (to.y - y > 9 || this.town.under(to.x, y, to.z) || this.patches.some((p) => Math.abs(p.y - y) < 1 && Math.hypot(p.x - to.x, p.z - to.z) < 1.05) || !this.town.sees({ x: from.x, y: from.y + 0.3, z: from.z }, { x: to.x, y: to.y + 0.3, z: to.z })) return false;
    if (this.patches.length >= this.most) { let old = 0; this.patches.forEach((p, i) => { if (p.age / p.life > this.patches[old]!.age / this.patches[old]!.life) old = i; }); if (this.patches[old]!.age < 3) return false; this.patches.splice(old, 1); } this.patches.push({ x: to.x, y, z: to.z, age: 0, life, spread: 0.8 + this.rnd() * 1.6, size: 0.9 + this.rnd() * 0.5 }); return true;
  }
  update(dt: number) {
    if (!this.patches.length || dt <= 0) return; for (const p of [...this.patches]) { p.age += dt; const y = this.town.floor(p.x, p.z, p.y + 0.1, 0.05); if (y < p.y - 0.3) p.y = y; if ((p.spread -= dt) <= 0) { p.spread = 1.6 + this.rnd() * 1.8; const s = this.seat, a = this.rnd() * 6.283, d = 1.2 + this.rnd() * 0.6, q = { x: p.x + Math.cos(a) * d, y: p.y + 0.3, z: p.z + Math.sin(a) * d }; if (s && p.age < p.life * 0.65 && Math.hypot(q.x - s.x, q.z - s.z) < s.r) this.put({ x: p.x, y: p.y + 0.3, z: p.z }, q, (p.life - p.age) * 0.9); } }
    for (let i = this.patches.length - 1; i >= 0; i--) if (this.patches[i]!.age > this.patches[i]!.life) this.patches.splice(i, 1); const e = this.war.player.eye; if ((this.hiss -= dt) <= 0 && this.patches.length) { this.hiss = 0.16; const p = this.patches[Math.floor(this.rnd() * this.patches.length)]!; this.audio?.crackle(p, e, this.patches.length / this.most); }
    if ((this.tick -= dt) > 0) return; this.tick = TICK; const near = (q: Vec3) => this.patches.find((p) => Math.abs(p.y - q.y) < 1.1 && Math.hypot(p.x - q.x, p.z - q.z) < 0.95);
    for (const s of this.war.men) { if (s.down || s.away || s.side === 'ours' || s.climbing) continue; const p = near(s.p); if (!p) continue; if (!this.war.hit(s, BURN, 'body', { x: 0, y: 0.1, z: 0 }, 0.3, this.war.chest(s), null)) this.war.flee(s, this.seat ?? p); }
    const me = this.war.player; if (!me.dead && !me.under) { const p = near(me.p); if (p) this.war.on.hurt(5, p); } if (this.onWear) for (const p of this.patches) this.onWear(p.x, p.z, 7);
  }
  /** For the flames that are drawn. */
  shown(): Burning[] { return this.patches.map((p) => ({ x: p.x, y: p.y, z: p.z, size: p.size * 1.75 * Math.min(1, 0.35 + p.age * 2), flame: Math.min(1, (p.life - p.age) / 3), dark: 0.85 })); }
}
