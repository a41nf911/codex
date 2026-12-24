import { FreeCamera, PBRBaseMaterial, Quaternion, Scene, Vector3 } from '../engine/babylon';
import type { EngineHandle } from '../engine/EngineManager';
import { MaterialLibrary } from '../engine/materials';
import { log } from '../core/log';
import { clamp, damp, deg } from '../core/math';
import { settings } from '../core/settings';
import { game } from '../core/state';
import { WeatherSim } from '../sim/weather';
import { setGround } from '../sim/terrain';
import { guessPreset, PRESETS, type PresetName, type QualitySettings } from '../graphics/quality';
import { PostManager } from '../graphics/PostManager';
import { PerformanceManager } from '../graphics/PerformanceManager';
import { LightingManager } from '../world/LightingManager';
import { AudioManager } from '../audio/AudioManager';
import { InputManager } from '../input/InputManager';
import { VIEW_LAYER } from '../equipment/models';
import { probe } from './bake';
import { eye, installFrontLight } from './light';
import { EXITS, land, Town } from './plan';
import { TownView } from './TownView';

/** Tunnel Front: owns every system of this mode and runs its frame. Takes the place of the range's Game while the mode is open. */
export class FrontGame {
  readonly scene: Scene; readonly camera: FreeCamera; readonly weather = new WeatherSim(5, 'clear', 15.7); readonly audio = new AudioManager(); readonly input: InputManager;
  quality: QualitySettings; perf: PerformanceManager; lighting!: LightingManager; post!: PostManager; lib!: MaterialLibrary; readonly town = new Town(); view!: TownView;
  private autoPreset: PresetName; private pendingPreset: PresetName | null = null; private lastNow = 0; private disposed = false; autoLoop = true; private off: (() => void)[] = [];
  /** Where the camera is put by tests and films, instead of the player's eyes. */
  fly: { x: number; y: number; z: number; yaw: number; pitch: number } | null = null; private adapted = 1;
  readonly ready: Promise<void>;

  constructor(readonly handle: EngineHandle, readonly canvas: HTMLCanvasElement) {
    this.autoPreset = guessPreset(handle.device); this.quality = { ...PRESETS[settings.get().quality === 'auto' ? this.autoPreset : (settings.get().quality as PresetName)] };
    const s = (this.scene = new Scene(handle.engine)); s.skipPointerMovePicking = s.skipPointerDownPicking = s.skipPointerUpPicking = true; s.autoClear = true; s.clearColor.set(0, 0, 0, 1);
    this.camera = new FreeCamera('eye', new Vector3(0, 1.64, 0), s); this.camera.rotationQuaternion = new Quaternion(); this.camera.minZ = 0.045; this.camera.maxZ = 4300; this.camera.layerMask = 0x0fffffff | VIEW_LAYER; s.activeCamera = this.camera;
    this.perf = new PerformanceManager(handle.engine, (p) => { log.info('graphics preset lowered to', p); this.autoPreset = p; this.pendingPreset = p; }); this.perf.applyScale(this.quality);
    this.input = new InputManager(canvas); this.input.captureWanted = () => { const g = game.get(); return g.screen === 'play' && !g.panel; };
    game.set({ backend: handle.backend }); this.ready = this.build();
  }
  private async build() {
    const s = this.scene, q = this.quality, step = (n: number, k: string) => { game.set({ load: n, loadStep: k }); return new Promise((r) => setTimeout(r, 0)); };
    await step(0.05, 'terrain'); setGround(land); installFrontLight(); if (this.handle.backend === 'WebGPU') PBRBaseMaterial.ForceGLSL = true;
    this.lib = new MaterialLibrary(s); this.lighting = new LightingManager(s, q); this.view = new TownView(s, this.town); await this.view.build((k) => step(0.08 + 0.6 * k, 'range'));
    await step(0.7, 'equipment'); this.lighting.applyQuality(q); this.lighting.addCaster(...this.view.casters); this.post = new PostManager(s, this.camera, q);
    this.weather.setTargets({ dust: 0.42, cloud: 0.3, wind: 2.4, gust: 1.6 }, true); this.applySettings(); this.off.push(settings.subscribe(() => this.applySettings()));
    await step(0.82, 'light'); this.lighting.update(this.weather.state, 0); this.start(); if (this.autoLoop) await this.warm();
    game.set({ load: 1, screen: 'play' }); log.info(`tunnel front ready on ${this.handle.backend}, preset ${q.name}, ${this.view.corners} corners`);
  }
  settled() { return this.lighting.ambientReady && this.scene.meshes.every((m) => !m.isEnabled() || !m.isVisible || !m.subMeshes?.length || m.isReady(true)); }
  private warm() { return new Promise<void>((ok) => { let n = 0; const o = this.scene.onAfterRenderObservable.add(() => { if (++n > 2 && (this.settled() || n > 240)) { this.scene.onAfterRenderObservable.remove(o); ok(); } else game.set({ load: Math.min(0.99, 0.82 + n * 0.004) }); }); }); }

  /* ----- the frame loop, kept alive the same way as on the range ----- */
  private start() {
    this.lastNow = performance.now(); if (this.autoLoop) this.handle.engine.runRenderLoop(this.loop);
    const on = (t: EventTarget, n: string, f: EventListener, c = false) => { t.addEventListener(n, f, c); this.off.push(() => t.removeEventListener(n, f, c)); }, wake = () => this.wake();
    on(window, 'resize', () => { this.perf.applyScale(this.quality); this.handle.engine.resize(); }); on(document, 'visibilitychange', () => this.visibility()); on(window, 'pageshow', wake); on(window, 'focus', wake); on(window, 'pointerdown', wake, true); on(this.canvas, 'webglcontextlost', () => this.fail('context'));
    if (this.autoLoop) this.guard = window.setInterval(() => { if (!document.hidden && performance.now() - this.lastTick > 2500) this.wake(); }, 1000);
  }
  private guard = 0; private lastTick = 0; private faults = 0; onFail: ((why: string) => void) | null = null;
  private fail(why: string) { if (this.disposed) return; const f = this.onFail; this.onFail = null; f?.(why); }
  private visibility() { const h = document.hidden; this.audio.suspend(h); if (h) this.handle.engine.stopRenderLoop(); else this.wake(true); }
  private wake(force = false) { if (!this.autoLoop || this.disposed || document.hidden || (!force && performance.now() - this.lastTick < 1000)) return; this.audio.suspend(false); this.lastNow = this.lastTick = performance.now(); this.handle.engine.stopRenderLoop(); this.handle.engine.runRenderLoop(this.loop); }
  private loop = () => { this.lastTick = performance.now(); try { this.step(); this.faults = 0; } catch (e) { if (this.faults++ < 3) log.error('frame failed', e); if (this.faults === 90) this.fail(String(e)); } };
  private step() { const now = performance.now(); if (!this.perf.gate(now)) return; const ms = now - this.lastNow; this.lastNow = now; this.frame(Math.min(ms / 1000, 0.1)); if (game.get().screen !== 'loading') this.perf.frame(ms, this.quality); }
  frame(dt: number) { this.update(dt); this.scene.render(); }
  applySettings() { const s = settings.get(); this.audio.applySettings(s); const want = s.quality === 'auto' ? this.autoPreset : s.quality; if (want !== this.quality.name) this.pendingPreset = want; else this.perf.applyScale(this.quality); }
  private setPreset(n: PresetName) { const q = (this.quality = { ...PRESETS[n] }); this.perf.applyScale(q); this.lighting.applyQuality(q); this.post.applyQuality(q); }

  update(dt: number) {
    if (this.pendingPreset) { this.setPreset(this.pendingPreset); this.pendingPreset = null; }
    this.input.poll(dt); this.weather.update(dt); const c = this.camera, f = this.fly;
    if (f) { c.position.set(f.x, f.y, f.z); Quaternion.RotationYawPitchRollToRef(f.yaw, f.pitch, 0, c.rotationQuaternion!); }
    c.fov = settings.get().fov * deg; c.computeWorldMatrix(); this.light(dt);
  }
  /** Eyes open in the dark and close in daylight, slowly enough to be felt. */
  private light(dt: number) {
    const p = this.camera.position, under = p.y < land(p.x, p.z) - 0.35; eye.probe = probe(this.town, p.x, p.y, p.z); this.view.update(under); this.view.show(p.y < 1.2 || EXITS.some((e) => Math.hypot(e.x - p.x, e.z - p.z) < 9), p.y > -4.3 || eye.probe > 0);
    this.lighting.update(this.weather.state, dt); const goal = eye.probe > 0 ? clamp(1.25 / (0.35 + eye.probe * 0.9), 0.95, 2.3) : 4.2; this.adapted = dt ? damp(this.adapted, goal, goal > this.adapted ? 0.9 : 1.7, dt) : goal; this.post.update(this.adapted, 0, 0.3, 0);
  }
  dispose() { this.disposed = true; clearInterval(this.guard); this.handle.engine.stopRenderLoop(); for (const f of this.off) f(); this.input.dispose(); setGround(null); this.scene.dispose(); this.handle.engine.dispose(); }
}
