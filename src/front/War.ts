import { clamp, damp, lerp, type Vec3 } from '../core/math';
import { Rng } from '../core/rng';
import { strideOf, type ManMove, type P3, type Q } from '../sim/pose';
import type { Bearing } from './hold';
import { EXITS, land, TOWN, type Exit, type Ray, type Town, type Ways } from './plan';

export type Side = 'army' | 'ours';
export type Role = 'patrol' | 'guard' | 'sniper' | 'gunner' | 'assault' | 'rocket' | 'support';
export type Mood = 'calm' | 'alert' | 'fight' | 'search' | 'watch';
export type Order = 'attack' | 'cover' | 'wait' | 'withdraw';
export type Zone = 'head' | 'body' | 'arm' | 'leg';
export type Level = 0 | 1 | 2;
export interface Rifle { rate: number; burst: [number, number]; rest: [number, number]; spread: number; harm: number; range: number; sound: 'rapid' | 'crack' | 'mounted' | 'rocket' | 'scatter' }
export const ARMS: Record<Role, Rifle> = {
  patrol: { rate: 0.12, burst: [3, 5], rest: [0.8, 1.7], spread: 0.026, harm: 9, range: 58, sound: 'rapid' }, guard: { rate: 0.12, burst: [3, 5], rest: [0.8, 1.7], spread: 0.026, harm: 9, range: 58, sound: 'rapid' }, assault: { rate: 0.11, burst: [3, 7], rest: [0.7, 1.4], spread: 0.024, harm: 9, range: 55, sound: 'rapid' },
  sniper: { rate: 1.6, burst: [1, 1], rest: [2.2, 3.6], spread: 0.007, harm: 38, range: 120, sound: 'crack' }, gunner: { rate: 0.095, burst: [9, 18], rest: [1.4, 2.6], spread: 0.034, harm: 8, range: 70, sound: 'mounted' }, support: { rate: 0.095, burst: [7, 14], rest: [1.2, 2.2], spread: 0.032, harm: 8, range: 70, sound: 'mounted' }, rocket: { rate: 1, burst: [1, 1], rest: [7, 10], spread: 0.012, harm: 0, range: 90, sound: 'rocket' },
};
/** How sharp the soldiers are. */
export const LEVELS = [{ see: 0.55, aim: 1.75, harm: 0.6, react: 1.5 }, { see: 0.85, aim: 1.15, harm: 0.95, react: 1 }, { see: 1.3, aim: 0.78, harm: 1.3, react: 0.65 }] as const;

/** A part of a body that has come off and is in the air or on the ground. */
export interface Part { c: P3; v: P3; w: P3; q: Q; r: number; still: boolean }
export interface Soldier {
  id: number; side: Side; role: Role; look: number; p: Vec3; yaw: number; hp: number; mood: Mood; move: ManMove; bear: Bearing; crouch: number;
  route: { x: number; z: number }[]; stop: number; path: { x: number; z: number }[]; pace: number; stuck: number; wait: number; fixed: boolean; home: { x: number; y: number; z: number; yaw: number };
  sense: number; foe: number; seen: Vec3 | null; seenAt: number; clearShot: boolean; cover: { x: number; z: number } | null; peek: number; up: boolean; tries: number; burst: number; next: number; react: number; think: number; exit: string | null; shout: number;
  /** Sliding down from a helicopter. */ rope?: boolean; /** Below ground and out of the scene. */ away: boolean; climb: number; climbing: Exit | null;
  down: boolean; downAt: number; vel: Vec3; tip: number; tipTo: number; spin: number; spinV: number; settled: boolean; gone: Set<number>; parts: (Part | null)[]; bleed: number; blown: boolean;
}
export interface Player { p: Vec3; eye: Vec3; chest: Vec3; speed: number; crouch: number; hp: number; under: boolean; dead: boolean; /** Never found nor fired on, whatever they hear: the hidden sniper, and any round played in stealth. */ hidden?: boolean }
export interface Strike { s: Soldier; zone: Zone; t: number; at: Vec3 }
/** Things a shot or a burst can hurt that are not people. */
export interface Hull { test(a: Vec3, b: Vec3): { t: number; at: Vec3; n: Vec3; hurt: (harm: number, kind: Harm) => void } | null; blast(at: Vec3, r: number, power: number): void; block?: (a: Vec3, b: Vec3) => boolean }
export type Harm = 'round' | 'heavy' | 'laser' | 'rocket' | 'pellet';
export interface Events {
  shot(s: Soldier, from: Vec3, to: Vec3, hit: Ray | null): void; rocket(from: Vec3, dir: Vec3, side: Side): void; cry(s: Soldier, kind: 'hurt' | 'die' | 'blown'): void; fall(s: Soldier, dir: Vec3, force: number, at: Vec3, zone: Zone, apart: boolean): void; hurt(harm: number, from: Vec3): void; exit(id: string, state: ExitState): void; call(key: string, s: Soldier | null): void; step(s: Soldier): void; thud(s: Soldier): void;
}
export type ExitState = 'safe' | 'watched' | 'blocked';
const mute: Events = { shot() {}, rocket() {}, cry() {}, fall() {}, hurt() {}, exit() {}, call() {}, step() {}, thud() {} };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const TALL = 1.78;

/**
 * Everything the soldiers of both sides know, decide and do. They only act on what they
 * have seen or heard: each keeps its own memory of where a foe was last noticed.
 * No drawing here, so whole fights can be played out in a test.
 */
export class War {
  readonly men: Soldier[] = []; on: Events = mute; level: Level = 1; order: Order = 'cover'; time = 0; rng: Rng; player: Player = { p: { x: 0, y: -5, z: 0 }, eye: { x: 0, y: -3.4, z: 0 }, chest: { x: 0, y: -4, z: 0 }, speed: 0, crouch: 0, hp: 100, under: true, dead: false };
  readonly hulls: Hull[] = []; readonly exits = new Map<string, ExitState>(EXITS.map((e) => [e.id, 'safe'])); private watch = new Map<string, number>(); /** Soldiers still to come, and how many should be about. */ reserve = 0; want = 0; private nextIn = 6; /** 0 quiet .. 1 everyone is looking. */ alarm = 0; private ids = 1; mostBlocked = 4; /** Where the player last went out of sight, and when. */ private lost: { p: Vec3; t: number } | null = null; private wasUnder = true;
  constructor(readonly town: Town, readonly ways: Ways, seed = 7) { this.rng = new Rng(seed); }
  clear(seed = 7) { this.men.length = 0; this.time = 0; this.alarm = 0; this.reserve = this.want = 0; this.wings.length = 0; this.nextIn = 6; this.ids = 1; this.lost = null; this.watch.clear(); for (const e of EXITS) this.exits.set(e.id, 'safe'); this.rng = new Rng(seed); this.order = 'cover'; }
  add(side: Side, role: Role, x: number, z: number, o: Partial<{ y: number; yaw: number; route: { x: number; z: number }[]; fixed: boolean; look: number; away: boolean }> = {}): Soldier {
    const r = this.rng, y = this.town.floor(x, z, o.y ?? land(x, z) + 0.2), yaw = o.yaw ?? r.range(-3, 3), s: Soldier = {
      id: this.ids++, side, role, look: o.look ?? (side === 'army' ? r.int(2) : 2 + r.int(2)), p: { x, y, z }, yaw, hp: side === 'army' ? (role === 'gunner' ? 130 : 100) : 220, mood: 'calm', move: { speed: 0, phase: r.next(), crouch: 0, lean: 0, look: 0, nod: 0, t: r.next() * 20, arms: 0, climb: 0, limp: 0, odd: r.next() * 9 }, bear: { ready: 0, aim: 0, kick: 0 }, crouch: 0, route: o.route ?? [], stop: 0, path: [], pace: 0, stuck: 0, wait: r.range(0, 3), fixed: !!o.fixed, home: { x, y, z, yaw },
      sense: 0, foe: -1, seen: null, seenAt: -99, clearShot: false, cover: null, peek: 0, up: true, tries: 0, burst: 0, next: 0, react: 0, think: r.next() * 0.3, exit: null, shout: 0, away: !!o.away, climb: 0, climbing: null, down: false, downAt: 0, vel: { x: 0, y: 0, z: 0 }, tip: 0, tipTo: 0, spin: 0, spinV: 0, settled: false, gone: new Set(), parts: [], bleed: 0, blown: false,
    }; this.men.push(s); return s;
  }
  alive(side: Side) { return this.men.reduce((n, s) => n + (s.side === side && !s.down ? 1 : 0), 0); }
  eye(s: Soldier): Vec3 { const h = lerp(1.62, 1.05, s.move.crouch); return { x: s.p.x + Math.sin(s.yaw) * 0.12, y: s.p.y + h, z: s.p.z + Math.cos(s.yaw) * 0.12 }; }
  chest(s: Soldier): Vec3 { return { x: s.p.x, y: s.p.y + lerp(1.22, 0.75, s.move.crouch), z: s.p.z }; }

  /* ----- what a shot meets ----- */
  /** First soldier of the other side on a line. */
  test(a: Vec3, b: Vec3, side: Side | null): Strike | null {
    let best: Strike | null = null; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz || 1, L = Math.sqrt(L2);
    for (const s of this.men) {
      if (s.down || s.away || s.side === side) continue; const t0 = clamp(((s.p.x - a.x) * dx + (s.p.y + 0.9 - a.y) * dy + (s.p.z - a.z) * dz) / L2, 0, 1); if (Math.hypot(a.x + dx * t0 - s.p.x, a.y + dy * t0 - s.p.y - 0.9, a.z + dz * t0 - s.p.z) > 1.3) continue;
      const c = s.move.crouch, f = Math.sin(s.yaw), g = Math.cos(s.yaw), fw = c * 0.2, X = s.p.x, Y = s.p.y, Z = s.p.z, head: P3 = [X + f * fw, Y + lerp(1.66, 1.1, c), Z + g * fw], neck: P3 = [X + f * fw, Y + lerp(1.42, 0.9, c), Z + g * fw], hip: P3 = [X, Y + lerp(0.95, 0.5, c), Z];
      const shapes: [Zone, P3, P3, number][] = [['head', head, [head[0], head[1] + 0.05, head[2]], 0.125], ['body', hip, neck, 0.2], ['arm', [neck[0] + g * 0.24, neck[1] - 0.05, neck[2] - f * 0.24], [neck[0] + g * 0.24 + f * 0.2, neck[1] - 0.28, neck[2] - f * 0.24 + g * 0.2], 0.075], ['arm', [neck[0] - g * 0.24, neck[1] - 0.05, neck[2] + f * 0.24], [neck[0] - g * 0.18 + f * 0.28, neck[1] - 0.22, neck[2] + f * 0.18 + g * 0.28], 0.075], ['leg', [X + g * 0.1, Y + 0.05, Z - f * 0.1], [hip[0] + g * 0.09, hip[1], hip[2] - f * 0.09], 0.1], ['leg', [X - g * 0.1, Y + 0.05, Z + f * 0.1], [hip[0] - g * 0.09, hip[1], hip[2] + f * 0.09], 0.1]];
      for (const [zone, p, q, r] of shapes) { const h = near(a, dx, dy, dz, L2, p, q); if (h.d > r) continue; const t = Math.max(0, h.t - Math.sqrt(r * r - h.d * h.d) / L); if (!best || t < best.t) best = { s, zone, t, at: { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t } }; }
    } return best;
  }
  /** Hurts one soldier. Returns true when that brought them down. */
  hit(s: Soldier, harm: number, zone: Zone, dir: Vec3, force: number, at: Vec3, by: Side | 'me' | null): boolean {
    if (s.down) return false; s.hp -= harm * (zone === 'head' ? 3.4 : zone === 'body' ? 1 : zone === 'arm' ? 0.55 : 0.65); s.move.lean = 0.12; if (s.hp > 0) { this.on.cry(s, 'hurt'); this.on.fall(s, dir, Math.min(force, 0.8), at, zone, false); if (by !== null && s.mood !== 'fight') { if (this.player.hidden) this.notice(s, this.decoy(s), 4); else this.notice(s, { x: at.x - dir.x * 14, y: at.y, z: at.z - dir.z * 14 }, 5); } if (this.rng.next() < 0.6) s.crouch = 1; return false; }
    const apart = force >= 5 && (zone === 'body' || zone === 'head'); this.drop(s, dir, force, at, zone, apart); return true;
  }
  private drop(s: Soldier, dir: Vec3, force: number, at: Vec3, zone: Zone, apart: boolean) {
    s.down = true; s.downAt = this.time; s.hp = 0; s.settled = false; const f = Math.sin(s.yaw) * dir.x + Math.cos(s.yaw) * dir.z; s.tipTo = f > 0 ? 1 : -1; s.spinV = this.rng.range(-0.7, 0.7) * Math.min(3, 0.5 + force * 0.4); const k = Math.min(9, 0.7 + force * 1.15); s.vel = { x: Math.sin(s.yaw) * s.move.speed * 0.6 + dir.x * k, y: force > 2.2 ? 1.2 + force * 0.55 : 0, z: Math.cos(s.yaw) * s.move.speed * 0.6 + dir.z * k }; s.blown = force > 2.2; this.on.cry(s, force > 2.2 ? 'blown' : 'die'); this.on.fall(s, dir, force, at, zone, apart);
    for (const q of this.men) if (q !== s && !q.down && !q.away && q.side === s.side && q.mood === 'calm' && dist(q.p, s.p) < 26 && this.town.sees(this.eye(q), this.chest(s))) { this.notice(q, s.p, 4); break; }
  }
  /** The wall beside someone is gone: they know, turn to it and look for other cover. */
  exposed(s: Soldier, at: Vec3) {
    if (s.down || s.away) return; if (s.mood === 'fight') { if (!s.fixed) { s.cover = null; s.path = []; this.hide(s); } else { s.up = false; s.peek = this.rng.range(0.8, 1.6); } return; }
    const h = this.player.hidden, p = this.player.p, from = h || this.player.under ? null : p; if (s.shout <= 0 && this.rng.next() < 0.5) { s.shout = 8; this.on.call('what', s); } this.notice(s, h ? this.decoy(s) : from ? { x: at.x + (from.x - at.x) * 0.5, y: at.y, z: at.z + (from.z - at.z) * 0.5 } : at, 3); s.wait = this.rng.range(0.1, 0.5); if (!s.fixed && s.seen) this.hide(s); else s.crouch = 1;
  }
  /** Out of the fire. */
  flee(s: Soldier, at: { x: number; z: number }) { if (s.down || s.away) return; if (s.mood === 'calm') s.mood = 'alert'; s.crouch = 0; if (s.fixed || (s.path.length && s.pace > 4)) return; const d = Math.hypot(s.p.x - at.x, s.p.z - at.z) || 1, a = Math.atan2(s.p.x - at.x, s.p.z - at.z) + this.rng.range(-0.5, 0.5), l = Math.max(6, 11 - d); s.cover = null; s.wait = 1; this.go(s, clamp(s.p.x + Math.sin(a) * l, -58, 58), clamp(s.p.z + Math.cos(a) * l, -43, 43), 4.3); }
  /** Masonry on someone. */
  crushed(s: Soldier, cells: number, flat: boolean) { const c = this.chest(s); this.hit(s, cells * (flat ? 40 : 30) * (s.side === 'ours' ? 0.3 : 1), 'body', { x: this.rng.range(-0.3, 0.3), y: -0.6, z: this.rng.range(-0.3, 0.3) }, 1.1, c, 'me'); }
  /** The floor under someone is gone. */
  tumble(s: Soldier, drop: number, floor: number) { s.home.y = floor; s.path = []; if (this.hit(s, drop * 44, 'body', { x: this.rng.range(-0.4, 0.4), y: 0.1, z: this.rng.range(-0.4, 0.4) }, 1.2, this.chest(s), 'me')) return; s.fixed = false; s.home.x = s.p.x; s.home.z = s.p.z; s.crouch = 1; }
  /** A burst: hurts everyone it can reach, breaks what is near. The caller handles walls and sound. */
  blast(at: Vec3, r: number, power: number, by: Side | 'me' | null): number {
    let n = 0; for (const s of this.men) { if (s.down || s.away) continue; const c = this.chest(s), d = Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z); if (d > r * 1.25) continue; const open = d < 1.4 || this.town.sees({ x: at.x, y: at.y + 0.35, z: at.z }, c), k = clamp(1.3 - d / r, 0, 1) * (open ? 1 : 0.22), l = d || 1; if (s.side === 'ours' && (by === 'ours' || by === 'me') && k < 0.6) continue; const f = power * k; if (this.hit(s, 190 * k, 'body', { x: (c.x - at.x) / l, y: 0.4, z: (c.z - at.z) / l }, f * 5.2, c, by)) n++; }
    const p = this.player; if (!p.dead && !(p.hidden && by === 'army')) { const d = Math.hypot(p.chest.x - at.x, p.chest.y - at.y, p.chest.z - at.z), k = clamp(1.05 - d / r, 0, 1); if (k > 0) this.on.hurt((by === 'me' ? 45 : 85) * k * (this.town.sees({ x: at.x, y: at.y + 0.3, z: at.z }, p.chest) ? 1 : 0.15) * LEVELS[this.level].harm, at); }
    for (const h of this.hulls) h.blast(at, r, power); this.hear(at, 90, null); return n;
  }

  /** Splinters from a burst in the air: the enemy in the open under it falls, a roof or a wall keeps most of it off. Our own side is spared. */
  shower(from: Vec3, at: Vec3, r: number, lift = 0.25): number {
    let n = 0; for (const s of this.men) { if (s.down || s.away || s.side === 'ours') continue; const c = this.chest(s), d = Math.hypot(c.x - at.x, c.z - at.z); if (d > r || c.y > from.y + 3 || c.y < -1.2) continue; const l = Math.hypot(c.x - from.x, c.y - from.y, c.z - from.z) || 1, open = this.town.sees(from, c); if (this.hit(s, open ? 150 : 24, 'body', { x: (c.x - from.x) / l, y: lift, z: (c.z - from.z) / l }, open ? (lift > 1 ? 6 : 3.2) : 0.8, c, 'me')) n++; }
    for (const h of this.hulls) h.blast({ x: at.x, y: at.y + 1, z: at.z }, r, 0.5); return n;
  }

  /** Wind along the path of a shell, from `a` to `b` metres out: the enemy within `r` of it is thrown aside, unless a wall stands between. Our own side is spared. */
  gust(o: Vec3, v: Vec3, a: number, b: number, r: number): number {
    let n = 0; for (const s of this.men) { if (s.down || s.away || s.side === 'ours') continue; const c = this.chest(s), t = (c.x - o.x) * v.x + (c.y - o.y) * v.y + (c.z - o.z) * v.z; if (t < a || t >= b) continue; const q = { x: o.x + v.x * t, y: o.y + v.y * t, z: o.z + v.z * t }, d = Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z); if (d > r || (d > 0.4 && !this.town.sees(q, c))) continue; const l = d || 1; if (this.hit(s, 150, 'body', { x: (c.x - q.x) / l * 0.6 + v.x, y: 0.7, z: (c.z - q.z) / l * 0.6 + v.z }, 5, c, 'me')) n++; } return n;
  }

  /* ----- noticing ----- */
  /** A sound in the open. Only those near enough look round, and only roughly the right way. */
  hear(at: Vec3, loud: number, side: Side | null) { for (const s of this.men) { if (s.down || s.away || s.side === side) continue; const d = Math.hypot(s.p.x - at.x, s.p.y - at.y, s.p.z - at.z); if (d > loud) continue; if (s.mood === 'fight' && this.time - s.seenAt < 3) continue; if (d > 24 && this.rng.next() < 0.35) continue; this.notice(s, at, 1.5 + d * 0.13); } }
  /** Where they think a hidden shot came from: somewhere about them, never the hide. */
  decoy(near: { p: Vec3 }): Vec3 { const p = this.player.p, a = this.rng.range(0, 6.28), d = this.rng.range(12, 20); let x = near.p.x + Math.cos(a) * d, z = near.p.z + Math.sin(a) * d; if (Math.hypot(x - p.x, z - p.z) < 16) { x = 2 * near.p.x - x; z = 2 * near.p.z - z; } return { x, y: 1.2, z }; }
  /** The crack of a hidden shot: everyone in earshot looks for it in a different place. */
  crack(loud: number) { for (const s of this.men) if (!s.down && !s.away && s.side === 'army' && s.mood === 'calm' && dist(s.p, this.player.p) < loud) this.notice(s, this.decoy(s), 4); }
  /** The player slips out of sight: whoever was after them loses the trail and searches elsewhere. */
  vanish() { this.player.hidden = true; this.lost = null; for (const s of this.men) if (s.side === 'army' && !s.down && !s.away && s.mood !== 'calm' && !(s.mood === 'fight' && s.foe !== -2)) { this.leave(s); s.foe = -1; s.sense = 0; s.clearShot = false; s.burst = 0; s.mood = 'alert'; s.tries = 0; s.path = []; s.cover = null; s.wait = this.rng.range(0.3, 1.1); s.seen = this.decoy(s); s.seenAt = this.time - 2; } }
  /** Something happened there: go and see. */
  notice(s: Soldier, at: Vec3, err: number) {
    if (s.down || s.away) return; const a = this.rng.range(0, 6.28), e = this.rng.range(0.2, 1) * err; s.seen = { x: clamp(at.x + Math.cos(a) * e, -TOWN.x, TOWN.x), y: at.y, z: clamp(at.z + Math.sin(a) * e, -TOWN.z, TOWN.z) }; s.seenAt = this.time - 2; if (s.mood === 'calm' || s.mood === 'watch' || s.mood === 'search') { if (s.side === 'army' && s.mood === 'calm' && s.shout <= 0) { s.shout = 8; this.on.call('what', s); } s.mood = 'alert'; s.path = []; s.wait = this.rng.range(0.3, 1.1); if (s.exit) { this.watch.delete(s.exit); if (this.exits.get(s.exit) === 'watched') this.mark(s.exit, 'safe'); s.exit = null; } } this.alarm = Math.max(this.alarm, 0.4);
  }
  private mark(id: string, st: ExitState) { if (this.exits.get(id) === st) return; this.exits.set(id, st); this.on.exit(id, st); }
  block(id: string) { this.mark(id, 'blocked'); }
  /** Everyone on the other side that could be looked at. -2 is the player. */
  private foes(s: Soldier): { id: number; eye: Vec3; chest: Vec3; speed: number; crouch: number }[] { const out = []; if (s.side === 'army' && !this.player.under && !this.player.dead && !this.player.hidden) out.push({ id: -2, eye: this.player.eye, chest: this.player.chest, speed: this.player.speed, crouch: this.player.crouch }); for (const q of this.men) if (q.side !== s.side && !q.down && !q.away) out.push({ id: q.id, eye: this.eye(q), chest: this.chest(q), speed: q.move.speed, crouch: q.move.crouch }); return out; }
  private look(s: Soldier, dt: number) {
    const e = this.eye(s), L = LEVELS[this.level], A = ARMS[s.role], keen = s.mood === 'calm' ? 1 : 1.9; let got = 0, best = -1, score = 0, chest: Vec3 | null = null; const list = this.foes(s).sort((a, b) => dist(a.eye, s.p) - dist(b.eye, s.p)).slice(0, 5);
    for (const f of list) {
      const dx = f.eye.x - e.x, dz = f.eye.z - e.z, dy = f.eye.y - e.y, d = Math.hypot(dx, dy, dz), far = A.range * (s.mood === 'calm' ? 0.72 : 1); if (d > far) continue; const off = Math.abs(wrap(Math.atan2(dx, dz) - s.yaw)), cone = s.mood === 'calm' ? 1.0 : s.mood === 'fight' ? 2.2 : 1.45; if (off > cone && d > 2.6) continue; const c = this.town.sees(e, f.chest), h = c || this.town.sees(e, f.eye); if (!h || this.hulls.some((q) => q.block?.(e, f.chest))) continue;
      const v = clamp(1.15 - d / far, 0.08, 1) * (c ? 1 : 0.55) * (f.crouch > 0.5 ? 0.6 : 1) * (0.65 + Math.min(1, f.speed / 5.4) * 0.7) * (off > 0.7 ? 0.6 : 1) * (d < 9 ? 2.4 : 1); got = Math.max(got, v); const w = v * (f.id === s.foe ? 1.4 : 1); if (w > score) { score = w; best = f.id; chest = c ? f.chest : f.eye; }
    }
    if (got) { s.sense = Math.min(1.3, s.sense + got * L.see * keen * 1.25 * dt * (s.side === 'ours' ? 1.8 : 1)); if (s.mood === 'fight') s.sense = 1.3; } else s.sense = Math.max(0, s.sense - dt * (s.mood === 'fight' ? 0.2 : 0.3)); s.clearShot = false;
    if (chest && s.sense >= 1) { const fresh = s.mood !== 'fight'; s.foe = best; s.seen = { ...chest }; s.seenAt = this.time; s.clearShot = true; if (fresh) { s.mood = 'fight'; s.path = []; s.cover = null; s.react = L.react * this.rng.range(0.35, 0.8) * (s.side === 'ours' ? 0.6 : 1); this.leave(s); if (s.side === 'army') { this.alarm = 1; if (s.shout <= 0) { s.shout = 6; this.on.call('contact', s); } for (const q of this.men) if (q !== s && !q.down && q.side === 'army' && q.mood !== 'fight' && dist(q.p, s.p) < 24) this.notice(q, chest, 3.5); } } }
  }
  private leave(s: Soldier) { if (!s.exit) return; if (this.exits.get(s.exit) === 'watched') this.mark(s.exit, 'safe'); this.watch.delete(s.exit); s.exit = null; }

  /* ----- a moment of the fight ----- */
  update(dt: number) {
    this.time += dt; this.alarm = Math.max(0, this.alarm - dt * 0.012); const p = this.player; if (p.under && !this.wasUnder && !p.hidden) this.lost = { p: { ...p.p }, t: this.time }; this.wasUnder = p.under; this.arrive(dt); this.guardExits(dt);
    for (const s of this.men) { if (s.down || s.away) continue; if (s.climbing) { this.ladder(s, dt); continue; } if (s.rope) { this.slide(s, dt); continue; } s.shout -= dt; if ((s.think -= dt) <= 0) { const every = s.mood === 'calm' ? 0.3 : 0.18; s.think = every * this.rng.range(0.85, 1.15); this.look(s, every); this.decide(s); } this.walk(s, dt); this.shoot(s, dt); }
  }
  private go(s: Soldier, x: number, z: number, pace: number) { if (s.fixed) return false; const w = this.ways.path(s.p.x, s.p.z, x, z); s.path = w ?? []; s.pace = pace; s.stuck = 0; return !!w; }
  private decide(s: Soldier) {
    const r = this.rng, ago = this.time - s.seenAt; if (s.side === 'ours' && this.follow(s)) return;
    if (s.mood === 'calm') { s.crouch = 0; if (s.fixed || !s.route.length) { if (!s.fixed && dist(s.p, s.home) > 1.4 && !s.path.length) this.go(s, s.home.x, s.home.z, 1.35); return; } if (!s.path.length && (s.wait -= 0.3) <= 0) { s.stop = (s.stop + 1) % s.route.length; const q = s.route[s.stop]!; this.go(s, q.x, q.z, 1.3); s.wait = r.next() < 0.4 ? r.range(2, 5) : 0.2; } return; }
    if (s.mood === 'watch') return;
    if (s.mood === 'fight') {
      if (s.fixed) { if (ago > 14) { s.mood = 'calm'; s.sense = 0.2; } return; }
      if (s.clearShot && !s.cover && r.next() < 0.4) this.hide(s); if (!s.clearShot && ago > 2.6 && !s.path.length) { if (ago > 8 || s.role === 'guard') { s.mood = 'search'; s.tries = 0; s.cover = null; s.crouch = 0; } else if (s.role !== 'gunner' && s.role !== 'support' && r.next() < 0.3) this.flank(s); } return;
    }
    // Alert or searching: walk over, look about, then widen the search.
    if (s.path.length) return; if ((s.wait -= 0.2) > 0) return; if (!s.seen) { s.mood = 'calm'; return; } const d = dist(s.p, s.seen); if (s.fixed) { if (ago > 9) { s.mood = 'calm'; } return; }
    if (s.mood === 'alert' && this.player.hidden && s.tries === 0) { s.tries = 1; this.hide(s); s.wait = r.range(1.6, 3.6); return; }
    if (s.mood === 'alert') { if (d > 2.2 && s.tries < 2) { s.tries++; if (!this.go(s, s.seen.x, s.seen.z, 2.1)) s.tries = 2; return; } s.mood = 'search'; s.tries = 0; s.wait = r.range(1.5, 3); return; }
    if (s.tries === 0 && this.lost && this.time - this.lost.t < 70) { const l = this.lost, e = EXITS.filter((q) => this.exits.get(q.id) === 'safe' && !this.watch.has(q.id) && dist(q, l.p) < 7 && dist(q, s.p) < 45)[0]; if (e) { s.exit = e.id; s.mood = 'watch'; this.watch.set(e.id, 0); const k = this.ways.settle(e.x - Math.sin(e.yaw) * 3.4, e.z - Math.cos(e.yaw) * 3.4), c = k >= 0 ? this.ways.spot(k) : e; this.go(s, c.x, c.z, 2.1); return; } }
    if (s.tries++ < 3) { const a = r.range(0, 6.28), q = r.range(4, 13); this.go(s, clamp(s.seen.x + Math.cos(a) * q, -58, 58), clamp(s.seen.z + Math.sin(a) * q, -43, 43), 1.7); s.wait = r.range(1.5, 3.5); return; } s.mood = 'calm'; s.sense = 0; s.tries = 0; s.path = [];
  }
  /** A place where a low wall or a corner stands between me and the last known spot. */
  private hide(s: Soldier) {
    const t = s.seen; if (!t) return; let best: { x: number; z: number } | null = null, score = -1e9; for (let i = 0; i < 12; i++) { const a = this.rng.range(0, 6.28), d = this.rng.range(1, 11), k = this.ways.settle(s.p.x + Math.cos(a) * d, s.p.z + Math.sin(a) * d); if (k < 0) continue; const q = this.ways.spot(k), y = land(q.x, q.z), away = Math.hypot(q.x - t.x, q.z - t.z); if (away < 6) continue; const low = this.town.sees({ x: q.x, y: y + 0.8, z: q.z }, t); if (low) continue; const tall = this.town.sees({ x: q.x, y: y + 1.6, z: q.z }, t); let v = (tall ? 9 : 2) - dist(q, s.p) * 0.6 - Math.abs(away - 20) * 0.12; for (const o of this.men) if (o !== s && !o.down && dist(o.p, q) < 2) v -= 8; if (v > score) { score = v; best = q; } }
    if (best && score > -6) { s.cover = best; s.up = false; s.peek = this.rng.range(0.6, 1.4); this.go(s, best.x, best.z, 3.6); } else { s.cover = { x: s.p.x, z: s.p.z }; s.up = this.rng.next() < 0.5; s.peek = 1; }
  }
  /** Round the side rather than straight on. */
  private flank(s: Soldier) { const t = s.seen!; const a = Math.atan2(s.p.x - t.x, s.p.z - t.z) + (s.id % 2 ? 1 : -1) * this.rng.range(0.9, 1.7), d = this.rng.range(8, 16); s.cover = null; s.crouch = 0; this.go(s, clamp(t.x + Math.sin(a) * d, -58, 58), clamp(t.z + Math.cos(a) * d, -43, 43), 3.3); }
  private walk(s: Soldier, dt: number) {
    const m = s.move, p = s.p; m.t += dt; let want = 0, face: number | null = null; const near = s.path[0];
    if (near) { const q = s.path[0]!, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < (s.path.length > 1 ? 0.55 : 0.3)) s.path.shift(); else { want = s.pace * (s.side === 'ours' ? 1.3 : 1); face = Math.atan2(dx, dz); const o = { x: p.x, z: p.z }, v = m.speed; p.x += (dx / d) * v * dt; p.z += (dz / d) * v * dt; for (const o2 of this.men) { if (o2 === s || o2.down || o2.away) continue; const ax = p.x - o2.p.x, az = p.z - o2.p.z, l = Math.hypot(ax, az); if (l < 0.75 && l > 1e-3) { p.x += (ax / l) * (0.75 - l) * 0.35; p.z += (az / l) * (0.75 - l) * 0.35; } } this.town.push(p, 0.3, 1.7); if (Math.hypot(p.x - o.x, p.z - o.z) < v * dt * 0.3) { s.stuck += dt; if (s.stuck > 0.9) { s.path = []; s.cover = null; s.stuck = 0; } } else s.stuck = 0; } }
    if (!s.path.length && s.mood === 'fight' && s.cover) { s.peek -= dt; if (s.peek <= 0) { s.up = !s.up; s.peek = s.up ? this.rng.range(1.6, 3) : this.rng.range(0.9, 2.1); if (s.up) s.tries++; else if (s.tries > 3 && !s.clearShot) { s.tries = 0; s.cover = null; } } s.crouch = s.up ? 0 : 1; } else if (s.mood === 'fight' && s.fixed) { s.peek -= dt; if (s.peek <= 0) { s.up = !s.up; s.peek = s.up ? this.rng.range(2, 4) : this.rng.range(1, 2.2); } s.crouch = s.up ? 0 : 1; } else if (s.path.length) s.crouch = 0; else if (s.mood !== 'fight') s.crouch = s.mood === 'watch' || (s.mood === 'alert' && !!s.cover && !!this.player.hidden) ? 1 : 0;
    m.speed = damp(m.speed, want, want > m.speed ? 4 : 7, dt); if (m.speed < 0.04) m.speed = 0; const was = Math.floor(m.phase * 2); m.phase += (m.speed / (m.stride = strideOf(m.speed))) * dt; if (Math.floor(m.phase * 2) !== was && m.speed > 0.4) this.on.step(s); m.crouch = damp(m.crouch, s.crouch, 6, dt); m.lean = damp(m.lean, m.speed > 2.4 ? 0.2 : 0, 5, dt);
    const aimed = s.seen && (s.mood === 'fight' || (s.mood === 'alert' && !s.path.length)); if (aimed && (s.clearShot || !s.path.length)) face = Math.atan2(s.seen!.x - p.x, s.seen!.z - p.z); else if (s.mood === 'watch' && !s.path.length && s.exit) { const e = EXITS.find((q) => q.id === s.exit)!; face = Math.atan2(e.x - p.x, e.z - p.z); } else if (face === null) face = s.mood === 'calm' && (s.fixed || !s.route.length) ? s.home.yaw + 0.5 * Math.sin(m.t * 0.35 + m.odd) : s.yaw + (s.mood === 'search' || s.mood === 'alert' ? Math.sin(m.t * 0.9 + m.odd) * 0.6 * dt * 3 : 0);
    s.yaw = wrap(s.yaw + clamp(wrap(face - s.yaw), -1, 1) * Math.min(1, dt * (s.mood === 'fight' ? 9 : 4.5))); m.look = damp(m.look, s.mood === 'fight' ? 0 : 0.5 * Math.sin(m.t * 0.7 + m.odd), 3, dt); const ready = s.mood === 'fight' || s.mood === 'watch' ? (m.speed > 2.6 && !s.clearShot ? 0.25 : 1) : s.mood === 'calm' ? 0 : 0.55; s.bear.ready = damp(s.bear.ready, ready, 7, dt); const up = aimed ? Math.atan2(s.seen!.y - (p.y + lerp(1.5, 0.95, m.crouch)), dist(p, s.seen!)) : 0; s.bear.aim = damp(s.bear.aim, clamp(up, -0.9, 0.9), 8, dt); s.bear.kick = damp(s.bear.kick, 0, 14, dt);
    const f = s.fixed ? s.home.y : this.town.floor(p.x, p.z, p.y); p.y = damp(p.y, f, 11, dt);
  }
  /** Out of the muzzle, spread by skill, distance and how the foe moves. */
  private shoot(s: Soldier, dt: number) {
    s.next -= dt; if (s.react > 0) { s.react -= dt; return; } const A = ARMS[s.role], L = LEVELS[this.level]; if (s.mood !== 'fight' || !s.seen) { s.burst = 0; return; } const ago = this.time - s.seenAt; if (ago > 1.4 || s.bear.ready < 0.85 || s.move.crouch > 0.6 && !s.clearShot || Math.abs(wrap(Math.atan2(s.seen.x - s.p.x, s.seen.z - s.p.z) - s.yaw)) > 0.25) return; if (s.next > 0) return;
    // However many there are, only so many fire at the player at the same moment.
    if (s.burst <= 0 && s.foe === -2) { let n = 0; for (const q of this.men) if (q !== s && !q.down && q.foe === -2 && q.burst > 0) n++; if (n >= 3 + this.level) { s.next = this.rng.range(0.3, 0.8); return; } }
    if (s.burst <= 0) s.burst = this.rng.int(A.burst[1] - A.burst[0] + 1) + A.burst[0]; s.burst--; s.next = s.burst > 0 ? A.rate : this.rng.range(...A.rest); const e = this.eye(s), from = { x: e.x + Math.sin(s.yaw) * 0.6, y: e.y - 0.05, z: e.z + Math.cos(s.yaw) * 0.6 }, me = s.foe === -2, quick = me ? clamp(this.player.speed / 5, 0, 1) : 0.2, spread = A.spread * (s.side === 'army' ? L.aim : 0.95) * (1 + quick * 0.9 + (s.move.speed > 1 ? 0.8 : 0)), d = Math.hypot(s.seen.x - from.x, s.seen.y - from.y, s.seen.z - from.z) || 1, g = () => (this.rng.next() + this.rng.next() - 1) * spread;
    let dx = (s.seen.x - from.x) / d + g(), dy = (s.seen.y - from.y) / d + g() * 0.8, dz = (s.seen.z - from.z) / d + g(); const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; s.bear.kick = 1; if (s.role === 'rocket') { this.on.rocket(from, { x: dx, y: dy, z: dz }, s.side); this.hear(from, 70, s.side); return; } this.fire(s, from, { x: dx, y: dy, z: dz }, A);
  }
  private fire(s: Soldier, from: Vec3, dir: Vec3, A: Rifle) {
    const R = A.range * 1.3, to = { x: from.x + dir.x * R, y: from.y + dir.y * R, z: from.z + dir.z * R }, wall = this.town.cast(from, to), man = this.test(from, to, s.side); let t = wall?.t ?? 1, who: 'wall' | 'man' | 'me' | 'hull' = 'wall'; if (man && man.t < t) { t = man.t; who = 'man'; } const p = this.player; if (s.side === 'army' && !p.dead && !p.under && !p.hidden) { const q = near(from, dir.x * R, dir.y * R, dir.z * R, R * R, [p.p.x, p.p.y + 0.3, p.p.z], [p.eye.x, p.eye.y, p.eye.z]); if (q.d < 0.24 && q.t < t) { t = q.t; who = 'me'; } } for (const h of this.hulls) { const k = h.test(from, to); if (k && k.t < t) { t = k.t; who = 'hull'; } }
    const at = { x: from.x + dir.x * R * t, y: from.y + dir.y * R * t, z: from.z + dir.z * R * t }; this.on.shot(s, from, at, who === 'wall' ? wall : null); if (who === 'man') this.hit(man!.s, A.harm * (s.side === 'ours' ? 2.4 : 1.6), man!.zone, dir, 0.7, at, s.side); if (who === 'me') this.on.hurt(A.harm * LEVELS[this.level].harm, from); this.hear(from, 46, s.side);
  }

  /* ----- the exits and those who come and go ----- */
  /** An exit under watch is closed for good after a while, but never all of them. */
  private guardExits(dt: number) { for (const [id, t] of this.watch) { const s = this.men.find((q) => q.exit === id && !q.down); if (!s) { this.watch.delete(id); if (this.exits.get(id) === 'watched') this.mark(id, 'safe'); continue; } if (s.path.length) continue; const n = t + dt; this.watch.set(id, n); if (this.exits.get(id) === 'safe') { this.mark(id, 'watched'); this.on.call('exit_watched', null); } if (n > 38) { let shut = 0; for (const v of this.exits.values()) if (v === 'blocked') shut++; const full = shut >= this.mostBlocked, here = dist(this.player.p, EXITS.find((e) => e.id === id)!) < 3; if (!full && !here) { this.mark(id, 'blocked'); this.on.call('exit_blocked', null); } this.watch.delete(id); if (full || here) this.mark(id, 'safe'); s.exit = null; s.mood = 'calm'; s.sense = 0; s.path = []; } } }
  /** Where the streets leave the district: four roads, four corners and four side lanes. */
  static readonly GATES = [{ x: -56, z: 0 }, { x: 53, z: -1 }, { x: 0, z: 42 }, { x: 2, z: -44 }, { x: -56, z: 43 }, { x: 57, z: 25 }, { x: -57, z: -20 }, { x: 57, z: -44 }, { x: -57, z: 22 }, { x: 57, z: -18 }, { x: 34, z: 43 }, { x: -56, z: -44 }];
  /** Groups on their way in: a gate, how many, and how long until they step through. */
  private wings: { g: { x: number; z: number }; n: number; in: number }[] = [];
  /** Several groups at once, each through a gate of its own and on a different side of the player, none of them in view. */
  private arrive(dt: number) {
    for (const w of this.wings) if ((w.in -= dt) <= 0) { w.in = 0.35; w.n--; this.enter(w.g, w.n === 0); } if (this.wings.length) this.wings = this.wings.filter((w) => w.n > 0);
    if (this.reserve <= 0 || this.wings.length || (this.nextIn -= dt) > 0) return; this.nextIn = this.alarm > 0.5 ? 9 : 14; const up = this.alive('army'), room = this.want - up; if (room < Math.min(4, this.reserve)) { this.nextIn = 2; return; }
    const n = Math.min(12, this.reserve, room), p = this.player.p, k = Math.min(4, Math.max(1, Math.round(n / 2.6))), open = War.GATES.map((q) => ({ q, d: dist(q, p), a: Math.atan2(q.x - p.x, q.z - p.z) })), far = open.filter((q) => q.d > 26 && !this.town.sees({ x: q.q.x, y: 1.6, z: q.q.z }, this.player.eye)), from = far.length ? far : open.sort((a, b) => b.d - a.d).slice(0, 3), out: typeof from = [];
    while (out.length < k && from.length) { let best = 0, top = -1; from.forEach((q, i) => { const v = (out.length ? Math.min(...out.map((o) => Math.abs(wrap(o.a - q.a)))) : 0) + this.rng.next() * 0.8; if (v > top) { top = v; best = i; } }); out.push(from.splice(best, 1)[0]!); }
    out.forEach((q, i) => { const m = Math.floor(n / out.length) + (i < n % out.length ? 1 : 0); if (m) this.wings.push({ g: q.q, n: m, in: i * 0.5 }); }); this.on.call('more', null);
  }
  /** The patrol ways nearest to a place, each turned so that it starts there. */
  private ways3(g: { x: number; z: number }) { return ROUTES.map((r) => ({ r, k: r.reduce((b, q, i) => (dist(q, g) < dist(r[b]!, g) ? i : b), 0) })).sort((a, b) => dist(a.r[a.k]!, g) - dist(b.r[b.k]!, g)).map(({ r, k }) => [...r.slice(k), ...r.slice(0, k)]); }
  /** One soldier on a rope, on the way down from a helicopter. */
  lower(at: Vec3, role: Role): Soldier { const s = this.add('army', role, at.x, at.z, { y: at.y, route: this.ways3(at)[this.rng.int(3)]! }); s.p.y = at.y; s.rope = true; s.stop = -1; s.wait = 0; return s; }
  private slide(s: Soldier, dt: number) {
    const m = s.move, f = this.town.floor(s.p.x, s.p.z, s.p.y); m.t += dt; m.speed = 0; m.crouch = damp(m.crouch, 0.25, 6, dt); s.bear.ready = damp(s.bear.ready, 0.55, 5, dt); s.yaw += dt * 0.8 * (s.id % 2 ? 1 : -1); s.p.y -= 5.2 * dt; if (s.p.y > f + 0.05) return;
    s.p.y = f; s.rope = false; s.crouch = 0; if (!this.player.under && !this.player.hidden) this.notice(s, this.player.p, 9);
  }
  private enter(g: { x: number; z: number }, last: boolean) {
    if (this.reserve <= 0) return; this.reserve--; const route = this.ways3(g)[this.rng.int(3)]!, spot = this.ways.spot(this.ways.settle(g.x + this.rng.range(-2, 2), g.z + this.rng.range(-2, 2)));
    const s = this.add('army', last && this.rng.next() < 0.4 ? 'gunner' : 'patrol', spot.x, spot.z, { route }); s.stop = -1; s.wait = 0; if (this.alarm > 0.3 && !this.player.under && !this.player.hidden) this.notice(s, this.player.p, 14);
  }
  /** Teammates keep near the player, press on, hold, or go back below. True when that settles the moment. */
  private follow(s: Soldier): boolean {
    const p = this.player, o = this.order; if (o === 'withdraw' || p.under) { if (s.path.length) return true; const e = this.nearest(s.p); if (!e) return false; if (dist(e, s.p) < 1.6) { s.climbing = e; s.climb = 1; return true; } s.cover = null; this.go(s, e.x + Math.cos(e.yaw) * 1.1, e.z - Math.sin(e.yaw) * 1.1, 3.4); if (!s.path.length) { s.away = true; } return true; }
    if (s.mood === 'fight' || o === 'wait') return false; if (o === 'attack') { if (!s.path.length) { const f = this.men.filter((q) => q.side === 'army' && !q.down).sort((a, b) => dist(a.p, s.p) - dist(b.p, s.p))[0]; if (f && dist(f.p, s.p) > 14) { const k = 11 / dist(f.p, s.p); this.go(s, lerp(f.p.x, s.p.x, k), lerp(f.p.z, s.p.z, k), 2.8); } } return true; }
    if (!s.path.length && dist(s.p, p.p) > 9) { const a = p.p.x * 0.3 + s.id * 2.1; this.go(s, p.p.x + Math.cos(a) * 4, p.p.z + Math.sin(a) * 4, 3.2); } return true;
  }
  nearest(p: { x: number; z: number }, skip?: string): Exit | null { return EXITS.filter((e) => e.kind === 'ladder' && this.exits.get(e.id) !== 'blocked' && e.id !== skip).sort((a, b) => dist(a, p) - dist(b, p))[0] ?? null; }
  /** Sends a teammate up the nearest free shaft to the player. */
  emerge(s: Soldier, skip?: string) { const used = new Set(this.men.filter((q) => q.climbing).map((q) => q.climbing!.id)), e = EXITS.filter((q) => q.kind === 'ladder' && this.exits.get(q.id) !== 'blocked' && q.id !== skip && !used.has(q.id)).sort((a, b) => dist(a, this.player.p) - dist(b, this.player.p))[0]; if (!e) return; s.away = false; s.climbing = e; s.climb = 0; s.yaw = e.yaw; s.mood = 'calm'; s.path = []; s.cover = null; s.sense = 0; s.home = { x: e.x, y: 0, z: e.z, yaw: e.yaw }; }
  private ladder(s: Soldier, dt: number) {
    const e = s.climbing!, up = this.order !== 'withdraw' && !this.player.under ? 1 : -1; s.climb += (dt / 3.6) * up; const u = clamp(s.climb, 0, 1), c = Math.sin(e.yaw), d = Math.cos(e.yaw), k = clamp((u - 0.8) / 0.2, 0, 1); s.yaw = e.yaw + (k * Math.PI) / 2; s.move.t += dt; s.move.climb = k < 0.5 ? 1 : 0; s.move.phase = u * 7; s.move.speed = 0; s.p.x = e.x + d * 1.1 * k - c * 0.02; s.p.z = e.z - c * 1.1 * k - d * 0.02; s.p.y = lerp(-5, 0.12, clamp(u / 0.82, 0, 1)); s.bear.ready = 0;
    if (s.climb >= 1) { s.climbing = null; s.move.climb = 0; s.p.y = this.town.floor(s.p.x, s.p.z, 0.3); } else if (s.climb <= 0) { s.climbing = null; s.move.climb = 0; s.away = true; }
  }
}
/** Closest approach of a line to a limb. */
function near(a: Vec3, dx: number, dy: number, dz: number, L2: number, p: P3, q: P3): { t: number; d: number } {
  const ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], rx = a.x - p[0], ry = a.y - p[1], rz = a.z - p[2], e = ex * ex + ey * ey + ez * ez || 1e-9, b = dx * ex + dy * ey + dz * ez, c = dx * rx + dy * ry + dz * rz, f = ex * rx + ey * ry + ez * rz, den = L2 * e - b * b; let t = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0, u = (b * t + f) / e; if (u < 0) { u = 0; t = clamp(-c / L2, 0, 1); } else if (u > 1) { u = 1; t = clamp((b - c) / L2, 0, 1); }
  return { t, d: Math.hypot(rx + dx * t - ex * u, ry + dy * t - ey * u, rz + dz * t - ez * u) };
}
/** Rounds walked by the patrols. */
export const ROUTES: { x: number; z: number }[][] = [
  [{ x: -40, z: 2 }, { x: -8, z: 5 }, { x: 10, z: 8 }, { x: 40, z: 3 }, { x: 10, z: -6 }, { x: -10, z: -5 }], [{ x: 0, z: 14 }, { x: 2, z: 40 }, { x: -16, z: 24 }, { x: -18, z: 10 }], [{ x: 0, z: -15 }, { x: -17, z: -23 }, { x: -18, z: -8 }, { x: 4, z: -8 }], [{ x: 16, z: -23 }, { x: 38, z: -24 }, { x: 39, z: -6 }, { x: 16, z: -5 }], [{ x: 16, z: 24 }, { x: 37, z: 23 }, { x: 37, z: 5 }, { x: 16, z: 6 }], [{ x: -40, z: 23 }, { x: -18, z: 23 }, { x: -18, z: 5 }, { x: -41, z: 5 }],
];
