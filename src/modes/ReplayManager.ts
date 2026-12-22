import { Color3, FreeCamera, Mesh, MeshBuilder, Quaternion, Scene, StandardMaterial, Vector3 } from '../engine/babylon';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { terrainHeight } from '../sim/terrain';
import type { SoundProfile } from '../equipment/catalog';
import type { TargetHit } from '../targets/TargetManager';
import type { Surface } from '../targets/layout';

export interface ShotTape { path: number[]; step: number; flight: number; eye: Vector3; dir: Vector3; hit: TargetHit | null; end: Vector3; surface: Surface | null; speed: number; wind: number; sound: SoundProfile }

/** Plays back recorded shots from their stored flight path; nothing is re-simulated. */
export class ReplayManager {
  tapes: ShotTape[] = []; index = 0; view = 0; slow = true; private t = -0.6; private pellet: Mesh; private struck = false; private look = new Vector3(0, 1, 10); private yaw = 0;
  onImpact: ((s: ShotTape) => void) | null = null; onLaunch: ((s: ShotTape) => void) | null = null; private launched = false;
  static readonly VIEWS = 4;
  constructor(scene: Scene) {
    this.pellet = new Mesh('pellet', scene); const m = new StandardMaterial('pellet', scene); m.diffuseColor = new Color3(0.8, 0.72, 0.55); m.specularColor = new Color3(0.9, 0.9, 0.9); m.emissiveColor = new Color3(0.12, 0.1, 0.07); this.pellet = MeshBuilder.CreateCapsule('pellet', { radius: 0.012, height: 0.05, orientation: new Vector3(0, 0, 1), tessellation: 16 }, scene); this.pellet.material = m; this.pellet.setEnabled(false); this.pellet.isPickable = false;
  }
  add(t: ShotTape) { this.tapes.push(t); if (this.tapes.length > 60) this.tapes.shift(); }
  clear() { this.tapes = []; }
  start(i = this.tapes.length - 1) { this.index = clamp(i, 0, Math.max(0, this.tapes.length - 1)); this.t = this.slow ? -0.06 : -0.4; this.struck = this.launched = false; }
  stop() { this.pellet.setEnabled(false); }
  sample(s: ShotTape, t: number, out: Vector3): Vector3 { const n = s.path.length / 3 - 1, f = clamp(t / s.step, 0, n), i = Math.min(n - 1, Math.floor(f)), k = f - i; if (n < 1) return out.copyFrom(s.end); return out.set(lerp(s.path[i * 3]!, s.path[i * 3 + 3]!, k), lerp(s.path[i * 3 + 1]!, s.path[i * 3 + 4]!, k), lerp(s.path[i * 3 + 2]!, s.path[i * 3 + 5]!, k)); }
  update(dt: number, cam: FreeCamera) {
    const s = this.tapes[this.index]; if (!s) return; const end = s.flight, near = this.t > -0.05 && this.t < end; this.t += dt * (this.slow && near ? (this.view === 0 ? lerp(0.05, 0.22, smoothstep(0, 0.25, this.t / Math.max(end, 0.01))) * (this.t > end - 0.05 ? 0.35 : 1) : 0.18) : this.slow && this.t < 0 ? 0.25 : 1);
    if (this.t > 0 && !this.launched) { this.launched = true; this.onLaunch?.(s); }
    const p = this.sample(s, this.t, new Vector3()), q = this.sample(s, Math.min(this.t + 0.01, end), new Vector3()); let dir = q.subtract(p); if (dir.lengthSquared() < 1e-8) dir = s.end.subtract(s.eye); dir.normalize();
    this.pellet.setEnabled(this.t > 0 && this.t < end); this.pellet.position.copyFrom(p); this.pellet.lookAt(p.add(dir)); this.pellet.rotate(Vector3.Forward(), this.t * 90);
    if (this.t >= end && !this.struck) { this.struck = true; this.onImpact?.(s); } if (this.t > end + 2.4) this.start(this.index);
    const pos = new Vector3(), side = new Vector3(dir.z, 0, -dir.x), at = p.clone(), e = s.end; const flat = s.end.subtract(s.eye); flat.y = 0; flat.normalize(); const fs = new Vector3(flat.z, 0, -flat.x); let fov = 0.8;
    if (this.view === 0) { const k = clamp(this.t / Math.max(end, 0.05), 0, 1), stop = Math.max(0, 1 - k) ; p.subtractToRef(dir.scale(0.55 + 0.9 * (1 - stop) * (k > 0.96 ? 1 : 0)), pos); pos.addInPlace(side.scale(0.16)); pos.y += 0.09; at.addInPlace(dir.scale(2)); if (this.t > end) { e.subtractToRef(dir.scale(2.6), pos); pos.addInPlace(side.scale(0.7)); pos.y += 0.35; at.copyFrom(e); } fov = 0.95; }
    else if (this.view === 1) { e.subtractToRef(flat.scale(3.4), pos); pos.addInPlace(fs.scale(1.7)); pos.y += 0.5; at.copyFrom(e); fov = 0.62; }
    else if (this.view === 2) { s.eye.subtractToRef(flat.scale(1.6), pos); pos.addInPlace(fs.scale(0.75)); pos.y += 0.28; at.copyFrom(s.eye.add(flat.scale(26))); at.y = lerp(s.eye.y, e.y, 0.3); }
    else { Vector3.LerpToRef(s.eye, e, 0.5, pos); const d = Vector3.Distance(s.eye, e); pos.addInPlace(fs.scale(Math.min(19, d * 0.45))); pos.y += 2.5 + d * 0.06; at.copyFrom(p); fov = 1.0; }
    pos.y = Math.max(pos.y, terrainHeight(pos.x, pos.z) + 0.25); this.look.x = damp(this.look.x, at.x, 14, dt); this.look.y = damp(this.look.y, at.y, 14, dt); this.look.z = damp(this.look.z, at.z, 14, dt); if (this.view === 0 || this.t <= 0 || Vector3.Distance(this.look, at) > 25) this.look.copyFrom(at);
    cam.position.copyFrom(pos); const d = this.look.subtract(pos); this.yaw = Math.atan2(d.x, d.z); cam.rotationQuaternion!.copyFrom(Quaternion.RotationYawPitchRoll(this.yaw, -Math.atan2(d.y, Math.hypot(d.x, d.z)), 0)); cam.fov = fov;
  }
}
