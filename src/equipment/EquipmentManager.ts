import { Color3, FreeCamera, HemisphericLight, Quaternion, Scene, TransformNode, Vector3 } from '../engine/babylon';
import type { MaterialLibrary } from '../engine/materials';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { launchLift } from '../sim/projectile';
import { EQUIPMENT, type EquipmentSpec } from './catalog';
import { buildEquipment, SCOPE, type EquipmentModel } from './models';
import type { AudioManager } from '../audio/AudioManager';

export type Pose = 'hip' | 'aim' | 'lowered' | 'inspect' | 'showroom' | 'hidden';

/** Owns the held equipment: poses, recoil, bolt and reload motion, finishes, and the showroom stand. */
export class EquipmentManager {
  index = 0; finish = 0; ammo = 0; reloading = 0; cycle = 0; aim = 0; kick = 0; lift = 0;
  yaw = 0.5; pitch = 0.1; dist = 1; autoSpin = true;
  readonly rig: TransformNode;
  private models: (EquipmentModel | null)[] = EQUIPMENT.map(() => null);
  private pos = new Vector3(0.12, -0.4, 0.3); private rot = new Vector3(); private lag = { x: 0, y: 0 }; private bob = 0; private back = 0; private rise = 0; private t = 0; private trig = 0; private swap = 1; private studio: HemisphericLight; onLens: ((m: EquipmentModel) => void) | null = null;

  constructor(private scene: Scene, private lib: MaterialLibrary, camera: FreeCamera, private audio: AudioManager) {
    this.rig = new TransformNode('rig', scene); this.rig.parent = camera; this.rig.rotationQuaternion = new Quaternion();
    this.studio = new HemisphericLight('studio', new Vector3(-0.4, 1, -0.7), scene); this.studio.intensity = 0; this.studio.groundColor = new Color3(0.1, 0.1, 0.12); this.studio.includedOnlyMeshes = []; this.studio.setEnabled(false);
  }
  get spec(): EquipmentSpec { return EQUIPMENT[this.index]!; }
  get model(): EquipmentModel { return this.models[this.index]!; }
  setStudio(v: number) { this.studio.setEnabled(v > 0); this.studio.intensity = v; }
  select(i: number, finish = 0) {
    this.index = clamp(i, 0, EQUIPMENT.length - 1); this.finish = finish; let m = this.models[this.index]!;
    if (!m) { m = this.models[this.index] = buildEquipment(this.spec, this.scene, this.lib); m.root.parent = this.rig; this.studio.includedOnlyMeshes.push(...m.all); }
    this.models.forEach((x, k) => x?.root.setEnabled(k === this.index)); m.setFinish(this.spec.finishes[finish] ?? this.spec.finishes[0]!); this.ammo = this.spec.capacity; this.reloading = 0; this.cycle = 0; this.swap = 0; this.lift = launchLift(this.spec.shot, this.spec.homeDistance, SCOPE.y); this.onLens?.(m);
  }
  get ready() { return this.cycle <= 0 && this.reloading <= 0 && this.ammo > 0 && this.swap > 0.9; }
  fire() { this.ammo--; this.cycle = this.spec.cycle; this.trig = 1; this.back = 1; this.rise = 1; this.kick = 1; }
  reload(): boolean { if (this.reloading > 0 || this.ammo >= this.spec.capacity) return false; this.reloading = this.spec.reload; this.audio.mechanism('magOut'); return true; }

  update(dt: number, pose: Pose, look: { x: number; y: number }, speed: number, reduced: boolean): void {
    this.t += dt; const s = this.spec, m = this.model, prevCycle = this.cycle, prevReload = this.reloading; this.cycle = Math.max(0, this.cycle - dt); this.reloading = Math.max(0, this.reloading - dt); this.swap = damp(this.swap, 1, 5, dt);
    const manual = s.sound === 'crack', f = 1 - this.cycle / s.cycle; const at = (a: number, prev: number, now: number, total: number) => 1 - prev / total < a && 1 - now / total >= a;
    if (prevCycle > 0 && manual) { if (at(0.3, prevCycle, this.cycle, s.cycle)) this.audio.mechanism('open'); if (at(0.66, prevCycle, this.cycle, s.cycle)) this.audio.mechanism('close'); } else if (prevCycle > 0 && at(0.45, prevCycle, this.cycle, s.cycle)) this.audio.mechanism('close');
    const g = 1 - this.reloading / s.reload; if (prevReload > 0) { if (at(0.62, prevReload, this.reloading, s.reload)) this.audio.mechanism('magIn'); if (at(0.86, prevReload, this.reloading, s.reload)) this.audio.mechanism('close'); if (this.reloading === 0) this.ammo = s.capacity; }

    // Bolt, magazine and trigger parts.
    let b = this.cycle > 0 ? smoothstep(0.28, 0.46, f) * (1 - smoothstep(0.6, 0.78, f)) : 0, lift = this.cycle > 0 && manual ? smoothstep(0.18, 0.3, f) * (1 - smoothstep(0.78, 0.9, f)) : 0; if (this.reloading > 0) { b = smoothstep(0.02, 0.1, g) * (1 - smoothstep(0.82, 0.9, g)); lift = manual ? b : 0; }
    m.bolt.position.z = -b * (manual ? 0.072 : 0.028); m.bolt.rotation.z = lift * 0.95; const out = this.reloading > 0 ? smoothstep(0.08, 0.26, g) * (1 - smoothstep(0.44, 0.62, g)) : 0; m.magazine.position.y = -out * 0.22; m.magazine.position.z = -out * 0.03; m.magazine.rotation.x = out * 0.5;
    this.trig = damp(this.trig, 0, 9, dt); m.trigger.rotation.x = -this.trig * 0.28;

    this.aim = damp(this.aim, pose === 'aim' && this.reloading <= 0 ? 1 : 0, pose === 'aim' ? 9 : 12, dt); this.back = damp(this.back, 0, 13, dt); this.rise = damp(this.rise, 0, 7, dt); this.kick = damp(this.kick, 0, 8, dt);
    const L = reduced ? 0 : 1; this.lag.x = damp(this.lag.x, clamp(look.x * 1.1, -0.09, 0.09) * L, 9, dt); this.lag.y = damp(this.lag.y, clamp(look.y * 1.1, -0.07, 0.07) * L, 9, dt); this.bob += speed * dt * 4; const bw = Math.min(1, speed) * L;
    let p: [number, number, number] = [0.125, -0.165, 0.33], r: [number, number, number] = [0.02, -0.035, 0.02];
    if (pose === 'lowered') { p = [0.17, -0.34, 0.28]; r = [0.55, -0.5, 0.1]; }
    if (pose === 'hidden') { p = [0.1, -0.9, 0.1]; r = [0.9, 0, 0]; }
    if (pose === 'inspect') { p = [0.02, -0.03, 0.56]; r = [0.16 + 0.05 * Math.sin(this.t * 0.8), -1.05 + 0.3 * Math.sin(this.t * 0.55), 0.22 * Math.sin(this.t * 0.45)]; }
    if (pose === 'showroom') { if (this.autoSpin && !reduced) this.yaw += dt * 0.22; p = [0, 0.02, this.dist]; r = [0, 0, 0]; }
    if (this.reloading > 0 && pose !== 'showroom') { const w = Math.sin(Math.PI * clamp(g, 0, 1)); p[1] += 0.035 * w; p[0] -= 0.03 * w; r[2] += 0.5 * w; r[0] -= 0.12 * w; }
    const rate = pose === 'showroom' ? 6 : 8; this.pos.x = damp(this.pos.x, p[0], rate, dt); this.pos.y = damp(this.pos.y, p[1] - (1 - this.swap) * 0.3, rate, dt); this.pos.z = damp(this.pos.z, p[2], rate, dt); this.rot.x = damp(this.rot.x, r[0], rate, dt); this.rot.y = damp(this.rot.y, r[1], rate, dt); this.rot.z = damp(this.rot.z, r[2], rate, dt);
    const a = smoothstep(0, 1, this.aim), k = s.kick, br = this.t; const hx = this.pos.x + Math.cos(this.bob) * 0.006 * bw + this.lag.x * 0.25, hy = this.pos.y + Math.abs(Math.sin(this.bob)) * 0.008 * bw + 0.0022 * Math.sin(br * 1.5) + this.lag.y * 0.2, hz = this.pos.z;
    // Lens sits on the view axis at eye relief distance when aimed.
    this.rig.position.set(lerp(hx, 0, a), lerp(hy, -SCOPE.y, a) + this.rise * 0.004 * k, lerp(hz, SCOPE.relief + 0.0885, a) - this.back * (0.028 * k + 0.004) * (1 - 0.45 * a));
    if (pose === 'showroom') { this.rig.position.x -= Math.sin(this.yaw) * 0.12; this.rig.position.z -= Math.cos(this.yaw) * 0.12; }
    const sm = 1 - a, rx = (this.rot.x + this.lag.y * 1.3 - this.rise * 0.05 * k) * sm - this.rise * 0.006 * k * a, ry = (this.rot.y + this.lag.x * 1.3) * sm, rz = this.rot.z * sm;
    Quaternion.RotationYawPitchRollToRef(ry + (pose === 'showroom' ? this.yaw : 0), rx + (pose === 'showroom' ? this.pitch : 0), rz, this.rig.rotationQuaternion!);
  }
}
