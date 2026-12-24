import type { Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import { BLOCKS, GATE, MASONRY, TEETH, tops, TOWERS, type Box } from './castle';

/** Parts of the fort that are drawn on their own once something breaks: front wall, gatehouse, keep, side walls, and the two towers. */
export const PARTS = 6;
export interface Cell extends Box { part: number; block: number; live: boolean; /** 0 whole .. 100 gone. */ wear: number; /** Seconds until it comes down, once nothing carries it. */ fall: number; ground: boolean; below: number[]; beside: number[]; /** How far it may reach out sideways from what carries it. */ arm: number; odd: number }
const SIZE = 1.15, STEP = 0.07, LEVELS = [1, 0.6, 0.27], NEED = [6, 15];
const partOf = (b: Box) => (Math.abs(b.x) > 12 ? 3 : b.z > 0 ? 2 : b.z === GATE.z ? 1 : 0);
const near = (a: number, b: number) => Math.abs(a - b) < 0.12;
const lap = (a: number, x: number, b: number, y: number) => Math.min(a + x / 2, b + y / 2) - Math.max(a - x / 2, b - y / 2);

/**
 * The fort coming apart, as a game rule: walls are made of pieces about a metre wide. A piece that is hit hard
 * enough is gone, and whatever nothing carries any more follows it down, course by course. No drawing here.
 */
export class Breach {
  readonly cells: Cell[] = []; readonly above: number[][]; private rng = new Rng(5); private tick = 0; private loose = false; private hp = TOWERS.map(() => 0); private sent = new Set<number>(); private charges: { t: number; at?: Vec3; tower?: number }[] = [];
  /** Parts that look different now. */ readonly dirty = new Set<number>(); /** Anything is missing since the round began. */ hurt = false;
  /** Pieces that came down together; `blown` when a burst took them. */ onFall: ((l: Cell[], blown: boolean) => void) | null = null; onTower: ((i: number, from: number, to: number) => void) | null = null; onCrate: ((at: Vec3) => void) | null = null; /** One of the blasts that bring a whole part down. */ onCharge: ((at: Vec3) => void) | null = null;
  constructor() {
    MASONRY.forEach((b, block) => { const n = [b.w, b.h, b.d].map((v) => Math.max(1, Math.round(v / SIZE))) as [number, number, number], w = b.w / n[0], h = b.h / n[1], d = b.d / n[2]; for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) { const y = b.y - b.h / 2 + (j + 0.5) * h; this.cells.push({ x: b.x - b.w / 2 + (i + 0.5) * w, y, z: b.z - b.d / 2 + (k + 0.5) * d, w, h, d, part: partOf(b), block, live: true, wear: 0, fall: -1, ground: y - h / 2 < 0.05, below: [], beside: [], arm: b.h < 0.5 ? 5 : 2, odd: this.rng.next() }); } });
    this.cells.forEach((a, i) => { for (let j = 0; j < this.cells.length; j++) { const b = this.cells[j]!; if (i === j) continue; const x = lap(a.x, a.w, b.x, b.w), y = lap(a.y, a.h, b.y, b.h), z = lap(a.z, a.d, b.z, b.d); if (x > 0.1 && z > 0.1 && near(a.y - a.h / 2, b.y + b.h / 2)) a.below.push(j); else if (y > 0.1 && ((x > 0.1 && Math.abs(z) < 0.12) || (z > 0.1 && Math.abs(x) < 0.12))) a.beside.push(j); } }); this.above = this.cells.map(() => []); this.cells.forEach((c, i) => { for (const b of c.below) this.above[b]!.push(i); });
  }
  private lose(c: Cell) { c.live = false; c.fall = -1; this.hurt = this.loose = true; this.dirty.add(c.part); const b = BLOCKS[c.block]!; b.cells ??= this.cells.filter((q) => q.block === c.block); }
  /** A burst beside the walls. Position in the fort's own axes. */
  strike(p: Vec3, r: number) {
    const l: Cell[] = []; for (const c of this.cells) { if (!c.live) continue; const o = (v: number, m: number, s: number) => Math.max(0, Math.abs(v - m) - s * 0.3), d = Math.hypot(o(p.x, c.x, c.w), o(p.y, c.y, c.h), o(p.z, c.z, c.d)); if (d < r * (0.8 + 0.35 * c.odd)) { this.lose(c); l.push(c); } } if (l.length) this.onFall?.(l, true);
    BLOCKS.forEach((b) => { if (b.wood && !b.gone && Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < r + 0.7) this.crate(b); });
    if (r > 1) TOWERS.forEach((t, i) => { if (p.y < tops[i]! + r && Math.hypot(p.x - t.x, p.z - t.z) - t.r0 < r * 0.7) this.batter(i, r * r); });
  }
  private crate(b: (typeof BLOCKS)[number]) { b.gone = true; this.hurt = true; this.dirty.add(-1); this.onCrate?.({ x: b.x, y: b.y, z: b.z }); }
  private batter(i: number, k: number) { const a = (this.hp[i]! += k), to = a >= NEED[1]! ? 2 : a >= NEED[0]! ? 1 : 0, y = TOWERS[i]!.h * LEVELS[to]!, from = tops[i]!; if (y >= from) return; tops[i] = y; this.hurt = true; this.dirty.add(4 + i); this.onTower?.(i, from, y); }
  /** Rounds that do not go off wear a piece down. True when it gave way. */
  shot(p: Vec3, power: number): boolean {
    let best: Cell | null = null, bd = 0.5; for (const c of this.cells) { if (!c.live) continue; const o = (v: number, m: number, s: number) => Math.max(0, Math.abs(v - m) - s / 2), d = Math.hypot(o(p.x, c.x, c.w), o(p.y, c.y, c.h), o(p.z, c.z, c.d)); if (d < bd) { bd = d; best = c; } } if (!best || bd > 0.12 || (best.wear += power) < 100) return false; this.lose(best); this.onFall?.([best], true); return true;
  }
  /** Shots and flames wear the crates too. */
  scorch(p: Vec3, r = 1) { for (const b of BLOCKS) if (b.wood && !b.gone && Math.abs(p.y - b.y) < 1.5 && Math.hypot(b.x - p.x, b.z - p.z) < r + b.w * 0.5) this.crate(b); }
  /** Brings down the whole part that was hit, from the ground up. */
  raze(p: Vec3) {
    let part = -1, best = 5; for (const c of this.cells) { if (!c.live) continue; const d = Math.hypot(Math.max(0, Math.abs(p.x - c.x) - c.w / 2), Math.max(0, Math.abs(p.y - c.y) - c.h / 2), Math.max(0, Math.abs(p.z - c.z) - c.d / 2)); if (d < best) { best = d; part = c.part; } } TOWERS.forEach((t, i) => { const d = Math.hypot(Math.max(0, Math.hypot(p.x - t.x, p.z - t.z) - t.r0), Math.max(0, p.y - tops[i]!)); if (d < best) { best = d; part = 4 + i; } }); if (part < 0 || this.sent.has(part)) return; this.sent.add(part);
    if (part > 3) { const t = TOWERS[part - 4]!; for (const [k, a] of [[0.15, 0.3], [0.65, -0.5]] as const) this.charges.push({ t: k, tower: part - 4, at: { x: t.x + t.r0 * a, y: 1.5, z: t.z - t.r0 } }); }
    else { const l: Vec3[] = []; for (const c of [...this.cells].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))) if (c.live && c.ground && c.part === part && l.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 2.1)) l.push({ x: c.x, y: 1, z: c.z }); l.forEach((at, i) => this.charges.push({ t: 0.2 + i * 0.13, at })); } this.charges.sort((a, b) => a.t - b.t);
  }
  /** Something is still on its way down. */
  get busy() { return this.charges.length > 0 || this.loose; }
  update(dt: number) {
    for (const c of this.charges) c.t -= dt; while (this.charges.length && this.charges[0]!.t <= 0) { const c = this.charges.shift()!; this.onCharge?.(c.at!); if (c.tower !== undefined) this.batter(c.tower, 8); else this.strike(c.at!, 1.9); } if (!this.loose || (this.tick -= dt) > 0) return; this.tick = STEP; this.settle();
    const l: Cell[] = []; let left = false; for (const c of this.cells) if (c.live && c.fall >= 0) { if ((c.fall -= STEP) <= 0) l.push(c); else left = true; } for (const c of l) this.lose(c); this.loose = left || l.length > 0; if (l.length) this.onFall?.(l, false);
  }
  /** Works out what is still carried: straight down to the ground, or by a neighbour within reach. */
  private settle() {
    const n = this.cells.length, cost = new Float32Array(n).fill(99), q: number[] = []; this.cells.forEach((c, i) => { if (c.live && c.ground) { cost[i] = 0; q.push(i); } }); const above = this.above;
    for (let h = 0; h < q.length; h++) { const i = q[h]!, k = cost[i]!; for (const j of above[i]!) if (this.cells[j]!.live && k < cost[j]!) { cost[j] = k; q.push(j); } for (const j of this.cells[i]!.beside) { const c = this.cells[j]!; if (c.live && k + 1 < cost[j]! && k + 1 <= c.arm) { cost[j] = k + 1; q.push(j); } } }
    let low = 99; this.cells.forEach((c, i) => { if (c.live && cost[i]! > 90 && c.fall < 0) low = Math.min(low, c.y); }); this.cells.forEach((c, i) => { if (!c.live) return; if (cost[i]! < 90) c.fall = -1; else if (c.fall < 0) c.fall = 0.05 + (c.y - low) * 0.05 + c.odd * 0.1; });
  }
  /** Whether what hangs on the masonry at this point still has something behind it. Points off the masonry always do. */
  holds(x: number, y: number, z: number): boolean { let any = false; for (const c of this.cells) if (Math.abs(x - c.x) < c.w / 2 + 0.03 && Math.abs(y - c.y) < c.h / 2 + 0.03 && Math.abs(z - c.z) < c.d / 2 + 0.03) { if (c.live) return true; any = true; } return !any; }
  /** Teeth go with the wall under them. Returns those that have just gone. */
  teeth(): Vec3[] { const out: Vec3[] = []; TEETH.forEach((t, i) => { const b = BLOCKS[MASONRY.length + i]!; if (!b.gone && !this.holds(t.x, t.y - 0.4, t.z)) { b.gone = true; this.dirty.add(partOf({ ...t, z: t.z < -5.5 ? GATE.z : t.z, w: 0, h: 0, d: 0 })); out.push({ x: b.x, y: b.y, z: b.z }); } }); return out; }
  reset() { for (const c of this.cells) { c.live = true; c.wear = 0; c.fall = -1; } for (const b of BLOCKS) { b.gone = false; b.cells = null; } TOWERS.forEach((t, i) => { tops[i] = t.h; this.hp[i] = 0; }); this.sent.clear(); this.charges = []; this.dirty.clear(); this.hurt = this.loose = false; }
}
