import { Color3, Constants, DynamicTexture, FreeCamera, HemisphericLight, Mesh, MeshBuilder, Quaternion, StandardMaterial, Scene, TransformNode, Vector3 } from '../engine/babylon';
import type { MaterialLibrary } from '../engine/materials';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { launchLift } from '../sim/projectile';
import { EQUIPMENT, looks, type EquipmentSpec } from './catalog';
import { terrainHeight } from '../sim/terrain';
import { buildEquipment, SCOPE, VIEW_LAYER, type EquipmentModel } from './models';
import type { AudioManager } from '../audio/AudioManager';

export type Pose = 'hip' | 'aim' | 'lowered' | 'inspect' | 'showroom' | 'hidden';

/** Owns the held equipment: poses, recoil, bolt and reload motion, finishes, and the showroom stand. */
export class EquipmentManager {
  /** Seconds a reload takes at most, and no heat, when set. */ quick = 0; /** How long the present reload takes. */ span = 1;
  index = 0; finish = 0; ammo = 0; reloading = 0; cycle = 0; aim = 0; kick = 0; lift = 0;
  yaw = 0.5; pitch = 0.1; dist = 1; autoSpin = true;
  readonly rig: TransformNode;
  private models: (EquipmentModel | null)[] = EQUIPMENT.map(() => null);
  private pos = new Vector3(0.12, -0.4, 0.3); private rot = new Vector3(); private lag = { x: 0, y: 0 }; private bob = 0; private back = 0; private rise = 0; private t = 0; private trig = 0; private swap = 1; private studio: HemisphericLight; onLens: ((m: EquipmentModel) => void) | null = null;
  /** 0..1 barrel heat of automatic equipment; at 1 it has to cool before firing again. */
  heat = 0; hot = false; /** 0..1 build-up of charged equipment. */ charge = 0; private carry = 0; private flash: Mesh; private flashT = 0; private turn = 0; private glow = new Color3();

  constructor(private scene: Scene, private lib: MaterialLibrary, camera: FreeCamera, private audio: AudioManager) {
    this.rig = new TransformNode('rig', scene); this.rig.parent = camera; this.rig.rotationQuaternion = new Quaternion();
    this.studio = new HemisphericLight('studio', new Vector3(-0.4, 1, -0.7), scene); this.studio.intensity = 0; this.studio.groundColor = new Color3(0.1, 0.1, 0.12); this.studio.includedOnlyMeshes = []; this.studio.setEnabled(false);
    const t = new DynamicTexture('flash', 128, scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D; t.hasAlpha = true; c.translate(64, 64); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, l = 34 + ((i * 7) % 5) * 6; c.save(); c.rotate(a); const g = c.createLinearGradient(0, 0, l, 0); g.addColorStop(0, 'rgba(255,240,205,.95)'); g.addColorStop(0.5, 'rgba(255,176,84,.6)'); g.addColorStop(1, 'rgba(255,120,40,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, -9); c.lineTo(l, 0); c.lineTo(0, 9); c.fill(); c.restore(); } const g = c.createRadialGradient(0, 0, 0, 0, 0, 34); g.addColorStop(0, 'rgba(255,250,235,1)'); g.addColorStop(1, 'rgba(255,190,100,0)'); c.fillStyle = g; c.fillRect(-64, -64, 128, 128); t.update();
    const m = new StandardMaterial('flash', scene); m.emissiveTexture = t; m.opacityTexture = t; m.disableLighting = true; m.alphaMode = Constants.ALPHA_ADD; m.backFaceCulling = false; m.fogEnabled = false; this.flash = MeshBuilder.CreatePlane('flash', { size: 0.17 }, scene); this.flash.material = m; this.flash.layerMask = VIEW_LAYER; this.flash.isPickable = false; this.flash.alwaysSelectAsActiveMesh = true; this.flash.setEnabled(false);
  }
  get spec(): EquipmentSpec { return EQUIPMENT[this.index]!; }
  get model(): EquipmentModel { return this.models[this.index]!; }
  setStudio(v: number) { this.studio.setEnabled(v > 0); this.studio.intensity = v; }
  select(i: number, finish = 0) {
    this.index = clamp(i, 0, EQUIPMENT.length - 1); this.finish = finish; let m = this.models[this.index]!;
    if (!m) { m = this.models[this.index] = buildEquipment(this.spec, this.scene, this.lib); m.root.parent = this.rig; m.stand?.setEnabled(false); this.studio.includedOnlyMeshes.push(...m.all); }
    this.models.forEach((x, k) => { x?.root.setEnabled(k === this.index); x?.stand?.setEnabled(false); }); this.heat = 0; this.hot = false; this.charge = 0; this.flash.setEnabled(false); this.turn = 0; m.setFinish(this.spec.finishes[finish] ?? this.spec.finishes[0]!); this.ammo = this.spec.capacity; this.reloading = 0; this.cycle = 0; this.swap = 0; this.lift = launchLift(this.spec.shot, this.spec.homeDistance, SCOPE.y); this.onLens?.(m);
  }
  get ready() { return this.cycle <= 0 && this.reloading <= 0 && this.ammo > 0 && this.swap > 0.9 && !this.hot; }
  fire() {
    const a = this.spec.auto; this.ammo--; this.cycle = Math.max(0.01, this.spec.cycle - this.carry); this.carry = 0; this.trig = 1; this.back = 1; this.rise = a ? Math.min(1.6, this.rise + 0.55) : 1; this.kick = 1; this.turn++;
    if (a) { this.heat += a.heat; if (this.heat >= 1) { this.heat = 1; this.hot = true; } } if (this.spec.flash > 0) this.flashT = 0.045;
  }
  /** Muzzle position in the world, or a point beside it. */
  muzzle(side = 0): Vector3 { return Vector3.TransformCoordinates(side || !this.spec.launcher?.mouth ? new Vector3(side, 0, this.model.muzzleZ) : new Vector3(...this.spec.launcher.mouth), this.model.root.computeWorldMatrix(true)); }
  /** Where spent cases leave, and which way. */
  port(): { at: Vector3; dir: Vector3 } { const w = this.model.root.computeWorldMatrix(true); return { at: Vector3.TransformCoordinates(new Vector3(0.025, 0.006, 0.05), w), dir: Vector3.TransformNormal(new Vector3(1, 0.7, -0.25), w) }; }
  reload(): boolean { if (this.reloading > 0 || this.ammo >= this.spec.capacity) return false; this.reloading = this.span = this.quick ? Math.min(this.quick, this.spec.reload) : this.spec.reload; this.audio.mechanism('magOut'); return true; }

  update(dt: number, pose: Pose, look: { x: number; y: number }, speed: number, reduced: boolean): void {
    this.t += dt; const s = this.spec, id = looks(s), m = this.model, prevCycle = this.cycle, prevReload = this.reloading; this.carry = this.cycle > 0 && s.auto ? clamp(dt - this.cycle, 0, s.cycle * 0.8) : 0; this.cycle = Math.max(0, this.cycle - dt); this.heat = Math.max(0, this.heat - dt * (this.hot ? 0.34 : this.cycle > 0 ? 0.02 : 0.16)); if (this.quick) this.heat = Math.min(this.heat, 0.6); if (this.hot && (this.quick || this.heat < 0.25)) this.hot = false; this.reloading = Math.max(0, this.reloading - dt); this.swap = damp(this.swap, 1, 5, dt);
    const manual = !!s.bolt, f = 1 - this.cycle / s.cycle; const at = (a: number, prev: number, now: number, total: number) => 1 - prev / total < a && 1 - now / total >= a;
    if (prevCycle > 0 && manual) { if (at(0.3, prevCycle, this.cycle, s.cycle)) this.audio.mechanism('open'); if (at(0.66, prevCycle, this.cycle, s.cycle)) this.audio.mechanism('close'); } else if (!s.auto && !s.laser && prevCycle > 0 && at(0.45, prevCycle, this.cycle, s.cycle)) this.audio.mechanism('close');
    const g = 1 - this.reloading / this.span; if (prevReload > 0) { if (at(0.62, prevReload, this.reloading, this.span)) this.audio.mechanism('magIn'); if (at(0.86, prevReload, this.reloading, this.span)) this.audio.mechanism('close'); if (this.reloading === 0) this.ammo = s.capacity; }

    // Bolt, magazine and trigger parts.
    let b = this.cycle > 0 ? smoothstep(0.28, 0.46, f) * (1 - smoothstep(0.6, 0.78, f)) : 0, lift = this.cycle > 0 && manual ? smoothstep(0.18, 0.3, f) * (1 - smoothstep(0.78, 0.9, f)) : 0; if (this.reloading > 0) { b = smoothstep(0.02, 0.1, g) * (1 - smoothstep(0.82, 0.9, g)); lift = manual ? b : 0; }
    const pump = id === 'nathr', far = id === 'hajar' ? 0.11 : pump ? 0.085 : manual ? 0.072 : 0.028; if (s.auto && this.cycle > 0) b = Math.sin(Math.PI * clamp(f, 0, 1)); m.bolt.position.z = -b * far; m.bolt.rotation.z = pump ? 0 : lift * 0.95; const out = this.reloading > 0 ? smoothstep(0.08, 0.26, g) * (1 - smoothstep(0.44, 0.62, g)) : 0; m.magazine.position.y = -out * 0.22; m.magazine.position.z = -out * 0.03; m.magazine.rotation.x = out * 0.5; if (id === 'nayzak') { const k = 0.3 * (1 - smoothstep(0.42, 0.7, g)); m.magazine.setEnabled(this.reloading > 0 && g > 0.18 && g < 0.72); m.magazine.rotation.x = 0; m.magazine.position.set(0, k * 0.87 - 0.06, k * 0.49 - 0.03); } if (id === 'burkan' || id === 'sahm') { m.magazine.setEnabled(this.ammo > 0 || (this.reloading > 0 && g > 0.44)); m.magazine.position.y = 0; m.magazine.rotation.x = 0; m.magazine.position.z = this.reloading > 0 ? 0.3 * (1 - smoothstep(0.5, 0.82, g)) : 0; }
    if (id === 'zilzal') { this.spun = damp(this.spun, (this.turn * Math.PI) / 3, 16, dt); m.magazine.position.y = -0.026 - out * 0.12; m.magazine.rotation.x = out * 0.4; m.magazine.rotation.z = this.spun; }
    this.trig = damp(this.trig, 0, 9, dt); m.trigger.rotation.x = -this.trig * 0.28;

    this.aim = damp(this.aim, pose === 'aim' && (this.reloading <= 0.18 || this.quick) ? 1 : 0, pose === 'aim' ? 9 : 12, dt); this.back = damp(this.back, 0, 13, dt); this.rise = damp(this.rise, 0, 7, dt); this.kick = damp(this.kick, 0, 8, dt);
    const L = reduced ? 0 : 1; this.lag.x = damp(this.lag.x, clamp(look.x * 1.1, -0.09, 0.09) * L, 9, dt); this.lag.y = damp(this.lag.y, clamp(look.y * 1.1, -0.07, 0.07) * L, 9, dt); this.bob += speed * dt * 4; const bw = Math.min(1, speed) * L;
    let p: [number, number, number] = [0.105, -0.13, 0.23], r: [number, number, number] = [0.02, -0.035, 0.02];
    if (s.compact) { p = id === 'khanjar' ? [0.085, -0.135, 0.36] : id === 'nayzak' ? [0.16, -0.16, 0.42] : s.mounted ? [0.06, -0.17, 0.33] : id === 'burkan' || id === 'sahm' ? [0.12, -0.13, 0.27] : id === 'saiqa' ? [0.125, -0.135, 0.3] : [0.11, -0.145, 0.27]; r = [0.015, s.mounted ? -0.02 : -0.075, 0.03]; }
    if (pose === 'lowered') { p = [0.17, -0.34, 0.28]; r = [0.55, -0.5, 0.1]; }
    if (pose === 'hidden') { p = [0.1, -0.9, 0.1]; r = [0.9, 0, 0]; }
    if (pose === 'inspect') { p = [0.02, -0.03, 0.56]; r = [0.16 + 0.05 * Math.sin(this.t * 0.8), -1.05 + 0.3 * Math.sin(this.t * 0.55), 0.22 * Math.sin(this.t * 0.45)]; }
    if (pose === 'showroom') { if (this.autoSpin && !reduced) this.yaw += dt * 0.22; p = id === 'nayzak' ? [0, 0.24, this.dist + 0.35] : [0, 0.02, this.dist]; r = [0, 0, 0]; }
    if (this.reloading > 0 && pose !== 'showroom') { const w = Math.sin(Math.PI * clamp(g, 0, 1)); p[1] += 0.035 * w; p[0] -= 0.03 * w; r[2] += 0.5 * w; r[0] -= 0.12 * w; }
    const rate = pose === 'showroom' ? 6 : 8; this.pos.x = damp(this.pos.x, p[0], rate, dt); this.pos.y = damp(this.pos.y, p[1] - (1 - this.swap) * 0.3, rate, dt); this.pos.z = damp(this.pos.z, p[2], rate, dt); this.rot.x = damp(this.rot.x, r[0], rate, dt); this.rot.y = damp(this.rot.y, r[1], rate, dt); this.rot.z = damp(this.rot.z, r[2], rate, dt);
    const a = smoothstep(0, 1, this.aim), k = s.kick, br = this.t; const hx = this.pos.x + Math.cos(this.bob) * 0.006 * bw + this.lag.x * 0.25, hy = this.pos.y + Math.abs(Math.sin(this.bob)) * 0.008 * bw + 0.0022 * Math.sin(br * 1.5) + this.lag.y * 0.2, hz = this.pos.z;
    // Lens sits on the view axis at eye relief distance when aimed.
    this.rig.position.set(lerp(hx, 0, a), lerp(hy, -SCOPE.y, a) + this.rise * 0.004 * k, lerp(hz, SCOPE.relief + 0.0885, a) - this.back * (0.028 * k + 0.004) * (1 - 0.45 * a));
    if (pose === 'showroom') { this.rig.position.x -= Math.sin(this.yaw) * 0.12; this.rig.position.z -= Math.cos(this.yaw) * 0.12; }
    const sm = 1 - a, rx = (this.rot.x + this.lag.y * 1.3 - this.rise * 0.05 * k) * sm - this.rise * 0.006 * k * a, ry = (this.rot.y + this.lag.x * 1.3) * sm, rz = this.rot.z * sm;
    this.after(dt, pose, a, reduced);
    Quaternion.RotationYawPitchRollToRef(ry + (pose === 'showroom' ? this.yaw : 0), rx + (pose === 'showroom' ? this.pitch : 0), rz, this.rig.rotationQuaternion!);
  }
  private spun = 0; private hue = new Color3();
  /** Things that follow the pose: muzzle light, barrel glow and the tripod. */
  private after(dt: number, pose: Pose, aim: number, reduced: boolean) {
    const s = this.spec, m = this.model; if (s.compact) m.lens.isVisible = aim > 0.45; if (s.laser) m.setEnergy(this.ammo > 0 && this.reloading <= 0 ? 0.9 + 0.12 * Math.sin(this.t * 3) + this.kick * 2.2 + this.charge * 3 : 0.25); this.flashT -= dt; const on = this.flashT > 0 && !reduced && pose !== 'showroom'; if (this.flash.isEnabled() !== on) this.flash.setEnabled(on);
    if (on) { this.flash.parent = m.root; if (s.launcher?.mouth) this.flash.position.set(...s.launcher.mouth); else this.flash.position.set(0, 0, m.muzzleZ + 0.04); this.flash.rotation.z = Math.random() * 6; const k = s.flash * (0.75 + Math.random() * 0.5) * (1 - 0.4 * aim); this.flash.scaling.set(k, k, k); }
    if (s.auto) { const k = this.heat * this.heat; this.hue.set(0.55 * k, 0.09 * k * k, 0.01 * k); if (Math.abs(this.hue.r - this.glow.r) > 0.004) { this.glow.copyFrom(this.hue); m.setGlow(this.hue); } }
    if (m.stand) {
      const cam = this.rig.parent as FreeCamera, show = pose !== 'hidden' && pose !== 'showroom' && pose !== 'lowered'; m.stand.setEnabled(show); if (!show) return; const p = Vector3.TransformCoordinates(new Vector3(0, -0.115, 0.13), m.root.computeWorldMatrix(true)), f = cam.getDirection(Vector3.Forward()), ground = Math.max(terrainHeight(p.x, p.z), this.floor);
      m.stand.position.copyFrom(p); m.stand.rotation.y = Math.atan2(f.x, f.z); const h = Math.max(0.15, p.y - ground); m.stand.scaling.set(1, h, 1);
    }
  }
  /** Height of the floor the player stands on. */
  floor = -1e9;
}
