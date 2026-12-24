import { Color4, DynamicTexture, ParticleSystem, Vector3, type Scene } from '../engine/babylon';

export interface Burning { x: number; y: number; z: number; /** 0 only smoke .. 1 in full flame. */ flame: number; size: number; dark: number }
/** Flames and black smoke for everything that burns, shared by all of it: each frame feeds one of the places. */
export class Fires {
  private flame: ParticleSystem; private smoke: ParticleSystem; private n = 0; private owed = 0;
  constructor(scene: Scene) {
    const art = (name: string, draw: (c: CanvasRenderingContext2D) => void) => { const t = new DynamicTexture(name, 64, scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D; t.hasAlpha = true; draw(c); t.update(); return t; }, blob = (c: CanvasRenderingContext2D, n: number, a: number, tall: number) => { for (let i = 0; i < n; i++) { const w = i * 2.39996, d = Math.sqrt(i / n) * 18, x = 32 + Math.cos(w) * d * tall, y = 32 + Math.sin(w) * d, r = 6 + ((i * 7) % 5) * 1.4, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); } };
    const make = (name: string, cap: number, t: DynamicTexture) => { const p = new ParticleSystem(name, cap, scene); p.particleTexture = t; p.emitter = new Vector3(0, -99, 0); p.preventAutoStart = true; p.minInitialRotation = 0; p.maxInitialRotation = 6.28; p.emitRate = 0; return p; };
    const f = (this.flame = make('flames', 130, art('flameArt', (c) => blob(c, 16, 0.35, 0.6)))); f.blendMode = ParticleSystem.BLENDMODE_ADD; f.minLifeTime = 0.3; f.maxLifeTime = 0.85; f.addSizeGradient(0, 0.55); f.addSizeGradient(0.3, 0.9); f.addSizeGradient(1, 0.18); f.color1 = new Color4(1, 0.55, 0.16, 0.85); f.color2 = new Color4(1, 0.32, 0.06, 0.7); f.colorDead = new Color4(0.5, 0.06, 0, 0); f.direction1 = new Vector3(-0.25, 1, -0.25); f.direction2 = new Vector3(0.35, 2.4, 0.25); f.minAngularSpeed = -2; f.maxAngularSpeed = 2; f.minEmitPower = 0.8; f.maxEmitPower = 1.5;
    const s = (this.smoke = make('pyre', 190, art('pyreArt', (c) => blob(c, 26, 0.16, 1)))); s.blendMode = ParticleSystem.BLENDMODE_STANDARD; s.minLifeTime = 3; s.maxLifeTime = 6.5; s.addSizeGradient(0, 0.7); s.addSizeGradient(0.3, 2); s.addSizeGradient(1, 5); s.gravity = new Vector3(0.35, 0.25, 0.12); s.direction1 = new Vector3(-0.2, 1.2, -0.2); s.direction2 = new Vector3(0.5, 2, 0.3); s.minEmitPower = 1; s.maxEmitPower = 1.6; s.minAngularSpeed = -0.4; s.maxAngularSpeed = 0.4; for (const p of [f, s]) p.start();
  }
  update(dt: number, at: readonly Burning[]) {
    this.flame.updateSpeed = this.smoke.updateSpeed = dt; this.flame.manualEmitCount = this.smoke.manualEmitCount = 0; if (!at.length || dt <= 0) return; this.owed += dt * 26; if (this.owed < 1) return; const k = Math.min(6, Math.floor(this.owed)); this.owed -= k; const b = at[this.n++ % at.length]!, r = b.size * 0.42;
    const s = this.smoke; s.emitter = new Vector3(b.x, b.y + 0.3, b.z); s.minEmitBox.set(-r, 0, -r); s.maxEmitBox.set(r, 0.3, r); s.minScaleX = s.minScaleY = 0.7 * b.size; s.maxScaleX = s.maxScaleY = 1.1 * b.size; const l = 0.3 - 0.24 * b.dark; s.color1.set(l, l * 0.94, l * 0.88, 0.62); s.color2.set(l * 1.6, l * 1.5, l * 1.4, 0.4); s.colorDead.set(l * 2, l * 1.9, l * 1.8, 0); s.manualEmitCount = Math.max(1, Math.round(k * 0.45));
    if (b.flame <= 0) return; const f = this.flame; f.emitter = new Vector3(b.x, b.y, b.z); f.minEmitBox.set(-r, 0, -r); f.maxEmitBox.set(r, 0.25, r); f.minScaleX = f.minScaleY = 0.8 * b.size; f.maxScaleX = f.maxScaleY = 1.3 * b.size; f.manualEmitCount = Math.ceil(k * 1.4 * b.flame);
  }
  clear() { this.flame.reset(); this.smoke.reset(); }
}
