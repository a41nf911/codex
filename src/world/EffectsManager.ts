import { Color4, Constants, DynamicTexture, ParticleSystem, Scene, Vector3, type FreeCamera } from '../engine/babylon';
import { terrainHeight } from '../sim/terrain';
import type { TargetKind } from '../targets/layout';
import type { WeatherState } from '../sim/weather';
import type { QualitySettings } from '../graphics/quality';

/** Rain, blowing dust and short impact puffs. */
export class EffectsManager {
  private rain: ParticleSystem; private splash: ParticleSystem; private dust: ParticleSystem; private puff: ParticleSystem; private chips: ParticleSystem; private vapour: ParticleSystem;
  private origin = new Vector3(); private q: QualitySettings;
  constructor(scene: Scene, q: QualitySettings) {
    this.q = q; scene.useConstantAnimationDeltaTime = true;
    const soft = new DynamicTexture('soft', 128, scene, true), c = soft.getContext() as unknown as CanvasRenderingContext2D; soft.hasAlpha = true;
    for (let i = 0; i < 26; i++) { const x = 64 + (Math.random() - 0.5) * 50, y = 64 + (Math.random() - 0.5) * 50, r = 14 + Math.random() * 20, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); } soft.update();
    const streak = new DynamicTexture('streak', { width: 16, height: 128 }, scene, true), s = streak.getContext() as unknown as CanvasRenderingContext2D; streak.hasAlpha = true; const g = s.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); s.fillStyle = g; s.fillRect(3, 0, 10, 128); streak.update();
    const make = (n: string, cap: number, tex: DynamicTexture) => { const p = new ParticleSystem(n, cap, scene); p.particleTexture = tex; p.emitter = this.origin; p.blendMode = Constants.ALPHA_COMBINE; p.preventAutoStart = true; return p; };
    this.rain = make('rain', 2600, streak); this.rain.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED; this.rain.minEmitBox = new Vector3(-13, 5, -7); this.rain.maxEmitBox = new Vector3(13, 9, 20); this.rain.minLifeTime = 0.5; this.rain.maxLifeTime = 0.75; this.rain.minScaleX = 0.018; this.rain.maxScaleX = 0.03; this.rain.minScaleY = 0.5; this.rain.maxScaleY = 0.9; this.rain.minSize = this.rain.maxSize = 1; this.rain.minEmitPower = this.rain.maxEmitPower = 1; this.rain.color1 = new Color4(0.75, 0.8, 0.86, 0.2); this.rain.color2 = new Color4(0.8, 0.84, 0.9, 0.34); this.rain.colorDead = new Color4(0.8, 0.84, 0.9, 0.2); this.rain.isLocal = false;
    this.splash = make('splash', 500, soft); this.splash.minLifeTime = 0.09; this.splash.maxLifeTime = 0.2; this.splash.minSize = 0.03; this.splash.maxSize = 0.09; this.splash.color1 = this.splash.color2 = new Color4(0.85, 0.88, 0.92, 0.28); this.splash.colorDead = new Color4(0.85, 0.88, 0.92, 0); this.splash.minEmitPower = 0.2; this.splash.maxEmitPower = 0.6; this.splash.direction1 = new Vector3(-0.4, 1, -0.4); this.splash.direction2 = new Vector3(0.4, 1, 0.4);
    this.splash.startPositionFunction = (_m, p) => { const x = this.origin.x + (Math.random() - 0.5) * 22, z = this.origin.z + Math.random() * 20 - 4; p.set(x, terrainHeight(x, z) + 0.02, z); };
    this.dust = make('dust', 420, soft); this.dust.minEmitBox = new Vector3(-34, -1.2, -6); this.dust.maxEmitBox = new Vector3(34, 4, 70); this.dust.minLifeTime = 3; this.dust.maxLifeTime = 7; this.dust.minSize = 3; this.dust.maxSize = 11; this.dust.color1 = new Color4(0.74, 0.58, 0.4, 0.1); this.dust.color2 = new Color4(0.7, 0.55, 0.38, 0.05); this.dust.colorDead = new Color4(0.7, 0.55, 0.38, 0); this.dust.minInitialRotation = 0; this.dust.maxInitialRotation = 6; this.dust.minAngularSpeed = -0.3; this.dust.maxAngularSpeed = 0.3; this.dust.addColorGradient(0, new Color4(0.74, 0.58, 0.4, 0)); this.dust.addColorGradient(0.3, new Color4(0.74, 0.58, 0.4, 0.11)); this.dust.addColorGradient(1, new Color4(0.7, 0.55, 0.38, 0));
    this.puff = make('puff', 500, soft); this.puff.gravity = new Vector3(0, -0.5, 0); this.puff.minInitialRotation = 0; this.puff.maxInitialRotation = 6; this.puff.addSizeGradient(0, 0.12, 0.2); this.puff.addSizeGradient(1, 0.9, 1.7);
    this.chips = make('chips', 400, soft); this.chips.gravity = new Vector3(0, -9, 0); this.chips.minSize = 0.012; this.chips.maxSize = 0.04;
    this.vapour = make('vapour', 60, soft); this.vapour.addSizeGradient(0, 0.03); this.vapour.addSizeGradient(1, 0.3);
    for (const p of [this.puff, this.chips, this.vapour]) { p.emitRate = 0; p.start(); }
  }
  applyQuality(q: QualitySettings) { this.q = q; }
  update(dt: number, cam: FreeCamera, w: WeatherState, light: number, under: boolean) {
    // Particle lifetimes are in seconds: a constant scene ratio leaves the step length to us.
    for (const p of [this.rain, this.splash, this.dust, this.puff, this.chips, this.vapour]) p.updateSpeed = dt;
    this.origin.copyFrom(cam.position); const k = this.q.particles, sw = (p: ParticleSystem, r: number) => { p.emitRate = r; if (r > 0 && !p.isStarted()) p.start(); else if (r <= 0 && p.isStarted()) p.stop(); };
    // Under the roof the rain box starts in front of the eaves.
    this.rain.minEmitBox.z = under ? 3.2 : -7; this.rain.direction1.set(w.windX * 0.9, -13, w.windZ * 0.9); this.rain.direction2.set(w.windX * 1.1, -15, w.windZ * 1.1); sw(this.rain, w.rain > 0.05 ? 3600 * w.rain * k : 0); sw(this.splash, w.rain > 0.05 ? 1400 * w.rain * k : 0);
    this.dust.direction1.set(w.windX * 0.7, -0.1, w.windZ * 0.7); this.dust.direction2.set(w.windX * 1.1, 0.5, w.windZ * 1.1); sw(this.dust, w.dust > 0.12 ? 60 * w.dust * k : 0);
    const l = Math.max(0.06, light); this.rain.color1.a = 0.4 * l + 0.14; this.rain.color2.a = 0.6 * l + 0.2;
  }
  impact(kind: TargetKind | 'ground', p: { x: number; y: number; z: number }, wind: { x: number; z: number }, wet: number) {
    const at = new Vector3(p.x, p.y, p.z - (kind === 'ground' ? 0 : 0.03)), ground = kind === 'ground', far = Math.min(1.8, 1 + p.z / 260);
    this.puff.emitter = at; const c = ground ? (wet > 0.4 ? [0.36, 0.3, 0.24] : [0.7, 0.58, 0.44]) : kind === 'clay' ? [0.85, 0.42, 0.22] : [0.72, 0.7, 0.66]; const a = ground ? 0.62 : kind === 'paper' || kind === 'electronic' ? 0.18 : 0.4;
    this.puff.color1 = new Color4(c[0]!, c[1]!, c[2]!, a); this.puff.color2 = new Color4(c[0]! * 0.9, c[1]! * 0.9, c[2]! * 0.9, a * 0.7); this.puff.colorDead = new Color4(c[0]!, c[1]!, c[2]!, 0); this.puff.minLifeTime = 0.5; this.puff.maxLifeTime = ground ? 1.9 : 0.8; this.puff.minScaleX = this.puff.minScaleY = 0.6 * far; this.puff.maxScaleX = this.puff.maxScaleY = far;
    const up = ground ? 2.6 : 0.5; this.puff.direction1 = new Vector3(-0.5 + wind.x * 0.1, up * 0.4, -0.7 + wind.z * 0.1); this.puff.direction2 = new Vector3(0.5 + wind.x * 0.25, up, 0.3 + wind.z * 0.25); this.puff.minEmitPower = 0.4; this.puff.maxEmitPower = 1.3; this.puff.manualEmitCount = ground ? 16 : 7;
    this.chips.emitter = at; const m = ground ? [0.42, 0.34, 0.25] : kind === 'clay' ? [0.8, 0.33, 0.13] : kind === 'paper' ? [0.9, 0.88, 0.8] : [0.78, 0.76, 0.72]; this.chips.color1 = this.chips.color2 = new Color4(m[0]!, m[1]!, m[2]!, 1); this.chips.colorDead = new Color4(m[0]!, m[1]!, m[2]!, 0.4); this.chips.minLifeTime = 0.25; this.chips.maxLifeTime = 0.8; this.chips.direction1 = new Vector3(-1.3, 0.2, -2); this.chips.direction2 = new Vector3(1.3, ground ? 3.6 : 1.8, -0.2); this.chips.minEmitPower = 0.8; this.chips.maxEmitPower = 2; this.chips.manualEmitCount = ground ? 18 : 12;
  }
  muzzle(p: Vector3, f: Vector3, strength: number) { this.vapour.emitter = p.clone(); this.vapour.color1 = new Color4(0.86, 0.86, 0.88, 0.16 * strength); this.vapour.color2 = new Color4(0.8, 0.8, 0.82, 0.08 * strength); this.vapour.colorDead = new Color4(0.8, 0.8, 0.8, 0); this.vapour.minLifeTime = 0.25; this.vapour.maxLifeTime = 0.8; this.vapour.direction1 = f.scale(1.2).add(new Vector3(-0.16, 0, 0)); this.vapour.direction2 = f.scale(3).add(new Vector3(0.16, 0.3, 0)); this.vapour.manualEmitCount = Math.round(9 * strength); }
  clear() { for (const p of [this.puff, this.chips, this.vapour]) p.reset(); }
}
