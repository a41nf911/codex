import { Vector3, type Mesh, type Scene } from '../engine/babylon';
import { clamp, damp } from '../core/math';
import { Rng } from '../core/rng';
import { BEASTS, gap, inSight, PACK, PARTS, passable, spots, type BeastKind, type Spot } from '../sim/beasts';
import { blank, cadence, gaitOf, poseBeast, qmul, qx, qy, qz, turn, type BeastMove, type BeastShape, type BonePose, type P3, type Q } from '../sim/pose';
import { currentLand, shownHeight, shownNormal } from '../sim/terrain';
import { bodyMesh, coatMaterial, loosen, Puppet, unpack, type PackedBody } from '../world/Puppet';
import type { TargetHit } from './TargetManager';

type Pack = Record<BeastKind, PackedBody & BeastShape>;
type Mood = 'stand' | 'sniff' | 'rest' | 'go' | 'flee';
interface Part { c: P3; v: P3; w: P3; q: Q; r: number; still: boolean }
export interface Beast {
  id: string; kind: BeastKind; shape: BeastShape; body: Puppet; torn: Puppet; pose: BonePose[]; loose: BonePose[]; move: BeastMove; mood: Mood; wait: number; goal: Spot | null;
  x: number; y: number; z: number; yaw: number; pitch: number; want: number; down: boolean; fall: number; side: number; vx: number; vy: number; vz: number; parts: (Part | null)[]; voice: number; /** Seconds left with the head raised to call. */ calling: number; /** Nothing stands between it and the player. */ clear: boolean; look: number;
}
/** What a hit does: how hard, and whether parts may come off. */
export interface Blow { dir: Vector3; force: number; /** Everything flies apart. */ apart: boolean; gore: boolean }

const BONE_R = { body: 1, neck: 0.62, head: 0.5, leg: 0.32 };
/**
 * Wolves, hyenas, leopards and lions on the far slopes. They wander, sniff and
 * rest, run when something lands near, and stay down for the round once hit.
 */
export class BeastPack {
  beasts: Beast[] = []; /** The hunt: some run toward the player instead of away. */ brisk = false; on = true;
  onCry: ((k: BeastKind, at: Vector3, hurt: boolean) => void) | null = null; onThud: ((at: Vector3, heavy: boolean) => void) | null = null; onBleed: ((at: Vector3, dir: Vector3, size: number) => void) | null = null; onStain: ((x: number, z: number, r: number) => void) | null = null;
  private rng = new Rng(5); private places: Spot[] = []; private charge = 6; private spill = 0;
  constructor(private scene: Scene) {}
  load(pack: Pack) {
    const src = new Map<BeastKind, [Mesh, Mesh]>();
    for (const k of Object.keys(BEASTS) as BeastKind[]) { const raw = unpack(pack[k]), mat = coatMaterial(`coat:${k}`, this.scene, BEASTS[k].coat), whole = bodyMesh(`beast:${k}`, this.scene, raw, mat), cut = bodyMesh(`loose:${k}`, this.scene, loosen(raw, PARTS), mat); whole.setEnabled(false); cut.setEnabled(false); src.set(k, [whole, cut]); }
    PACK.forEach((kind, i) => {
      const shape = pack[kind], s = src.get(kind)!, body = new Puppet(`${kind}${i}`, this.scene, s[0], shape.joints, BEASTS[kind].reach), torn = new Puppet(`${kind}${i}x`, this.scene, s[1], shape.joints, 9); torn.mesh.alwaysSelectAsActiveMesh = true;
      this.beasts.push({ id: `bs${i}`, kind, shape, body, torn, pose: blank(19), loose: blank(19), move: { speed: 0, phase: 0, offs: [...gaitOf(0).offs], lie: 0, nod: 0, look: 0, t: i * 7.3, tail: 0, limp: 0 }, mood: 'stand', wait: 1, goal: null, x: 0, y: 0, z: 400, yaw: 0, pitch: 0, want: 0, down: false, fall: 0, side: 1, vx: 0, vy: 0, vz: 0, parts: PARTS.map(() => null), voice: 4 + i * 5, calling: 0, clear: true, look: i * 0.07 });
    }); this.settle();
  }
  /** Finds the animals' ground again after the landscape has changed. */
  settle() { this.places = spots(); this.on = this.places.length > 8; this.reset(); }
  seed(n: number) { this.rng = new Rng(n + 41); }
  reset() {
    const taken: Spot[] = [], near = currentLand() === 6 ? (this.brisk ? 640 : 820) : this.brisk ? 430 : 620; this.charge = 5; this.beasts.forEach((b, i) => {
      b.down = false; b.fall = 0; b.parts = PARTS.map(() => null); b.body.gone.clear(); b.torn.gone.clear(); b.torn.mesh.setEnabled(false); b.body.mesh.setEnabled(this.on); if (!this.on) return;
      // Packs start together, different kinds start apart.
      const mate = this.beasts.slice(0, i).find((q) => q.kind === b.kind), pool = this.places.filter((p) => p.d < near && taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 9) && (mate ? Math.hypot(mate.x - p.x, mate.z - p.z) < 48 : taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 40))), s = (pool.length ? pool : this.places)[this.rng.int((pool.length ? pool : this.places).length)]!; taken.push(s);
      b.x = s.x; b.z = s.z; b.y = shownHeight(s.x, s.z); b.yaw = this.rng.range(-3, 3); b.goal = null; b.want = 0; Object.assign(b.move, { speed: 0, limp: 0, lie: 0, nod: 0, look: 0, offs: [...gaitOf(0).offs] }); this.settleDown(b); if (b.mood === 'rest') b.move.lie = 1; this.ground(b, 0); this.show(b);
    });
  }
  standing() { return this.on ? this.beasts.reduce((n, b) => n + (b.down ? 0 : 1), 0) : 0; }
  kindOf(id: string) { return this.beasts.find((b) => b.id === id)?.kind ?? 'wolf'; }
  /** Standing or walking slowly enough for the follow camera to be right about where it will be. */
  calm(id: string) { return (this.beasts.find((b) => b.id === id)?.move.speed ?? 9) < 0.6; }
  /** Middle of the chest, where the aim helper points. */
  centre(b: Beast) { const c = this.world(b, b.pose[1]!.p); return new Vector3(c[0], c[1] - 0.02, c[2]); }
  visible() { return this.on ? this.beasts.filter((b) => !b.down) : []; }

  private settleDown(b: Beast) { const r = this.rng.next(), k = BEASTS[b.kind]; b.goal = null; b.want = 0; b.mood = r < k.rest * (this.brisk ? 0.3 : 1) ? 'rest' : r < 0.78 ? 'stand' : 'sniff'; b.wait = this.rng.range(2.5, 7) * (b.mood === 'rest' ? 2.4 : 1) * (this.brisk ? 0.55 : 1); }
  /** Picks a place to go to. `rush` runs there. */
  private leave(b: Beast, rush: boolean, from?: { x: number; z: number }, toward = false) {
    const k = BEASTS[b.kind], here = Math.hypot(b.x, b.z), [lo, hi] = rush ? [45, 150] : [10, 60]; let best: Spot | null = null, score = -Infinity;
    for (let i = 0; i < 26; i++) { const p = this.places[this.rng.int(this.places.length)]!, d = Math.hypot(p.x - b.x, p.z - b.z); if (d < lo || d > hi) continue; let v = this.rng.next() * 20; if (from) v += Math.hypot(p.x - from.x, p.z - from.z) * 0.5; if (toward) v += (here - p.d) * 1.2; else v -= Math.max(0, p.d - (currentLand() === 6 ? 850 : 470)) * 0.2; const t = Math.abs(turnTo(b.yaw, Math.atan2(p.x - b.x, p.z - b.z))); v -= t * (rush ? 4 : 2); if (v > score && passable(b, p)) { score = v; best = p; } }
    if (!best) { if (!rush) this.settleDown(b); else b.wait = 0.4; return; } b.goal = best; b.mood = rush ? 'flee' : 'go'; b.want = rush ? k.run * this.rng.range(0.86, 1.05) : this.rng.next() < 0.3 ? k.trot : k.walk;
  }
  /** A strike or a burst nearby sends them running. */
  scare(at: { x: number; y: number; z: number }, reach: number) { if (!this.on) return; for (const b of this.beasts) if (!b.down && Math.hypot(b.x - at.x, b.y - at.y, b.z - at.z) < reach && (b.mood !== 'flee' || !b.goal)) { this.leave(b, true, at, this.brisk && this.rng.next() < BEASTS[b.kind].bold); if (this.rng.next() < 0.3) this.cry(b, false); } }
  private cry(b: Beast, hurt: boolean) { this.onCry?.(b.kind, this.centre(b), hurt); b.voice = this.rng.range(14, 40); b.calling = hurt ? 0 : 1.6; }

  update(dt: number) {
    if (!this.on || dt <= 0) return; this.spill -= dt;
    if (this.brisk && (this.charge -= dt) <= 0) { this.charge = this.rng.range(3.5, 6.5); const up = this.beasts.filter((b) => !b.down && b.mood !== 'flee'); if (up.length) { const b = up[this.rng.int(up.length)]!; this.leave(b, true, undefined, true); this.cry(b, false); } }
    for (const b of this.beasts) { if (b.down) { this.sink(b, dt); continue; } this.walk(b, dt); if ((b.look -= dt) <= 0) { b.look = 0.6; b.clear = inSight(b.x, b.z); } if ((b.voice -= dt) <= 0) { this.cry(b, false); if (b.mood === 'stand') b.wait = Math.max(b.wait, 2.4); } this.show(b); }
  }
  private walk(b: Beast, dt: number) {
    const m = b.move, k = BEASTS[b.kind]; m.t += dt; b.calling -= dt; if ((b.wait -= dt) <= 0 && !b.goal) this.leave(b, false);
    if (b.goal) {
      const dx = b.goal.x - b.x, dz = b.goal.z - b.z, d = Math.hypot(dx, dz), off = turnTo(b.yaw, Math.atan2(dx, dz)); b.yaw += clamp(off, -1, 1) * Math.min(1, dt * (m.speed > 5 ? 2.6 : 1.9)) * (1 - m.lie); b.want = b.mood === 'flee' ? Math.min(k.run * 1.05, Math.max(b.want, k.trot)) : b.want; const slow = d < b.want * 1.1 ? clamp(d / (b.want * 1.1), 0.25, 1) : 1, go = b.want * slow * clamp(1.25 - Math.abs(off) * 0.7, 0.15, 1);
      m.speed = m.lie > 0.4 ? 0 : damp(m.speed, go, b.mood === 'flee' ? 2.2 : 1.6, dt); if (d < 1.6) { if (b.mood === 'flee' && this.brisk && this.rng.next() < 0.4) this.leave(b, true); else this.settleDown(b); }
    } else m.speed = damp(m.speed, 0, 3.4, dt); if (m.speed < 0.03) m.speed = 0;
    b.x += Math.sin(b.yaw) * m.speed * dt; b.z += Math.cos(b.yaw) * m.speed * dt; this.ground(b, dt); m.phase = (m.phase + cadence(b.shape, m.speed) * dt) % 1; const g = gaitOf(m.speed); for (let i = 0; i < 4; i++) { const e = ((((g.offs[i]! - m.offs[i]!) % 1) + 1.5) % 1) - 0.5; m.offs[i as 0] += e * Math.min(1, dt * 5); }
    m.lie = damp(m.lie, b.mood === 'rest' && m.speed === 0 ? 1 : 0, b.mood === 'flee' ? 7 : 2.2, dt); const run = clamp((m.speed - 4) / 4, 0, 1), sees = turnTo(b.yaw, Math.atan2(-b.x, -b.z)); const alert = b.mood === 'stand' && Math.sin(m.t * 0.23) > 0.2 ? clamp(sees, -1.1, 1.1) : 0;
    m.nod = damp(m.nod, b.mood === 'sniff' && !b.goal ? 1.05 + 0.08 * Math.sin(m.t * 5) : b.calling > 0 ? -0.55 : run * 0.24 + (b.mood === 'go' ? 0.16 : 0.02), 3, dt); m.look = damp(m.look, run > 0.3 ? 0 : alert || 0.4 * Math.sin(m.t * 0.45) * (b.mood === 'sniff' ? 0.4 : 1), 2.5, dt); m.tail = damp(m.tail, run, 3, dt);
  }
  private ground(b: Beast, dt: number) { const y = shownHeight(b.x, b.z), s = Math.sin(b.yaw), c = Math.cos(b.yaw), L = b.shape.toes.height * 0.6, tilt = -Math.atan2(shownHeight(b.x + s * L, b.z + c * L) - shownHeight(b.x - s * L, b.z - c * L), 2 * L); b.y = dt ? damp(b.y, y, 14, dt) : y; b.pitch = dt ? damp(b.pitch, tilt, 7, dt) : tilt; }

  /** Turn of the whole animal, rolled on its side as it falls. */
  private frame(b: Beast): Q { return qmul(qy(b.yaw), qmul(qx(b.pitch), qz(b.side * 1.5 * b.fall))); }
  private world(b: Beast, p: P3): P3 { const r = turn(this.frame(b), p), up = BEASTS[b.kind].body * 0.8 * b.fall; return [b.x + r[0], b.y + up + r[1], b.z + r[2]]; }
  private show(b: Beast) { poseBeast(b.shape, b.move, b.pose); b.body.apply(b.pose); const q = this.frame(b); b.body.mesh.rotationQuaternion!.set(q[0], q[1], q[2], q[3]); b.body.mesh.position.set(b.x, b.y + BEASTS[b.kind].body * 0.8 * b.fall, b.z); }

  /** Bones as thick lines in world space, for hits: index of the part, its two ends and a radius. */
  private *limbs(b: Beast): Generator<[number, P3, P3, number]> {
    const w = (i: number) => this.world(b, b.pose[i]!.p), R = BEASTS[b.kind].body, H = b.shape.toes.height, tip = (i: number, at: P3) => { const p = b.pose[i]!, r = turn(p.q, [at[0] - b.shape.joints[i]![0], at[1] - b.shape.joints[i]![1], at[2] - b.shape.joints[i]![2]]); return this.world(b, [p.p[0] + r[0], p.p[1] + r[1], p.p[2] + r[2]]); };
    const hip = w(0), chest = w(1); yield [0, tip(0, [0, b.shape.joints[0]![1] - 0.02 * H, b.shape.joints[0]![2] - 0.06 * H]), tip(1, [0, b.shape.joints[1]![1] - 0.07 * H, b.shape.joints[1]![2] + 0.22 * H]), R * BONE_R.body]; yield [0, hip, chest, R * 0.9]; yield [1, w(2), w(3), R * BONE_R.neck * (b.kind === 'lion' ? 1.5 : 1)]; const n = b.shape.toes.nose; yield [1, w(3), tip(3, [0, n[0], n[1]]), R * BONE_R.head]; yield [2, w(4), w(6), 0.05];
    for (let k = 0; k < 4; k++) { const a = 7 + k * 3, t = k < 2 ? b.shape.toes.front : b.shape.toes.hind; yield [3 + k, w(a), w(a + 1), R * 0.5]; yield [3 + k, w(a + 1), w(a + 2), R * BONE_R.leg]; yield [3 + k, w(a + 2), tip(a + 2, [b.shape.joints[a + 2]![0], t[0], t[1]]), R * BONE_R.leg]; }
  }
  private struck = new Map<string, number>();
  test(a: Vector3, b: Vector3): TargetHit | null {
    if (!this.on || Math.max(a.z, b.z) < 100) return null; let best: TargetHit | null = null; const A = a.asArray() as P3, B = b.asArray() as P3, L = Vector3.Distance(a, b);
    for (const k of this.beasts) {
      if (k.down) continue; const reach = BEASTS[k.kind].reach, c: P3 = [k.x, k.y + 0.5, k.z]; if (gap(A, B, c, c).d > reach) continue;
      for (const [part, p, q, r] of this.limbs(k)) { const g = gap(A, B, p, q); if (g.d > r) continue; const t = Math.max(0, g.s - Math.sqrt(r * r - g.d * g.d) / (L || 1)); if (best && t >= best.t) continue; best = this.mark(k, Vector3.Lerp(a, b, t), t, part, g.d / r); }
    }
    return best;
  }
  private mark(b: Beast, at: Vector3, t: number, part: number, off: number): TargetHit { this.struck.set(b.id, part); const d = Math.hypot(b.x, b.z), k = BEASTS[b.kind], mid = part < 2 && off < 0.6; return { id: b.id, kind: 'beast', points: k.points + Math.round(d / 20) + (b.move.speed > 5 ? 8 : 0) + (mid ? 6 : 0), ring: 0, inner: mid, x: 0, y: 0, radius: off, dist: d, at: { x: at.x, y: at.y, z: at.z }, t }; }
  near(at: Vector3, r: number) { return this.on ? this.beasts.filter((b) => !b.down && Vector3.Distance(this.centre(b), at) < r + 0.8).map((b) => { const c = this.centre(b); return { id: b.id, d: Vector3.Distance(c, at), hit: this.mark(b, c, 0, 0, 2), dir: c.subtract(at).normalize() }; }) : []; }

  /** A launched round passing this near goes off, as it does near the drums. */
  close(p: Vector3) { if (!this.on || p.z < 100) return false; for (const b of this.beasts) if (!b.down && Math.abs(b.z - p.z) < 3 && Math.hypot(b.x - p.x, b.y + 0.5 - p.y, b.z - p.z) < 2.2) return true; return false; }
  /** Brings an animal down. Light hits drop it where it runs; heavy ones throw it and take parts off. */
  fell(id: string, blow: Blow, at?: Vector3) {
    const b = this.beasts.find((q) => q.id === id); if (!b || b.down) return; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), d = blow.dir, part = this.struck.get(id) ?? 0, big = blow.force; b.down = true; b.side = d.x * c - d.z * s > 0 ? -1 : 1; b.vx = s * b.move.speed * 0.9 + d.x * big * 1.3; b.vz = c * b.move.speed * 0.9 + d.z * big * 1.3; b.vy = blow.apart ? 2.2 : Math.max(0, big - 1) * 0.9; b.mood = 'stand'; b.goal = null; const wound = at ?? this.centre(b);
    this.onCry?.(b.kind, wound, true); if (blow.gore) { this.onBleed?.(wound, d, blow.apart ? 2.4 : 0.7 + big * 0.35); this.spill = 0.5; this.onStain?.(wound.x + d.x * 0.5, wound.z + d.z * 0.5, blow.apart ? 1.5 : 0.6 + big * 0.15); }
    if (blow.gore) { const off = blow.apart ? PARTS.map((_, i) => i) : part > 0 ? [part, ...(big > 2 ? [1 + ((part + 2) % 6)] : [])] : big >= 0.9 ? [this.closest(b, wound), ...(big > 2 ? [2, 1] : [])] : []; if (off.length) this.tear(b, [...new Set(off)], d, wound, big, blow.apart); }
    for (const q of this.beasts) if (q !== b && !q.down && Math.hypot(q.x - b.x, q.z - b.z) < 55 && this.rng.next() < 0.85) this.leave(q, true, b, this.brisk && this.rng.next() < BEASTS[q.kind].bold);
  }
  private closest(b: Beast, at: Vector3) { let best = 3, m = Infinity; for (const [p, x, y] of this.limbs(b)) if (p > 2) { const d = Math.hypot((x[0] + y[0]) / 2 - at.x, (x[1] + y[1]) / 2 - at.y, (x[2] + y[2]) / 2 - at.z); if (d < m) { m = d; best = p; } } return best; }
  private tear(b: Beast, parts: number[], dir: Vector3, from: Vector3, force: number, apart: boolean) {
    const f = this.frame(b); b.loose.forEach((o, i) => { const p = b.pose[i]!; o.p = this.world(b, p.p); o.q = qmul(f, p.q); }); const R = () => this.rng.next() * 2 - 1;
    PARTS.forEach((bones, i) => { if (!parts.includes(i)) { for (const q of bones) b.torn.gone.add(q); return; } if (!apart) for (const q of bones) b.body.gone.add(q); const c: P3 = [0, 0, 0]; for (const q of bones) for (let k = 0; k < 3; k++) c[k as 0] += b.loose[q]!.p[k]! / bones.length; const away = new Vector3(c[0] - from.x, c[1] - from.y, c[2] - from.z).normalize(), k = apart ? 1.9 + force * 0.85 : 1.1 + force * 0.55, heavy = i === 0 ? 0.55 : i === 1 ? 0.8 : 1; b.parts[i] = { c, v: [(away.x * 1.1 + dir.x * 1.2 + R() * 0.7) * k * heavy + b.vx * 0.5, (2.2 + this.rng.next() * 2.2 + (apart ? 1.8 : 0)) * heavy * Math.sqrt(k / 2.4), (away.z * 1.1 + dir.z * 1.2 + R() * 0.7) * k * heavy + b.vz * 0.5], w: [R() * 9 * heavy, R() * 7 * heavy, R() * 9 * heavy], q: [0, 0, 0, 1], r: i === 0 ? BEASTS[b.kind].body * 0.8 : i === 1 ? BEASTS[b.kind].body * 0.6 : 0.05, still: false }; });
    b.torn.mesh.setEnabled(true); if (apart) b.body.mesh.setEnabled(false); this.fly(b, 0);
  }
  /** Moves loose parts: they tumble, bounce once or twice and come to rest. */
  private fly(b: Beast, dt: number) {
    let moving = dt === 0; b.parts.forEach((p, i) => {
      if (!p || p.still) return; moving = true; p.v[1] -= 9.8 * dt; for (let k = 0; k < 3; k++) p.c[k as 0] += p.v[k]! * dt; const w = Math.hypot(...p.w), a = w * dt; if (a > 1e-5) { const s = Math.sin(a / 2) / w; p.q = qmul([p.w[0] * s, p.w[1] * s, p.w[2] * s, Math.cos(a / 2)], p.q); const n = Math.hypot(...p.q); p.q = p.q.map((x) => x / n) as Q; }
      const g = shownHeight(p.c[0], p.c[2]) + p.r; if (p.c[1] < g) { const hit = -p.v[1]; p.c[1] = g; if (hit < 1.1 && Math.hypot(p.v[0], p.v[2]) < 0.7) { p.still = true; this.onStain?.(p.c[0], p.c[2], i < 2 ? 0.6 : 0.3); return; } const n = shownNormal(p.c[0], p.c[2]); p.v = [(p.v[0] + n.x * hit * 0.3) * 0.55, hit * (hit > 1.4 ? 0.26 : 0), (p.v[2] + n.z * hit * 0.3) * 0.55]; p.w = p.w.map((x) => x * 0.45) as P3; if (hit > 3) this.onThud?.(new Vector3(...p.c), i === 0); }
      else if (this.spill <= 0 && p.v[1] > -4) { this.spill = 0.06; this.onBleed?.(new Vector3(...p.c), new Vector3(0, -0.2, 0), 0.22); }
    }); if (!moving) return;
    b.torn.apply(b.loose.map((o, i) => { const at = PARTS.findIndex((l) => l.includes(i)), p = b.parts[at]; if (!p) return o; const c = this.rest(b, at), r = turn(p.q, [o.p[0] - c[0], o.p[1] - c[1], o.p[2] - c[2]]); return { p: [p.c[0] + r[0], p.c[1] + r[1], p.c[2] + r[2]], q: qmul(p.q, o.q) }; }));
  }
  private rest(b: Beast, part: number): P3 { const c: P3 = [0, 0, 0], l = PARTS[part]!; for (const q of l) for (let k = 0; k < 3; k++) c[k as 0] += b.loose[q]!.p[k]! / l.length; return c; }
  /** A fallen animal: the legs give way, it rolls onto its side and slides to a stop. */
  private sink(b: Beast, dt: number) {
    if (b.parts.some((p) => p && !p.still)) this.fly(b, dt); if (!b.body.mesh.isEnabled() || (b.fall >= 1 && Math.hypot(b.vx, b.vz) < 0.02 && b.move.limp >= 1)) return; const m = b.move, before = b.fall; m.t += dt; m.limp = Math.min(1, m.limp + dt * 2.6); m.lie = damp(m.lie, 0, 3, dt); m.nod = damp(m.nod, 0.5, 4, dt);
    // Slow to tip, then fast, like something heavy.
    b.fall = Math.min(1, b.fall + dt * (0.35 + b.fall * 4.6)); m.speed = damp(m.speed, 0, 5, dt); m.phase += m.speed * 0.3 * dt; if (before < 1 && b.fall >= 1) { this.onThud?.(this.centre(b), true); if (b.parts.some(Boolean) || b.body.gone.size) this.onStain?.(b.x, b.z, 0.8); }
    b.vy -= 9.8 * dt; b.y += b.vy * dt; const y = shownHeight(b.x, b.z); if (b.y <= y) { b.y = y; b.vy = 0; const k = Math.exp(-dt * (1.2 + 3.4 * b.fall)); b.vx *= k; b.vz *= k; } b.x += b.vx * dt; b.z += b.vz * dt; if (b.vy === 0) this.ground(b, 0); this.show(b);
  }
}
const turnTo = (a: number, b: number) => { const d = (((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return d; };
