import type { Vec3 } from '../core/math';
import { Machines, ROADS, type Machine } from './Machines';
import { EXITS, HOUSES, STOREY, type Exit } from './plan';
import type { FreeSetup, HideId, MissionId } from './state';
import { ROUTES, War, type Level, type Role, type Soldier } from './War';

export interface Step { key: string; /** Things done and wanted, for the count on the screen. */ now?: () => [number, number]; done: () => boolean; mark?: () => Vec3 | null; start?: () => void; tick?: (dt: number) => void }
export interface Field { war: War; cars: Machines; say(key: string, who: string): void; spare(): void }
export interface Begin { x: number; z: number; y: number; yaw: number; arm: number; team: Role[] }
const ROOF: Record<string, { x: number; z: number; y: number; yaw: number }> = { M: { x: 28.3, z: -10.7, y: 4 * STOREY, yaw: -0.9 }, K: { x: -45, z: -28, y: 4 * STOREY, yaw: 0.4 }, P: { x: 47, z: -28, y: 3 * STOREY, yaw: -0.8 }, A: { x: -49, z: 10, y: 3 * STOREY, yaw: 1.5 }, B: { x: -31, z: 10.2, y: 4 * STOREY, yaw: 2.4 } };
/** Hides with long sight lines, each looking the way most of the streets lie. */
export const HIDES: Record<HideId, { x: number; z: number; y: number; yaw: number }> = { roof: { x: -42.3, z: -9.3, y: 10.5, yaw: 1.3 }, window: { x: 20.5, z: -13.5, y: 3.5, yaw: -1.4 }, rubble: { x: 57.5, z: -1, y: 1.62, yaw: -1.55 } };
const THERE_AND_BACK = [...ROADS.avenue, ...[...ROADS.avenue].reverse().slice(1, -1)];
const BASE = { x: -28.5, z: -13, y: -5, yaw: Math.PI / 2 }, STORES = { x: 37, z: -13.2, y: -5, yaw: -Math.PI / 2 }, HALL = { x: -8.6, z: 24.2, y: -5, yaw: Math.PI };

/** The course of one mission: who stands where, what is asked, and when it is over. No drawing here. */
export class Campaign {
  private steps: Step[] = []; private at = 0; private t = 0; time = 0; over: 'won' | 'lost' | null = null; wave = 0; rest = 0; private marked: Soldier[] = []; private seenAlarm = false; readonly begin: Begin;
  constructor(readonly id: MissionId, readonly level: Level, private f: Field, private free: FreeSetup, hide: HideId = 'roof') {
    const team: Role[] = free.team > 0 ? (['assault', 'support', 'sniper', 'rocket'] as Role[]).slice(0, free.team) : [];
    this.begin = id === 'snipe' ? { ...HIDES[hide], arm: 0, team: [] } : id === 'exit' ? { ...BASE, arm: 1, team: ['assault'] } : id === 'roofs' ? { ...HALL, arm: 0, team: ['support'] } : id === 'convoy' ? { ...STORES, arm: 3, team: ['rocket', 'support'] } : id === 'district' ? { ...BASE, arm: 1, team: ['sniper', 'assault', 'rocket', 'support'] } : { ...BASE, arm: free.arms[0] ?? 1, team };
  }
  private many(base: number) { return Math.max(1, Math.round(base * [0.75, 1, 1.35][this.level]!)); }
  private patrol(n: number, from = 0) { const w = this.f.war, out: Soldier[] = []; for (let i = 0; i < n; i++) { const r = ROUTES[(from + Math.floor(i / 2)) % ROUTES.length]!, k = (i * 2 + from) % r.length, q = r[k]!; out.push(w.add('army', i % 5 === 4 ? 'gunner' : 'patrol', q.x + (i % 2) * 1.2, q.z + (i % 2) * 0.8, { route: [...r.slice(k), ...r.slice(0, k)] })); } return out; }
  private post(role: Role, x: number, z: number, yaw: number) { return this.f.war.add('army', role, x, z, { yaw }); }
  private roof(n: string) { const q = ROOF[n]!; return this.f.war.add('army', 'sniper', q.x, q.z, { y: q.y + 0.2, yaw: q.yaw, fixed: true }); }
  /** Soldiers inside the houses, behind walls that can be brought down. Upstairs they stay at their place; on the ground they may come out. */
  private garrison(n: number, unseen = false) {
    const w = this.f.war, T = w.town, p = w.player.p, out: Soldier[] = [], spots: { x: number; z: number; y: number; yaw: number; h: number }[] = []; HOUSES.forEach((h, k) => { for (let f = 0; f < Math.min(3, h.floors); f++) for (const [side, u] of [['s', 0.3], ['s', 0.62], ['e', 0.4], ['w', 0.4], ['n', 0.85]] as const) { const W = h.x1 - h.x0, D = h.z1 - h.z0, x = side === 'e' ? h.x1 - 1.5 : side === 'w' ? h.x0 + 1.5 : h.x0 + W * u, z = side === 'n' ? h.z1 - 1.5 : side === 's' ? h.z0 + 1.5 : h.z0 + D * u; spots.push({ x, z, y: f * STOREY, yaw: side === 's' ? Math.PI : side === 'n' ? 0 : side === 'e' ? Math.PI / 2 : -Math.PI / 2, h: k }); } });
    const used = new Set<number>(); for (let tries = 0; out.length < n && tries < 260; tries++) {
      const a = spots[w.rng.int(spots.length)]!, b = spots[w.rng.int(spots.length)]!, q = Math.hypot(a.x, a.z) < Math.hypot(b.x, b.z) ? a : b; if (used.has(q.h) && tries < 120) continue; if (w.men.some((m) => !m.down && Math.hypot(m.p.x - q.x, m.p.z - q.z) < 2.5) || EXITS.some((e) => Math.hypot(e.x - q.x, e.z - q.z) < 6)) continue; if (this.id === 'snipe' && Math.hypot(this.begin.x - q.x, this.begin.z - q.z) < 14) continue; if (unseen && (Math.hypot(p.x - q.x, p.z - q.z) < 16 || T.sees({ x: q.x, y: q.y + 1.5, z: q.z }, w.player.eye))) continue;
      const y = T.floor(q.x, q.z, q.y + 0.35); if (Math.abs(y - q.y) > 0.45 || T.stair(q.x, q.z, y) !== null || T.headroom(q.x, q.z, y) < 1.9 || (!q.y && !w.ways.walkable(q.x, q.z))) continue; const at = { x: q.x, y, z: q.z }; if (T.push(at, 0.3, 1.7)) continue; used.add(q.h); out.push(w.add('army', w.rng.next() < 0.2 ? 'gunner' : 'guard', q.x, q.z, { y: y + 0.1, yaw: q.yaw, fixed: y > 1 }));
    } return out;
  }
  private left(l: Soldier[]) { return l.filter((s) => !s.down).length; }
  private nearest(l: Soldier[]): Vec3 | null { const p = this.f.war.player.p; return l.filter((s) => !s.down).sort((a, b) => Math.hypot(a.p.x - p.x, a.p.z - p.z) - Math.hypot(b.p.x - p.x, b.p.z - p.z))[0]?.p ?? null; }
  private hunt(key: string, l: () => Soldier[], start?: () => void): Step { return { key, now: () => [l().length - this.left(l()), l().length], done: () => l().length > 0 && !this.left(l()), mark: () => this.nearest(l()), ...(start ? { start } : {}) }; }
  private emerge(id: string): Step { return { key: 'emerge', done: () => !this.f.war.player.under && this.f.war.player.p.y > -0.4, mark: () => at(this.open(id)) }; }
  private open(id: string): Exit { const w = this.f.war, e = EXITS.find((q) => q.id === id)!; return w.exits.get(id) === 'blocked' ? w.nearest(w.player.p) ?? e : e; }
  private home(): Step { return { key: 'withdraw', start: () => { this.f.say('go_home', 'base'); }, done: () => this.f.war.player.under && this.f.war.player.p.y < -3, mark: () => { const e = this.f.war.nearest(this.f.war.player.p); return e && at(e); } }; }

  start() {
    const w = this.f.war, c = this.f.cars, id = this.id; w.level = this.level;
    if (id === 'exit') {
      this.marked = this.patrol(this.many(2), 0).concat([this.post('patrol', -8, 5, -1.2), this.post('guard', 8, 7, 3), this.post('guard', -6, -7, 0.6)]); c.add('drone', [...ROADS.drone]); w.mostBlocked = 1; this.garrison(this.many(2));
      this.steps = [{ ...this.emerge('tailor'), start: () => this.f.say('m1_start', 'base') }, this.hunt('clear_square', () => this.marked, () => this.f.say('m1_up', 'team')), this.home()];
    } else if (id === 'roofs') {
      this.marked = ['M', 'K', 'P', 'A'].slice(0, this.level === 0 ? 3 : 4).map((n) => this.roof(n)); this.patrol(this.many(3), 1); this.garrison(this.many(3)); w.mostBlocked = 2; c.add('drone', [...ROADS.drone2]);
      this.steps = [{ ...this.emerge('tailor'), start: () => this.f.say('m2_start', 'base') }, { key: 'climb_roof', done: () => w.player.p.y > 9.5, mark: () => ({ x: -34, y: 14, z: 12 }) }, this.hunt('roof_snipers', () => this.marked, () => this.f.say('m2_roof', 'team')), this.home()];
    } else if (id === 'convoy') {
      const road = [...ROADS.avenue]; let cars: Machine[] = []; this.patrol(this.many(3), 0); this.garrison(this.many(3)); this.post('guard', 40, -3, -1.6); w.mostBlocked = 2;
      this.steps = [{ ...this.emerge('pharmacy'), start: () => this.f.say('m3_start', 'base') }, {
        key: 'stop_convoy', start: () => { this.f.say('m3_road', 'team'); cars = [c.add('carrier', road, { crew: 3 }), c.add('truck', road, { crew: 4 }), c.add('tank', road)]; cars[0]!.p.x = -44; cars[1]!.p.x = -51; cars.forEach((m) => { m.stop = m.p.x > -50 ? 2 : 1; }); w.reserve = this.many(9); w.want = 14; this.bring(1, 16); },
        now: () => [cars.filter((m) => m.dead).length, cars.length], done: () => cars.length > 0 && cars.every((m) => m.dead), mark: () => { const m = cars.filter((q) => !q.dead).sort((a, b) => Math.hypot(a.p.x - w.player.p.x, a.p.z - w.player.p.z) - Math.hypot(b.p.x - w.player.p.x, b.p.z - w.player.p.z))[0]; return m ? m.p : null; },
      }, this.home()];
    } else if (id === 'district') {
      const gate = [this.post('guard', 42, -4.6, -1.6), this.post('guard', 42.4, 5, -1.6), this.post('gunner', 45.6, 0.9, -1.6), this.post('patrol', 49, 2.4, -1.2), ...(this.level ? [this.post('guard', 49, -3, -1.7)] : [])], post = [this.post('guard', 32, 25.8, Math.PI), this.post('gunner', 36, 25.6, Math.PI), this.post('guard', 41, 25.8, Math.PI), this.post('guard', 26, 30, -1.6), this.post('patrol', 37, 32, 3), this.post('patrol', 34, 35, 3)]; this.patrol(this.many(6), 0); this.garrison(this.many(4)); this.roof('M'); this.roof('P'); c.add('drone', [...ROADS.drone]); let tank: Machine | null = null, hold = 0;
      this.steps = [{ ...this.emerge('bakery'), start: () => this.f.say('m4_start', 'base') }, this.hunt('clear_gate', () => gate, () => this.f.say('m4_gate', 'team')), this.hunt('take_post', () => post, () => { this.f.say('m4_post', 'base'); tank = c.add('tank', [...ROADS.avenue]); w.reserve += this.many(8); w.want = 18; }), {
        key: 'hold_post', start: () => { this.f.say('m4_hold', 'base'); w.reserve += this.many(14); w.want = Math.min(20, this.many(15)); this.bring(3, 5); for (const s of w.men) if (s.side === 'army' && !s.down) w.notice(s, { x: 36, y: 1, z: 30 }, 6); }, now: () => [Math.min(60, Math.floor(hold)), 60], tick: (dt) => { const p = w.player.p; if (p.y > -0.5 && Math.hypot(p.x - 36, p.z - 31) < 17) hold += dt; }, done: () => hold >= 60, mark: () => ({ x: 36, y: 1, z: 31 }),
      }, { key: 'last_tank', now: () => [tank?.dead ? 1 : 0, 1], done: () => !tank || tank.dead, mark: () => tank?.p ?? null }];
    } else if (id === 'snipe') {
      const all = () => w.men.filter((q) => q.side === 'army'); w.player.hidden = true; w.mostBlocked = 0; this.muster(true); this.steps = [{ key: 'snipe_all', start: () => this.f.say('snipe_start', 'base'), now: () => { const l = all(); return this.count(l); }, done: () => false }];
    } else if (id === 'free' || id === 'train') {
      const s = this.free, inside = Math.min(5, Math.floor(s.men * 0.3)); this.patrol(Math.min(s.men - inside, Math.max(4, Math.round(s.men * 0.35)), 12), 0); this.garrison(inside); if (s.men > 4) { this.post('guard', 42, -4.6, -1.6); this.post('gunner', 45.6, 0.9, -1.6); this.post('guard', 32, 25.8, Math.PI); this.roof('M'); } w.reserve = Math.max(0, s.men - w.men.length); w.want = Math.min(22, Math.max(8, Math.round(s.men * 0.8))); w.mostBlocked = 3; this.bring(s.helis, 14);
      for (let i = 0; i < s.cars; i++) { const m = c.add((['carrier', 'tank', 'truck'] as const)[i % 3]!, [...ROADS.avenue], { crew: i % 3 === 1 ? 0 : 2, loop: false }); m.p.x += -((s.cars - 1 - i) * 0) + (s.cars - 1 - i) * 9; m.stop = m.p.x > -41 ? 2 : 1; } for (let i = 0; i < s.drones; i++) c.add('drone', [...(i % 2 ? ROADS.drone2 : ROADS.drone)]);
      const all = () => w.men.filter((q) => q.side === 'army'); this.steps = [{ key: id === 'train' ? 'train_all' : 'free_all', start: () => this.f.say(id === 'train' ? 'train_start' : 'free_start', 'base'), mark: () => null, now: () => { const l = all(); return this.count(l); }, done: () => id === 'free' && this.clear }];
    } else { w.mostBlocked = 3; this.rest = 14; this.steps = [{ key: 'waves', start: () => this.f.say('waves_start', 'base'), now: () => { const l = w.men.filter((q) => q.side === 'army' && !q.down).length + w.reserve + this.sky + c.working(); return [this.wave, l]; }, done: () => false, tick: (dt) => this.waves(dt) }]; }
    this.steps[0]!.start?.();
  }
  /** Nobody left to fight. */
  get clear() { const w = this.f.war; return !w.reserve && !this.lifts.length && !w.alive('army') && !this.f.cars.working(); }
  /** Helicopters still to come, by the soldiers each will carry, and the time until the next. */
  private lifts: number[] = []; private liftIn = 0;
  private bring(n: number, first: number) { for (let i = 0; i < n; i++) this.lifts.push(5 + this.f.war.rng.int(2)); this.liftIn = first; }
  /** Soldiers in the air or waiting to be flown in. */
  private get sky() { return this.lifts.reduce((a, b) => a + b, 0) + this.f.cars.list.reduce((a, m) => a + (m.kind === 'heli' ? m.crew : 0), 0); }
  private count(l: Soldier[]): [number, number] { const w = this.f.war, gone = this.f.cars.lost; return [l.length - this.left(l) + gone, l.length + gone + w.reserve + this.sky]; }
  /** Two at most at a time, and rather when the player is up to see them. */
  private fly(dt: number) { const w = this.f.war, c = this.f.cars, n = this.lifts[0]; if (!n || (this.liftIn -= w.alive('army') ? dt : dt * 4) > 0 || (w.player.under && this.liftIn > -30) || c.working('heli') > 1 || w.alive('army') + n > 26) return; if (!c.lift(n)) { this.liftIn = 3; return; } this.lifts.shift(); this.liftIn = 13; this.f.say('heli', 'team'); }
  /** A group for the hidden sniper: patrols on every street, a post or two standing still, and light vehicles going up and down the avenue. */
  private muster(first: boolean) {
    const w = this.f.war, c = this.f.cars, s = this.free; const inside = Math.min(4, Math.floor(s.men * 0.25)); if (first) { this.patrol(Math.min((s.men > 4 ? s.men - 2 : s.men) - inside, Math.max(4, Math.round(s.men * 0.5)), 12), 0); if (s.men > 4) { this.post('guard', 42, -4.6, -1.6); this.post('guard', 32, 25.8, Math.PI); } } const held = this.garrison(inside, !first).length; w.reserve = first ? Math.max(0, s.men - w.men.length) : s.men - held; w.want = Math.min(22, Math.max(8, Math.round(s.men * 0.8))); this.bring(s.helis, 12);
    for (let i = 0; i < s.cars; i++) { const m = c.add((this.group++ + i) % 2 ? 'truck' : 'carrier', s.cars === 1 ? [...THERE_AND_BACK] : [...ROADS.avenue], { crew: 2, loop: s.cars === 1 }); m.p.x += (s.cars - 1 - i) * 9; m.stop = m.p.x > -41 ? 2 : 1; } for (let i = 0; i < s.drones; i++) c.add('drone', [...(i % 2 ? ROADS.drone2 : ROADS.drone)]);
  }
  /** Training goes on for as long as the player likes: another group walks in, and the fallen stay where they are. */
  more() { if (this.id === 'snipe' && this.clear) { this.muster(false); this.f.say('snipe_more', 'base'); return; } const w = this.f.war, c = this.f.cars, s = this.free; if (this.id !== 'train' || !this.clear) return; w.reserve = s.men - this.garrison(Math.min(5, Math.floor(s.men * 0.3)), true).length; w.want = Math.min(22, Math.max(8, Math.round(s.men * 0.8))); this.bring(s.helis, 8); for (let i = 0; i < s.drones; i++) c.add('drone', [...(i % 2 ? ROADS.drone2 : ROADS.drone)]); if (s.cars) c.add((['carrier', 'tank', 'truck'] as const)[this.group++ % 3]!, [...ROADS.avenue], { crew: 2, loop: false }); this.f.say('wave', 'base'); }
  private group = 1;
  private waves(dt: number) {
    const w = this.f.war, c = this.f.cars; if (this.rest > 0) { if ((this.rest -= dt) > 0) return; this.rest = 0; const n = ++this.wave; this.f.say(n % 4 === 0 ? 'wave_big' : 'wave', 'base'); w.reserve = this.many(6 + n * 3); this.garrison(Math.min(4, Math.floor(n * 0.7)), true); w.want = Math.min(22, 9 + n * 2); w.alarm = 1; this.bring(Math.min(4, Math.floor(n / 2)), 6); if (n % 2 === 0) c.add('drone', [...ROADS.drone2]); if (n % 3 === 0) { const m = c.add(n % 6 === 0 ? 'tank' : 'carrier', [...ROADS.avenue], { crew: 3 }); void m; } return; }
    if (this.wave && !w.reserve && !this.lifts.length && !w.alive('army') && !c.working()) { this.rest = 22; this.f.say('wave_done', 'base'); this.f.spare(); }
  }
  get step(): Step | null { return this.steps[this.at] ?? null; }
  /** Never seen all through, for the quiet mission. */ get quiet() { return !this.seenAlarm; }
  update(dt: number) {
    if (this.over) return; this.time += dt; if (this.f.war.alarm >= 1) this.seenAlarm = true; if (this.f.war.player.dead) { this.over = 'lost'; return; } const s = this.step; if (!s) return; s.tick?.(dt); this.fly(dt); if ((this.t += dt) < 0.25) return; this.t = 0;
    if (s.done()) { this.at++; const n = this.step; if (!n) { this.over = 'won'; this.f.say(this.id === 'district' ? 'freed' : 'done', 'base'); } else n.start?.(); }
  }
}
const at = (e: Exit): Vec3 => ({ x: e.x, y: 0.5, z: e.z });
