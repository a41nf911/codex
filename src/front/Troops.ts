import { Color3, Mesh, PBRMaterial, Quaternion, Vector3, type Scene } from '../engine/babylon';
import { clamp, damp, lerp, type Vec3 } from '../core/math';
import { blank, qmul, qx, qy, turn, type BonePose, type P3, type Q } from '../sim/pose';
import { bodyMesh, coatMaterial, heroMaterial, loosen, Puppet, unpack, type PackedBody } from '../world/Puppet';
import { probe } from './bake';
import { box, Buf, type Bufs } from './build';
import { poseSoldier, type Fighter, type Held } from './hold';
import { probes } from './light';
import type { Town } from './plan';
import type { Part, Soldier, War, Zone } from './War';

/** Which bones leave together. */
export const PIECES: readonly (readonly number[])[] = [[0, 1, 2, 3], [4], [5, 6, 7], [8, 9, 10], [11, 12, 13], [14, 15, 16]];
const BY: Record<Zone, number[]> = { head: [1], body: [0], arm: [2, 3], leg: [4, 5] };
interface Suit { body: Puppet; torn: Puppet; gun: Mesh; light: { v: number }; for: Soldier | null; pose: BonePose[]; loose: BonePose[]; held: Held; drop: { p: Vec3; v: Vec3; q: Quaternion; w: number; still: boolean } | null; tick: number }
type Pack = PackedBody & Fighter;
/** The finely made soldier, and his lighter self for a distance. */
export interface Hero { near: Pack; far: Pack }
/** Which of the looks he takes. */
const HERO = 0;

/** Plain dark shape carried by the soldiers. Only an outline to be read from afar. */
function toy(role: string): Bufs {
  const b: Bufs = {}, k: P3 = [0.045, 0.047, 0.05], long = role === 'sniper' ? 0.72 : role === 'gunner' || role === 'support' ? 0.62 : 0.46, o = { a: 1 }; if (role === 'rocket') { box(b, 'dark', [-0.045, -0.03, -0.42], [0.045, 0.06, 0.62], [0.1, 0.11, 0.075], null, o); box(b, 'dark', [-0.07, -0.05, 0.62], [0.07, 0.085, 0.86], [0.12, 0.13, 0.09], null, o); box(b, 'dark', [-0.02, -0.14, -0.06], [0.02, -0.03, -0.02], k, null, o); box(b, 'dark', [-0.02, -0.13, 0.25], [0.02, -0.03, 0.29], k, null, o); return b; }
  box(b, 'dark', [-0.026, -0.05, -0.08], [0.026, 0.035, 0.24], k, null, o); box(b, 'dark', [-0.022, -0.05, 0.24], [0.022, 0.02, 0.42], [0.07, 0.066, 0.055], null, o); box(b, 'dark', [-0.009, -0.009, 0.42], [0.009, 0.009, long + 0.1], k, null, o); box(b, 'dark', [-0.02, -0.095, -0.34], [0.02, 0.01, -0.08], [0.07, 0.066, 0.055], null, o); box(b, 'dark', [-0.018, -0.15, -0.07], [0.018, -0.05, -0.025], k, null, o); if (role === 'gunner' || role === 'support') box(b, 'dark', [-0.05, -0.17, 0.06], [0.05, -0.05, 0.16], [0.075, 0.08, 0.06], null, o); else box(b, 'dark', [-0.014, -0.2, 0.07], [0.014, -0.05, 0.13], k, null, o); box(b, 'dark', [-0.012, 0.035, 0.0], [0.012, 0.075, role === 'sniper' ? 0.2 : 0.07], k, null, o); return b;
}
/** Puts the soldiers of both sides on the screen: walking, aiming, falling, and coming apart. */
export class Troops {
  readonly casters: Mesh[] = []; private suits: Suit[] = []; private src: Mesh[] = []; private cut: Mesh[] = []; private shapes: Pack[] = []; private guns = new Map<string, Mesh>(); /** Blood and loose parts may be shown. */ gore = true;
  onBleed: ((at: Vector3, dir: Vector3, size: number) => void) | null = null; onStain: ((x: number, y: number, z: number, r: number) => void) | null = null; onDrop: ((at: Vector3, heavy: boolean) => void) | null = null;
  constructor(private scene: Scene, private town: Town, private war: War) {}
  private hero: PBRMaterial | null = null; private light: Mesh | null = null;
  load(pack: Pack[], count: number, hero?: Hero) {
    this.shapes = pack; const mat = coatMaterial('coat:soldier', this.scene, 'weave'); pack.forEach((p, i) => { const raw = unpack(p), m = bodyMesh(`fighter:${i}`, this.scene, raw, mat), t = bodyMesh(`fighterTorn:${i}`, this.scene, loosen(raw, PIECES), mat); m.setEnabled(false); t.setEnabled(false); this.src.push(m); this.cut.push(t); });
    if (hero) { const near = unpack(hero.near), far = unpack(hero.far), skin = (this.hero = heroMaterial('coat:hero', this.scene)); this.src[HERO]!.dispose(); this.cut[HERO]!.dispose(); const m = (this.src[HERO] = bodyMesh('hero', this.scene, near, skin)), f = (this.light = bodyMesh('hero:far', this.scene, far, skin)), t = (this.cut[HERO] = bodyMesh('hero:torn', this.scene, loosen(far, PIECES, hero.far.white), skin)); for (const x of [m, f, t]) x.setEnabled(false); }
    for (let i = 0; i < count; i++) this.suits.push(this.suit(i % 4, i));
  }
  private suit(look: number, i: number): Suit {
    const s = this.shapes[look]!, light = { v: 1 }, own = look === HERO && this.hero, coat = own ? (own.clone(`coat:soldier${i}`) as PBRMaterial) : coatMaterial(`coat:soldier${i}`, this.scene, look > 1 ? 'weave' : 'camo'), body = new Puppet(`soldier${i}`, this.scene, this.src[look]!, s.joints, 2.2), torn = new Puppet(`pieces${i}`, this.scene, this.cut[look]!, s.joints, 9); body.mesh.material = torn.mesh.material = coat; if (own && this.light) { body.lighten(this.light); body.far!.material = coat; body.far!.receiveShadows = true; } probes.set(coat, light); body.mesh.receiveShadows = torn.mesh.receiveShadows = true; const gun = this.gun('patrol').clone(`held${i}`), gm = this.gunSkin.clone(`gunSkin${i}`) as PBRMaterial; probes.set(gm, light); gun.material = gm; gun.rotationQuaternion = new Quaternion(); gun.setEnabled(false); this.casters.push(body.mesh); if (body.far) this.casters.push(body.far); return { body, torn, gun, light, for: null, pose: blank(17), loose: blank(17), held: { p: [0, 0, 0], q: [0, 0, 0, 1] }, drop: null, tick: i };
  }
  private skin: PBRMaterial | null = null; private get gunSkin() { if (!this.skin) { this.skin = new PBRMaterial('gunSkin', this.scene); this.skin.albedoColor = Color3.White(); this.skin.metallic = 0.3; this.skin.roughness = 0.68; } return this.skin; }
  private gun(role: string) { let m = this.guns.get(role); if (!m) { const all = new Buf(); for (const b of Object.values(toy(role))) all.add(b); m = new Mesh(`gun:${role}`, this.scene); all.data().applyToMesh(m); m.hasVertexAlpha = false; m.isPickable = false; m.setEnabled(false); this.guns.set(role, m); } return m; }
  clear() { for (const s of this.suits) this.free(s); }
  private free(s: Suit) { s.for = null; s.drop = null; s.body.mesh.setEnabled(false); s.torn.mesh.setEnabled(false); s.gun.setEnabled(false); }
  private lookOf = (s: Suit) => this.src.findIndex((m) => m.geometry === s.body.mesh.geometry);
  /** A suit that fits, taken from the oldest of the fallen if all are worn. */
  private dress(m: Soldier): Suit | null {
    const fit = this.suits.filter((s) => this.lookOf(s) === m.look); let s = fit.find((q) => !q.for) ?? fit.filter((q) => q.for!.down && q.for!.settled).sort((a, b) => a.for!.downAt - b.for!.downAt)[0]; if (!s) { if (this.suits.length >= 30) return null; s = this.suit(m.look, this.suits.length); this.suits.push(s); this.onSuit?.(s.body.mesh); if (s.body.far) this.onSuit?.(s.body.far); } this.free(s); s.for = m; s.body.gone.clear(); s.torn.gone.clear(); const g = this.gun(m.role); if (s.gun.geometry !== g.geometry) g.geometry!.applyToMesh(s.gun); s.gun.setEnabled(true); s.body.mesh.setEnabled(true); return s;
  }
  /** The ground under someone who has fallen is gone: they go on falling. */
  wake(m: Soldier) { const s = this.suitOf(m); if (!s) return; m.settled = false; m.vel.y = 0; for (const p of m.parts) if (p) p.still = false; if (s.drop) s.drop.still = false; }
  onSuit: ((m: Mesh) => void) | null = null;
  suitOf(m: Soldier) { return this.suits.find((s) => s.for === m); }

  private frame(m: Soldier): Q { return qmul(qy(m.yaw + m.spin), qx(m.tip * 1.5)); }
  private world(m: Soldier, p: P3): P3 { const lift = 0.13 * Math.abs(m.tip), r = turn(this.frame(m), p); return [m.p.x + r[0], m.p.y + lift + r[1], m.p.z + r[2]]; }
  update(dt: number, eye: Vec3, zoom = 1) {
    const war = this.war; for (const s of this.suits) if (s.for && (!war.men.includes(s.for) || s.for.away)) this.free(s);
    for (const m of war.men) {
      if (m.away) continue; const s = this.suits.find((q) => q.for === m) ?? (m.settled ? null : this.dress(m)); if (!s) continue; if (m.down) { if (!m.settled || s.drop && !s.drop.still || m.parts.some((p) => p && !p.still)) this.fall(m, s, dt); else continue; }
      const far = Math.hypot(m.p.x - eye.x, m.p.z - eye.z); s.tick++; s.body.near(far < 16 * zoom); if (!m.down && far > 45 && s.tick % 2) { s.body.mesh.position.set(m.p.x, m.p.y, m.p.z); continue; }
      if (s.tick % 9 === 0 || dt === 0) s.light.v = m.p.y < -0.6 ? probe(this.town, m.p.x, m.p.y + 1, m.p.z) : lerp(s.light.v, probe(this.town, m.p.x, m.p.y + 1.1, m.p.z), dt ? 0.5 : 1); this.show(m, s);
    }
  }
  private show(m: Soldier, s: Suit) {
    const shape = this.shapes[m.look]!; poseSoldier(shape, m.move, m.bear, s.pose, s.held); s.body.apply(s.pose); const q = this.frame(m), mesh = s.body.mesh; mesh.rotationQuaternion!.set(q[0], q[1], q[2], q[3]); mesh.position.set(m.p.x, m.p.y + 0.13 * Math.abs(m.tip), m.p.z);
    if (!s.drop) { const w = this.world(m, s.held.p), r = qmul(q, s.held.q); s.gun.position.set(w[0], w[1], w[2]); s.gun.rotationQuaternion!.set(r[0], r[1], r[2], r[3]); s.gun.setEnabled(m.move.climb === 0); }
  }
  /** Where the muzzle of a soldier's weapon is. */
  muzzle(m: Soldier): Vector3 | null { const s = this.suitOf(m); if (!s) return null; const w = turn(qmul(this.frame(m), s.held.q), [0, 0, 0.62]), h = this.world(m, s.held.p); return new Vector3(h[0] + w[0], h[1] + w[1], h[2] + w[2]); }

  /* ----- falling ----- */
  /** Called as someone is struck down: lets the weapon go and, for the heaviest blows, breaks the body up. */
  strike(m: Soldier, dir: Vec3, force: number, at: Vec3, zone: Zone, apart: boolean) {
    const d = new Vector3(dir.x, dir.y, dir.z), a = new Vector3(at.x, at.y, at.z); if (this.gore) this.onBleed?.(a, d, apart ? 2.4 : 0.35 + Math.min(4, force) * 0.28); if (!m.down) return; const s = this.suitOf(m); if (!s) return;
    const w = this.world(m, s.held.p), q = qmul(this.frame(m), s.held.q); s.drop = { p: { x: w[0], y: w[1], z: w[2] }, v: { x: m.vel.x * 0.6 + dir.x, y: 1 + force * 0.4, z: m.vel.z * 0.6 + dir.z }, q: new Quaternion(q[0], q[1], q[2], q[3]), w: 3 + force, still: false }; if (this.gore) m.bleed = 0.5;
    if (!this.gore || (force < 2 && zone !== 'head') || force < 1.6) return; const off = apart ? PIECES.map((_, i) => i) : zone === 'body' ? (force > 3.2 ? [2 + (m.id % 4), 2 + ((m.id + 2) % 4)] : []) : [BY[zone][m.id % BY[zone].length]!]; if (off.length) this.tear(m, s, off, d, a, force, apart);
  }
  private rng = 1; private r() { this.rng = (this.rng * 16807) % 2147483647; return this.rng / 2147483647; }
  private tear(m: Soldier, s: Suit, off: number[], dir: Vector3, from: Vector3, force: number, apart: boolean) {
    const f = this.frame(m), R = () => this.r() * 2 - 1; m.parts = PIECES.map(() => null); s.loose.forEach((o, i) => { const p = s.pose[i]!; o.p = this.world(m, p.p); o.q = qmul(f, p.q); });
    PIECES.forEach((bones, i) => { if (!off.includes(i)) { for (const b of bones) s.torn.gone.add(b); return; } if (!apart) for (const b of bones) { s.body.gone.add(b); m.gone.add(b); } const c = this.rest(s, i), away = new Vector3(c[0] - from.x, c[1] - from.y + 0.2, c[2] - from.z).normalize(), k = 0.8 + Math.min(force, 9) * (apart ? 0.72 : 0.5), heavy = i === 0 ? 0.55 : 1; m.parts[i] = { c, v: [(away.x + dir.x * 0.8 + R() * 0.6) * k * heavy, (1.7 + this.r() * 2.4 + (apart ? 1.6 : 0)) * heavy, (away.z + dir.z * 0.8 + R() * 0.6) * k * heavy], w: [R() * 11 * heavy, R() * 8 * heavy, R() * 11 * heavy], q: [0, 0, 0, 1], r: i === 0 ? 0.15 : i === 1 ? 0.11 : 0.06, still: false }; });
    s.torn.mesh.setEnabled(true); s.torn.mesh.position.setAll(0); s.torn.mesh.rotationQuaternion!.set(0, 0, 0, 1); if (apart) { s.body.mesh.setEnabled(false); m.settled = true; } this.fly(m, s, 0);
  }
  private rest(s: Suit, part: number): P3 { const c: P3 = [0, 0, 0], l = PIECES[part]!; for (const q of l) for (let k = 0; k < 3; k++) c[k as 0] += s.loose[q]!.p[k]! / l.length; return c; }
  /** Loose pieces tumble, bounce once and lie still. */
  private fly(m: Soldier, s: Suit, dt: number) {
    m.parts.forEach((p, i) => { if (!p || p.still) return; this.tumble(p, dt, i); });
    s.torn.apply(s.loose.map((o, i) => { const at = PIECES.findIndex((l) => l.includes(i)), p = m.parts[at]; if (!p) return o; const c = this.rest(s, at), r = turn(p.q, [o.p[0] - c[0], o.p[1] - c[1], o.p[2] - c[2]]); return { p: [p.c[0] + r[0], p.c[1] + r[1], p.c[2] + r[2]], q: qmul(p.q, o.q) }; }));
  }
  private spill = 0;
  private tumble(p: Part, dt: number, i: number) {
    p.v[1] -= 9.8 * dt; for (let k = 0; k < 3; k++) p.c[k as 0] += p.v[k]! * dt; const w = Math.hypot(...p.w), a = w * dt; if (a > 1e-5) { const h = Math.sin(a / 2) / w; p.q = qmul([p.w[0] * h, p.w[1] * h, p.w[2] * h, Math.cos(a / 2)], p.q); const n = Math.hypot(...p.q); p.q = p.q.map((x) => x / n) as Q; }
    const g = this.town.floor(p.c[0], p.c[2], p.c[1], 0.05) + p.r; if (p.c[1] < g) { const hit = -p.v[1]; p.c[1] = g; if (hit < 1.1 && Math.hypot(p.v[0], p.v[2]) < 0.8) { p.still = true; this.onStain?.(p.c[0], g - p.r, p.c[2], i < 2 ? 0.55 : 0.3); return; } p.v = [p.v[0] * 0.5, hit * (hit > 1.4 ? 0.24 : 0), p.v[2] * 0.5]; p.w = p.w.map((x) => x * 0.42) as P3; if (hit > 2.5) this.onDrop?.(new Vector3(...p.c), i === 0); }
    else { const o = { x: p.c[0], y: p.c[1] - 0.05, z: p.c[2] }, x = o.x, z = o.z; this.town.push(o, 0.08, 0.1, 0); if (o.x !== x || o.z !== z) { p.v[0] *= -0.3; p.v[2] *= -0.3; p.c[0] = o.x; p.c[2] = o.z; } if ((this.spill -= dt) <= 0 && p.v[1] > -4) { this.spill = 0.05; this.onBleed?.(new Vector3(...p.c), new Vector3(0, -0.2, 0), 0.2); } }
  }
  /** Knees give first, then the body goes over; a burst throws it instead. */
  private fall(m: Soldier, s: Suit, dt: number) {
    if (m.parts.length) this.fly(m, s, dt); const d = s.drop; if (d && !d.still) { d.v.y -= 9.8 * dt; d.p.x += d.v.x * dt; d.p.y += d.v.y * dt; d.p.z += d.v.z * dt; const f = this.town.floor(d.p.x, d.p.z, d.p.y, 0.05) + 0.045; d.q = Quaternion.RotationAxis(new Vector3(1, 0.3, 0.2).normalize(), d.w * dt).multiply(d.q); if (d.p.y < f) { d.p.y = f; this.onDrop?.(new Vector3(d.p.x, d.p.y, d.p.z), false); d.still = true; const e = d.q.toEulerAngles(); Quaternion.RotationYawPitchRollToRef(e.y, 0, Math.PI / 2, d.q); } s.gun.position.set(d.p.x, d.p.y, d.p.z); s.gun.rotationQuaternion!.copyFrom(d.q); } if (m.settled) return;
    const v = m.move; v.t += dt; v.speed = damp(v.speed, 0, 6, dt); v.climb = 0; v.limp = Math.min(1, v.limp + dt * (m.blown ? 6 : 2.7)); v.crouch = damp(v.crouch, m.blown ? 0.2 : 0.55 * (1 - Math.abs(m.tip)), 6, dt); v.nod = damp(v.nod, m.tipTo > 0 ? 0.5 : -0.3, 4, dt); m.bear.ready = damp(m.bear.ready, 0, 9, dt); const was = Math.abs(m.tip), air = m.p.y > this.town.floor(m.p.x, m.p.z, m.p.y, 0.1) + 0.06;
    // Slow to tip, then fast, like something heavy.
    m.tip = m.tipTo * Math.min(1, was + dt * (m.blown ? 2.6 : 0.4 + was * 4.6)); m.spin += m.spinV * dt; m.vel.y -= 9.8 * dt; m.p.x += m.vel.x * dt; m.p.y += m.vel.y * dt; m.p.z += m.vel.z * dt; this.town.push(m.p, 0.25, 0.6, 0.3); const f = this.town.floor(m.p.x, m.p.z, m.p.y, 0.1); if (m.p.y <= f) { if (m.vel.y < -3 || (was < 1 && Math.abs(m.tip) >= 1)) { this.war.on.thud(m); } m.p.y = f; m.vel.y = 0; const k = Math.exp(-dt * (2 + 5 * Math.abs(m.tip))); m.vel.x *= k; m.vel.z *= k; m.spinV *= k; }
    if (m.bleed > 0 && (m.bleed -= dt) <= 0) m.bleed = 0; if (Math.abs(m.tip) >= 1 && !air && Math.hypot(m.vel.x, m.vel.z) < 0.05 && v.limp >= 1) { m.settled = true; if (this.gore) this.onStain?.(m.p.x + Math.sin(m.yaw + m.spin) * m.tipTo * 1.05, m.p.y, m.p.z + Math.cos(m.yaw + m.spin) * m.tipTo * 1.05, 0.55 + clamp(this.r(), 0, 0.4)); }
  }
}
