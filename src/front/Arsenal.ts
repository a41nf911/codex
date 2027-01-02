import { Matrix, Mesh, MeshBuilder, StandardMaterial, Color3, Vector3, type Scene } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { clamp, type Vec3 } from '../core/math';
import type { AudioManager } from '../audio/AudioManager';
import type { EquipmentManager } from '../equipment/EquipmentManager';
import { EQUIPMENT, type EquipmentSpec } from '../equipment/catalog';
import { SCOPE } from '../equipment/models';
import { stepProjectile, type ProjectileState } from '../sim/projectile';
import type { FlameJet } from '../world/FlameJet';
import type { Hail } from '../world/Hail';
import type { Craters } from '../world/Craters';
import type { Pyres } from '../world/Pyres';
import type { Cyclone } from '../world/Cyclone';
import type { BeamManager } from '../world/BeamManager';
import type { Debris } from '../world/Debris';
import type { EffectsManager } from '../world/EffectsManager';
import type { MarkManager } from '../world/MarkManager';
import type { Blaze } from './Blaze';
import type { Ruin } from './Ruin';
import type { TownView } from './TownView';
import { land, type Ray, type Solid, type Town, type Ways } from './plan';
import type { Harm, Side, War } from './War';

/** The weapons of the mode, as places in the catalogue, with what each does to a person, to a wall, and how much is carried. */
export interface Arm { index: number; key: string; harm: number; kind: Harm; force: number; spare: number; /** Wear on masonry: a cell gives way at 100. */ wall: number; /** How far round the hit that wear reaches, in metres. */ gap: number; /** For what goes off: reach of the burst, and of the breach it makes. */ burst?: [number, number]; /** Its own name, where a weapon shares the looks of another, and the finish it wears. */ name?: string; finish?: number; /** Leaves the ground burning: how far round, for how long. */ fire?: [number, number]; /** Brings the whole house down. */ raze?: boolean; /** Throws this many smaller charges about, each with its own burst. */ swarm?: { n: number; burst: [number, number] }; /** Bursts in the air over the mark and showers a circle this wide with splinters. */ shower?: number; /** Drags a wind that throws down whoever stands this near its path, and leaves a whirlwind this wide. */ gale?: [number, number] }
const at = (id: EquipmentSpec['id']) => EQUIPMENT.findIndex((e) => e.id === id);
export const LOADOUT: Arm[] = [
  { index: at('jabal'), key: 'sniper', harm: 135, kind: 'heavy', force: 2.1, spare: 40, wall: 105, gap: 0.35 }, { index: at('barq'), key: 'gun', harm: 38, kind: 'round', force: 0.85, spare: 240, wall: 35, gap: 0.3 }, { index: at('nathr'), key: 'shotgun', harm: 24, kind: 'pellet', force: 1.9, spare: 36, wall: 17, gap: 0.45 }, { index: at('sahm'), key: 'rocket', harm: 400, kind: 'rocket', force: 7, spare: 8, wall: 0, gap: 0, burst: [5.6, 2.3] }, { index: at('wamid'), key: 'laser', harm: 62, kind: 'laser', force: 1.7, spare: 160, wall: 45, gap: 0.35 },
  { index: at('hajar'), key: 'heavy', harm: 230, kind: 'heavy', force: 3.2, spare: 25, wall: 190, gap: 0.75 }, { index: at('shuaa'), key: 'ray', harm: 150, kind: 'laser', force: 1.9, spare: 40, wall: 130, gap: 0.45 },
  { index: at('raad'), key: 'mounted', harm: 52, kind: 'heavy', force: 1.4, spare: 300, wall: 60, gap: 0.45 }, { index: at('zilzal'), key: 'grenades', harm: 230, kind: 'rocket', force: 5, spare: 30, wall: 0, gap: 0, burst: [4.2, 1.5] }, { index: at('burkan'), key: 'demolition', harm: 560, kind: 'rocket', force: 8, spare: 6, wall: 0, gap: 0, burst: [6.8, 3.3] }, { index: at('nayzak'), key: 'mortar', harm: 420, kind: 'rocket', force: 8, spare: 10, wall: 0, gap: 0, burst: [8, 2.7] }, { index: at('saiqa'), key: 'nova', harm: 320, kind: 'laser', force: 5.5, spare: 9, wall: 0, gap: 0, burst: [4.6, 2] }, { index: at('tayf'), key: 'prism', harm: 58, kind: 'laser', force: 1.8, spare: 42, wall: 60, gap: 0.45 },
  { index: at('shihab'), key: 'quick', harm: 25, kind: 'round', force: 0.7, spare: 360, wall: 22, gap: 0.25 }, { index: at('khanjar'), key: 'side', harm: 46, kind: 'round', force: 0.8, spare: 75, wall: 30, gap: 0.25 },
  { index: at('burkan'), key: 'incendiary', name: 'arm_fire', finish: 1, harm: 320, kind: 'rocket', force: 5, spare: 8, wall: 0, gap: 0, burst: [5, 1.6], fire: [4.6, 16] }, { index: at('sahm'), key: 'razer', name: 'arm_raze', finish: 1, harm: 900, kind: 'rocket', force: 9, spare: 5, wall: 0, gap: 0, burst: [10, 4.4], raze: true },
  { index: at('sahm'), key: 'cluster', name: 'arm_cluster', finish: 2, harm: 420, kind: 'rocket', force: 6, spare: 6, wall: 0, gap: 0, burst: [6.4, 2.1], swarm: { n: 18, burst: [4.6, 1.7] } },
  { index: at('tinnin'), key: 'stream', harm: 34, kind: 'laser', force: 0.5, spare: 560, wall: 9, gap: 0.5 },
  // The cluster shell reaches 14.8 m and 4.6 m round each charge; times the root of two is twice the area.
  { index: at('barad'), key: 'airburst', harm: 260, kind: 'rocket', force: 4, spare: 72, wall: 0, gap: 0, burst: [4.4, 1.4], shower: 28.5 },
  { index: at('isar'), key: 'hurricane', harm: 520, kind: 'rocket', force: 8, spare: 20, wall: 0, gap: 0, burst: [9.6, 4.2], gale: [3, 14] },
];
/** The long rifles, whose glass is used further. */
export const LONG = [0, 5, 6, 15, 17, 18, 19, 20];
/** Time between two small charges going off. */
export const BEAT = 0.05;
interface Bomb { p: Vec3; v: Vec3; age: number; m: Mesh; arm: Arm; fuse: number }
interface Flying extends ProjectileState { spec: EquipmentSpec; arm: Arm | null; side: Side | 'me'; trace: Mesh; slug: Mesh | null; prev: Vector3; smoke: number; harm: number; whizzed: boolean; from: Vector3; /** Bursts in the air this far out. */ air: number; /** How far out its wind has reached. */ swept: number }
export interface Tools { town: Town; ways: Ways; view: TownView; war: War; fx: EffectsManager; marks: MarkManager; debris: Debris; beams: BeamManager; jet: FlameJet; hail: Hail; craters: Craters; pyres: Pyres; cyclone: Cyclone; audio: AudioManager; gear: EquipmentManager; ruin: Ruin; blaze: Blaze }

/** What happens after the trigger: flight, what is struck, and bursts that open walls. */
export class Arsenal {
  private flying: Flying[] = []; private traces: Mesh[] = []; private slugs: Mesh[] = []; private tracers: { m: Mesh; t: number }[] = []; private owners = new Map<number, number>(); private bombs: Bomb[] = []; /** Part of the small charges thrown and kept in the air: fewer on phones. */ share = 1; private beat = 0; calm = false;
  /** Tells the game what was struck, for the marks on the screen and for the missions. */
  onHit: ((down: boolean, zone: string) => void) | null = null; onShake: ((k: number) => void) | null = null; onHull: (() => void) | null = null;
  constructor(private scene: Scene, private lib: MaterialLibrary, private x: Tools) { x.town.plan.props.forEach((p, i) => this.owners.set(p.solid, i)); x.hail.onSweep = (q) => { if (x.war.shower(q.from, q.at, q.r)) this.onHit?.(true, 'blast'); }; x.hail.onLand = (p, r, main) => { if (r) this.tear(p, r, main); else x.fx.impact('ground', p, { x: 0, z: 0 }, 0); }; x.cyclone.onPull = (p, r, n) => this.pull(p, r, n); }
  clear() { for (const f of this.flying) { f.trace.setEnabled(false); f.slug?.setEnabled(false); } this.flying = []; this.x.jet.clear(); this.x.hail.clear(); this.x.cyclone.clear(); for (const b of this.bombs) b.m.setEnabled(false); this.bombs = []; for (const t of this.tracers) t.m.setEnabled(false); this.tracers = []; }

  private trace(): Mesh {
    const free = this.traces.find((m) => !m.isEnabled()); if (free) { free.setEnabled(true); return free; } const m = MeshBuilder.CreateCylinder('trace', { height: 1, diameterTop: 0.012, diameterBottom: 0.004, tessellation: 5 }, this.scene); m.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2)); let k = this.scene.getMaterialByName('trace') as StandardMaterial | null; if (!k) { k = new StandardMaterial('trace', this.scene); k.disableLighting = true; k.alpha = 0.6; k.emissiveColor = new Color3(1, 0.82, 0.5); } m.material = k; m.isPickable = false; m.applyFog = false; this.traces.push(m); return m;
  }
  private slug(): Mesh { let m = this.slugs.find((q) => !q.isEnabled()); if (!m) { m = new Geo(6, 30).lathe([[-0.26, 0], [-0.26, 0.02], [-0.02, 0.016], [0.02, 0.036], [0.15, 0.014], [0.165, 0]], 14).mesh('dart', this.scene, this.lib.metal('warhead', '#5d6345', 0.5)); m.isPickable = false; this.slugs.push(m); } m.scaling.setAll(1); m.setEnabled(true); return m; }
  /** Quick streak of someone else's shot. */
  streak(from: Vector3, to: Vec3) { const m = this.trace(), T = new Vector3(to.x, to.y, to.z), d = T.subtract(from), l = d.length(), s = Math.min(l * 0.6, 7); m.position = Vector3.Lerp(from, T, 0.25 + Math.random() * 0.45); m.lookAt(T); m.scaling.set(2.2, 2.2, s); this.tracers.push({ m, t: 0.045 }); }

  /** One pull of the trigger by the player. */
  fire(arm: Arm, eye: Vector3, dir: Vector3, up: Vector3, right: Vector3, loose: number, rnd: () => number) {
    const sp = EQUIPMENT[arm.index]!, n = sp.pellets?.n ?? 1, g = () => rnd() + rnd() + rnd() - 1.5, mouth = this.x.gear.muzzle(); if (sp.laser) { for (let i = 0; i < n; i++) this.beam(arm, sp, eye, dir.add(right.scale(g() * loose + (sp.laser.fan ?? 0) * (i - (n - 1) / 2))).add(up.scale(g() * loose)).normalize(), mouth, i); return; }
    // The town is small, so the shot is laid on whatever the sight rests on and then flies by the usual rules.
    const far = eye.add(dir.scale(220)), seen = this.x.town.cast(eye, far), man = this.x.war.test(eye, far, 'ours'), d = clamp(Math.min(seen?.t ?? 1, man?.t ?? 1) * 220, 4, 220), T = d / sp.shot.speed, aim = eye.add(dir.scale(d)).add(up.scale(0.5 * sp.shot.pull * T * T * (sp.launcher ? 1 : 0.9))), o = sp.launcher ? mouth : eye.add(up.scale(-SCOPE.y)).add(dir.scale(0.3)), rise = this.rise(sp, aim, d, o), line = aim.add(new Vector3(0, rise, 0)).subtract(o).normalize();
    for (let i = 0; i < n; i++) { const c = i ? (sp.pellets?.cone ?? 0) * 1.7 * Math.sqrt(rnd()) : 0, a = rnd() * 6.283, v = line.add(up.scale(g() * loose + Math.sin(a) * c)).add(right.scale(g() * loose + Math.cos(a) * c)).normalize(); this.launch(sp, arm, 'me', o, v); if (rise) this.flying.at(-1)!.air = Vector3.Distance(aim, o) - Math.min(sp.launcher!.air!.ahead, d * 0.1); }
  }
  /** How far above the mark an air burst goes: nothing under the ground, and never through a ceiling. */
  private rise(sp: EquipmentSpec, aim: Vector3, d: number, o: Vector3) {
    const air = sp.launcher?.air; if (!air || this.x.war.player.under) return 0; const want = Math.min(air.rise, d * 0.2), e = this.x.war.player.eye, l = Math.hypot(e.x - aim.x, e.z - aim.z) || 1, q = { x: aim.x + ((e.x - aim.x) / l) * 0.4, y: aim.y + 0.1, z: aim.z + ((e.z - aim.z) / l) * 0.4 }, s = this.x.town.cast(q, { x: q.x, y: q.y + want + 1, z: q.z }); if (s) return 0;
    // From inside a window the lintel is in the way: come in lower.
    for (const k of [1, 0.6, 0.35, 0.18]) { const to = aim.add(new Vector3(0, want * k, 0)); if (!this.x.town.cast(o, Vector3.Lerp(o, to, 0.93))) return want * k; } return 0;
  }
  /** The street is torn open where it is bare; elsewhere the splinter breaks what it lands on. */
  private tear(p: Vector3, r: number, main: boolean) {
    const x = this.x, g = land(p.x, p.z), at = new Vector3(p.x, g + 0.3, p.z); let pit = null; if (p.y - g < 0.8) for (const k of [1, 0.8, 0.62, 0.46, 0.32]) if ((pit = x.craters.add(p.x, p.z, r * k, x.war.player.eye))) break; if (!pit) { const e = x.war.player.eye; if (p.y - g < 0.8 && !x.town.under(p.x, g, p.z) && Math.hypot(p.x - e.x, p.z - e.z) > 4) x.pyres.light(p.x, g, p.z, 0.8); x.fx.impact('ground', p, { x: 0, z: 0 }, 0); if (p.y - g > 2 && !this.calm) x.debris.burst('stone', p, 3, 3, new Vector3(0, 2, 0), 1.2, 0.2); }
    else x.fx.earth(at, Math.min(pit.r, r) * 0.8, [0.35, 0.3, 0.24]); if (!main) return; const eye = x.war.player.eye, d = Math.hypot(p.x - eye.x, p.z - eye.z); if (p.y - g < 0.8) x.marks.ravage(p.x, p.z, 18); x.debris.blow(p.add(new Vector3(0, 0.25, 0)), this.calm ? 5 : 12, 24, 1.4, ['stone'], true); x.audio.boom(p, eye, 6); if (!this.calm) this.onShake?.(clamp(12 / Math.max(d, 8), 0, 1)); for (const s of [...x.town.near(p.x, p.z, 3.4)]) if (s.hp !== undefined && Math.hypot((s.x0 + s.x1) / 2 - p.x, (s.z0 + s.z1) / 2 - p.z) < 4.4) this.wear(s, 200);
  }
  /** The burst in the air, and the splinters on their way down. */
  private overhead(f: Flying, v: Vector3) {
    const p = new Vector3(f.pos.x, f.pos.y, f.pos.z), k = f.spec.launcher!.air!.ahead / (Math.hypot(v.x, v.z) || 1), x = p.x + v.x * k, z = p.z + v.z * k; this.x.fx.blast(p, 3.4, [0.2, 0.19, 0.18], { x: 0.6, z: 0.3 }, this.calm, null, 0.4); this.x.audio.boom(p, this.x.war.player.eye, 5); this.x.beams.flash(p, [1, 0.7, 0.35], 0.12); this.x.war.hear(p, 90, null); if (p.y - land(x, z) < 45) this.x.hail.burst(p, new Vector3(x, this.x.town.floor(x, z, p.y, 0.02, 0.1), z), f.arm!.shower!, this.share, 8.2);
  }
  launch(sp: EquipmentSpec, arm: Arm | null, side: Side | 'me', o: Vector3, d: Vector3) { const s = sp.shot.speed * (side === 'me' ? 1 : 0.55); this.flying.push({ pos: { x: o.x, y: o.y, z: o.z }, vel: { x: d.x * s, y: d.y * s, z: d.z * s }, age: 0, spec: sp, arm, side, trace: this.trace(), slug: sp.launcher ? this.slug() : null, prev: o.clone(), smoke: 0, harm: arm?.harm ?? 60, whizzed: false, from: o.clone(), air: Infinity, swept: 5 }); if (arm?.gale) { this.x.cyclone.wave(o, d, 240, s); this.x.audio.gale(o.add(d.scale(5)), this.x.war.player.eye, 1.3); } if (sp.flame) this.x.jet.add(this.flying.at(-1)!); }
  /** A shell or rocket from the other side. */
  shell(from: Vec3, dir: Vec3, side: Side) { this.launch(EQUIPMENT[LOADOUT[3]!.index]!, null, side, new Vector3(from.x, from.y, from.z), new Vector3(dir.x, dir.y, dir.z)); }

  private beam(arm: Arm, sp: EquipmentSpec, eye: Vector3, d: Vector3, mouth: Vector3, i: number) {
    const far = eye.add(d.scale(260)), s = this.struck(eye, far, 'ours'), end = s ? new Vector3(s.at.x, s.at.y, s.at.z) : far, ray = sp.laser!, tint = ray.tints[i % ray.tints.length]!; this.x.beams.fire(mouth, end, tint, ray.width, ray.charge ? 0.45 : 0.16); if (!i) this.x.beams.flash(mouth, tint, ray.charge ? 0.3 : 0.1); if (!s) return; this.x.beams.boom(end, arm.burst ? 1.5 : 0.35, tint, this.calm); if (arm.burst) this.goOff(s, arm, d, 'me'); else this.land(s, arm, d, arm.harm, null);
  }
  /** Nearest of the walls, the people and the vehicles on a line. */
  private struck(a: Vec3, b: Vec3, side: Side | null) {
    const wall = this.x.town.cast(a, b), man = this.x.war.test(a, b, side); let t = Math.min(wall?.t ?? 2, man?.t ?? 2), hull: ReturnType<War['hulls'][number]['test']> = null; for (const h of this.x.war.hulls) { const k = h.test(a, b); if (k && k.t < t) { t = k.t; hull = k; } } if (t > 1) return null; if (hull) return { hull, wall: null, man: null, at: hull.at, n: hull.n }; if (man && man.t <= t) return { hull: null, wall: null, man, at: man.at, n: null }; return { hull: null, wall: wall!, man: null, at: wall!.at, n: wall!.n };
  }
  private land(s: NonNullable<ReturnType<Arsenal['struck']>>, arm: Arm | null, dir: Vector3, harm: number, by: Side | 'me' | null) {
    const p = new Vector3(s.at.x, s.at.y, s.at.z), me = by === null || by === 'me'; if (s.man) { const down = this.x.war.hit(s.man.s, harm, s.man.zone, { x: dir.x, y: dir.y, z: dir.z }, arm?.force ?? 1, s.at, me ? 'me' : by); if (me) this.onHit?.(down, s.man.zone); return; }
    if (s.hull) { s.hull.hurt(harm, arm?.kind ?? 'round'); this.x.fx.impact('steel', p, { x: 0, z: 0 }, 0); this.x.audio.impact('steel', p, this.x.war.player.eye, 1.3); this.x.debris.burst('ember', p, 3, 3, new Vector3(s.hull.n.x * 2, 2, s.hull.n.z * 2), 0.5, 0.03); if (me) this.onHull?.(); return; }
    if (arm?.key === 'stream') { if (s.wall!.solid) this.wear(s.wall!.solid, 6); } else this.chip(s.wall!, p, dir, harm); if (me && arm?.wall) this.x.ruin.shot(s.wall!.solid, s.at, arm.wall * (harm / arm.harm), arm.gap);
  }
  /** What a round that goes off does where it lands. */
  private goOff(s: ReturnType<Arsenal['struck']>, arm: Arm | null, v: Vector3, side: Side | 'me', at: Vec3 | null = null) {
    const q = s ? s.at : at!, n = s?.n; if (s?.hull) s.hull.hurt(arm?.harm ?? 200, 'rocket'); if (s?.man) this.x.war.hit(s.man.s, 400, 'body', v, 9, s.at, side); const [r, hole] = arm?.burst ?? [5.6, 2]; this.burst(new Vector3(q.x + (n?.x ?? 0) * 0.15, q.y + (n?.y ?? 0) * 0.15, q.z + (n?.z ?? 0) * 0.15), r, 1, side, hole, 1, arm?.key === 'rocket'); if (arm?.raze) this.x.ruin.raze(q); if (arm?.fire) this.x.blaze.light({ x: q.x + (n?.x ?? 0) * 0.5, y: q.y + (n?.y ?? 0) * 0.3, z: q.z + (n?.z ?? 0) * 0.5 }, ...arm.fire); if (arm?.swarm) this.scatter(arm, q, n ?? { x: 0, y: 1, z: 0 }); if (arm?.shower && !this.x.town.under(q.x, q.y, q.z)) { const p = new Vector3(q.x + (n?.x ?? 0) * 0.6, q.y + 1.4, q.z + (n?.z ?? 0) * 0.6); this.x.hail.burst(p, new Vector3(p.x, this.x.town.floor(p.x, p.z, p.y, 0.02, 0.1), p.z), arm.shower, this.share, 8.2); } if (arm?.gale) this.whirl(new Vector3(q.x + (n?.x ?? 0) * 0.8, q.y + (n?.y ?? 0) * 0.5, q.z + (n?.z ?? 0) * 0.8), arm.gale[1]); if (s?.hull && side === 'me') this.onHull?.();
  }
  /** Where a hurricane shell lands: a great crater and the whirlwind over it. Below ground there is no room for one. */
  private whirl(p: Vector3, r: number) {
    const x = this.x; x.cyclone.stop(p); if (x.town.under(p.x, p.y, p.z)) return; const g = land(p.x, p.z); if (p.y - g < 5) { this.tear(new Vector3(p.x, g + 0.1, p.z), 9, true); const turn = Math.random() * 6.283; for (let i = 0; i < 4; i++) { const a = turn + i * 1.57, u = p.x + Math.cos(a) * 10, v = p.z + Math.sin(a) * 10; if (!x.town.under(u, land(u, v), v)) this.tear(new Vector3(u, land(u, v) + 0.1, v), 4.4, false); } }
    x.cyclone.whirl({ x: p.x, y: p.y - g < 5 ? g : p.y, z: p.z }, r); x.audio.gale(p, x.war.player.eye, 3);
  }
  /** The whirlwind pulls: people in the open go up with it, boxes break, and the first pull opens the walls higher up. */
  private pull(p: Vec3, r: number, nth: number) {
    const x = this.x, at = new Vector3(p.x, p.y, p.z); if (x.war.shower({ x: p.x, y: p.y + 2.2, z: p.z }, at, r, 1.1)) this.onHit?.(true, 'blast'); for (const s of [...x.town.near(p.x, p.z, r * 0.7)]) if (s.hp !== undefined && s.y0 < p.y + 4 && Math.hypot((s.x0 + s.x1) / 2 - p.x, (s.z0 + s.z1) / 2 - p.z) < r * 0.7) this.wear(s, 90); if (!nth) x.ruin.burst(at.add(new Vector3(0, 4.6, 0)), 3.6); x.debris.blow(at.add(new Vector3(0, 0.4, 0)), Math.round((this.calm ? 4 : 10) * this.share), 20, 1.3, ['stone'], true); const e = x.war.player.eye; if (!this.calm) this.onShake?.(clamp(6 / Math.max(Math.hypot(p.x - e.x, p.z - e.z), 8), 0, 0.6) / (nth + 1));
  }
  /** Throws small charges out over the ground round a hit, away from what was struck. */
  private scatter(arm: Arm, q: Vec3, n: Vec3) {
    const s = arm.swarm!, k = Math.min(Math.round(s.n * this.share), Math.round(54 * this.share) - this.bombs.length), turn = Math.random() * 6.283; for (let i = 0; i < k; i++) { const a = turn + i * 2.39996, d = 2.2 + 7.6 * Math.sqrt((i + 0.6) / s.n); const m = this.slug(); m.scaling.setAll(0.75); this.bombs.push({ p: { x: q.x + n.x * 0.5, y: q.y + n.y * 0.5 + 0.5, z: q.z + n.z * 0.5 }, v: { x: Math.cos(a) * d + n.x * 4, y: 6.5 + Math.random() * 4.5, z: Math.sin(a) * d + n.z * 4 }, age: 0, m, arm, fuse: 0 }); }
  }
  /** Their fall. They go off one after another, never two in one moment, so a phone keeps up. */
  private rain(dt: number) {
    this.beat -= dt; if (!this.bombs.length) return; for (const b of this.bombs) {
      b.age += dt; if (b.fuse) { b.fuse += dt; continue; } const a = { ...b.p }; b.v.y -= 15 * dt; b.p = { x: a.x + b.v.x * dt, y: a.y + b.v.y * dt, z: a.z + b.v.z * dt }; const s = this.struck(a, b.p, 'ours'); if (s || b.age > 4) { if (s) b.p = { x: s.at.x + (s.n?.x ?? 0) * 0.15, y: s.at.y + (s.n?.y ?? 0) * 0.15, z: s.at.z + (s.n?.z ?? 0) * 0.15 }; b.fuse = 0.001; }
      b.m.position.set(b.p.x, b.p.y, b.p.z); if (!b.fuse) b.m.lookAt(new Vector3(b.p.x + b.v.x, b.p.y + b.v.y, b.p.z + b.v.z));
    }
    if (this.beat > 0) return; const i = this.bombs.findIndex((b) => b.fuse > 0); if (i < 0) return; this.beat = BEAT; const b = this.bombs.splice(i, 1)[0]!, [r, hole] = b.arm.swarm!.burst; b.m.setEnabled(false); this.burst(new Vector3(b.p.x, b.p.y, b.p.z), r, 0.9, 'me', hole, 0.45);
  }
  /** Dust, splinters and a mark where a round struck. */
  chip(w: Ray, p: Vector3, dir: Vector3, harm: number, quiet = false) {
    const x = this.x, n = new Vector3(w.n.x, w.n.y, w.n.z), eye = x.war.player.eye, d = Math.hypot(p.x - eye.x, p.z - eye.z), wind = { x: 0, z: 0 }; if (d > 70) return; if (w.mat === 'ground' || w.mat === 'soil' || w.mat === 'sack' || w.mat === 'rubble') { x.fx.impact('ground', p, wind, 0); if (!quiet) x.audio.impact('ground', p, eye); } else if (w.mat === 'rust' || w.mat === 'armour') { x.fx.impact('steel', p, wind, 0); if (!quiet) x.audio.impact('steel', p, eye, 0.7); } else if (w.mat === 'planks') { x.fx.impact('block', p, wind, 0); if (!quiet) { x.audio.impact('block', p, eye); x.debris.burst('wood', p, 3, 2.4, n.scale(2), 0.7, 0.04); } }
    else { x.fx.impact('rock', p, wind, 0); if (!quiet) { x.audio.impact('rock', p, eye); if (Math.random() < 0.22) x.audio.ricochet(p, dir.subtract(n.scale(2 * Vector3.Dot(dir, n))), eye); if (d < 30) x.debris.burst('stone', p, 3, 2.6, n.scale(2.4), 0.8, 0.04); } }
    if (w.mat !== 'soil' && d < 45) x.marks.pit(p, w.n, 0.07 + Math.min(0.16, harm * 0.0011)); if (w.solid) this.wear(w.solid, harm);
  }
  /** Fire at the foot of boxes, drums and sacks. */
  scorch(x: number, z: number, harm: number) { for (const s of [...this.x.town.near(x, z, 0.8)]) if (s.hp !== undefined && s.y0 < 1 && x > s.x0 - 0.8 && x < s.x1 + 0.8 && z > s.z0 - 0.8 && z < s.z1 + 0.8) this.wear(s, harm); }
  /** Boxes, drums and sacks give way after enough hits. */
  private wear(s: Solid, harm: number) {
    if (s.hp === undefined || !s.live) return; s.hp -= harm; if (s.hp > 0) return; s.live = false; const i = this.owners.get(s.id); if (i === undefined) return; this.x.view.prop(i, false); const p = new Vector3((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2), k = this.x.town.plan.props[i]!.kind; this.x.ways.refresh(s.x0 - 1, s.z0 - 1, s.x1 + 1, s.z1 + 1); this.x.debris.burst(k === 'crate' ? 'wood' : k === 'bags' ? 'stone' : 'paint', p, 16, 4, new Vector3(0, 3, 0), 1.5, 0.4); this.x.fx.impact('ground', p, { x: 0, z: 0 }, 0); if (k === 'drum') this.burst(p, 4.4, 0.75, 'me');
  }
  /** Something heavy lost the roof under it and broke up on the way down. */
  fell(i: number) { const p = this.x.town.plan.props[i]!, s = this.x.town.plan.solids[p.solid]!; if (!s.live) return; s.live = false; this.x.view.prop(i, false); const q = new Vector3(p.x, p.y, p.z); this.x.debris.burst('stone', q, 10, 2.5, Vector3.Zero(), 2, 0.6); this.x.debris.burst('shardblock', q, 4, 1.5, Vector3.Zero(), 0.8, 0.5); this.x.audio.thud(q, this.x.war.player.eye, true); }
  /** Boom, light, holes in walls, and harm to everyone near. */
  burst(p: Vector3, r: number, power: number, by: Side | 'me' | null, holes = r * 0.3, share = 1, rich = false) {
    const x = this.x, eye = x.war.player.eye, d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), under = x.town.under(p.x, p.y, p.z); x.fx.blast(p, r * 0.62, null, { x: 0.6, z: 0.3 }, this.calm, null, share, rich); x.audio.boom(p, eye, r * 1.1); if (!this.calm) this.onShake?.(clamp((r * 3.4) / Math.max(d, 4), 0, 1.4));
    if (!under) { if (p.y - land(p.x, p.z) < 1.8) x.marks.scorch(p.x, p.z, r * 0.42); if (holes > 0) x.ruin.burst(p, holes); } x.debris.blow(p, Math.round(22 * share), 9 + r * 2, 1.1 + r * 0.14, ['stone'], this.calm);
    for (const s of [...x.town.near(p.x, p.z, r * 0.7)]) if (s.hp !== undefined) { const q = Math.hypot((s.x0 + s.x1) / 2 - p.x, (s.y0 + s.y1) / 2 - p.y, (s.z0 + s.z1) / 2 - p.z); if (q < r * 0.75) this.wear(s, 260 * (1.1 - q / r)); }
    const n = x.war.blast(p, r, power, by); if (by === 'me' && n) this.onHit?.(true, 'blast');
  }
  private lick = 0;
  update(dt: number) {
    this.lick -= dt; this.rain(dt);
    for (const t of this.tracers) if ((t.t -= dt) <= 0) t.m.setEnabled(false); this.tracers = this.tracers.filter((t) => t.t > 0); const eye = this.x.war.player.eye;
    for (const f of this.flying) {
      const a = { ...f.pos }; let left = Math.min(dt, 0.1); while (left > 0) { stepProjectile(f, f.spec.shot, { x: 0, z: 0 }, Math.min(left, 1 / 120)); left -= 1 / 120; }
      // The burst in the air comes exactly where it was laid, however long the frame.
      const out = Math.hypot(f.pos.x - f.from.x, f.pos.y - f.from.y, f.pos.z - f.from.z); if (out > f.air) { const was = Math.hypot(a.x - f.from.x, a.y - f.from.y, a.z - f.from.z), k = clamp((f.air - was) / (out - was || 1), 0, 1); f.pos = { x: a.x + (f.pos.x - a.x) * k, y: a.y + (f.pos.y - a.y) * k, z: a.z + (f.pos.z - a.z) * k }; } const s = this.struck(a, f.pos, f.side === 'army' ? 'army' : 'ours'), v = new Vector3(f.vel.x, f.vel.y, f.vel.z).normalize();
      if (f.arm?.gale && f.side === 'me') { const o = f.from, e = s ? s.at : f.pos, q = Math.hypot(e.x - o.x, e.y - o.y, e.z - o.z), was = f.swept; if (q > was) { f.swept = q; const v = { x: (e.x - o.x) / q, y: (e.y - o.y) / q, z: (e.z - o.z) / q }; if (this.x.war.gust(o, v, was, q, f.arm.gale[0])) this.onHit?.(true, 'blast'); } }
      // A rocket at the player's chest goes off as well.
      const me = f.side === 'army' && !this.x.war.player.hidden && f.spec.launcher && Math.hypot(f.pos.x - eye.x, f.pos.y - eye.y, f.pos.z - eye.z) < 1.1;
      if (!s && out > f.air) { f.trace.setEnabled(false); f.slug?.setEnabled(false); f.age = 99; this.overhead(f, v); continue; }
      if (s || me || f.age > 5) { if (f.spec.flame && s) { f.pos = { ...s.at }; if (this.lick <= 0) { this.lick = 0.2; const n = s.n; this.x.blaze.light({ x: s.at.x + (n?.x ?? 0) * 0.5, y: s.at.y + (n?.y ?? 0) * 0.3, z: s.at.z + (n?.z ?? 0) * 0.5 }, ...f.spec.flame.fire); if (s.at.y - land(s.at.x, s.at.z) < 1.8) this.x.marks.scorch(s.at.x, s.at.z, 0.8); } } f.trace.setEnabled(false); f.slug?.setEnabled(false); f.age = 99; if (f.spec.launcher && (s || me)) this.goOff(s, f.arm, v, f.side, f.pos); else if (s) this.land(s, f.arm, v, f.harm * (f.spec.pellets ? clamp(1.25 - f.age * 6, 0.3, 1) : 1), f.side); continue; }
      const p = new Vector3(f.pos.x, f.pos.y, f.pos.z); f.trace.position.copyFrom(p); f.trace.lookAt(p.add(v)); f.trace.setEnabled(f.age > 0.012 && !f.spec.launcher && !f.spec.flame); const w = 1.4 + Vector3.Distance(p, new Vector3(eye.x, eye.y, eye.z)) * 0.03; f.trace.scaling.set(w, w, 1.8); if (f.slug) { f.slug.position.copyFrom(p); f.slug.lookAt(p.add(v)); if ((f.smoke -= dt) <= 0) { f.smoke = 0.02; this.x.fx.smoke(p, f.arm?.raze ? 2.3 : 1.5, v); if (f.arm?.fire) this.x.debris.burst('ember', p, 1, 1, Vector3.Zero(), 0.8, 0.05); } }
    }
    this.flying = this.flying.filter((f) => f.age < 50);
  }
}
