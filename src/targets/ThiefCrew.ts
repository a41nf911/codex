import { InstancedMesh, Scene, TransformNode, Vector3, type AbstractMesh, type Mesh } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { clamp, damp } from '../core/math';
import { Rng } from '../core/rng';
import { cover, footing, FORT, FORT_YAW, fortFloor, fortWorld, GATEWAY, POSTS, tops, type Post } from '../sim/castle';
import { gap } from '../sim/beasts';
import { blank, poseMan, qmul, qx, qy, turn, type BonePose, type ManMove, type ManShape, type P3, type Q } from '../sim/pose';
import { currentLand, terrainHeight } from '../sim/terrain';
import type { Debris } from '../world/Debris';
import { bodyMesh, coatMaterial, Puppet, unpack, type PackedBody } from '../world/Puppet';
import type { TargetHit } from './TargetManager';

export interface Thief {
  post: Post; body: Puppet | null; shape: ManShape | null; pose: BonePose[]; move: ManMove; down: boolean; up: boolean; r: number; wait: number; phase: number;
  /** Feet in world space, facing, and tip of the whole body after a hit: below zero is backward. */
  pos: Vector3; vel: Vector3; yaw: number; tip: number; spin: number; goal: number; fall: Vector3; settled: boolean; floor: number; sack: InstancedMesh | null; /** Nothing left to hide behind. */ bare: boolean;
}
const POSES: ManMove['arms'][] = [1, 1, 2, 1, 3, 0, 2, 0, 2, 0, 1, 1, 2, 0, 0, 1];

/** Bones of a body as thick lines, for hits: two ends, a radius, and whether it is the middle of the body. */
export function* manLimbs(w: (i: number) => P3, pose: readonly BonePose[], world: (p: P3) => P3): Generator<[P3, P3, number, boolean]> {
  const head = pose[4]!, up = turn(head.q, [0, 0.09, 0.01]), crown = world([head.p[0] + up[0], head.p[1] + up[1], head.p[2] + up[2]]); yield [w(0), w(2), 0.17, true]; yield [w(2), w(3), 0.19, true]; yield [w(4), crown, 0.125, true];
  for (const a of [5, 8]) { yield [w(a), w(a + 1), 0.07, false]; yield [w(a + 1), w(a + 2), 0.06, false]; } for (const a of [11, 14]) { yield [w(a), w(a + 1), 0.1, false]; yield [w(a + 1), w(a + 2), 0.075, false]; }
}

/**
 * Fictional bandits who have taken the fort: they look out of windows, duck,
 * cross the gateway with a sack and climb the ladder. A hit makes one fall loose
 * and spill the loot. No blood, and nobody gets up again in the same round.
 */
export class ThiefCrew {
  readonly boards: Thief[] = []; onThud: ((at: Vector3) => void) | null = null;
  readonly casters: AbstractMesh[] = [];
  /** Shorter waits in the challenge. */
  brisk = false; private rng = new Rng(3); private on = false; private base = 0; private loot: Mesh; private root: TransformNode;
  constructor(private scene: Scene, lib: MaterialLibrary, private debris: Debris) {
    this.root = new TransformNode('crew', scene); this.debris.adopt('coin', new Geo(1, 30).lathe([[-0.004, 0], [-0.004, 0.03], [-0.002, 0.033], [0.002, 0.033], [0.004, 0.03], [0.004, 0]], 14).mesh('coin', scene, lib.metal('coin', '#d9a93a', 0.28)));
    this.loot = new Geo(1, 40).at(0, 0, 0, -Math.PI / 2).lathe([[-0.46, 0], [-0.45, 0.13], [-0.36, 0.2], [-0.2, 0.19], [-0.06, 0.1], [0, 0.045], [0.05, 0.075], [0.06, 0]], 18).pop().mesh('loot', scene, lib.scanned('fabric', 1.2, '#a88d60', 'sack')); this.loot.isVisible = false; this.loot.isPickable = false;
    for (const [i, post] of POSTS.entries()) { const sack = POSES[i] === 3 ? this.sack(`sack${i}`) : null; this.boards.push({ post, body: null, shape: null, pose: blank(17), move: { speed: 0, phase: 0, crouch: 0, lean: 0, look: 0, nod: 0, t: i * 5.1, arms: POSES[i]!, climb: post.move === 'climb' ? 1 : 0, limp: 0, odd: i * 1.3 }, down: false, up: false, r: 0, wait: 0, phase: 0, pos: new Vector3(), vel: new Vector3(), yaw: 0, tip: 0, spin: 0, goal: 0, fall: new Vector3(), settled: false, floor: 0, sack, bare: false }); }
    this.reset();
  }
  /** The bodies themselves, for others who wear them. */ sources: { mesh: Mesh; shape: ManShape }[] = [];
  sack(name: string) { const s = this.loot.createInstance(name); s.parent = this.root; s.isPickable = false; return s; }
  load(pack: (PackedBody & ManShape)[]) {
    const mat = coatMaterial('coat:cloth', this.scene, 'cloth'), src = pack.map((p, i) => { const m = bodyMesh(`bandit:${i}`, this.scene, unpack(p), mat); m.setEnabled(false); return m; }); this.sources = src.map((mesh, i) => ({ mesh, shape: pack[i]! }));
    this.boards.forEach((b, i) => { b.shape = pack[b.post.look]!; b.body = new Puppet(`bandit${i}`, this.scene, src[b.post.look]!, b.shape.joints, 2.1); b.body.mesh.receiveShadows = true; }); this.settle(this.base);
  }
  /** Follows the fort: gone where the land has none. */
  settle(base: number) { this.base = base; this.on = base > 0; this.reset(); }
  seed(n: number) { this.rng = new Rng(n + 17); }
  reset() { this.boards.forEach((b, i) => { b.down = false; b.up = false; b.r = 0; b.wait = 0.4 + ((i * 7) % 11) * 0.32; b.phase = i * 1.7; b.tip = b.spin = 0; b.settled = b.bare = false; Object.assign(b.move, { limp: 0, crouch: 0, lean: 0, arms: POSES[i]!, speed: 0, climb: b.post.move === 'climb' ? 1 : 0 }); b.body?.mesh.setEnabled(this.on); b.sack?.setEnabled(this.on); this.place(b, 0); this.show(b); }); }
  standing() { return this.on ? this.boards.reduce((n, b) => n + (b.down ? 0 : 1), 0) : 0; }

  /** Puts the feet where the post and the moment ask for. */
  private place(b: Thief, dt: number) {
    const p = b.post, m = b.move, tall = b.shape?.height ?? 1.8, r = b.r, hid = 1 - r; let x = p.x, y = Math.max(p.y + p.size - tall, p.move === 'cross' || p.y < 1 && p.move === 'rise' ? 0 : -9), z = p.z, yaw = FORT_YAW + Math.PI; m.speed = 0;
    if (p.move === 'rise') { m.crouch = clamp(hid * 1.25, 0, 1); y -= p.y < 1 ? 0 : hid * 1.2; } else if (p.move === 'left' || p.move === 'right') { const s = p.move === 'left' ? -1 : 1; x += s * 1.32 * hid; m.look = damp(m.look, s * -0.2, 3, dt); }
    else if (p.move === 'cross') { const w = GATEWAY.w / 2 + 0.75, c = Math.cos(b.phase); x = clamp(Math.sin(b.phase) * 1.35, -1, 1) * w; y = 0; const go = Math.abs(Math.sin(b.phase) * 1.35) < 1; m.speed = go ? 1.5 : 0; yaw = FORT_YAW + (c > 0 ? 1 : -1) * Math.PI / 2; m.lean = 0.12; }
    else { y = 0.15 + 1.7 * (1 + Math.sin(b.phase)); z = p.z - 0.08; yaw = FORT_YAW; m.climb = 1; m.phase = y / 0.76; }
    if (p.move !== 'climb') m.phase = (m.phase + (m.speed / 1.35) * dt) % 1; const w = fortWorld(x, z), ox = b.pos.x, oy = b.pos.y, oz = b.pos.z; b.pos.set(w.x, y + this.base, w.z); b.floor = b.pos.y; b.yaw = dt && p.move === 'cross' ? b.yaw + clamp(((yaw - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -6 * dt, 6 * dt) : yaw; if (dt > 0) b.vel.set((b.pos.x - ox) / dt, (b.pos.y - oy) / dt, (b.pos.z - oz) / dt); else b.vel.setAll(0);
  }
  private frame(b: Thief): Q { return qmul(qy(b.yaw), qx(b.tip)); }
  private world(b: Thief, p: P3): P3 { const r = turn(this.frame(b), p); return [b.pos.x + r[0], b.pos.y + r[1], b.pos.z + r[2]]; }
  private show(b: Thief) {
    if (!b.body || !b.shape || !this.on) return; const hidden = !b.down && b.r < 0.02 && b.post.move !== 'cross' && b.post.move !== 'climb'; if (b.body.mesh.isEnabled() === hidden) b.body.mesh.setEnabled(!hidden); if (hidden) return;
    poseMan(b.shape, b.move, b.pose); b.body.apply(b.pose); const q = this.frame(b); b.body.mesh.rotationQuaternion!.set(...q); b.body.mesh.position.copyFrom(b.pos); if (b.sack && !b.down) { const h = this.world(b, b.pose[10]!.p); const back = turn(q, [0, 0, -0.2]); b.sack.position.set(h[0] + back[0], h[1] + 0.02, h[2] + back[2]); b.sack.rotation.set(0.25, b.yaw, Math.sin(b.move.phase * 12.6) * 0.05); }
  }
  update(dt: number) {
    if (!this.on || dt <= 0) return; const k = this.brisk ? 0.62 : 1;
    for (const b of this.boards) {
      b.move.t += dt; if (b.down) { if (!b.settled) this.drop(b, dt); continue; } if (b.post.move === 'cross') b.phase += dt * (this.brisk ? 0.95 : 0.62); else if (b.post.move === 'climb') b.phase += dt * (this.brisk ? 0.8 : 0.5);
      else if (b.bare) { b.up = true; b.r = clamp(b.r + 2.3 * dt, 0, 1); } else { if ((b.wait -= dt) <= 0) { b.up = !b.up; b.wait = b.up ? this.rng.range(4.2, 8) * k : this.rng.range(1.1, 3.2) * k; } b.r = clamp(b.r + (b.up ? 2.3 : -3.2) * dt, 0, 1); }
      const m = b.move; m.look = damp(m.look, 0.55 * Math.sin(m.t * 0.7 + m.odd), 2, dt); if (m.arms === 1) m.lean = 0.16; this.place(b, dt); this.show(b);
    }
  }
  /** After part of the fort has gone: who has nothing under them any more, and who has lost their cover. Those already down fall further. */
  lost(holds: (x: number, y: number, z: number) => boolean): { id: string; hit: TargetHit }[] {
    if (!this.on) return []; const out: { id: string; hit: TargetHit }[] = []; for (const b of this.boards) { const c = cover(b.post); if (c && !holds(...c)) b.bare = true; const f = footing(b.post); if (f === null || (typeof f === 'number' ? tops[f]! >= b.post.y : holds(...f))) continue; if (!b.down) out.push({ id: b.post.id, hit: this.hit(b, this.centre(b), 0, 2) }); else if (b.floor > -1e8 || b.settled) { b.floor = -1e9; b.settled = false; } } return out;
  }
  /** Lets go of one whose footing went. */
  tumble(id: string, push: Vector3) { this.smash(id, push, 1.1); const b = this.boards.find((q) => q.post.id === id); if (b) { b.floor = -1e9; b.body?.mesh.setEnabled(this.on); } }
  /** Thieves near a strike on the wall duck. */
  scare(at: Vector3) { for (const b of this.boards) if (!b.down && b.up && Vector3.Distance(at, this.centre(b)) < 1.7) { b.up = false; b.wait = this.rng.range(0.9, 1.8); } }
  /** Middle of the chest. */
  centre(b: Thief) { const c = b.shape ? this.world(b, [b.pose[2]!.p[0], b.pose[2]!.p[1] + 0.1, b.pose[2]!.p[2]]) : null; return c ? new Vector3(...c) : new Vector3(b.pos.x, b.pos.y + 1.25, b.pos.z); }
  /** Thieves in view, for the aim helper. */
  visible() { return this.on ? this.boards.filter((b) => !b.down && (b.post.move === 'cross' ? Math.abs(Math.sin(b.phase)) < 0.5 : b.post.move === 'climb' || b.r > 0.9)) : []; }

  test(a: Vector3, b: Vector3): TargetHit | null {
    if (!this.on || Math.max(a.z, b.z) < FORT.z - 25 || Math.min(a.z, b.z) > FORT.z + 25 || Math.min(a.x, b.x) > -10) return null; let best: TargetHit | null = null; const A = a.asArray() as P3, B = b.asArray() as P3, L = Vector3.Distance(a, b);
    for (const k of this.boards) {
      if (k.down || !k.shape || (k.r < 0.02 && k.post.move !== 'cross' && k.post.move !== 'climb')) continue; const c: P3 = [k.pos.x, k.pos.y + 1, k.pos.z]; if (gap(A, B, c, c).d > 1.4) continue;
      for (const [p, q, r, core] of manLimbs((i) => this.world(k, k.pose[i]!.p), k.pose, (at) => this.world(k, at))) { const g = gap(A, B, p, q); if (g.d > r) continue; const t = Math.max(0, g.s - Math.sqrt(r * r - g.d * g.d) / (L || 1)); if (best && t >= best.t) continue; best = this.hit(k, Vector3.Lerp(a, b, t), t, core ? g.d / r : 2); }
    }
    return best;
  }
  private hit(b: Thief, at: Vector3, t: number, off: number): TargetHit { const mid = off < 0.7; return { id: b.post.id, kind: 'thief', points: b.post.points + (mid ? 8 : 0), ring: 0, inner: mid, x: 0, y: 0, radius: off, dist: Math.hypot(b.pos.x, b.pos.z), at: { x: at.x, y: at.y, z: at.z }, t }; }
  /** Drops a thief: back into the room, off the wall or off the ladder. A burst throws them. */
  smash(id: string, push: Vector3, force = 1) {
    const b = this.boards.find((q) => q.post.id === id); if (!b || b.down) return; b.down = true; b.settled = false; const high = b.post.y > 5 && b.post.y < 10.5, over = b.post.move === 'climb' || (high && (force > 1.2 || this.rng.next() < 0.55)), front = fortWorld(0, -1), out = new Vector3(front.x - FORT.x, 0, front.z - FORT.z);
    // Off the wall they go forward; otherwise the shot carries them backward.
    if (over) { b.goal = b.post.move === 'climb' ? -Math.PI / 2 : Math.PI / 2; b.fall = out.scale(1.5 + force * 0.7).add(new Vector3(0, 0.8 + force * 0.6, 0)); b.spin = Math.sign(b.goal) * 0.9; b.floor = -1e9; } else { const inside = b.post.move === 'left' || b.post.move === 'right' || (b.post.move === 'rise' && b.post.y > 1), open = b.post.move === 'cross' || b.post.y < 1; b.goal = -Math.PI / 2; b.fall = new Vector3(push.x, 0, push.z).scale(open ? 0.9 * force : 0.35).add(b.vel.scale(open ? 0.7 : 0)); if (force > 1.2 && open) b.fall.y = 2.6; b.spin = -0.7; if (!open || inside) b.fall.y = 0; if (b.post.move === 'cross') { const s = Math.sin(b.yaw) * push.x + Math.cos(b.yaw) * push.z; b.goal = (s > 0 ? 1 : -1) * Math.PI / 2; b.spin = Math.sign(b.goal) * 0.7; } }
    const at = this.centre(b); this.debris.burst('coin', at, 9, 2.6 * Math.sqrt(force), new Vector3(0, 1.6, 0).add(out.scale(1.2)), 1.1, 0.1); if (b.sack) { b.sack.setEnabled(false); this.debris.burst('coin', b.sack.position, 16, 3.2, new Vector3(0, 2, 0), 1.2, 0.2); }
  }
  private drop(b: Thief, dt: number) {
    const m = b.move, ground = (y: number) => Math.max(terrainHeight(b.pos.x, b.pos.z), b.floor > -1e8 ? b.floor : fortFloor(b.pos.x, y, b.pos.z, currentLand())); m.limp = Math.min(1, m.limp + dt * 2.4); m.climb = Math.max(0, m.climb - dt * 5); m.crouch = damp(m.crouch, m.limp < 0.7 ? 0.45 : 0, 5, dt); m.lean = damp(m.lean, 0, 4, dt); m.speed = 0;
    // The knees go first, then the weight of the body tips it over.
    b.spin += Math.sign(b.goal) * (1.1 + Math.abs(Math.sin(b.tip)) * 9) * dt; b.tip += b.spin * dt; if (Math.abs(b.tip) >= Math.PI / 2 - 0.04) { b.tip = b.goal * 0.975; b.spin = 0; }
    b.fall.y -= 9.8 * dt; b.pos.addInPlace(b.fall.scale(dt)); const lie = 0.13 * Math.abs(Math.sin(b.tip)), g = ground(b.pos.y + 0.6) + lie; if (b.pos.y <= g) { if (b.fall.y < -3.5) this.onThud?.(b.pos); b.pos.y = g; b.fall.y = 0; const k = Math.exp(-dt * 4); b.fall.x *= k; b.fall.z *= k; if (b.spin === 0 && m.limp >= 1 && Math.hypot(b.fall.x, b.fall.z) < 0.03) { b.settled = true; this.onThud?.(b.pos); } }
    this.show(b);
  }
  /** Everyone a burst reaches. */
  near(at: Vector3, r: number) { return this.on ? this.boards.filter((b) => !b.down && Vector3.Distance(this.centre(b), at) < r + 0.4).map((b) => ({ id: b.post.id, hit: this.hit(b, this.centre(b), 0, 2), dir: this.centre(b).subtract(at).normalize() })) : []; }
}
