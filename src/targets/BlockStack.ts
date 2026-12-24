import { Quaternion, Scene, Vector3, type AbstractMesh, type Mesh } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { onLane, terrainHeight } from '../sim/terrain';
import { log } from '../core/log';

interface Body { applyImpulse(i: Vector3, at: Vector3): void; setLinearVelocity(v: Vector3): void; setAngularVelocity(v: Vector3): void; disablePreStep: boolean }
/** A pyramid of wooden blocks simulated with Havok. Loaded after the range is playable. */
export class BlockStack {
  readonly casters: AbstractMesh[] = []; private blocks: { mesh: Mesh; home: Vector3; body: Body; hit: boolean }[] = []; ready = false; private readonly x = 4.3; private readonly z = 27;
  constructor(private scene: Scene, private lib: MaterialLibrary) {}
  async load() {
    const [{ default: Havok }, { HavokPlugin }, { PhysicsAggregate }, wasm] = await Promise.all([import('@babylonjs/havok'), import('@babylonjs/core/Physics/v2/Plugins/havokPlugin'), import('@babylonjs/core/Physics/v2/physicsAggregate'), import('@babylonjs/havok/lib/esm/HavokPhysics.wasm?url'), import('@babylonjs/core/Physics/joinedPhysicsEngineComponent')]);
    const hk = await Havok({ locateFile: () => wasm.default }); this.scene.enablePhysics(new Vector3(0, -9.8, 0), new HavokPlugin(true, hk));
    const y = onLane(() => terrainHeight(this.x, this.z)), S = 0.17, top = y + 0.86, steel = this.lib.metal('frame', '#3a3d40', 0.45, 0.9), wood = this.lib.scanned('planks', 1.6, '#ffffff', 'block');
    const table = new Geo(1).box(1.3, 0.05, 0.42, 0.006).mesh('blockTable', this.scene, this.lib.scanned('planks', 0.5)); table.position.set(this.x, top - 0.025, this.z); table.receiveShadows = true; const legs = new Geo(); for (const a of [-0.58, 0.58]) for (const b of [-0.15, 0.15]) legs.at(this.x + a, y + 0.38, this.z + b).box(0.045, 0.9, 0.045, 0.003).pop(); const l = legs.mesh('blockLegs', this.scene, steel);
    const ground = new Geo().box(16, 0.3, 16).mesh('blockGround', this.scene, null); ground.position.set(this.x, y - 0.15, this.z); ground.isVisible = false; this.casters.push(table, l);
    new PhysicsAggregate(table, 3, { mass: 0, friction: 0.7 }, this.scene); new PhysicsAggregate(ground, 3, { mass: 0, friction: 0.9 }, this.scene);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) { const m = new Geo(1).box(S, S, S, 0.006).mesh('block', this.scene, wood); m.receiveShadows = true; m.position.set(this.x + (i - (3 - r) / 2) * (S + 0.012), top + S / 2 + r * (S + 0.001) + 0.002, this.z); const a = new PhysicsAggregate(m, 3, { mass: 1.4, friction: 0.65, restitution: 0.12 }, this.scene); this.blocks.push({ mesh: m, home: m.position.clone(), body: a.body as unknown as Body, hit: false }); this.casters.push(m); }
    this.ready = true; this.show(this.on); log.info('physics ready');
  }
  private on = true;
  /** Away where the land has no lane. */
  show(on: boolean) { this.on = on; for (const m of this.casters) m.setEnabled(on); }
  reset() { for (const b of this.blocks) { b.hit = false; b.body.disablePreStep = false; b.mesh.position.copyFrom(b.home); b.mesh.rotationQuaternion = Quaternion.Identity(); b.body.setLinearVelocity(Vector3.Zero()); b.body.setAngularVelocity(Vector3.Zero()); } if (this.blocks.length) this.scene.onAfterRenderObservable.addOnce(() => { for (const b of this.blocks) b.body.disablePreStep = true; }); }
  /** Blocks still in the pile. One that was hit or has fallen stays where it lands until the next round. */
  standing() { return this.ready && this.on ? this.blocks.filter((b) => !b.hit && b.mesh.position.y > b.home.y - 0.08 && Math.abs(b.mesh.position.z - b.home.z) < 0.4).length : 0; }
  blast(at: Vector3, r: number, force: number) { let n = 0; if (!this.on) return n; for (const b of this.blocks) { const d = b.mesh.position.subtract(at), l = d.length(); if (l > r) continue; n++; b.hit = true; b.body.applyImpulse(d.scale(1 / Math.max(l, 0.2)).add(new Vector3(0, 0.8, 0)).scale(force * (1.2 - l / r)), b.mesh.position.add(new Vector3(0.03, -0.03, 0))); } return n; }
  test(a: Vector3, b: Vector3, energy: number): { at: Vector3; t: number } | null {
    if (!this.ready || !this.on || a.z > this.z + 4 || b.z < this.z - 4) return null; let best: { at: Vector3; t: number } | null = null, hit: (typeof this.blocks)[number] | null = null; const h = 0.085;
    for (const k of this.blocks) {
      const inv = k.mesh.computeWorldMatrix(true).clone().invert(), p = Vector3.TransformCoordinates(a, inv), q = Vector3.TransformCoordinates(b, inv); let t0 = 0, t1 = 1;
      for (const c of ['x', 'y', 'z'] as const) { const d = q[c] - p[c]; if (Math.abs(d) < 1e-9) { if (Math.abs(p[c]) > h) t0 = 2; continue; } let u = (-h - p[c]) / d, v = (h - p[c]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); }
      if (t0 <= t1 && (!best || t0 < best.t)) { best = { at: Vector3.Lerp(a, b, t0), t: t0 }; hit = k; }
    }
    // A block that was already hit still moves, but the shot carries on and it scores nothing more.
    if (!best || !hit) return null; const spent = hit.hit; if (energy > 0) { hit.hit = true; hit.body.applyImpulse(b.subtract(a).normalize().scale(7.5 * energy), best.at); } return spent ? null : best;
  }
}
