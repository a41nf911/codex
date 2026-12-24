import { InstancedMesh, Vector3, type Mesh, type Scene } from '../engine/babylon';
import { mobile } from '../core/device';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import type { AudioManager } from '../audio/AudioManager';
import type { Debris } from '../world/Debris';
import type { EffectsManager } from '../world/EffectsManager';
import type { MarkManager } from '../world/MarkManager';
import { chunk, type Bufs } from './build';
import { HOUSES, STOREY, type Sheet, type Solid, type Town, type Ways } from './plan';
import type { TownView } from './TownView';
import type { Troops } from './Troops';
import type { War } from './War';

const PILES = mobile ? 26 : 48, BLOCKS = mobile ? 7 : 14, STEP = 0.07;
interface Pile { m: InstancedMesh; x: number; y: number; z: number; n: number }
export interface Rubble { town: Town; ways: Ways; view: TownView; war: War; fx: EffectsManager; marks: MarkManager; debris: Debris; audio: AudioManager; troops: () => Troops | undefined }

/**
 * Walls and floors that give way. A hole is made first; whatever nothing carries any more then comes
 * down in steps, with dust, blocks and heaps, and takes along what stood on it or hung from it.
 */
export class Ruin {
  private queue = new Map<number, number>(); private slack = new Map<number, number>(); private piles: Pile[] = []; private spare: InstancedMesh[] = []; private heaps: Mesh[] = []; private quiet = 0; /** Fewer flying pieces and no shaking. */ calm = false; onShake: ((k: number) => void) | null = null; /** A crate, tank or sack wall lost what it stood on. */ onProp: ((i: number) => void) | null = null;
  private razed = new Set<number>(); private charges: { t: number; p: Vec3; loud: boolean }[] = [];
  /** Cells that have come down since the round began. */ fallen = 0;
  constructor(scene: Scene, private x: Rubble) {
    const rng = new Rng(31), heap = (n: number, r: number, h: number) => { const b: Bufs = {}; for (let i = 0; i < n; i++) { const a = i * 2.4, d = r * Math.sqrt(i / n), s = 0.24 + 0.34 * rng.next(), k = 0.85 + 0.15 * rng.next(), up = h * (1 - (d / r) ** 1.5) * rng.next(); chunk(b, 'cinder', Math.cos(a) * d, up + s * 0.12, Math.sin(a) * d, i % 4 ? [s, s * 0.75, s * 0.9] : [s * 1.9, s * 0.4, s * 1.4], rng, [0.95 * k, 0.9 * k, 0.83 * k], 0.62 + 0.2 * rng.next()); } return b; };
    [heap(20, 0.95, 0.4), heap(24, 1.15, 0.55), heap(16, 0.8, 0.3)].forEach((b, i) => { const m = x.view.model(`heap${i}`, b); m.receiveShadows = true; m.isVisible = false; this.heaps.push(m); });
    const one: Bufs = {}; chunk(one, 'cinder', 0, 0, 0, [0.42, 0.34, 0.38], rng, [0.95, 0.9, 0.84], 0.8); x.debris.adopt('shardblock', x.view.model('block', one)); void scene;
  }
  clear() { this.queue.clear(); this.slack.clear(); this.charges = []; this.razed.clear(); for (const p of this.piles) this.put(p); this.piles = []; this.fallen = 0; }
  private put(p: Pile) { p.m.setEnabled(false); this.spare.push(p.m); }

  /** A shot into a wall. True when it went through. */
  shot(s: Solid | null, at: Vec3, power: number, r: number): boolean {
    if (s?.sheet === undefined) return false; const x = this.x, k = x.town.strike(s.sheet, at, power, r); if (!k) return false; x.view.sheet(s.sheet); if (k === 'worn') return false; x.town.mend(s.sheet); this.opened(s.sheet, at, Math.max(0.5, r), 5); return true;
  }
  /** A burst beside walls and floors. */
  burst(at: Vec3, r: number) { const l = this.x.town.breach(at, r); for (const i of l) { this.x.town.mend(i); this.x.view.sheet(i); } if (!l.length) return; for (const i of l) { this.queue.set(i, 0.14); this.slack.set(i, 3); } this.near(at, r + 1); this.reveal(at, r + 5); }
  /** Brings a whole house down from the ground up, working outwards from the hit. Only the stairs and what holds them stay. */
  raze(at: Vec3): boolean {
    const h = HOUSES.find((q) => at.x > q.x0 - 1.5 && at.x < q.x1 + 1.5 && at.z > q.z0 - 1.5 && at.z < q.z1 + 1.5 && at.y < q.floors * STOREY + 2); if (!h) return false; const k = HOUSES.indexOf(h); if (this.razed.has(k)) return false; this.razed.add(k); const l: Vec3[] = [], W = h.x1 - h.x0, D = h.z1 - h.z0, nx = Math.ceil(W / 4.2), nz = Math.ceil(D / 4.2), stairs = (x: number, z: number) => x < h.x0 + 8.4 && z > h.z1 - 5.6; const add = (x: number, z: number) => { if (!stairs(x, z)) l.push({ x, y: 1.7, z }); };
    for (let i = 0; i < nx; i++) for (const z of [h.z0 + 0.15, h.z1 - 0.15]) add(h.x0 + ((i + 0.5) * W) / nx, z); for (let i = 0; i < nz; i++) for (const x of [h.x0 + 0.15, h.x1 - 0.15]) add(x, h.z0 + ((i + 0.5) * D) / nz); add(h.x0 + W * 0.56, h.z0 + D * 0.4); l.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)); this.charges = [...this.charges, ...l.map((p, i) => ({ t: 0.25 + i * 0.13, p, loud: i % 3 === 0 }))].sort((a, b) => a.t - b.t); return true;
  }
  private opened(i: number, at: Vec3, r: number, n: number) { const p = new Vector3(at.x, at.y, at.z); this.x.debris.burst('shardblock', p, r > 0.6 ? n : 2, 2.6, new Vector3(0, 1, 0), 0.5, r * 0.6); this.x.debris.burst('stone', p, n, 3, new Vector3(0, 1.4, 0), 1.6, r * 0.5); this.queue.set(i, 0.1); this.slack.set(i, 6); this.near(at, r + 0.4); this.reveal(at, r + 3.5); }
  /** Marks on what is gone go too, and the ways round are looked at again. */
  private near(at: Vec3, r: number) { const T = this.x.town; this.x.marks.lift((x, y, z) => Math.abs(x - at.x) < r && Math.abs(y - at.y) < r && Math.abs(z - at.z) < r && !this.backed(T, x, y, z)); this.x.ways.refresh(at.x - r, at.z - r, at.x + r, at.z + r); }
  private backed(T: Town, x: number, y: number, z: number) { for (const s of T.near(x, z, 0.1)) if (x > s.x0 - 0.07 && x < s.x1 + 0.07 && y > s.y0 - 0.07 && y < s.y1 + 0.07 && z > s.z0 - 0.07 && z < s.z1 + 0.07) return true; return false; }
  /** Those who stood behind the wall know that it is gone. */
  private reveal(at: Vec3, r: number) { for (const s of this.x.war.men) if (s.side === 'army' && !s.down && !s.away && Math.hypot(s.p.x - at.x, (s.p.y + 1 - at.y) * 0.8, s.p.z - at.z) < r) this.x.war.exposed(s, at); }

  update(dt: number) {
    if (this.charges.length) { for (const c of this.charges) c.t -= dt; const c = this.charges[0]!; if (c.t <= 0) { this.charges.shift(); this.burst(c.p, 3.1); if (c.loud) { this.x.fx.blast(new Vector3(c.p.x, c.p.y, c.p.z), 3.4, null, { x: 0.6, z: 0.3 }, this.calm); this.x.audio.boom(c.p, this.x.war.player.eye, 6); this.onShake?.(this.calm ? 0 : 0.35); } else this.x.fx.crumble(new Vector3(c.p.x, c.p.y, c.p.z), 3, 0.7, this.calm); } }
    if ((this.quiet -= dt) > 0 || !this.queue.size) return; this.quiet = STEP; let n = 3;
    for (const [i, t] of [...this.queue]) { if (t > STEP) { this.queue.set(i, t - STEP); continue; } if (n-- <= 0) break; this.queue.delete(i); this.step(i); }
  }
  /** One course of a wall, or one ring of a floor. */
  private step(i: number) {
    const x = this.x, T = x.town, s = T.plan.sheets[i]!, l = T.settle(i, this.slack.get(i) ?? 3); if (!l.length) { this.lean(i); return; } this.fallen += l.length; T.mend(i); x.view.sheet(i); this.queue.set(i, STEP); this.lean(i); this.drop(s, l);
  }
  private lean(i: number) { for (const m of this.x.town.above(i)) if (!this.queue.has(m)) this.queue.set(m, 0.12); for (const m of this.x.town.undermine(i)) { this.x.town.mend(m); this.x.view.sheet(m); this.queue.set(m, 0.05); } }
  private drop(s: Sheet, l: Vec3[]) {
    const x = this.x, T = x.town, eye = x.war.player.eye, flat = s.axis === 'y'; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (const p of l) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    const c = new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), wide = Math.max(x1 - x0, z1 - z0) + 0.5, big = Math.min(1, l.length / 12), d = Vector3.Distance(c, new Vector3(eye.x, eye.y, eye.z)), base = T.floor(c.x, c.z, y0 - 0.2, 0.05);
    const push = () => { const k = (Math.random() - 0.5) * 2.6; return s.axis === 'x' ? new Vector3(k, -0.6, 0) : s.axis === 'z' ? new Vector3(0, -0.6, k) : new Vector3(k * 0.3, -0.6, 0); }; const many = Math.min(this.calm ? 3 : BLOCKS, l.length); for (let n = 0; n < many; n++) { const p = l[Math.floor((n + Math.random()) * (l.length / many))]!; x.debris.add('shardblock', new Vector3(p.x, p.y, p.z), push(), 0.7 + Math.random() * 0.75, 5 + Math.random() * 4); }
    x.fx.crumble(new Vector3(c.x, Math.min(y1, base + 2.5), c.z), Math.min(3.4, 0.9 + wide * 0.5), big, this.calm); if (l.length > 3) { x.audio.crumble(c, eye, big); if (!this.calm) this.onShake?.(Math.min(0.5, (big * 5) / Math.max(5, d))); }
    // Heaps under what fell, no more than one a stride.
    for (let k = 0, step = Math.max(1, Math.round(l.length / Math.max(1, Math.ceil(wide / 1.6)))); k < l.length; k += step) if (l.length > 3) this.heap(l[k]!, step); for (const p of this.piles) { const y = T.floor(p.x, p.z, p.y + 0.1, 0.05); if (y < p.y - 0.3) { p.y = y; p.m.position.y = y; } }
    // Whoever was under it, on it or beside it.
    for (const m of x.war.men) { if (m.away || m.climbing) continue; let hit = 0; if (!m.down) for (const p of l) if (Math.hypot(p.x - m.p.x, p.z - m.p.z) < 0.75 && p.y > m.p.y + 0.4 && p.y < m.p.y + 9) hit++; const f = T.floor(m.p.x, m.p.z, m.p.y + 0.1); if (f < m.p.y - 0.4) { if (m.down) x.troops()?.wake(m); else x.war.tumble(m, m.p.y - f, f); } if (hit && !m.down) x.war.crushed(m, hit, flat); }
    const q = x.war.player; if (!q.dead && !q.under) { let hit = 0; for (const p of l) if (Math.hypot(p.x - q.p.x, p.z - q.p.z) < 0.7 && p.y > q.p.y + 0.6 && p.y < q.p.y + 9) hit++; if (hit) x.war.on.hurt(Math.min(16, 5 * hit), c); }
    T.plan.props.forEach((p, n) => { if (p.y > 1 && T.plan.solids[p.solid]!.live && p.x > x0 - 1.2 && p.x < x1 + 1.2 && p.z > z0 - 1.2 && p.z < z1 + 1.2) { const o = T.plan.solids[p.solid]!; o.live = false; const f = T.floor(p.x, p.z, p.y + 0.1); o.live = true; if (f < p.y - 0.4) this.onProp?.(n); } });
    this.near(c, Math.max(wide / 2 + 1, (y1 - y0) / 2 + 1)); this.reveal(c, wide / 2 + 3);
  }
  private heap(at: Vec3, n: number) {
    const T = this.x.town, y = T.floor(at.x, at.z, at.y - 0.3, 0.05); if (y > at.y - 0.4 || T.under(at.x, y, at.z)) return; const near = this.piles.find((p) => Math.abs(p.y - y) < 0.6 && Math.hypot(p.x - at.x, p.z - at.z) < 1.1); if (near) { near.n = Math.min(30, near.n + n); this.size(near); return; }
    if (this.piles.length >= PILES) this.put(this.piles.shift()!); const src = this.heaps[Math.floor(Math.random() * 3)]!, m = this.spare.pop() ?? src.createInstance('heap'); m.setEnabled(true); m.isPickable = false; m.position.set(at.x + (Math.random() - 0.5) * 0.6, y, at.z + (Math.random() - 0.5) * 0.6); m.rotation.y = Math.random() * 6.28; const p = { m, x: m.position.x, y, z: m.position.z, n }; this.piles.push(p); this.size(p);
  }
  private size(p: Pile) { const k = 0.6 + 0.75 * Math.min(1, p.n / 22); p.m.scaling.set(k, k * 0.85, k); }
}
