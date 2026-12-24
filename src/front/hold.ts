import { clamp, lerp } from '../core/math';
import { arc, knee, poseMan, qmul, qx, qy, turn, type BonePose, type ManMove, type ManShape, type P3, type Q } from '../sim/pose';

/** People with hands on something: soldiers with their weapons, and the player's own arms. */
export interface Fighter extends ManShape { /** Where each palm faces in the resting shape. */ palms: P3[] }
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], len = (a: P3) => Math.hypot(a[0], a[1], a[2]), norm = (a: P3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Turn that carries direction a to A and, as nearly as it can, b to B. */
export function align(a: P3, b: P3, A: P3, B: P3): Q {
  const fa = norm(a), fA = norm(A), q1 = arc(fa, fA), side = (v: P3, f: P3) => norm(sub(v, [f[0] * dot(v, f), f[1] * dot(v, f), f[2] * dot(v, f)])), p = side(turn(q1, b), fA), P = side(B, fA), c = clamp(dot(p, P), -1, 1), s = dot(cross(p, P), fA), h = Math.atan2(s, c) / 2; return qmul([fA[0] * Math.sin(h), fA[1] * Math.sin(h), fA[2] * Math.sin(h), Math.cos(h)], q1);
}
export interface Grip { at: P3; /** Where the knuckles point, and the palm. */ out: P3; palm: P3 }
/** Bends one arm so that the hand takes hold. k is 0 for the arm on the +x side. */
export function reach(out: BonePose[], s: Fighter, k: 0 | 1, shoulder: P3, g: Grip, bend: P3) {
  const J = s.joints, a = 5 + k * 3, S = J[a]!, E = J[a + 1]!, W = J[a + 2]!, F = s.ends[k]!, l1 = len(sub(E, S)), l2 = len(sub(W, E)); const q = align(sub(F, W), s.palms[k]!, g.out, g.palm);
  // The grip is held in the palm, a little beyond the wrist.
  const off = turn(q, add([sub(F, W)[0] * 0.82, sub(F, W)[1] * 0.82, sub(F, W)[2] * 0.82], [s.palms[k]![0] * 0.03, s.palms[k]![1] * 0.03, s.palms[k]![2] * 0.03])); let w = sub(g.at, off); const d = sub(w, shoulder), far = len(d), top = (l1 + l2) * 0.992; if (far > top) w = add(shoulder, [(d[0] * top) / far, (d[1] * top) / far, (d[2] * top) / far]);
  const el = knee(shoulder, w, l1, l2, bend); out[a]!.p = shoulder; out[a]!.q = arc(sub(E, S), sub(el, shoulder)); out[a + 1]!.p = el; out[a + 1]!.q = arc(sub(W, E), sub(w, el)); out[a + 2]!.p = w; out[a + 2]!.q = q;
}
/** Spots on a weapon, in its own frame: the hand at the trigger and the one in front. */
export interface Holds { rear: Grip; fore: Grip }
export const RIFLE: Holds = { rear: { at: [0, -0.075, -0.045], out: [-0.25, -0.35, 1], palm: [-1, 0, -0.1] }, fore: { at: [0, -0.045, 0.27], out: [0.8, 0.1, 0.55], palm: [0.1, 1, 0] } };
export const at = (g: Grip, p: P3, q: Q): Grip => ({ at: add(p, turn(q, g.at)), out: turn(q, g.out), palm: turn(q, g.palm) });

export interface Bearing { /** 0 weapon low across the body .. 1 at the shoulder. */ ready: number; /** Up is positive. */ aim: number; /** Backward shove of a shot, fading. */ kick: number }
export interface Held { p: P3; q: Q }
/** A soldier with a weapon in both hands. Returns where the weapon is, in the body's space. */
export function poseSoldier(s: Fighter, m: ManMove, b: Bearing, out: BonePose[], gun: Held): Held {
  poseMan(s, m, out); if (m.climb > 0) return gun; const J = s.joints, lift = m.limp > 0.5 ? 0 : Math.min(out[13]!.p[1] - J[13]![1], out[16]!.p[1] - J[16]![1]); if (lift > 0.004) for (const b of out) b.p = [b.p[0], b.p[1] - lift, b.p[2]]; const r = b.ready, c = out[2]!, limp = m.limp, H = s.height, eye = out[4]!.p, sway = Math.sin(m.phase * Math.PI * 4) * 0.012 * clamp(m.speed, 0, 2), right = add(c.p, turn(c.q, sub(J[5]!, J[2]!)));
  const low: P3 = [right[0] - 0.1, right[1] - 0.25 * (H / 1.8) + sway, right[2] + 0.13], up: P3 = [lerp(right[0], eye[0], 0.62), eye[1] - 0.005 + b.aim * 0.05, right[2] + 0.17 - b.kick * 0.035]; gun.p = [lerp(low[0], up[0], r), lerp(low[1], up[1], r), lerp(low[2], up[2], r)]; gun.q = qmul(qy(lerp(-0.85, 0, r)), qx(lerp(0.42, -b.aim - b.kick * 0.03, r)));
  if (limp < 0.05) { reach(out, s, 0, right, at(RIFLE.rear, gun.p, gun.q), [0.55, -1, -0.25]); reach(out, s, 1, add(c.p, turn(c.q, sub(J[8]!, J[2]!))), at(RIFLE.fore, gun.p, gun.q), [-0.5, -1, 0.1]); if (r > 0.5) out[4]!.q = qmul(qy(0.06 * r), qmul(qx(-b.aim * 0.8 + 0.06), out[4]!.q)); }
  return gun;
}
