import { Vector3, type InstancedMesh, type Scene } from '../engine/babylon';
import { clamp, damp } from '../core/math';
import { Rng } from '../core/rng';
import { gap, inSight, passable, spots, type Spot } from '../sim/beasts';
import { blank, poseMan, qmul, qx, qy, turn, type BonePose, type ManMove, type ManShape, type P3, type Q } from '../sim/pose';
import { currentLand, SHELF, shownHeight } from '../sim/terrain';
import type { Debris } from '../world/Debris';
import { Puppet } from '../world/Puppet';
import type { TargetHit } from './TargetManager';
import { manLimbs, type ThiefCrew } from './ThiefCrew';

/** How many gangs cross the slopes, how many are in each, and about how far off each one starts. */
export const GANGS = { size: 4, from: [470, 570, 680, 800] } as const;
export interface Raider {
  id: string; gang: number; body: Puppet | null; shape: ManShape | null; pose: BonePose[]; move: ManMove; sack: InstancedMesh | null; carries: boolean;
  x: number; y: number; z: number; yaw: number; down: boolean; tip: number; spin: number; side: number; fall: Vector3; settled: boolean; /** Nothing stands between them and the player. */ clear: boolean; look: number;
}
/** creep: bent low, one behind the other. hide: down on their heels, watching. run: a shot came close. */
type Mood = 'creep' | 'hide' | 'run';
interface Gang { mood: Mood; wait: number; goal: Spot | null }

/**
 * Gangs of fictional bandits stealing across the far slopes. Each follows a
 * leader from one place to the next, a little nearer every time, and scatters
 * when something lands close by. As at the fort there is no blood, and nobody
 * gets up again in the same round.
 */
export class Raiders {
  readonly men: Raider[] = []; readonly gangs: Gang[] = GANGS.from.map(() => ({ mood: 'hide', wait: 1, goal: null })); onThud: ((at: Vector3) => void) | null = null;
  private rng = new Rng(9); private places: Spot[] = []; private here = false; private wanted = true;
  constructor(private scene: Scene, private crew: ThiefCrew, private debris: Debris) {
    GANGS.from.forEach((_, g) => { for (let k = 0; k < GANGS.size; k++) { const i = g * GANGS.size + k; this.men.push({ id: `rd${i}`, gang: g, body: null, shape: null, pose: blank(17), move: { speed: 0, phase: k * 0.23, crouch: 0, lean: 0, look: 0, nod: 0, t: i * 3.7, arms: 0, climb: 0, limp: 0, odd: i * 1.3 }, sack: null, carries: k === 2, x: 0, y: 0, z: 600, yaw: 0, down: false, tip: 0, spin: 0, side: 1, fall: new Vector3(), settled: false, clear: true, look: i * 0.04 }); } });
  }
  /** Bodies are shared with the bandits of the fort. */
  load() { const src = this.crew.sources; if (!src.length) return; this.men.forEach((m, i) => { const q = src[(i + m.gang) % src.length]!; m.shape = q.shape; m.body = new Puppet(`raider${i}`, this.scene, q.mesh, q.shape.joints, 2.1); if (m.carries) m.sack = this.crew.sack(`swag${i}`); }); this.settle(); }
  /** Only the far peaks have them. */
  settle() { this.here = currentLand() === 6; this.places = this.here ? spots() : []; this.here &&= this.places.length > 8; this.reset(); }
  /** Rounds that ask for other targets do without them. */
  want(on: boolean) { this.wanted = on; }
  private get on() { return this.here && this.wanted; }
  seed(n: number) { this.rng = new Rng(n + 71); }
  reset() {
    const taken: Spot[] = []; this.gangs.forEach((g, k) => {
      g.mood = 'hide'; g.wait = 1 + k * 1.4; g.goal = null; const men = this.men.filter((m) => m.gang === k); if (this.on) { const far = (p: Spot) => taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 70), pool = this.places.filter((p) => Math.abs(p.d - GANGS.from[k]!) < 55 && far(p)), l = pool.length ? pool : this.places, s = l[this.rng.int(l.length)]!; taken.push(s); men.forEach((m, i) => { const a = i * 2.1 + k, r = i ? 2.2 + i * 0.7 : 0; m.x = s.x + Math.sin(a) * r; m.z = s.z + Math.cos(a) * r; m.yaw = Math.atan2(-m.x, -m.z) + this.rng.range(-0.8, 0.8); }); }
      for (const m of men) { m.down = m.settled = false; m.tip = m.spin = 0; m.fall.setAll(0); Object.assign(m.move, { speed: 0, limp: 0, crouch: 1, lean: 0, arms: m.carries ? 3 : 0 }); if (this.on) { m.y = shownHeight(m.x, m.z); m.clear = inSight(m.x, m.z); } m.body?.mesh.setEnabled(this.on); m.sack?.setEnabled(this.on); this.show(m); }
    });
  }
  standing() { return this.on ? this.men.reduce((n, m) => n + (m.down ? 0 : 1), 0) : 0; }
  visible() { return this.on ? this.men.filter((m) => !m.down) : []; }
  /** Still enough for the follow camera to be right about where they will be. */
  calm(id: string) { return (this.men.find((m) => m.id === id)?.move.speed ?? 9) < 0.3; }

  /** Picks the next place: nearer than this one while there is ground left to steal, and away from whatever scared them. */
  private lead(g: Gang, m: Raider, from?: { x: number; z: number }) {
    const here = Math.hypot(m.x, m.z); let best: Spot | null = null, top = -Infinity; for (let i = 0; i < 40; i++) { const p = this.places[this.rng.int(this.places.length)]!, d = Math.hypot(p.x - m.x, p.z - m.z); if (d < 12 || d > (from ? 90 : 60)) continue; const v = this.rng.next() * 22 + (from ? Math.hypot(p.x - from.x, p.z - from.z) * 0.6 : here > SHELF.near + 60 ? (here - p.d) * 0.8 : 0); if (v > top && passable(m, p)) { top = v; best = p; } }
    g.goal = best; g.mood = best ? (from ? 'run' : 'creep') : 'hide'; g.wait = best ? 0 : 2;
  }
  /** A shot or a burst close by: most run for it, some drop where they are. */
  scare(at: { x: number; y: number; z: number }, reach: number) {
    if (!this.on) return; this.gangs.forEach((g, k) => { const men = this.men.filter((m) => m.gang === k && !m.down); if (!men.length || g.mood === 'run' || !men.some((m) => Math.hypot(m.x - at.x, m.y - at.y, m.z - at.z) < reach)) return; if (this.rng.next() < 0.75) this.lead(g, men[0]!, at); else { g.mood = 'hide'; g.goal = null; g.wait = this.rng.range(2, 4); } });
  }
  update(dt: number) {
    if (!this.on || dt <= 0) return; this.gangs.forEach((g, k) => {
      const men = this.men.filter((m) => m.gang === k && !m.down), first = men[0]; if (!first) return;
      if (g.goal) { if (Math.hypot(g.goal.x - first.x, g.goal.z - first.z) < 1.2) { g.goal = null; g.mood = 'hide'; g.wait = this.rng.range(3, 7.5); } } else if ((g.wait -= dt) <= 0) this.lead(g, first);
      men.forEach((m, i) => this.go(g, m, i, men[i - 1], dt));
    }); for (const m of this.men) { if (m.down) { if (!m.settled) this.drop(m, dt); continue; } if ((m.look -= dt) <= 0) { m.look = 0.6; m.clear = inSight(m.x, m.z); } this.show(m); }
  }
  /** The leader makes for the goal, the rest keep a few steps behind the one in front. */
  private go(g: Gang, m: Raider, i: number, ahead: Raider | undefined, dt: number) {
    const v = m.move, run = g.mood === 'run'; v.t += dt; let want = 0; const to = i === 0 ? g.goal : ahead!, gapTo = i === 0 ? 0 : 2.6 + (m.move.odd % 1) * 0.9; if (to) { const dx = to.x - m.x, dz = to.z - m.z, d = Math.hypot(dx, dz); if (d > gapTo + (v.speed > 0.1 ? 0 : 0.7)) { const off = angle(Math.atan2(dx, dz) + (i ? 0.12 * Math.sin(i * 2.4 + v.t * 0.2) : 0) - m.yaw); m.yaw += clamp(off, -1, 1) * Math.min(1, dt * (run ? 5 : 3)); want = (run ? 4.6 : 1.15 + 0.12 * (v.odd % 1)) * clamp(1.2 - Math.abs(off), 0.1, 1) * (i ? clamp((d - gapTo) * 0.6 + 0.7, 0.4, 1.35) : 1); } }
    v.speed = damp(v.speed, want, want > v.speed ? 3 : 6, dt); if (v.speed < 0.04) v.speed = 0; m.x += Math.sin(m.yaw) * v.speed * dt; m.z += Math.cos(m.yaw) * v.speed * dt; m.y = damp(m.y, shownHeight(m.x, m.z), 14, dt); v.phase = (v.phase + (v.speed / (v.speed > 2.4 ? 2.1 : 1.1)) * dt) % 1;
    const still = v.speed < 0.2; if (still) m.yaw += clamp(angle(Math.atan2(-m.x, -m.z) + 0.9 * Math.sin(m.move.odd * 2) - m.yaw), -1, 1) * Math.min(1, dt * 1.4); v.crouch = damp(v.crouch, still ? (i === 1 ? 0.75 : 1) : run ? 0.12 : 0.52, 4, dt); v.lean = damp(v.lean, still ? 0.05 : run ? 0.24 : 0.3, 4, dt); v.look = damp(v.look, 0.6 * Math.sin(v.t * (still ? 0.8 : 0.5) + v.odd), 2, dt); v.nod = damp(v.nod, still ? 0 : -0.22, 3, dt); v.arms = m.carries ? 3 : still && i === 0 ? 2 : 0;
  }
  private frame(m: Raider): Q { return qmul(qy(m.yaw), qx(m.tip)); }
  private world(m: Raider, p: P3): P3 { const r = turn(this.frame(m), p); return [m.x + r[0], m.y + r[1], m.z + r[2]]; }
  private show(m: Raider) {
    if (!m.body || !m.shape || !this.on) return; poseMan(m.shape, m.move, m.pose); m.body.apply(m.pose); const q = this.frame(m); m.body.mesh.rotationQuaternion!.set(...q); m.body.mesh.position.set(m.x, m.y, m.z);
    if (m.sack && !m.down) { const h = this.world(m, m.pose[10]!.p), back = turn(q, [0, 0, -0.2]); m.sack.position.set(h[0] + back[0], h[1] + 0.02, h[2] + back[2]); m.sack.rotation.set(0.25, m.yaw, Math.sin(m.move.phase * 12.6) * 0.05); }
  }
  /** Middle of the chest. */
  centre(m: Raider) { return m.shape ? new Vector3(...this.world(m, [m.pose[2]!.p[0], m.pose[2]!.p[1] + 0.1, m.pose[2]!.p[2]])) : new Vector3(m.x, m.y + 1.1, m.z); }
  test(a: Vector3, b: Vector3): TargetHit | null {
    if (!this.on || Math.max(a.z, b.z) < 300) return null; let best: TargetHit | null = null; const A = a.asArray() as P3, B = b.asArray() as P3, L = Vector3.Distance(a, b);
    for (const m of this.men) { if (m.down || !m.shape) continue; const c: P3 = [m.x, m.y + 0.9, m.z]; if (gap(A, B, c, c).d > 1.5) continue; for (const [p, q, r, core] of manLimbs((i) => this.world(m, m.pose[i]!.p), m.pose, (at) => this.world(m, at))) { const g = gap(A, B, p, q); if (g.d > r) continue; const t = Math.max(0, g.s - Math.sqrt(r * r - g.d * g.d) / (L || 1)); if (!best || t < best.t) best = this.mark(m, Vector3.Lerp(a, b, t), t, core ? g.d / r : 2); } } return best;
  }
  private mark(m: Raider, at: Vector3, t: number, off: number): TargetHit { const mid = off < 0.7, d = Math.hypot(m.x, m.z); return { id: m.id, kind: 'thief', points: 16 + Math.round(d / 20) + (m.move.speed > 3 ? 8 : 0) + (mid ? 6 : 0), ring: 0, inner: mid, x: 0, y: 0, radius: off, dist: d, at: { x: at.x, y: at.y, z: at.z }, t }; }
  near(at: Vector3, r: number) { return this.on ? this.men.filter((m) => !m.down && Vector3.Distance(this.centre(m), at) < r + 0.4).map((m) => { const c = this.centre(m); return { id: m.id, hit: this.mark(m, c, 0, 2), dir: c.subtract(at).normalize() }; }) : []; }
  /** A launched round passing this near goes off. */
  close(p: Vector3) { return this.on && p.z > 300 && this.men.some((m) => !m.down && Math.abs(m.z - p.z) < 3 && Math.hypot(m.x - p.x, m.y + 0.9 - p.y, m.z - p.z) < 2.2); }
  /** Knees first, then the whole weight; a burst throws them. The rest of the gang scatters. */
  smash(id: string, push: Vector3, force = 1) {
    const m = this.men.find((q) => q.id === id); if (!m || m.down) return; const v = m.move.speed, s = Math.sin(m.yaw), c = Math.cos(m.yaw), at = this.centre(m); m.down = true; m.settled = false; m.side = push.x * s + push.z * c > 0.1 ? 1 : -1; m.spin = m.side * (0.6 + force * 0.25); m.fall.set(s * v * 0.7 + push.x * force * 1.1, force > 1.2 ? 2.4 + force * 0.6 : 0, c * v * 0.7 + push.z * force * 1.1);
    this.debris.burst('coin', at, 7, 2.6 * Math.sqrt(force), new Vector3(0, 1.8, 0), 1.1, 0.1); if (m.sack) { m.sack.setEnabled(false); this.debris.burst('coin', m.sack.position, 16, 3.2, new Vector3(0, 2, 0), 1.2, 0.2); } this.scare(at, 30);
  }
  private drop(m: Raider, dt: number) {
    const v = m.move; v.limp = Math.min(1, v.limp + dt * 2.4); v.crouch = damp(v.crouch, v.limp < 0.7 ? 0.45 : 0, 5, dt); v.lean = damp(v.lean, 0, 4, dt); v.speed = 0; const s = Math.sin(m.yaw), c = Math.cos(m.yaw), slope = Math.atan2(shownHeight(m.x + s, m.z + c) - shownHeight(m.x - s, m.z - c), 2), rest = m.side * Math.PI * 0.49 - slope;
    // Ends up along the slope, not level with the horizon.
    if ((rest - m.tip) * m.side > 0.03) { m.spin += m.side * (1.1 + Math.abs(Math.sin(m.tip)) * 9) * dt; m.tip += m.spin * dt; } if ((rest - m.tip) * m.side <= 0.03) { m.tip = rest; m.spin = 0; }
    m.fall.y -= 9.8 * dt; m.x += m.fall.x * dt; m.y += m.fall.y * dt; m.z += m.fall.z * dt; const g = shownHeight(m.x, m.z) + 0.13 * Math.abs(Math.sin(m.tip)); if (m.y <= g) { if (m.fall.y < -3.5) this.onThud?.(this.centre(m)); m.y = g; m.fall.y = 0; const k = Math.exp(-dt * 4); m.fall.x *= k; m.fall.z *= k; if (!m.spin && v.limp >= 1 && Math.hypot(m.fall.x, m.fall.z) < 0.03) m.settled = true; } this.show(m);
  }
}
const angle = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
