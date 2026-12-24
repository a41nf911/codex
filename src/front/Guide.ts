import type { Vec3 } from '../core/math';
import { EXITS, land, tunnelWay, type Exit, type Town, type Ways } from './plan';
import { RADIUS, type Walker } from './Walker';
import type { ExitState } from './War';

/** A place on the map: an exit, a room below, or any spot of the streets. */
export interface Place { id: string | null; x: number; z: number }
interface Leg { kind: 'go' | 'up' | 'down'; x: number; z: number; y: number | null; near: number; exit: Exit | null }
/** From the top of a slope out to where the streets begin. */
const MOUTH: Record<string, [number, number][]> = { yard: [[-20.5, -38]], garage: [[-53, 40.1], [-50.5, 39.6]] };
const DOORS = EXITS.map((e) => ({ e, x: MOUTH[e.id]?.at(-1)![0] ?? e.x, z: MOUTH[e.id]?.at(-1)![1] ?? e.z })), CLIMB = 14, CELL = 0.5, TRIES = 7;
export const BELOW: Record<string, [number, number]> = { base: [-30, -14], stores: [38, -14] };
const far = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/**
 * Takes the player to a place chosen on the map on their own feet: along the streets, down one
 * shaft, through the tunnels and up another. It only says which way to walk, so nothing is cut
 * and every wall still counts. When something is in the way it looks for a new way, and in the end gives up.
 */
export class Guide {
  to: Place | null = null; private legs: Leg[] = []; private best = 1e9; private slow = 0; private tries = 0; private aside = 0; private side = 1;
  constructor(private town: Town, private ways: Ways, private exits: (id: string) => ExitState) {}
  stop() { this.to = null; this.legs = []; }
  /** Sets out. False when no way leads there. */
  start(w: Walker, to: Place, open = false): boolean { this.to = to; this.tries = this.aside = 0; if (this.plan(w, open)) return true; this.stop(); return false; }
  /** Corners still ahead, for the line on the map. */
  get line(): [number, number][] { return this.legs.map((l) => [l.x, l.z]); }

  /** Metres still to go. */
  left(p: Vec3): number { let m = 0, x = p.x, z = p.z; for (const l of this.legs) { m += far(l.x, l.z, x, z); x = l.x; z = l.z; } return m; }

  private leg(kind: Leg['kind'], x: number, z: number, near = 0.6, exit: Exit | null = null, y: number | null = null): Leg { return { kind, x, z, y, near, exit }; }
  /** Through the tunnels, up to the foot of a shaft or up a slope into the street. */
  private below(x: number, z: number, id: string): Leg[] { return [...tunnelWay(x, z, id).way.map(([a, b]) => this.leg('go', a, b, 0.75)), ...(MOUTH[id] ?? []).map(([a, b]) => this.leg('go', a, b, 0.4))]; }
  private street(x: number, z: number, y: number, bx: number, bz: number): Leg[] | null {
    const out: Leg[] = []; if (y > land(x, z) + 1.1) { const d = this.descend(x, y, z); if (!d) return null; for (const p of d) out.push(this.leg('go', p.x, p.z, 0.32, null, p.y)); const e = d.at(-1); if (e) { x = e.x; z = e.z; } }
    const p = this.ways.path(x, z, bx, bz); if (!p) return null; if (p.length > 1) p.shift(); return [...out, ...p.map((q) => this.leg('go', q.x, q.z, 0.5))];
  }
  private enter(e: Exit): Leg[] { const m = MOUTH[e.id]; return m ? [...[...m].reverse().map(([a, b]) => this.leg('go', a, b, 0.4)), this.leg('go', e.x, e.z, 0.7)] : [this.leg('down', e.x, e.z, 0.3, e)]; }
  /** Compares walking straight there with going below, and takes the first way that is really open. `open` is for those nobody is looking for. */
  private plan(w: Walker, open = this.bold): boolean {
    this.bold = open; const to = this.to!, p = w.pos, deep = w.under, room = to.id ? BELOW[to.id] : undefined, goal = to.id && !room ? DOORS.find((d) => d.e.id === to.id)! : to, street = open ? 1.3 : 3, fee = (id: string) => (this.exits(id) === 'watched' ? 45 : 0), free = DOORS.filter((d) => this.exits(d.e.id) !== 'blocked');
    const opts: { cost: number; legs: () => Leg[] | null }[] = [], after = (d: (typeof DOORS)[number]) => (d.e.id === to.id ? 0 : far(d.x, d.z, goal.x, goal.z) * street), rise = (d: (typeof DOORS)[number]): Leg[] => (MOUTH[d.e.id] ? [] : [this.leg('up', d.e.x, d.e.z, 0.4, d.e)]), onward = (d: (typeof DOORS)[number]) => (d.e.id === to.id ? [] : this.street(d.x, d.z, 0.2, goal.x, goal.z));
    const join = (...l: (Leg[] | null)[]) => (l.some((q) => !q) ? null : (l as Leg[][]).flat());
    if (deep) { if (room) opts.push({ cost: 0, legs: () => this.below(p.x, p.z, to.id!) }); else for (const b of free) opts.push({ cost: tunnelWay(p.x, p.z, b.e.id).m + CLIMB + fee(b.e.id) + after(b), legs: () => join(this.below(p.x, p.z, b.e.id), rise(b), onward(b)) }); }
    else {
      if (!room) opts.push({ cost: far(p.x, p.z, goal.x, goal.z) * street, legs: () => this.street(p.x, p.z, p.y, goal.x, goal.z) });
      for (const a of free) { const c = far(p.x, p.z, a.x, a.z) * street + CLIMB, down = () => join(this.street(p.x, p.z, p.y, a.x, a.z), this.enter(a.e)); if (room) { opts.push({ cost: c + tunnelWay(a.e.x, a.e.z, to.id!).m, legs: () => join(down(), this.below(a.e.x, a.e.z, to.id!)) }); continue; } for (const b of free) if (a !== b) opts.push({ cost: c + tunnelWay(a.e.x, a.e.z, b.e.id).m + CLIMB + fee(b.e.id) + after(b), legs: () => join(down(), this.below(a.e.x, a.e.z, b.e.id), rise(b), onward(b)) }); }
    }
    this.best = 1e9; this.slow = 0; for (const o of opts.sort((x, y) => x.cost - y.cost).slice(0, 8)) { const l = o.legs(); if (l) { this.legs = l; return true; } } return false;
  }
  private bold = false;
  /** From an upper floor or a roof to the street: down the stairs, or by a short drop where they cannot be reached. */
  private descend(x: number, y: number, z: number): Vec3[] | null {
    interface Node { x: number; y: number; z: number; c: number; from: Node | null; done: boolean } const T = this.town, seen = new Map<string, Node>(), key = (a: number, b: number, h: number) => `${Math.round(a / CELL)},${Math.round(b / CELL)},${Math.round(h / 0.9)}`, start: Node = { x, y: T.floor(x, z, y), z, c: 0, from: null, done: false }, open: Node[][] = [[start]]; seen.set(key(x, z, start.y), start);
    // Costs are small, so nodes wait in rows by cost rather than in a heap.
    for (let c = 0, n = 0; c < open.length && n < 9000; c++) for (const q of open[c] ?? []) {
      if (q.done || Math.floor(q.c * 2) !== c) continue; q.done = true; n++; if (q.y < land(q.x, q.z) + 0.7 && this.ways.walkable(q.x, q.z)) { const out: Vec3[] = []; for (let k: Node | null = q; k?.from; k = k.from) { const b = out.at(-1), m = out.at(-2); if (b && m && far(b.x - m.x, b.z - m.z, (k.x - b.x) * (far(b.x, b.z, m.x, m.z) / CELL), (k.z - b.z) * (far(b.x, b.z, m.x, m.z) / CELL)) < 0.02 && Math.abs(m.y - b.y) < 0.02 && Math.abs(k.y - b.y) < 0.02) out.pop(); out.push({ x: k.x, y: k.y, z: k.z }); } return out.reverse(); }
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const a = q.x + i * CELL, b = q.z + j * CELL, h = T.floor(a, b, q.y + 0.1), drop = q.y - h; if (drop < -0.5 || drop > 3.7) continue; const f = { x: a, y: h, z: b }; T.push(f, RADIUS, 1.7); if (far(f.x, f.z, a, b) > 0.12 || (drop < 0.5 && T.headroom(a, b, h) < 1.72)) continue; const cost = q.c + CELL + (drop > 0.55 ? 8 + drop * 5 : 0), k = key(a, b, h), old = seen.get(k); if (old && old.c <= cost) continue; const m: Node = { x: a, y: h, z: b, c: cost, from: q, done: false }; if (old) old.done = true; seen.set(k, m); (open[Math.floor(cost * 2)] ??= []).push(m); }
    } return null;
  }

  /** One moment of the way. Gives the direction to walk in, or says that the place is reached or cannot be. */
  step(dt: number, w: Walker): { x: number; z: number; climb: boolean } | 'there' | 'lost' {
    if (w.gait === 'climb') return { x: 0, z: 0, climb: true }; if (w.gait === 'vault') return { x: Math.sin(w.yaw), z: Math.cos(w.yaw), climb: false };
    const p = w.pos; for (;;) { const l = this.legs[0]; if (!l) { this.stop(); return 'there'; } if (l.kind !== 'go') { const n = w.near((id) => this.exits(id) === 'blocked'); if (n && n.exit === l.exit && n.up === (l.kind === 'up')) { this.legs.shift(); this.best = 1e9; this.slow = 0; w.climb(n.exit, n.up); return { x: 0, z: 0, climb: true }; } break; } if (far(l.x, l.z, p.x, p.z) > l.near || (l.y !== null && p.y - l.y > 1.2)) break; this.legs.shift(); this.best = 1e9; this.slow = 0; }
    const l = this.legs[0]!, d = far(l.x, l.z, p.x, p.z) || 1; if (d < this.best - 0.12) { this.best = d; this.slow = 0; } else if (w.grounded && (this.slow += dt) > 0.9) { this.slow = 0; this.side = -this.side; this.aside = 0.35; if (++this.tries > TRIES || !this.plan(w)) { this.stop(); return 'lost'; } return this.step(0, w); }
    let x = (l.x - p.x) / d, z = (l.z - p.z) / d; if (this.aside > 0) { this.aside -= dt; [x, z] = [x * 0.3 + z * this.side, z * 0.3 - x * this.side]; } const k = Math.hypot(x, z) || 1; return { x: x / k, z: z / k, climb: false };
  }
}
