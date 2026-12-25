import { clamp, damp, type Vec3 } from '../core/math';
import { land, type Solid } from './plan';
import type { Harm, Hull, War } from './War';

/** Vehicles of the invented army. Shapes, weak spots and numbers are simple rules of this game and nothing else. */
export type MachineKind = 'tank' | 'carrier' | 'truck' | 'drone' | 'heli';
export type Area = 'run' | 'turret' | 'engine' | 'hull';
export const SIZE: Record<MachineKind, { l: number; w: number; h: number; top: number }> = { tank: { l: 6.2, w: 3.1, h: 1.45, top: 2.25 }, carrier: { l: 5.8, w: 2.5, h: 1.95, top: 2.55 }, truck: { l: 6, w: 2.2, h: 2.3, top: 2.3 }, drone: { l: 0.8, w: 0.8, h: 0.25, top: 0.25 }, heli: { l: 10.4, w: 2.3, h: 2.5, top: 3.1 } };
/** Those that fly need no road and block none. */
export const flies = (k: MachineKind) => k === 'drone' || k === 'heli';
/** How high a helicopter hangs over the street while its soldiers slide down. */
const HANG = 8;
const RULES: Record<MachineKind, { run: number; turret: number; engine: number; hull: number; pace: number; turn: number; takes: Record<Harm, number> }> = {
  tank: { run: 90, turret: 110, engine: 90, hull: 230, pace: 2.6, turn: 0.55, takes: { round: 0, pellet: 0, heavy: 5, laser: 5, rocket: 110 } }, carrier: { run: 60, turret: 60, engine: 60, hull: 150, pace: 3.6, turn: 0.75, takes: { round: 0.7, pellet: 0.3, heavy: 13, laser: 7, rocket: 125 } },
  truck: { run: 40, turret: 999, engine: 45, hull: 90, pace: 4.4, turn: 0.9, takes: { round: 3.2, pellet: 2, heavy: 22, laser: 9, rocket: 140 } }, drone: { run: 1, turret: 1, engine: 1, hull: 26, pace: 5, turn: 2, takes: { round: 12, pellet: 9, heavy: 60, laser: 20, rocket: 200 } },
  heli: { run: 999, turret: 999, engine: 999, hull: 340, pace: 17, turn: 1.3, takes: { round: 5, pellet: 1.8, heavy: 26, laser: 30, rocket: 230 } },
};
export interface Machine {
  id: number; kind: MachineKind; p: Vec3; yaw: number; v: number; route: { x: number; z: number }[]; stop: number; loop: boolean; hold: number; go: boolean;
  aim: number; pitch: number; left: Record<Area, number>; stuck: boolean; jammed: boolean; smoking: boolean; burning: number; dead: boolean; age: number; solids: Solid[]; seen: Vec3 | null; seenAt: number; sense: number; think: number; gun: number; burst: number; mg: number; kick: number; roll: number; crew: number; fall: number; rock: number; /** Helicopters: 0 on the way in, 1 hanging over the street, 2 on the way out. */ phase: 0 | 1 | 2;
}
export type Stage = 'track' | 'turret' | 'smoke' | 'fire' | 'wreck';
export interface MachineEvents { stage(m: Machine, s: Stage): void; shell(m: Machine, from: Vec3, dir: Vec3): void; shot(m: Machine, from: Vec3, to: Vec3): void; burst(at: Vec3, r: number, power: number): void; unload(m: Machine, n: number): void; spotted(m: Machine): void }
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
let ids = 1;

export class Machines implements Hull {
  readonly list: Machine[] = []; on: MachineEvents | null = null; /** Soldiers who went down with their helicopter. */ lost = 0; private open: { x: number; z: number }[] | null = null;
  constructor(private war: War) {}
  clear() { this.list.length = 0; this.lost = 0; const i = this.war.hulls.indexOf(this); if (i < 0) this.war.hulls.push(this); this.war.town.extra.length = 0; }
  add(kind: MachineKind, route: { x: number; z: number }[], o: Partial<{ loop: boolean; go: boolean; yaw: number; crew: number; y: number }> = {}): Machine {
    const a = route[0]!, b = route[1] ?? { x: a.x + 1, z: a.z }, R = RULES[kind], fly = flies(kind), m: Machine = { id: ids++, kind, p: { x: a.x, y: fly ? (o.y ?? 13) : land(a.x, a.z), z: a.z }, yaw: o.yaw ?? Math.atan2(b.x - a.x, b.z - a.z), v: 0, route, stop: route.length > 1 ? 1 : 0, loop: !!o.loop, hold: 0, go: o.go ?? true, aim: 0, pitch: 0, left: { run: R.run, turret: R.turret, engine: R.engine, hull: R.hull }, stuck: false, jammed: false, smoking: false, burning: 0, dead: false, age: 0, solids: [], seen: null, seenAt: -99, sense: 0, think: 0, gun: 3, burst: 0, mg: 1, kick: 0, roll: 0, crew: o.crew ?? 0, fall: 0, rock: 0, phase: 0 };
    if (!fly) this.bar(m); this.list.push(m); return m;
  }
  /** From now on it stands in the way. */
  private bar(m: Machine) { for (let i = 0; i < 3; i++) m.solids.push({ id: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, mat: 'armour', live: true }); this.war.town.extra.push(...m.solids); this.fit(m); }
  private remove(m: Machine) { const i = this.list.indexOf(m), x = this.war.town.extra; if (i >= 0) this.list.splice(i, 1); for (const s of m.solids) { const k = x.indexOf(s); if (k >= 0) x.splice(k, 1); } if (m.solids.length) this.settle(m); }
  /** Three blocks along the body stop feet, sight and shots. */
  private fit(m: Machine) { const S = SIZE[m.kind], q = S.w / 2 - 0.12, s = Math.sin(m.yaw), c = Math.cos(m.yaw), L = S.l / 2 - S.w / 2; m.solids.forEach((b, i) => { const k = (i - 1) * L; b.x0 = m.p.x + s * k - q; b.x1 = m.p.x + s * k + q; b.z0 = m.p.z + c * k - q; b.z1 = m.p.z + c * k + q; b.y0 = m.p.y - 0.3; b.y1 = m.p.y + S.h - 0.08; }); }
  working(kind?: MachineKind) { return this.list.filter((m) => !m.dead && (!kind || m.kind === kind)).length; }

  /* ----- what meets it ----- */
  private local(m: Machine, p: Vec3): Vec3 { const s = Math.sin(m.yaw), c = Math.cos(m.yaw), x = p.x - m.p.x, z = p.z - m.p.z; return { x: x * c - z * s, y: p.y - m.p.y, z: x * s + z * c }; }
  test(a: Vec3, b: Vec3) {
    let best: { t: number; m: Machine; n: Vec3; q: Vec3 } | null = null; for (const m of this.list) {
      if (m.dead && m.kind === 'drone') continue; const S = SIZE[m.kind], A = this.local(m, a), B = this.local(m, b), T = m.kind === 'tank' || m.kind === 'carrier';
      for (const [lo, hi] of [...(m.kind === 'heli' ? [[[-S.w / 2, 0, -1.9], [S.w / 2, S.top, S.l / 2 - 1.4]], [[-0.35, 1.1, -S.l / 2 - 0.4], [0.35, 3, -1.9]]] : [[[-S.w / 2, m.kind === 'drone' ? -0.15 : 0.1, -S.l / 2], [S.w / 2, S.h, S.l / 2]]]), ...(T ? [[[-S.w * 0.36, S.h, -S.l * 0.24], [S.w * 0.36, S.top, S.l * 0.2]]] : [])] as [number[], number[]][]) {
        let t0 = 0, t1 = 1, ax = -1, sg = 0, ok = true; for (let k = 0; k < 3; k++) { const o = k === 0 ? A.x : k === 1 ? A.y : A.z, d = (k === 0 ? B.x : k === 1 ? B.y : B.z) - o; if (Math.abs(d) < 1e-9) { if (o < lo[k]! || o > hi[k]!) { ok = false; break; } continue; } let p = (lo[k]! - o) / d, q = (hi[k]! - o) / d, w = -1; if (p > q) { const e = p; p = q; q = e; w = 1; } if (p > t0) { t0 = p; ax = k; sg = w; } t1 = Math.min(t1, q); if (t0 > t1) { ok = false; break; } }
        if (!ok || ax < 0 || (best && t0 >= best.t)) continue; const s = Math.sin(m.yaw), c = Math.cos(m.yaw), n = [ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0] as const; best = { t: t0, m, n: { x: n[0] * c + n[2] * s, y: n[1], z: -n[0] * s + n[2] * c }, q: { x: A.x + (B.x - A.x) * t0, y: A.y + (B.y - A.y) * t0, z: A.z + (B.z - A.z) * t0 } };
      }
    }
    if (!best) return null; const { t, m, n, q } = best; return { t, at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }, n, hurt: (_h: number, kind: Harm) => this.hurt(m, this.area(m, q), kind) };
  }
  area(m: Machine, q: Vec3): Area { if (m.kind === 'heli') return 'hull'; const S = SIZE[m.kind]; if (m.kind !== 'truck' && q.y > S.h - 0.05) return 'turret'; if (m.kind === 'truck' ? q.z > S.l * 0.28 && q.y > 0.6 : q.z < -S.l * 0.36) return 'engine'; return q.y < 0.75 && Math.abs(q.x) > S.w * 0.36 ? 'run' : 'hull'; }
  hurt(m: Machine, area: Area, kind: Harm, k = 1) {
    if (m.dead) return; const w = RULES[m.kind].takes[kind] * k; if (w <= 0) return; m.sense = 1; m.rock = Math.min(1, m.rock + w / 90); m.left[area] -= w; m.left.hull -= w * (area === 'hull' ? 1 : area === 'engine' ? 1.05 : 0.55); if (flies(m.kind)) { if (m.left.hull <= 0) this.wreck(m); else if (m.kind === 'heli' && !m.smoking && m.left.hull < 160) { m.smoking = true; m.burning = 0.01; this.on?.stage(m, 'smoke'); } return; }
    if (m.left.run <= 0 && !m.stuck) { m.stuck = true; this.on?.stage(m, 'track'); this.settle(m); } if (m.left.turret <= 0 && !m.jammed && m.kind !== 'truck') { m.jammed = true; this.on?.stage(m, 'turret'); } if (m.left.engine <= 0 && !m.smoking) { m.smoking = true; m.stuck = true; this.on?.stage(m, 'smoke'); this.settle(m); m.burning = -5; } if (m.left.hull <= 0 && m.burning <= 0) { if (!m.stuck) { m.stuck = true; this.settle(m); } m.smoking = true; m.burning = 0.01; this.on?.stage(m, 'fire'); }
  }
  blast(at: Vec3, r: number, power: number) { for (const m of this.list) { if (m.dead) continue; const S = SIZE[m.kind], q = this.local(m, at), c = { x: clamp(q.x, -S.w / 2, S.w / 2), y: clamp(q.y, 0, S.top), z: clamp(q.z, -S.l / 2, S.l / 2) }, d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z); if (d < 0.35 || d > r * 0.6) continue; this.hurt(m, this.area(m, c), 'rocket', 0.55 * power * (1 - d / (r * 0.6))); } }
  /** Out of the way for good: soldiers have to walk round it now. */
  private settle(m: Machine) { this.war.ways.refresh(m.p.x - 5, m.p.z - 5, m.p.x + 5, m.p.z + 5); }
  private wreck(m: Machine) { m.dead = true; m.v = 0; m.burning = Math.max(m.burning, 0.01); this.on?.stage(m, 'wreck'); if (m.kind === 'heli') { this.lost += m.crew; m.crew = 0; m.smoking = true; m.aim = m.yaw; this.on?.burst({ x: m.p.x, y: m.p.y + 1.4, z: m.p.z }, 5, 0.8); } else if (m.kind !== 'drone') { this.settle(m); const p = { x: m.p.x, y: m.p.y + 1.2, z: m.p.z }; this.on?.burst(p, m.kind === 'tank' ? 7.5 : 6.2, 1.1); } }

  /* ----- driving, looking and shooting ----- */
  update(dt: number) {
    const war = this.war; for (const m of [...this.list]) {
      m.age += dt; m.kick = damp(m.kick, 0, 5, dt); m.rock = damp(m.rock, 0, 3, dt); if (m.kind === 'drone') { this.fly(m, dt); continue; } if (m.kind === 'heli') { this.carry(m, dt); continue; } if (m.dead) continue; if (m.burning) { const was = m.burning; m.burning += dt; if (was < 0 && m.burning >= 0) { m.burning = Math.max(0.01, m.burning); this.on?.stage(m, 'fire'); } if (m.burning > 3.6) { this.wreck(m); continue; } }
      this.drive(m, dt); m.think -= dt; if (m.think <= 0) { m.think = 0.25; this.look(m); } if (m.kind !== 'truck') this.fight(m, dt); if (m.crew > 0 && (m.stuck || (m.seen && war.time - m.seenAt < 2 && m.v < 0.4))) { const n = m.crew; m.crew = 0; this.on?.unload(m, n); }
    }
  }
  private drive(m: Machine, dt: number) {
    const R = RULES[m.kind]; let want = 0; const q = m.route[m.stop]; if (q && m.go && !m.stuck && m.hold <= 0) {
      const dx = q.x - m.p.x, dz = q.z - m.p.z, d = Math.hypot(dx, dz); if (d < 1.6) { if (m.stop < m.route.length - 1) m.stop++; else if (m.loop) m.stop = 0; else m.go = false; } const off = wrap(Math.atan2(dx, dz) - m.yaw); m.yaw = wrap(m.yaw + clamp(off, -1, 1) * R.turn * dt * (Math.abs(off) > 0.05 ? 1.6 : 1)); want = Math.abs(off) > 0.7 ? 0 : R.pace;
      // Waits for whoever is ahead, and stops to fight.
      if (m.seen && this.war.time - m.seenAt < 4 && m.kind !== 'truck') want *= 0.12; const s = Math.sin(m.yaw), c = Math.cos(m.yaw); for (const o of this.list) if (o !== m && !flies(o.kind)) { const e = this.local(m, o.p); if (e.z > 0 && e.z < SIZE[m.kind].l / 2 + SIZE[o.kind].l / 2 + 2.4 && Math.abs(e.x) < 2.8) want = 0; } for (const o of this.war.men) if (!o.down && !o.away && o.side === 'army') { const e = this.local(m, o.p); if (e.z > 0 && e.z < SIZE[m.kind].l / 2 + 1.3 && Math.abs(e.x) < SIZE[m.kind].w / 2 + 0.3) { o.p.x += Math.sign(e.x || 1) * c * dt * 2.4; o.p.z -= Math.sign(e.x || 1) * s * dt * 2.4; } }
    } else m.hold = Math.max(0, m.hold - dt);
    m.v = damp(m.v, want, want > m.v ? 0.9 : 2.2, dt); if (m.v < 0.02) { if (m.v) this.fit(m); m.v = 0; return; } m.p.x += Math.sin(m.yaw) * m.v * dt; m.p.z += Math.cos(m.yaw) * m.v * dt; m.p.y = damp(m.p.y, land(m.p.x, m.p.z), 6, dt); m.roll += m.v * dt; this.fit(m);
  }
  /** Where the gun sits, high enough to look over its own body. */
  gunAt(m: Machine): Vec3 { return { x: m.p.x, y: m.p.y + (m.kind === 'tank' ? 1.95 : m.kind === 'carrier' ? 2.35 : 2.45), z: m.p.z }; }
  /** The player is out of sight from now on. */
  forget() { for (const m of this.list) { m.seen = null; m.sense = 0; } }
  private look(m: Machine) {
    const war = this.war, e = this.gunAt(m), P = war.player, foes = [...(P.under || P.dead || P.hidden ? [] : [{ c: P.chest, eye: P.eye, s: P.speed, q: P.crouch }]), ...war.men.filter((s) => s.side === 'ours' && !s.down && !s.away).map((s) => ({ c: war.chest(s), eye: war.eye(s), s: s.move.speed, q: s.move.crouch }))]; let best = 1e9, at: Vec3 | null = null;
    for (const f of foes) { const d = Math.hypot(f.c.x - e.x, f.c.y - e.y, f.c.z - e.z), off = Math.abs(wrap(Math.atan2(f.c.x - e.x, f.c.z - e.z) - m.yaw - m.aim)); if (d > 62 || d > best || (off > 0.85 && d > 6 && m.sense < 1)) continue; const c = war.town.sees(e, f.c); if (!c && !war.town.sees(e, f.eye)) continue; best = d; at = c ? f.c : f.eye; }
    if (at) { m.sense = Math.min(1.4, m.sense + (0.22 + 6 / Math.max(8, best)) * [0.6, 1, 1.4][war.level]!); if (m.sense >= 1) { const fresh = war.time - m.seenAt > 10; m.seen = { ...at }; m.seenAt = war.time; if (fresh) { this.on?.spotted(m); for (const s of war.men) if (s.side === 'army' && !s.down && Math.hypot(s.p.x - m.p.x, s.p.z - m.p.z) < 22) war.notice(s, at, 4); } } } else m.sense = Math.max(0, m.sense - 0.06);
  }
  private fight(m: Machine, dt: number) {
    const war = this.war, live = m.seen && war.time - m.seenAt < 5, e = this.gunAt(m); if (!m.jammed) { const want = live ? wrap(Math.atan2(m.seen!.x - e.x, m.seen!.z - e.z) - m.yaw) : 0.5 * Math.sin(m.age * 0.23 + m.id), rate = (m.kind === 'tank' ? 0.6 : 1.1) * dt * (live ? 1 : 0.4), off = wrap(want - m.aim); m.aim = wrap(m.aim + clamp(off, -rate, rate)); const up = live ? Math.atan2(m.seen!.y - e.y, Math.hypot(m.seen!.x - e.x, m.seen!.z - e.z)) : 0; m.pitch = damp(m.pitch, clamp(up, -0.16, 0.4), 3, dt); if (live) this.shoot(m, dt, Math.abs(off), e); }
  }
  private shoot(m: Machine, dt: number, off: number, e: Vec3) {
    const war = this.war, r = () => war.rng.next() + war.rng.next() - 1, y = m.yaw + m.aim, dir = (k: number): Vec3 => { const a = y + r() * k, p = m.pitch + r() * k * 0.7; return { x: Math.sin(a) * Math.cos(p), y: Math.sin(p), z: Math.cos(a) * Math.cos(p) }; }, ease = [1.7, 1.15, 0.8][war.level]!, from = (d: Vec3, l: number) => ({ x: e.x + d.x * l, y: e.y + d.y * l, z: e.z + d.z * l }); m.gun -= dt; m.mg -= dt; if (off > 0.09 || war.time - m.seenAt > 1.2) return;
    if (m.kind === 'tank' && m.gun <= 0) { m.gun = war.rng.range(5.5, 8) * ease; m.kick = 1; m.rock = 0.6; const d = dir(0.022 * ease); this.on?.shell(m, from(d, 3.4), d); war.hear(e, 90, 'army'); return; }
    if (m.mg <= 0) { if (m.burst <= 0) m.burst = m.kind === 'carrier' ? 8 : 6; m.burst--; m.mg = m.burst > 0 ? 0.13 : war.rng.range(1.6, 2.8) * ease; if (m.kind === 'carrier') m.kick = 0.5; const d = dir(0.032 * ease), a = from(d, m.kind === 'tank' ? 1.2 : 1.9), b = from(d, 80); this.round(m, a, b, d); }
  }
  private round(m: Machine, a: Vec3, b: Vec3, d: Vec3) {
    const war = this.war, wall = war.town.cast(a, b), man = war.test(a, b, 'army'), P = war.player; let t = wall?.t ?? 1; const me = !P.dead && !P.under && !P.hidden ? close(a, b, P.p, P.eye) : null; if (man && man.t < t && !(me && me.d < 0.24 && me.t < man.t)) { war.hit(man.s, 20, man.zone, d, 0.8, man.at, 'army'); t = man.t; } else if (me && me.d < 0.24 && me.t < t) { war.on.hurt(11 * [0.6, 0.95, 1.3][war.level]!, a); t = me.t; } this.on?.shot(m, a, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }); war.hear(a, 50, 'army');
  }
  /** Streets wide enough for the blades, with nothing under the ropes. */
  private places() { if (this.open) return this.open; const T = this.war.town, out: { x: number; z: number }[] = []; for (let x = -48; x <= 48; x += 3) for (let z = -36; z <= 36; z += 3) { if (!this.war.ways.walkable(x, z) || Math.abs(T.floor(x, z, 30) - land(x, z)) > 0.4) continue; if ([...T.near(x, z, 6.5)].every((s) => { const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); return d > 6.2 || s.y1 < (d < 2 ? 1.2 : 6); })) out.push({ x, z }); } return (this.open = out); }
  /** Sends a helicopter to an open street the player can see, not right on top of them. */
  lift(crew: number): Machine | null {
    const war = this.war, P = war.player, busy = this.list.filter((m) => m.kind === 'heli'); let best: { x: number; z: number } | null = null, top = -1e9; for (const q of this.places()) { const d = Math.hypot(q.x - P.p.x, q.z - P.p.z); if (d < 13 || busy.some((m) => Math.hypot(m.route[1]!.x - q.x, m.route[1]!.z - q.z) < 15)) continue; const v = war.rng.next() * 7 - Math.abs(d - 27) * 0.22 + (war.town.sees({ x: q.x, y: HANG + 1, z: q.z }, P.eye) ? 9 : 0); if (v > top) { top = v; best = q; } }
    if (!best) return null; const a = war.rng.next() * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); return this.add('heli', [{ x: best.x - s * 105, z: best.z - c * 105 }, best, { x: best.x + s * 130, z: best.z + c * 130 }], { y: 27, crew });
  }
  /** Comes in over the roofs, hangs still while they slide down two ropes, and leaves. Hit hard enough, it spins into the ground with whoever is left inside. */
  private carry(m: Machine, dt: number) {
    const war = this.war, T = war.town, R = RULES.heli; if (m.dead) {
      if (m.fall >= 99) return; m.fall += dt; m.p.y -= 7 * m.fall * dt; m.yaw = wrap(m.yaw + (1.6 + m.fall * 2.2) * dt); m.v = damp(m.v, 0, 0.5, dt); m.p.x += Math.sin(m.aim) * m.v * dt; m.p.z += Math.cos(m.aim) * m.v * dt; const f = T.floor(m.p.x, m.p.z, m.p.y + 1, 0.1); if (m.p.y > f) return;
      m.p.y = f; m.fall = 99; m.v = 0; m.age = 0; this.on?.burst({ x: m.p.x, y: f + 1.2, z: m.p.z }, 7.5, 1.1); if (Math.abs(f - land(m.p.x, m.p.z)) < 0.5) { this.bar(m); this.settle(m); } const old = this.list.filter((q) => q.kind === 'heli' && q.fall >= 99); if (old.length > 3) this.remove(old[0]!); return;
    }
    if (m.burning) m.burning += dt; const q = m.route[m.phase === 2 ? 2 : 1]!, dx = q.x - m.p.x, dz = q.z - m.p.z, d = Math.hypot(dx, dz), s = d > 0.05 ? dx / d : 0, c = d > 0.05 ? dz / d : 0, want = m.phase === 2 ? R.pace : Math.min(R.pace, d * 0.5 + (d > 0.3 ? 0.4 : 0)), was = m.v; m.v = damp(m.v, want, m.phase === 2 ? 0.55 : 2, dt); m.p.x += s * Math.min(m.v * dt, d); m.p.z += c * Math.min(m.v * dt, d); if (d > 6) m.yaw = wrap(m.yaw + clamp(wrap(Math.atan2(dx, dz) - m.yaw), -1, 1) * R.turn * dt);
    m.pitch = damp(m.pitch, clamp((m.v - was) / Math.max(dt, 1e-3) * 0.045 + m.v * 0.006, -0.26, 0.3), 2.5, dt); let up = m.phase === 2 ? 27 : HANG + clamp((d - 5) / 32, 0, 1) * 19; for (const k of [0, 7]) for (const b of T.near(m.p.x + s * k, m.p.z + c * k, 4.5)) if (b.y1 > 3) up = Math.max(up, b.y1 + 2.5); m.p.y = damp(m.p.y, up + land(q.x, q.z) + 0.18 * Math.sin(m.age * 1.3), m.phase === 2 ? 0.7 : 1.7, dt);
    if (m.phase === 0) { if (d < 0.5 && m.p.y < HANG + 1.6) { m.phase = 1; m.hold = 0.7; } } else if (m.phase === 1) {
      if ((m.hold -= dt) > 0) return; if (m.crew <= 0) { m.phase = 2; return; } m.crew--; m.hold = m.crew ? 0.62 : 1.9; const k = m.crew % 2 ? 1.25 : -1.25, S = Math.sin(m.yaw), C = Math.cos(m.yaw); war.lower({ x: m.p.x + C * k, y: m.p.y + 0.2, z: m.p.z - S * k }, m.crew === 0 ? 'gunner' : 'patrol');
    } else if (d < 15) this.remove(m);
  }
  /** Small watcher in the air: it never shoots, it tells the others. */
  private fly(m: Machine, dt: number) {
    if (m.dead) { if (m.fall < 9) { m.fall += dt; m.p.y -= 9 * m.fall * dt; m.yaw += dt * 9; m.p.x += Math.sin(m.age * 9) * dt; const f = this.war.town.floor(m.p.x, m.p.z, m.p.y, 0.1) + 0.1; if (m.p.y <= f) { m.p.y = f; m.fall = 99; this.on?.burst({ ...m.p }, 1.6, 0.25); } } return; }
    const war = this.war, live = m.seen && war.time - m.seenAt < 6, q = live ? { x: m.seen!.x + Math.sin(m.age * 0.5) * 7, z: m.seen!.z + Math.cos(m.age * 0.5) * 7 } : m.route[m.stop]!, dx = q.x - m.p.x, dz = q.z - m.p.z, d = Math.hypot(dx, dz); if (!live && d < 2) m.stop = (m.stop + 1) % m.route.length; m.yaw = wrap(m.yaw + clamp(wrap(Math.atan2(dx, dz) - m.yaw), -1, 1) * 2 * dt); const want = Math.min(live ? 5.5 : 3.4, d); m.v = damp(m.v, want, 1.5, dt); m.p.x += (dx / (d || 1)) * m.v * dt; m.p.z += (dz / (d || 1)) * m.v * dt; m.p.y = damp(m.p.y, (live ? 11 : 13) + Math.sin(m.age * 0.9) * 0.5 + (d > 0 ? 0 : 0), 1, dt);
    for (let k = 0; k < 2; k++) for (const s of war.town.near(m.p.x, m.p.z, 0.8)) if (s.y1 > m.p.y - 0.6 && m.p.x > s.x0 - 0.8 && m.p.x < s.x1 + 0.8 && m.p.z > s.z0 - 0.8 && m.p.z < s.z1 + 0.8) m.p.y = Math.max(m.p.y, s.y1 + 0.9);
    if ((m.think -= dt) > 0) return; m.think = 0.3; const P = war.player; if (!P.under && !P.dead && !P.hidden) { const far = Math.hypot(P.eye.x - m.p.x, P.eye.z - m.p.z); if (far < 24 && war.town.sees(m.p, P.eye)) { m.sense += (P.crouch > 0.5 ? 0.09 : 0.17) * [0.6, 1, 1.5][war.level]! * (1 + Math.min(1, P.speed / 4) * 0.6); if (m.sense >= 1) { const fresh = war.time - m.seenAt > 9; m.sense = 1; m.seen = { ...P.p }; m.seenAt = war.time; if (fresh) { this.on?.spotted(m); for (const s of war.men.filter((s) => s.side === 'army' && !s.down).sort((a, b) => Math.hypot(a.p.x - P.p.x, a.p.z - P.p.z) - Math.hypot(b.p.x - P.p.x, b.p.z - P.p.z)).slice(0, 5)) war.notice(s, P.p, 4); } } return; } } m.sense = Math.max(0, m.sense - 0.08);
  }
}
/** How near a line passes to an upright person, and where. */
function close(a: Vec3, b: Vec3, foot: Vec3, eye: Vec3) { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1, t = clamp(((foot.x - a.x) * dx + (foot.z - a.z) * dz) / L, 0, 1), y = a.y + (b.y - a.y) * t, over = Math.max(0, foot.y + 0.1 - y, y - eye.y - 0.1); return { t, d: Math.hypot(a.x + dx * t - foot.x, a.z + dz * t - foot.z, over) }; }
/** Ways the vehicles take through the streets. */
export const ROADS = {
  avenue: [{ x: -57, z: 0 }, { x: -40, z: 0.4 }, { x: -22, z: 1.6 }, { x: -11, z: 1.7 }, { x: 1, z: 1.2 }, { x: 6, z: -0.7 }, { x: 15, z: -0.8 }, { x: 22, z: 0 }, { x: 33, z: 0 }],
  drone: [{ x: -30, z: 6 }, { x: 0, z: 14 }, { x: 28, z: 5 }, { x: 40, z: 23 }, { x: 5, z: 40 }, { x: -18, z: 24 }], drone2: [{ x: 30, z: -6 }, { x: 0, z: -15 }, { x: -20, z: -24 }, { x: -40, z: -5 }, { x: 10, z: -6 }],
} as const;
