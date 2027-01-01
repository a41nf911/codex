import { Matrix, Quaternion, Vector3, type FreeCamera, type Mesh, type Scene } from '../engine/babylon';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { blank, poseMan, qx, type BonePose, type ManMove, type P3 } from '../sim/pose';
import { bodyMesh, figureMaterial, Puppet, unpack, type PackedBody } from '../world/Puppet';
import { VIEW_LAYER, type EquipmentModel } from '../equipment/models';
import type { EquipmentSpec } from '../equipment/catalog';
import { reach, type Fighter, type Grip } from './hold';
import { DEEP } from './plan';
import type { Walker } from './Walker';

/** Where the front hand rests on each piece of equipment: height and distance ahead, and how far it wraps round. */
const FORE: Partial<Record<EquipmentSpec['id'], P3>> = { jabal: [0.034, -0.058, 0.25], hajar: [0.034, -0.062, 0.28], barq: [0.034, -0.044, 0.25], nathr: [0.034, -0.042, 0.27], sahm: [0.034, -0.077, 0.16], burkan: [0.034, -0.082, 0.16], wamid: [0.034, -0.047, 0.2], shuaa: [0.034, -0.054, 0.25], khanjar: [0.03, -0.095, 0.0], zilzal: [0.034, -0.06, 0.2], nayzak: [0.03, -0.07, 0.06] };
type Pack = PackedBody & Fighter;
const V = new Vector3(), INV = new Matrix();

/** The player's own arms and legs: hands on the weapon, on the rungs and on the wall being climbed. */
export class Self {
  private arms: Puppet; private legs: Puppet; private pose: BonePose[] = blank(17); private low: BonePose[] = blank(17); private shape: Pack; private shapeLow: Pack; private move: ManMove = { speed: 0, phase: 0, crouch: 0, lean: 0, look: 0, nod: 0, t: 0, arms: 0, climb: 0, limp: 0, odd: 0 }; private hold = 1; private plant = 0; private t = 0;
  constructor(scene: Scene, private camera: FreeCamera, arms: Pack, body: Pack) {
    this.shape = arms; this.shapeLow = body; const make = (n: string, p: Pack, picture: string) => { const coat = figureMaterial(`coat:self:${n}`, scene, picture), m = bodyMesh(`self:${n}`, scene, unpack(p), coat), q = new Puppet(`self${n}`, scene, m, p.joints, 3); m.setEnabled(false); q.mesh.material = coat; q.mesh.layerMask = VIEW_LAYER; q.mesh.receiveShadows = true; q.mesh.alwaysSelectAsActiveMesh = true; q.mesh.setEnabled(true); return q; };
    this.arms = make('arms', arms, 'hands'); this.arms.mesh.parent = camera; this.legs = make('legs', body, 'fighter'); for (const i of [3, 4, 5, 6, 7, 8, 9, 10]) this.legs.gone.add(i);
  }
  get meshes(): Mesh[] { return [this.arms.mesh, this.legs.mesh]; }
  show(v: boolean) { this.arms.mesh.setEnabled(v); this.legs.mesh.setEnabled(v); }
  /** `busy` is the share of a reload done, or below zero. */
  update(dt: number, w: Walker, model: EquipmentModel, spec: EquipmentSpec, busy: number, cycle: number, aim: number) {
    this.t += dt; const cam = this.camera; cam.computeWorldMatrix().invertToRef(INV); const root = model.root.computeWorldMatrix(true), local = (p: P3): P3 => { Vector3.TransformCoordinatesFromFloatsToRef(p[0], p[1], p[2], root, V); Vector3.TransformCoordinatesToRef(V, INV, V); return [V.x, V.y, V.z]; }, dir = (p: P3): P3 => { Vector3.TransformNormalFromFloatsToRef(p[0], p[1], p[2], root, V); Vector3.TransformNormalToRef(V, INV, V); return [V.x, V.y, V.z]; };
    const world = (p: P3): P3 => { Vector3.TransformCoordinatesFromFloatsToRef(p[0], p[1], p[2], INV, V); return [V.x, V.y, V.z]; }, way = (p: P3): P3 => { Vector3.TransformNormalFromFloatsToRef(p[0], p[1], p[2], INV, V); return [V.x, V.y, V.z]; };
    const climbing = w.gait === 'climb', vaulting = w.gait === 'vault'; this.hold = damp(this.hold, climbing ? 0 : 1, climbing ? 6 : 4.5, dt); this.plant = damp(this.plant, vaulting && w.t < 0.72 ? 1 : 0, 11, dt);
    const s = this.shape, out = this.pose; for (const b of out) { b.p = [0, -9, 0]; b.q = [0, 0, 0, 1]; } const R: P3 = [0.18, -0.29, -0.12 + 0.03 * aim], L: P3 = [-0.18, -0.3, -0.1];
    // On the weapon.
    const f = FORE[spec.id] ?? [0, -0.055, 0.22]; let rear: Grip = { at: local([0, -0.082, -0.042]), out: dir([-0.3, -0.25, 1]), palm: dir([-1, 0.05, -0.1]) }, fore: Grip = { at: local(f), out: dir([0.85, 0.35, 0.35]), palm: dir([0.05, 1, 0]) };
    if (busy >= 0) { const m = model.magazine, k = smoothstep(0, 0.1, busy) * (1 - smoothstep(0.84, 0.98, busy)), away = smoothstep(0.26, 0.4, busy) * (1 - smoothstep(0.44, 0.6, busy)), at = local([m.position.x, m.position.y - 0.11, m.position.z + 0.07]), g: P3 = [lerp(at[0], -0.2, away), lerp(at[1], -0.5, away), lerp(at[2], 0.2, away)]; fore = { at: mix3(fore.at, g, k), out: mix3(fore.out, dir([0.3, 0.6, 0.7]), k), palm: mix3(fore.palm, dir([0.6, 0.6, -0.4]), k) }; }
    if (cycle > 0 && spec.bolt && spec.id !== 'nathr') { const q = 1 - cycle, k = smoothstep(0.1, 0.24, q) * (1 - smoothstep(0.82, 0.95, q)), b = model.bolt.position.z; rear = { at: mix3(rear.at, local([0.045, 0.0, 0.0 + b]), k), out: mix3(rear.out, dir([-0.5, 0.3, 0.8]), k), palm: mix3(rear.palm, dir([-0.7, -0.6, 0]), k) }; } else if (spec.id === 'nathr') fore.at = local([f[0], f[1], f[2] + model.bolt.position.z]);
    // On the ladder: one hand holds while the other reaches for the next rung.
    if (climbing || this.hold < 0.97) {
      const e = w.exit ?? this.last; if (e) { this.last = e; const c = Math.sin(e.yaw), d = Math.cos(e.yaw), eye = cam.globalPosition.y, rung = (k: 0 | 1): Grip => { const side = k ? -1 : 1, v = (eye + 0.02 - DEEP - 0.3) / 0.62 + k * 0.5, n = Math.floor(v), q = smoothstep(0.62, 0.98, v - n), y = Math.min(1.02, DEEP + 0.3 + 0.62 * (n - k * 0.5 + q)), pull = 0.1 * Math.sin(Math.PI * q); return { at: world([e.x + c * (0.4 - pull) + d * 0.15 * side, y, e.z + d * (0.4 - pull) - c * 0.15 * side]), out: way([c * 0.75 , 0.75, d * 0.75]), palm: way([c, -0.55, d]) }; }; const k = 1 - this.hold; for (const [i, g] of [[0, rung(0)], [1, rung(1)]] as const) { const o = i ? fore : rear; const m = { at: mix3(o.at, g.at, k), out: mix3(o.out, g.out, k), palm: mix3(o.palm, g.palm, k) }; if (i) fore = m; else rear = m; } }
    }
    // One hand pushes off whatever is being climbed over.
    if (this.plant > 0.02) { if (vaulting) this.top = [w.pos.x + Math.sin(w.yaw) * 0.42 * (1 - w.t * 1.4) - Math.cos(w.yaw) * 0.22, w.vaultTop + 0.03, w.pos.z + Math.cos(w.yaw) * 0.42 * (1 - w.t * 1.4) + Math.sin(w.yaw) * 0.22]; const k = smoothstep(0, 1, this.plant), sn = Math.sin(w.yaw), cs = Math.cos(w.yaw); fore = { at: mix3(fore.at, world(this.top), k), out: mix3(fore.out, way([sn * 0.8 + cs * 0.4, 0.1, cs * 0.8 - sn * 0.4]), k), palm: mix3(fore.palm, way([0, -1, 0]), k) }; }
    reach(out, s, 0, R, rear, [0.7, -1, -0.3]); reach(out, s, 1, L, fore, [-0.8, -1, 0]); this.arms.apply(out);
    // Legs and trunk below, seen when looking down.
    const m = this.move; m.t += dt; m.speed = climbing ? 0 : clamp(w.speed, 0, 3.2); m.phase = w.stride / 2; m.crouch = w.crouch; m.climb = climbing && w.t > 0.04 && w.t < 0.93 ? 1 : 0; m.lean = 0.02; poseMan(this.shapeLow, m, this.low); if (vaulting) { const k = Math.sin(Math.PI * w.t); for (const i of [11, 14]) { const b = this.low[i]!; b.q = qx(-1.1 * k); this.low[i + 1]!.p = [b.p[0], b.p[1] - 0.42 * Math.cos(1.1 * k), b.p[2] + 0.42 * Math.sin(1.1 * k)]; this.low[i + 1]!.q = qx(0.5 * k); this.low[i + 2]!.p = [b.p[0], this.low[i + 1]!.p[1] - 0.4 * Math.cos(0.5 * k), this.low[i + 1]!.p[2] - 0.4 * Math.sin(0.5 * k)]; this.low[i + 2]!.q = qx(0.2 * k); } }
    this.legs.apply(this.low); const g = this.legs.mesh, back = 0.17 + 0.1 * w.crouch; g.position.set(w.pos.x - Math.sin(w.yaw) * back, w.pos.y + w.dip * 0.2, w.pos.z - Math.cos(w.yaw) * back); Quaternion.RotationYawPitchRollToRef(w.yaw, 0, 0, g.rotationQuaternion!);
  }
  private last: Walker['exit'] = null; private top: P3 = [0, 0, 0];
}
const mix3 = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
