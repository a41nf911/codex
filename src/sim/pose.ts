/**
 * Poses for jointed bodies, as pure functions. Each bone is placed in the
 * body's own space: +z forward, y up, metres. A bone's rotation is measured
 * from the shape's standing rest pose, so an unturned bone changes nothing.
 */
import { RUN, WALK, type Gait } from './gait';
export type Q = [number, number, number, number];
export type P3 = [number, number, number];
export interface BonePose { p: P3; q: Q }

export const qx = (a: number): Q => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], qy = (a: number): Q => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], qz = (a: number): Q => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
/** a after b. */
export const qmul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const turn = (q: Q, v: P3): P3 => { const [x, y, z, w] = q, a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; };
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a: P3) => Math.hypot(a[0], a[1], a[2]), mix = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
/** Shortest turn that takes direction a to direction b. */
export function arc(a: P3, b: P3): Q { const la = len(a) || 1, lb = len(b) || 1, d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb); if (d < -0.9999) return [1, 0, 0, 0]; const c: P3 = [(a[1] * b[2] - a[2] * b[1]) / (la * lb), (a[2] * b[0] - a[0] * b[2]) / (la * lb), (a[0] * b[1] - a[1] * b[0]) / (la * lb)], s = 1 + d, n = Math.hypot(c[0], c[1], c[2], s); return [c[0] / n, c[1] / n, c[2] / n, s / n]; }
/** Middle joint of a two-part limb from a to b. `bend` is the side the joint points to. */
export function knee(a: P3, b: P3, l1: number, l2: number, bend: P3): P3 {
  const d = sub(b, a), L = clamp(len(d), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3), k = 1 / (len(d) || 1), u: P3 = [d[0] * k, d[1] * k, d[2] * k], m = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - m * m)), t = bend[0] * u[0] + bend[1] * u[1] + bend[2] * u[2], w = sub(bend, [u[0] * t, u[1] * t, u[2] * t]), n = len(w) || 1;
  return [a[0] + u[0] * m + (w[0] / n) * h, a[1] + u[1] * m + (w[1] / n) * h, a[2] + u[2] * m + (w[2] / n) * h];
}
export const blank = (n: number): BonePose[] => Array.from({ length: n }, () => ({ p: [0, 0, 0], q: [0, 0, 0, 1] }));

/* ---------- Four legs ---------- */
export interface BeastShape { joints: P3[]; toes: { front: [number, number]; hind: [number, number]; tail: [number, number]; nose: [number, number]; height: number } }
/** Everything that shapes one moment of an animal's movement. */
export interface BeastMove {
  /** Metres per second along the ground, and the stride clock in turns. */ speed: number; phase: number;
  /** Where in the stride each foot is: front left, front right, hind left, hind right. */ offs: [number, number, number, number];
  /** 0 standing .. 1 lying down. */ lie: number; /** Head and neck: down is positive. */ nod: number; look: number;
  /** Seconds, for breathing and the tail. */ t: number; tail: number; /** 0 firm .. 1 limp, after a hit. */ limp: number;
}
export const GAITS: { max: number; offs: [number, number, number, number]; duty: number; flex: number }[] = [
  { max: 1.9, offs: [0.25, 0.75, 0, 0.5], duty: 0.64, flex: 0.02 }, { max: 4.6, offs: [0.5, 0, 0, 0.5], duty: 0.46, flex: 0.03 }, { max: 99, offs: [0.5, 0.62, 0, 0.13], duty: 0.27, flex: 0.2 },
];
export const gaitOf = (speed: number) => GAITS.find((g) => speed < g.max)!;
/** Strides per second for a speed, so that a planted foot stays where it is. */
export function cadence(s: BeastShape, speed: number): number { const g = gaitOf(speed), L = s.toes.height * 0.78, most = g.flex > 0.1 ? 1.25 : 0.82; return speed < 0.02 ? 0 : Math.max(speed < 1.9 ? 0.75 : speed < 4.6 ? 1.5 : 1.9, (speed * g.duty) / (L * most)); }
/** Dog-legged limb: two parts by reach, and a foot part with its own angle. */
export function poseBeast(s: BeastShape, m: BeastMove, out: BonePose[]): BonePose[] {
  const J = s.joints, H = s.toes.height, g = gaitOf(m.speed), moving = clamp(m.speed / 0.4), gal = clamp((m.speed - 4.2) / 1.6), ph = m.phase * Math.PI * 2, breath = Math.sin(m.t * 1.7) * 0.004 * H, l = smooth(m.lie), limp = smooth(m.limp);
  // Body: bobs with the steps, arches in a gallop, sinks to lie down.
  const bob = moving * (gal > 0 ? 0.055 * Math.sin(ph + 0.6) * gal : 0) * H - moving * (1 - gal) * 0.012 * H * Math.cos(ph * 2), drop = -0.52 * H * l - 0.02 * H * moving, flex = g.flex * moving * Math.sin(ph + 2.2), rock = 0.07 * gal * Math.sin(ph + 0.9);
  const hip = J[0]!, chest = J[1]!, mid: P3 = [0, (hip[1] + chest[1]) / 2, (hip[2] + chest[2]) / 2], lift: P3 = [0, bob + drop + breath, 0], aH = rock - flex, aC = rock + flex, sway = 0.035 * moving * (1 - gal) * Math.sin(ph);
  const qh = qmul(qy(sway), qx(aH)), qc = qmul(qy(-sway), qx(aC)), place = (q: Q, p: P3, at: P3, o: P3): P3 => add(o, turn(q, sub(p, at)));
  const mAt = add(mid, lift); out[0]!.q = qh; out[0]!.p = place(qh, hip, mid, mAt); out[1]!.q = qc; out[1]!.p = place(qc, chest, mid, mAt);
  const nq = qmul(qy(m.look * 0.45), qx(m.nod * 0.75 - aC * 0.4 + 0.12 * gal + 0.04 * moving * Math.sin(ph * (gal ? 1 : 2) + 1) + limp * 0.5)), hq = qmul(qy(m.look), qx(m.nod * 0.5 + limp * 0.35)); out[2]!.q = nq; out[2]!.p = place(qc, J[2]!, chest, out[1]!.p); out[3]!.q = hq; out[3]!.p = place(nq, J[3]!, J[2]!, out[2]!.p);
  // Tail follows as a loose chain.
  let from = out[0]!, rest = hip; for (let i = 0; i < 3; i++) { const b = out[4 + i]!, raise = -0.55 * gal * (1 - i * 0.2) - m.tail * 0.5 + l * 0.35, q = qmul(qy((0.16 + 0.14 * i) * Math.sin(m.t * (1.1 + moving) - i * 0.9) * (1 - limp) + sway * 2), qx(raise)); b.q = q; b.p = place(from.q, J[4 + i]!, rest, from.p); from = b; rest = J[4 + i]!; }
  // Legs.
  const duty = g.duty, f = cadence(s, m.speed), reach = f > 0 ? (m.speed * duty) / f : 0;
  for (let k = 0; k < 4; k++) {
    const front = k < 2, A = J[7 + k * 3]!, B = J[8 + k * 3]!, C = J[9 + k * 3]!, toe = front ? s.toes.front : s.toes.hind, T: P3 = [C[0], toe[0], toe[1]], o = out[7 + k * 3]!, o2 = out[8 + k * 3]!, o3 = out[9 + k * 3]!, body = front ? out[1]! : out[0]!, bodyRest = front ? chest : hip;
    const top = place(body.q, A, bodyRest, body.p), u = (((m.phase + m.offs[k]!) % 1) + 1) % 1; let z = 0, y = 0, roll = 0;
    if (u < duty) { const t = u / duty; z = reach * (0.5 - t); roll = mix(front ? -0.12 : -0.2, front ? 0.42 : 0.5, t * t); } else { const t = (u - duty) / (1 - duty), e = smooth(t); z = reach * (e - 0.5); y = H * (0.07 + 0.13 * clamp(m.speed / 5)) * Math.sin(Math.PI * Math.min(1, t * 1.08)); roll = mix(front ? 0.42 : 0.5, front ? -0.12 : -0.2, e) + (front ? 1.15 : 0.55) * Math.sin(Math.PI * t) * (0.55 + 0.45 * gal); }
    z *= moving; y *= moving; roll *= moving; const lieZ = front ? 0.34 * H : 0.3 * H, lieRoll = front ? -1.25 : -1.05, bent = roll * (1 - l) + lieRoll * l; let foot: P3 = [T[0] * (1 + 0.35 * l * (front ? 0.2 : 1)), T[1] + y * (1 - l), T[2] + z * (1 - l) + lieZ * l];
    const fq = qx(bent), heel = turn(fq, sub(C, T)); let an = add(foot, heel); if (an[1] < 0.02 * H) an[1] = 0.02 * H; const l1 = len(sub(B, A)), l2 = len(sub(C, B)), d = sub(an, top), far = len(d); if (far > (l1 + l2) * 0.995) { const r = ((l1 + l2) * 0.995) / far; an = add(top, [d[0] * r, d[1] * r, d[2] * r]); foot = sub(an, heel); }
    if (limp > 0) { const s2 = front ? 0.28 : -0.22, L: P3 = [an[0] * 1.02, top[1] - (l1 + l2) * 0.9, top[2] + s2 * H + 0.05 * H * (k % 2)]; an = [mix(an[0], L[0], limp), mix(an[1], L[1], limp), mix(an[2], L[2], limp)]; }
    const kn = knee(top, an, l1, l2, [0, 0, front ? -1 : 1]); o.p = top; o.q = arc(sub(B, A), sub(kn, top)); o2.p = kn; o2.q = arc(sub(C, B), sub(an, kn)); o3.p = an; o3.q = limp > 0 ? qx(mix(bent, front ? 0.55 : 0.35, limp)) : fq;
  }
  return out;
}

/* ---------- Two legs ---------- */
/** Bone order: hips, spine, chest, neck, head, arm L (3), arm R (3), leg L (3), leg R (3). */
export interface ManShape { joints: P3[]; ends: P3[]; height: number }
export interface ManMove {
  /** Walking speed and step clock. */ speed: number; phase: number; /** 0 upright .. 1 squatting. */ crouch: number; lean: number; look: number; nod: number; t: number;
  /** 0 arms by the side, 1 hands on a ledge in front, 2 shading the eyes, 3 carrying a sack on the back. */ arms: 0 | 1 | 2 | 3; /** 0 .. 1 on a ladder, with its own clock. */ climb: number; /** 0 firm .. 1 fallen loose. */ limp: number; /** A small shift of each body, so that none move alike. */ odd: number;
  /** Metres covered in one turn of the clock. With it, steps follow recorded people. */ stride?: number;
}
/** One moment of a recorded row of numbers, `n` to each, mixed from walking to running. */
function beat(k: 'root' | 'hips' | 'chest' | 'head' | 'leg', n: number, u: number, run: number): number[] {
  const at = (g: Gait) => { const l = g[k], c = l.length / n, x = ((u % 1) + 1) % 1 * c, i = Math.floor(x) % c, j = (i + 1) % c, t = x - Math.floor(x); return Array.from({ length: n }, (_, q) => mix(l[i * n + q]!, l[j * n + q]!, t)); };
  if (run <= 0) return at(WALK); if (run >= 1) return at(RUN); const a = at(WALK), b = at(RUN); return a.map((x, i) => mix(x, b[i]!, run));
}
const spin = (v: number[], k = 1): Q => { const a = Math.hypot(v[0]!, v[1]!, v[2]!) * k; if (Math.abs(a) < 1e-5) return [0, 0, 0, 1]; const s = (Math.sin(a / 2) / a) * k; return [v[0]! * s, v[1]! * s, v[2]! * s, Math.cos(a / 2)]; };
const TOP = { walk: Math.max(...WALK.root.filter((_, i) => i % 3 === 1)), run: Math.max(...RUN.root.filter((_, i) => i % 3 === 1)) };
/** How far a turn of the clock takes someone at this speed. */
export const strideOf = (speed: number) => mix(1.5, 2.35, clamp((speed - 2.1) / 0.6));
export function poseMan(s: ManShape, m: ManMove, out: BonePose[]): BonePose[] {
  const J = s.joints, H = s.height, real = m.stride !== undefined && m.climb <= 0, run = clamp((m.speed - 2.1) / 0.6), w = clamp(m.speed / 0.5), ph = m.phase * Math.PI * 2, limp = smooth(m.limp), c = smooth(m.crouch), hips = J[0]!, breath = Math.sin(m.t * 1.5 + m.odd) * 0.006, idle = Math.sin(m.t * 0.6 + m.odd * 3);
  let hp: P3 = [hips[0] + 0.012 * idle * (1 - w) + 0.02 * w * Math.sin(ph), hips[1] - 0.3 * H * c - 0.012 * w * (1 + Math.cos(ph * 2)) - 0.006, hips[2] - 0.08 * H * c], pitch = m.lean + 0.5 * c + 0.07 * w + limp * 0.25, qh = qmul(qy(0.13 * w * Math.sin(ph)), qx(pitch * 0.35)), qs = qmul(qy(-0.04 * w * Math.sin(ph)), qx(pitch * 0.75 + breath)), qc = qmul(qy(-0.16 * w * Math.sin(ph) + 0.05 * idle), qx(pitch + breath * 2)), qn = qmul(qy(m.look * 0.45), qx(pitch * 0.5 + m.nod * 0.4)), qd = qmul(qmul(qy(m.look), qx(m.nod + limp * 0.45)), qz(limp * 0.35));
  const chain = (i: number, q: Q, from: number) => { const b = out[i]!, a = out[from]!; b.q = q; b.p = add(a.p, turn(a.q, sub(J[i]!, J[from]!))); }; 
  const legs = (len(sub(J[12]!, J[11]!)) + len(sub(J[13]!, J[12]!))) * 1; if (real && w > 0) { const r = beat('root', 3, m.phase, run), hr = spin(beat('hips', 3, m.phase, run), w), cr = spin(beat('chest', 3, m.phase, run), w), top = mix(TOP.walk, TOP.run, run); hp[0] = hips[0] + 0.012 * idle * (1 - w) + r[0]! * legs * w; hp[1] = hips[1] - 0.3 * H * c - 0.006 + (r[1]! - top - mix(0.012, 0.05, run)) * legs * w; hp[2] = hips[2] - 0.08 * H * c + r[2]! * legs * w; const lean = m.lean + 0.5 * c + limp * 0.25; qh = qmul(hr, qx(lean * 0.35)); qc = qmul(cr, qmul(qy(0.05 * idle * (1 - w)), qx(lean + breath * 2))); qs = qmul(spin(beat('chest', 3, m.phase, run).map((x, i) => (x + beat('hips', 3, m.phase, run)[i]!) / 2), w), qx(lean * 0.75 + breath)); }
  out[0]!.p = hp; out[0]!.q = qh; chain(1, qs, 0); chain(2, qc, 1); chain(3, qn, 2); chain(4, qd, 3);
  for (let k = 0; k < 2; k++) {
    const side = Math.sign(J[5 + k * 3]![0]) || 1, a = 5 + k * 3, S = J[a]!, E = J[a + 1]!, W = J[a + 2]!, F = s.ends[k]!, l1 = len(sub(E, S)), l2 = len(sub(W, E)), sh = add(out[2]!.p, turn(qc, sub(S, J[2]!))), swing = Math.sin(ph + (k ? Math.PI : 0)) * w;
    let hand: P3 = [sh[0] + side * 0.075 * H, sh[1] - (l1 + l2) * (0.93 - 0.05 * w), sh[2] + 0.045 * H + 0.17 * H * swing], bend: P3 = [side * 0.5, 0, -1], aim: P3 = [side * 0.05, -1, 0.25];
    if (m.arms === 1) { hand = [side * (0.13 + 0.02 * idle), sh[1] - 0.17 * H, sh[2] + 0.2 * H]; bend = [side, -0.5, -0.3]; aim = [-side * 0.45, -0.1, 1]; }
    if (m.arms === 2 && k === 0) { const h = out[4]!.p; hand = [h[0] + side * 0.1, h[1] + 0.085 * H, h[2] + 0.075 * H]; bend = [side, -0.2, 0.2]; aim = [-side, 0.12, 0.35]; }
    if (m.arms === 3 && k === 1) { hand = [sh[0] - side * 0.02, sh[1] + 0.0, sh[2] + 0.1 * H]; bend = [side * 0.7, -1, 0.3]; aim = [-side * 0.1, 0.5, -1]; }
    if (m.climb > 0) { const up = Math.sin(ph + (k ? Math.PI : 0)); hand = [side * 0.17, sh[1] + (0.1 + 0.11 * up) * H, sh[2] + 0.17 * H]; bend = [side, -1, -0.4]; aim = [0, 0.6, 1]; }
    if (limp > 0) { const L: P3 = [sh[0] + side * 0.21 * H, sh[1] - (l1 + l2) * (k ? 0.45 : 0.62), sh[2] + (k ? 0.1 : -0.02) * H]; hand = [mix(hand[0], L[0], limp), mix(hand[1], L[1], limp), mix(hand[2], L[2], limp)]; aim = [mix(aim[0], side, limp), mix(aim[1], -0.6, limp), mix(aim[2], 0.1, limp)]; }
    const d = sub(hand, sh), far = len(d), top = (l1 + l2) * 0.985; if (far > top) hand = add(sh, [(d[0] * top) / far, (d[1] * top) / far, (d[2] * top) / far]); const el = knee(sh, hand, l1, l2, bend); out[a]!.p = sh; out[a]!.q = arc(sub(E, S), sub(el, sh)); out[a + 1]!.p = el; out[a + 1]!.q = arc(sub(W, E), sub(hand, el)); out[a + 2]!.p = hand; out[a + 2]!.q = arc(sub(F, W), aim);
  }
  for (let k = 0; k < 2; k++) {
    const a = 11 + k * 3, side = Math.sign(J[a]![0]) || 1, T = J[a]!, K = J[a + 1]!, A = J[a + 2]!, l1 = len(sub(K, T)), l2 = len(sub(A, K)), top = add(hp, turn(qh, sub(T, hips))), u = ((m.phase + (k ? 0 : 0.5)) % 1 + 1) % 1, half = 0.6; let z = 0, y = 0, roll = 0; const L = 0.42 * H * clamp(m.speed / 1.4, 0, 1.3);
    if (u < half) { const t = u / half; z = L * (0.5 - t); roll = t > 0.7 ? (t - 0.7) * 2.2 : -0.25 * (1 - t * 3) * (t < 0.33 ? 1 : 0); y = roll > 0 ? roll * 0.12 * H * 0.5 : 0; } else { const t = (u - half) / (1 - half); z = L * (smooth(t) - 0.5); y = 0.075 * H * Math.sin(Math.PI * t) + 0.02 * H * (1 - t); roll = mix(0.66, -0.25, smooth(t)); }
    let an: P3 = [mix(A[0], T[0] + side * 0.02, w * 0.7) + side * 0.05 * c, A[1] + y * w, A[2] + z * w]; roll *= w; let bend: P3 = [side * (0.18 + 0.5 * c), 0, 1];
    if (real && w > 0) { const g = beat('leg', 4, m.phase + (k ? 0.5 : 0), run), far = m.stride! / (mix(WALK.stride, RUN.stride, run)); an = [mix(A[0] + side * 0.05 * c, T[0] + side * (g[0]! + 0.045) * legs * (1 - 0.6 * c), w), A[1] + g[1]! * legs * w * (1 - 0.35 * c), A[2] + g[2]! * far * w]; roll = g[3]! * w * (1 - 0.3 * c); bend = [side * (0.1 + 0.4 * c), 0, 1]; }
    if (m.climb > 0) { const up = Math.sin(ph + (k ? 0 : Math.PI)); an = [side * 0.13, A[1] + (0.12 + 0.11 * up) * H, A[2] + 0.13 * H]; roll = 0.1; bend = [side * 0.5, 0, 1]; }
    if (limp > 0) { const Lm: P3 = [top[0] + side * (k ? 0.1 : 0.05) * H, top[1] - (l1 + l2) * (k ? 0.82 : 0.97), top[2] + (k ? 0.12 : 0.02) * H]; an = [mix(an[0], Lm[0], limp), mix(an[1], Lm[1], limp), mix(an[2], Lm[2], limp)]; roll = mix(roll, 0.6, limp); }
    const d = sub(an, top), far = len(d), most = (l1 + l2) * 0.995; if (far > most) an = add(top, [(d[0] * most) / far, (d[1] * most) / far, (d[2] * most) / far]); const kn = knee(top, an, l1, l2, bend); out[a]!.p = top; out[a]!.q = arc(sub(K, T), sub(kn, top)); out[a + 1]!.p = kn; out[a + 1]!.q = arc(sub(A, K), sub(an, kn)); out[a + 2]!.p = an; out[a + 2]!.q = qx(roll);
  }
  return out;
}
