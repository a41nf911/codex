import { playPlate } from '../world/plates';
import { Color4, ParticleSystem, Vector3, type Scene } from '../engine/babylon';

export interface Burning { x: number; y: number; z: number; /** 0 only smoke .. 1 in full flame. */ flame: number; size: number; dark: number }
/** Flames and black smoke for everything that burns, shared by all of it: each frame feeds one of the places. */
export class Fires {
  private flame: ParticleSystem; private smoke: ParticleSystem; private n = 0; private owed = 0;
  constructor(scene: Scene, /** Puffs a second. */ private rate = 26, private smoky = 0.45, /** Against bright, sunlit ground: taller and solid instead of glowing. */ day = false) {
    const make = (name: string, cap: number, t: 'blast' | 'smoke', a: number, b: number) => { const p = new ParticleSystem(name, cap, scene); playPlate(p, t, a, b, scene); p.emitter = new Vector3(0, -99, 0); p.preventAutoStart = true; p.minInitialRotation = 0; p.maxInitialRotation = 6.28; p.emitRate = 0; return p; };
    const f = (this.flame = make('flames', Math.round(rate * 5), 'blast', 3, 9)); f.blendMode = ParticleSystem.BLENDMODE_ADD; f.minLifeTime = 0.3; f.maxLifeTime = 0.85; f.addSizeGradient(0, 0.55); f.addSizeGradient(0.3, 0.9); f.addSizeGradient(1, 0.18); f.color1 = new Color4(1, 0.9, 0.8, 0.8); f.color2 = new Color4(1, 0.75, 0.6, 0.7); f.colorDead = new Color4(0.5, 0.06, 0, 0); f.direction1 = new Vector3(-0.25, 1, -0.25); f.direction2 = new Vector3(0.35, 2.4, 0.25); f.minAngularSpeed = -2; f.maxAngularSpeed = 2; f.minEmitPower = 0.8; f.maxEmitPower = 1.5;
    const s = (this.smoke = make('pyre', 190, 'smoke', 2, 15)); s.blendMode = ParticleSystem.BLENDMODE_STANDARD; s.minLifeTime = 3; s.maxLifeTime = 6.5; s.addSizeGradient(0, 0.7); s.addSizeGradient(0.3, 2); s.addSizeGradient(1, 5); s.gravity = new Vector3(0.35, 0.25, 0.12); s.direction1 = new Vector3(-0.2, 1.2, -0.2); s.direction2 = new Vector3(0.5, 2, 0.3); s.minEmitPower = 1; s.maxEmitPower = 1.6; s.minAngularSpeed = -0.4; s.maxAngularSpeed = 0.4; if (day) { f.blendMode = ParticleSystem.BLENDMODE_STANDARD; f.color1 = new Color4(1, 1, 1, 1); f.color2 = new Color4(1, 0.85, 0.75, 1); f.colorDead = new Color4(0.3, 0.05, 0.02, 0); f.direction2.y = 3.2; f.minEmitPower = 1.1; f.maxEmitPower = 2.1; f.maxLifeTime = 1; } for (const p of [f, s]) p.start();
  }
  update(dt: number, at: readonly Burning[]) {
    this.flame.updateSpeed = this.smoke.updateSpeed = dt; this.flame.manualEmitCount = this.smoke.manualEmitCount = 0; if (!at.length || dt <= 0) return; this.owed += dt * this.rate; if (this.owed < 1) return; const k = Math.min(6, Math.floor(this.owed)); this.owed -= k; const b = at[this.n++ % at.length]!, r = b.size * 0.42;
    const s = this.smoke; s.emitter = new Vector3(b.x, b.y + 0.3, b.z); s.minEmitBox.set(-r, 0, -r); s.maxEmitBox.set(r, 0.3, r); s.minScaleX = s.minScaleY = 0.7 * b.size; s.maxScaleX = s.maxScaleY = 1.1 * b.size; const l = 0.3 - 0.24 * b.dark; s.color1.set(l, l * 0.94, l * 0.88, 0.62); s.color2.set(l * 1.6, l * 1.5, l * 1.4, 0.4); s.colorDead.set(l * 2, l * 1.9, l * 1.8, 0); s.manualEmitCount = this.smoky < 0.3 ? (Math.random() < this.smoky * k ? 1 : 0) : Math.max(1, Math.round(k * this.smoky));
    if (b.flame <= 0) return; const f = this.flame; f.emitter = new Vector3(b.x, b.y, b.z); f.minEmitBox.set(-r, 0, -r); f.maxEmitBox.set(r, 0.25, r); f.minScaleX = f.minScaleY = 0.8 * b.size; f.maxScaleX = f.maxScaleY = 1.3 * b.size; f.manualEmitCount = Math.ceil(k * 1.4 * b.flame);
  }
  clear() { this.flame.reset(); this.smoke.reset(); }
}
