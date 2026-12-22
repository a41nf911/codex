import { Color3, FreeCamera, Matrix, Mesh, PBRBaseMaterial, MeshBuilder, Quaternion, Scene, StandardMaterial, Vector2, Vector3 } from './babylon';
import type { EngineHandle } from './EngineManager';
import { MaterialLibrary } from './materials';
import { log } from '../core/log';
import { installRidgeShade } from '../world/ShadePlugin';
import { clamp, damp, deg, lerp, smoothstep } from '../core/math';
import { Rng, Noise2 } from '../core/rng';
import { settings } from '../core/settings';
import { game, type Device, type Screen } from '../core/state';
import { TIME_PRESETS, WeatherSim, type WeatherPreset, type WeatherTargets } from '../sim/weather';
import { MAX_AGE, STEP, stepProjectile, type ProjectileState } from '../sim/projectile';
import { gravelMask, terrainHeight } from '../sim/terrain';
import { guessPreset, PRESETS, type PresetName, type QualitySettings } from '../graphics/quality';
import { PostManager } from '../graphics/PostManager';
import { PerformanceManager } from '../graphics/PerformanceManager';
import { LightingManager } from '../world/LightingManager';
import { TerrainManager } from '../world/TerrainManager';
import { VegetationManager, windUniform } from '../world/VegetationManager';
import { FacilityManager, SLAB_TOP } from '../world/FacilityManager';
import { EffectsManager } from '../world/EffectsManager';
import { constrain, onSlab, STANCE_SPEED, STANCE_SWAY, STANCES, underRoof } from '../world/locomotion';
import { EquipmentManager, type Pose } from '../equipment/EquipmentManager';
import { SCOPE, VIEW_LAYER } from '../equipment/models';
import { ScopeRenderer } from '../optics/ScopeRenderer';
import { TargetManager, type TargetHit } from '../targets/TargetManager';
import { BlockStack } from '../targets/BlockStack';
import { InstrumentManager } from '../instruments/InstrumentManager';
import { AudioManager } from '../audio/AudioManager';
import { InputManager, type Action } from '../input/InputManager';
import { ModeRun, MODES, type ModeId } from '../modes/modes';
import { ReplayManager, type ShotTape } from '../modes/ReplayManager';
import { sessions, type SessionRecord, type ShotRecord } from '../data/analytics';

interface Flying extends ProjectileState { prev: Vector3; path: number[]; ticks: number; eye: Vector3; dir: Vector3; speed0: number; windAt0: number; trace: Mesh }

/** Application Manager: owns every system and runs the frame. */
export class Game {
  readonly scene: Scene; readonly camera: FreeCamera; readonly weather = new WeatherSim(); readonly audio = new AudioManager(); readonly input: InputManager;
  quality!: QualitySettings; private autoPreset: PresetName;
  lighting!: LightingManager; terrain!: TerrainManager; plants!: VegetationManager; facility!: FacilityManager; fx!: EffectsManager; post!: PostManager; perf: PerformanceManager;
  gear!: EquipmentManager; scope!: ScopeRenderer; targets!: TargetManager; blocks!: BlockStack; tools!: InstrumentManager; replay!: ReplayManager; lib!: MaterialLibrary;
  private run = new ModeRun(MODES.free); private flying: Flying[] = []; private traces: Mesh[] = []; private rng = new Rng(1); private swayNoise = new Noise2(77);
  pos = new Vector3(0, 0, -0.15); yaw = 0; pitch = 0.01; private eye = STANCES[0] as number; private stance = 0; private speed = 0; private vel = { x: 0, z: 0 };
  private breath = 1; private hold = 0; private t = 0; private hudT = 0; private zoomLevel = 0.45; private rangeZoom = 6; private rangeUp = 0; private hitId = 0; private record: SessionRecord | null = null; private missPending = 0;
  photo = { ev: 0, dof: false, focus: 12, fov: 60, fstop: 2.8 }; private menuT = 0; private paused = false; private lastNow = 0; private disposed = false; autoLoop = true; private pendingPreset: PresetName | null = null;
  readonly ready: Promise<void>;

  constructor(readonly handle: EngineHandle, readonly canvas: HTMLCanvasElement) {
    this.autoPreset = guessPreset(handle.device); this.quality = { ...PRESETS[settings.get().quality === 'auto' ? this.autoPreset : (settings.get().quality as PresetName)] };
    this.scene = new Scene(handle.engine); this.scene.skipPointerMovePicking = true; this.scene.skipPointerDownPicking = this.scene.skipPointerUpPicking = true; this.scene.autoClear = true; this.scene.clearColor.set(0, 0, 0, 1);
    this.camera = new FreeCamera('eye', new Vector3(0, 1.64, 0), this.scene); this.camera.rotationQuaternion = new Quaternion(); this.camera.minZ = 0.045; this.camera.maxZ = 4300; this.camera.layerMask = 0x0fffffff | VIEW_LAYER; this.scene.activeCamera = this.camera;
    this.perf = new PerformanceManager(handle.engine, (p) => { log.info('graphics preset lowered to', p); this.autoPreset = p; this.pendingPreset = p; }); this.perf.applyScale(this.quality);
    this.input = new InputManager(canvas); this.input.captureWanted = () => { const g = game.get(); return g.screen === 'play' && !g.panel && (!g.device || (g.device === 'range' && this.rangeUp > 0.5)); };
    this.input.onAction = (a) => this.act(a); this.input.onDrag = (x, y) => this.drag(x, y); this.input.onTap = (x, y) => { if (game.get().device) this.tools.tap(x, y); };
    game.set({ backend: handle.backend }); this.ready = this.build();
  }

  private async build() {
    const s = this.scene, q = this.quality, step = (n: number, k: string) => { game.set({ load: n, loadStep: k }); return new Promise((r) => setTimeout(r, 0)); };
    await step(0.06, 'terrain'); installRidgeShade(); if (this.handle.backend === 'WebGPU') PBRBaseMaterial.ForceGLSL = true; this.lib = new MaterialLibrary(s); this.lighting = new LightingManager(s, q); this.terrain = new TerrainManager(s, q);
    await step(0.2, 'plants'); this.plants = new VegetationManager(s); let done = 0; const files = VegetationManager.FILES; await Promise.all(files.map(async (f) => { try { await this.plants.load(f); } catch (e) { log.error(`model ${f} skipped`, e); } done++; game.set({ load: 0.2 + 0.35 * (done / files.length) }); }));
    this.plants.scatter(q); await step(0.6, 'range'); this.facility = new FacilityManager(s, this.lib); this.targets = new TargetManager(s, this.lib); this.blocks = new BlockStack(s, this.lib);
    await step(0.7, 'equipment'); this.gear = new EquipmentManager(s, this.lib, this.camera, this.audio); this.scope = new ScopeRenderer(s, q); this.gear.onLens = (m) => { this.scope.attach(m.lens); this.scope.zoom = lerp(this.gear.spec.zoom[0], this.gear.spec.zoom[1], this.zoomLevel); }; this.gear.select(0, 0);
    this.tools = new InstrumentManager(s, this.lib, this.camera, this.weather); this.tools.onPress = () => { this.audio.mechanism('button'); this.input.haptic(8); }; this.fx = new EffectsManager(s, q); this.replay = new ReplayManager(s); this.replay.onImpact = (t) => { if (t.surface) { this.fx.impact(t.surface, t.end, { x: 0, z: 0 }, 0); this.audio.impact(t.surface, t.end, this.camera.position, 0.25); } }; this.replay.onLaunch = () => this.audio.shot(this.gear.spec.sound);
    const cast = () => this.lighting.addCaster(...this.plants.casters, ...this.facility.casters, ...this.targets.casters, ...this.tools.casters); this.lighting.applyQuality(q); cast(); this.post = new PostManager(s, this.camera, q);
    this.targets.onClayLost = () => this.run.miss(); this.applySettings(); settings.subscribe(() => this.applySettings());
    await step(0.82, 'light'); this.lighting.update(this.weather.state, 0); this.terrain.update(this.lighting.sunDir, 0, false); this.placeCamera(0);
    this.start(); if (this.autoLoop) await this.warm();
    game.set({ load: 1, screen: 'menu' }); this.audio.setMusic(true); log.info(`ready on ${this.handle.backend}, preset ${q.name}`);
    this.blocks.load().then(() => this.lighting.addCaster(...this.blocks.casters)).catch((e) => log.warn('physics blocks unavailable', e));
  }
  /** True once every visible mesh has its shader and textures. */
  settled() { return this.lighting.ambientReady && this.scene.meshes.every((m) => !m.isEnabled() || !m.isVisible || !m.subMeshes?.length || m.isReady(true)); }
  private warm() { return new Promise<void>((ok) => { let n = 0; const o = this.scene.onAfterRenderObservable.add(() => { if (++n > 2 && (this.settled() || n > 240)) { this.scene.onAfterRenderObservable.remove(o); ok(); } else game.set({ load: Math.min(0.99, 0.82 + n * 0.004) }); }); }); }

  start() {
    this.lastNow = performance.now(); const e = this.handle.engine;
    if (this.autoLoop) e.runRenderLoop(this.loop);
    window.addEventListener('resize', this.resize); document.addEventListener('visibilitychange', this.visibility); window.addEventListener('pageshow', this.wake); window.addEventListener('focus', this.wake); window.addEventListener('pointerdown', this.wake, true);
    this.canvas.addEventListener('webglcontextlost', () => { log.warn('graphics context lost'); this.fail('context'); }); if (this.autoLoop) this.guard = window.setInterval(() => { if (!document.hidden && performance.now() - this.lastTick > 2500) { log.warn('no frames for a while, restarting the loop'); this.wake(); } }, 1000);
  }
  private resize = () => { this.perf.applyScale(this.quality); this.handle.engine.resize(); };
  /** Rendering and sound stop while the page is hidden. */
  private visibility = () => { const h = document.hidden; this.audio.suspend(h); if (h) { this.handle.engine.stopRenderLoop(); if (game.get().screen === 'play') this.act('pause'); } else this.wake(true); };
  private guard = 0; private lastTick = 0; private faults = 0;
  /** Set by the page: the picture cannot continue and the game must be started again. */
  onFail: ((why: string) => void) | null = null;
  private fail(why: string) { if (this.disposed) return; const f = this.onFail; this.onFail = null; f?.(why); }
  /** Starts drawing again if it has stopped for any reason. Some in-app browsers never report that the page is visible again. */
  private wake = (force: unknown = false) => { if (!this.autoLoop || this.disposed || document.hidden || (force !== true && performance.now() - this.lastTick < 1000)) return; this.audio.suspend(false); this.lastNow = this.lastTick = performance.now(); this.handle.engine.stopRenderLoop(); this.handle.engine.runRenderLoop(this.loop); };
  /** One bad frame must not end the loop, but the same fault over and over means the game has to restart. */
  private loop = () => { this.lastTick = performance.now(); try { this.step(); this.faults = 0; } catch (e) { if (this.faults++ < 3) log.error('frame failed', e); if (this.faults === 90) this.fail(errorText(e)); } };
  private step() { const now = performance.now(); if (!this.perf.gate(now)) return; const ms = now - this.lastNow; this.lastNow = now; this.frame(Math.min(ms / 1000, 0.1)); if (game.get().screen !== 'loading') this.perf.frame(ms, this.quality); }
  /** Advances and draws one frame. Tests call this directly with a fixed step. */
  frame(dt: number) { this.update(dt); this.scene.render(); }

  applySettings() {
    const s = settings.get(); this.audio.applySettings(s); this.scope.style = s.reticle; this.scope.light = s.reticleLight; this.scope.glow = Color3.FromHexString(s.reticleColor).toLinearSpace();
    const want = s.quality === 'auto' ? this.autoPreset : s.quality; if (want !== this.quality.name) this.pendingPreset = want; else this.perf.applyScale(this.quality);
  }
  private setPreset(n: PresetName) {
    const old = this.quality, q = (this.quality = { ...PRESETS[n] }); this.perf.applyScale(q); if (old.terrainDetail !== q.terrainDetail || old.triplanar !== q.triplanar) this.terrain.applyQuality(q);
    this.plants.scatter(q); this.lighting.applyQuality(q); this.lighting.addCaster(...this.plants.casters); this.scope.applyQuality(q); this.post.applyQuality(q); this.fx.applyQuality(q);
  }

  /* ----- commands from the interface ----- */
  setScreen(s: Screen) {
    const from = game.get().screen; if (from === 'photo') { this.post.setDepthOfField(false, 10, 2.8); this.post.setBias(0); } if (from === 'replay') this.replay.stop(); if (from === 'showroom') this.gear.setStudio(0);
    if (s !== 'play') this.input.release(); if (s === 'photo') this.photo.fov = this.camera.fov / deg; if (s === 'showroom') { this.gear.yaw = 0.95; this.gear.pitch = -0.12; this.gear.setStudio(0.9); } if (s === 'replay') { this.replay.start(); game.set({ replayIndex: this.replay.index, replayCount: this.replay.tapes.length }); }
    this.paused = s === 'pause' || s === 'results' || s === 'photo' || s === 'replay'; game.set({ screen: s, panel: null }); this.audio.setMusic(s === 'menu' || s === 'showroom'); if (s === 'menu') { this.tools.close(); game.set({ device: null }); }
  }
  play(id: ModeId) {
    this.audio.unlock(); this.finishRecord(false); const d = MODES[id]; this.run = new ModeRun(d); this.rng = new Rng(d.seed || 1 + Math.floor(Math.random() * 1e6)); this.targets.reset(); this.targets.seed(d.seed || this.rng.int(1e6)); this.blocks.reset(); this.targets.clayRate = d.clayRate; this.targets.speed = d.moverSpeed || 1; this.targets.moverOn = d.moverSpeed > 0; this.replay.clear(); this.clearFlying(); this.tools.close(); this.tools.resetSession();
    if (d.weather) { this.weather.reseed(d.seed); this.weather.setPreset(d.weather, true); } if (d.time !== null) this.weather.state.time = d.time; if (d.weather || d.time !== null) this.weather.timeRate = 0; this.weather.resetStats();
    this.pos.set(0, 0, -0.15); this.yaw = 0; this.pitch = 0.01; this.vel = { x: 0, z: 0 }; this.stance = 0; this.breath = 1; this.gear.ammo = this.gear.spec.capacity; this.gear.reloading = 0; this.newRecord(id);
    game.set({ mode: id, score: 0, shots: 0, hits: 0, streak: 0, result: null, lastHit: null, stance: 0, device: null, timeLeft: d.seconds, shotsLeft: d.shots }); this.setScreen('play');
  }
  private newRecord(mode: ModeId) { const w = this.weather.state; this.record = { id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, start: Date.now(), seconds: 0, mode, equipment: this.gear.spec.id, score: 0, stars: 0, completed: false, shots: [], env: { wind: w.windNow, temp: w.temp, humidity: w.humidity, pressure: w.pressure, time: w.time } }; }
  /** Stores the session if anything was fired. */
  finishRecord(completed: boolean) { const r = this.record; this.record = null; if (!r || !r.shots.length) return; r.completed = completed; r.score = this.run.score; r.stars = this.run.stars(); void sessions.save(r); }
  quit() { this.finishRecord(false); this.clearFlying(); this.setScreen('menu'); }
  equip(i: number, f: number) { this.gear.select(i, f); this.scope.zoom = lerp(this.gear.spec.zoom[0], this.gear.spec.zoom[1], this.zoomLevel); game.set({ equipment: i, finish: f }); if (this.record && !this.record.shots.length) this.record.equipment = this.gear.spec.id; }
  setWeather(p: WeatherPreset) { this.weather.setPreset(p); } setWeatherValue(v: Partial<WeatherTargets>) { this.weather.setTargets(v); }
  setTime(h: number) { this.weather.state.time = h; game.set({ time: h }); } timePreset(k: keyof typeof TIME_PRESETS) { this.setTime(TIME_PRESETS[k]); }
  openDevice(d: Exclude<Device, null>) { this.tools.toggle(d); const open = this.tools.open; if (open) { this.input.release(); this.audio.mechanism('raise'); } game.set({ device: open }); }
  setZoom(v: number) { this.zoomLevel = clamp(v, 0, 1); const [a, b] = this.gear.spec.zoom; this.scope.zoom = a * Math.pow(b / a, this.zoomLevel); this.audio.mechanism('zoom'); } get zoomFraction() { return this.zoomLevel; }
  setStance(s: 0 | 1 | 2) { this.stance = s; game.set({ stance: s }); this.audio.mechanism('raise'); }
  replayTo(i: number) { this.replay.start(i); game.set({ replayIndex: this.replay.index }); } replayView(v: number) { this.replay.view = v; game.set({ replayView: v }); } replaySlow(v: boolean) { this.replay.slow = v; game.set({ replaySlow: v }); }
  /** Draws one large frame with full processing and returns it as a PNG data address. */
  capture(): Promise<string> {
    const e = this.handle.engine, before = e.getHardwareScalingLevel(), k = Math.min(1, Math.max(0.4, e.getRenderWidth() / 2560)); e.setHardwareScalingLevel(before * k);
    try { for (let i = 0; i < 2; i++) { e.beginFrame(); this.frame(0); e.endFrame(); } return Promise.resolve(this.canvas.toDataURL('image/png')); } finally { e.setHardwareScalingLevel(before); }
  }
  drag(x: number, y: number) { const g = game.get(); if (g.screen === 'showroom') { this.gear.autoSpin = false; this.gear.yaw -= x * 0.008; this.gear.pitch = clamp(this.gear.pitch - y * 0.006, -1.2, 1.2); } else if (g.device) this.tools.drag(x, y); else if (g.screen === 'photo') { this.yaw += x * 0.003; this.pitch = clamp(this.pitch + y * 0.003, -1.4, 1.4); } }
  pinch(ratio: number) { const g = game.get(); if (g.screen === 'showroom') this.gear.dist = clamp(this.gear.dist / ratio, 0.45, 1.6); else this.setZoom(this.zoomLevel + Math.log2(ratio) * 0.55); }

  act(a: Action) {
    const g = game.get(); if (g.screen !== 'play') return; if (a === 'pause') { this.setScreen('pause'); return; }
    if (a === 'hud') settings.set({ hud: !settings.get().hud }); if (a === 'photo') { this.setScreen('photo'); return; }
    if (a === 'meter' || a === 'range' || a === 'chrono') { this.openDevice(a); return; } if (a === 'light') { if (g.device) this.tools.press('light'); else settings.set({ reticleLight: settings.get().reticleLight > 0.05 ? 0 : 0.6 }); }
    if (a === 'zoomIn' || a === 'zoomOut') { const d = a === 'zoomIn' ? 1 : -1; if (g.device === 'range') this.rangeZoom = clamp(this.rangeZoom + d, 4, 10); else this.setZoom(this.zoomLevel + d * 0.08); }
    if (g.device && a === 'interact') { this.tools.press('mode'); return; } if (a === 'fire') { if (g.device === 'range') this.measure(); else if (!g.device) this.shoot(); }
    if (g.device) return; if (a === 'reload' && this.gear.reload()) game.set({ reloading: true }); if (a === 'stance') this.setStance(((this.stance + 1) % 3) as 0 | 1 | 2); if (a === 'inspect') this.inspecting = this.inspecting > 0 ? 0 : 6;
  }
  private inspecting = 0;
  private measure() { if (this.rangeUp < 0.6) return; const f = this.camera.getDirection(Vector3.Forward()), r = this.targets.rayDistance(this.camera.position, f); this.audio.mechanism('button'); if (r) { this.tools.ranges.push(r); game.set({ lastHit: { text: 'range', value: r.dist, id: ++this.hitId } }); } }

  private shoot() {
    const g = this.gear; if (this.run.done) return; if (g.ammo <= 0 && g.reloading <= 0) { if (g.reload()) game.set({ reloading: true }); return; } if (!g.ready) return; this.inspecting = 0;
    const sp = g.spec, dir = this.camera.getDirection(Vector3.Forward()), up = this.camera.getDirection(Vector3.Up()), right = this.camera.getDirection(Vector3.Right()), aimed = g.aim > 0.8, loose = sp.spread + (aimed ? 0 : 0.0032) + this.speed * 0.0025;
    const d = dir.add(up.scale(Math.tan(g.lift) + this.rng.gauss() * loose)).add(right.scale(this.rng.gauss() * loose)).normalize(), speed = sp.shot.speed * (1 + this.rng.gauss() * 0.0035), eye = this.camera.position.clone(), o = eye.add(up.scale(-SCOPE.y)).add(dir.scale(0.35));
    g.fire(); this.audio.shot(sp.sound); this.input.haptic(sp.kick > 0.5 ? 35 : 18); this.fx.muzzle(eye.add(up.scale(-SCOPE.y)).add(dir.scale(g.model.muzzleZ + 0.2)).add(aimed ? Vector3.ZeroReadOnly : right.scale(0.12)), dir, sp.kick * 0.8 + 0.12); this.tools.record(speed);
    const reduced = settings.get().reducedMotion ? 0.35 : 1; this.pitch -= 0.0052 * sp.kick * reduced; this.yaw += (this.rng.next() - 0.45) * 0.0028 * sp.kick * reduced;
    const f: Flying = { pos: { x: o.x, y: o.y, z: o.z }, vel: { x: d.x * speed, y: d.y * speed, z: d.z * speed }, age: 0, prev: o.clone(), path: [o.x, o.y, o.z], ticks: 0, eye, dir, speed0: speed, windAt0: this.weather.state.windNow, trace: this.trace() }; this.flying.push(f);
    const e = this.run.shot(); if (e) { this.weather.setPreset(e.preset); game.set({ notice: `weather:${e.preset}` }); } game.set({ shots: this.run.shots, ammo: g.ammo });
  }
  private trace(): Mesh {
    const free = this.traces.find((m) => !m.isEnabled()); if (free) { free.setEnabled(true); return free; }
    const m = MeshBuilder.CreateCylinder('trace', { height: 1, diameterTop: 0.004, diameterBottom: 0.02, tessellation: 6 }, this.scene); m.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2));
    const k = (this.scene.getMaterialByName('trace') as StandardMaterial | null) ?? Object.assign(new StandardMaterial('trace', this.scene), { disableLighting: true, alpha: 0.5 }); k.emissiveColor = new Color3(0.95, 0.88, 0.72); m.material = k; m.isPickable = false; m.applyFog = false; this.traces.push(m); return m;
  }
  private clearFlying() { for (const f of this.flying) f.trace.setEnabled(false); this.flying = []; }

  private flight(dt: number) {
    const sp = this.gear.spec, energy = clamp(sp.shot.speed / 430, 0.4, 1), show = settings.get().trace;
    for (const f of this.flying) {
      let left = Math.min(dt, 0.1), over = false; const a = new Vector3(), b = new Vector3();
      while (left > 0 && !over) {
        left -= STEP; a.set(f.pos.x, f.pos.y, f.pos.z); stepProjectile(f, sp.shot, this.weather.windAt(f.pos.z)); b.set(f.pos.x, f.pos.y, f.pos.z); f.ticks++; if (f.ticks % 4 === 0) f.path.push(b.x, b.y, b.z);
        let hit: TargetHit | null = this.targets.test(a, b, energy); const bl = this.blocks.test(a, b, energy); if (bl && (!hit || bl.t < hit.t)) hit = { id: 'block', kind: 'block', points: 4, ring: 0, inner: false, x: 0, y: 0, radius: 0, dist: bl.at.z, at: bl.at, t: bl.t };
        const g = terrainHeight(b.x, b.z); if (hit) { this.land(f, hit, new Vector3(hit.at.x, hit.at.y, hit.at.z), hit.kind); over = true; } else if (b.y < g) { const ga = terrainHeight(a.x, a.z), t = clamp((a.y - ga) / (a.y - ga - (b.y - g) || 1), 0, 1); this.land(f, null, Vector3.Lerp(a, b, t), 'ground'); over = true; } else if (f.age > MAX_AGE) { this.land(f, null, b.clone(), null); over = true; }
      }
      if (over) { f.trace.setEnabled(false); f.age = Infinity; continue; }
      const d = b.subtract(f.prev), l = Math.max(0.5, d.length()); f.trace.setEnabled(show && f.age > 0.015); f.trace.position.copyFrom(b); f.trace.lookAt(b.add(d)); const w = 1 + Vector3.Distance(b, this.camera.position) * 0.018 * (this.gear.aim > 0.5 ? 0.35 : 1); f.trace.scaling.set(w, w, Math.min(2.4, l)); f.prev.copyFrom(b);
    }
    this.flying = this.flying.filter((f) => f.age !== Infinity); if (!this.flying.length && this.gear.cycle < 0.3) this.run.settle();
  }
  private land(f: Flying, hit: TargetHit | null, at: Vector3, surface: ShotTape['surface']) {
    if (surface) { const spec = hit && hit.kind === 'steel' ? 0.25 : 0.2; this.fx.impact(surface, at, this.weather.windAt(at.z), this.weather.state.wetness); this.audio.impact(surface, at, this.camera.position, spec); }
    f.path.push(at.x, at.y, at.z); this.replay.add({ path: f.path, step: STEP * 4, flight: f.ticks * STEP, eye: f.eye, dir: f.dir, hit, end: at, surface, speed: f.speed0, wind: f.windAt0 });
    const pts = hit ? this.run.hit(hit.kind, hit.points) : 0; if (!hit) { this.run.miss(); this.missPending++; }
    const r: ShotRecord = { hit: !!hit, kind: hit?.kind ?? 'none', points: pts, ring: hit?.ring ?? 0, x: hit ? hit.x : 0, y: hit ? hit.y : 0, dist: Math.hypot(at.x - f.eye.x, at.z - f.eye.z), wind: f.windAt0, speed: f.speed0 }; if (hit && (hit.kind === 'paper' || hit.kind === 'electronic')) { const a = Math.atan2(hit.y, hit.x); r.x = Math.cos(a) * hit.radius; r.y = Math.sin(a) * hit.radius; } this.record?.shots.push(r);
    if (hit) { const delay = Math.min(900, (r.dist / 343) * 1000); const id = ++this.hitId; game.set({ lastHit: { text: hit.inner ? 'inner' : hit.ring ? 'ring' : hit.kind, value: hit.ring || pts, id }, score: this.run.score, hits: this.run.hits, streak: this.run.streak }); if (hit.ring) setTimeout(() => this.audio.chime(hit.ring), delay); }
    else game.set({ lastHit: { text: 'miss', value: 0, id: ++this.hitId }, streak: 0 });
  }

  private placeCamera(dt: number) {
    const g = game.get(), s = settings.get(), cam = this.camera; const ground = onSlab(this.pos.x, this.pos.z) ? SLAB_TOP : terrainHeight(this.pos.x, this.pos.z); this.eye = damp(this.eye, STANCES[this.stance]!, 5, dt); this.pos.y = dt ? damp(this.pos.y, ground, 14, dt) : ground;
    const aim = this.gear.aim, calm = s.reducedMotion ? 0.4 : 1, bob = s.reducedMotion ? 0 : 1; const st = STANCE_SWAY[this.stance]!, amp = this.gear.spec.sway * s.sway * st * (1 - 0.88 * this.hold) * (1 + (1 - this.breath) * 0.9), n = this.swayNoise, t = this.t;
    // Breathing is a slow vertical figure, hand movement is smooth noise on top.
    const sx = (0.00115 * Math.sin(t * 0.83) + 0.0016 * n.at(t * 0.5, 3)) * amp * lerp(0.6, 1, aim) * calm, sy = (0.0019 * Math.sin(t * 1.66) + 0.0014 * n.at(t * 0.56, 9)) * amp * lerp(0.6, 1, aim) * calm; const step = Math.sin(this.stride) * 0.018 * this.speed * bob * (1 - aim * 0.7);
    cam.position.set(this.pos.x + Math.cos(this.stride * 0.5) * 0.012 * this.speed * bob, this.pos.y + this.eye + step + 0.003 * Math.sin(t * 1.6) * bob, this.pos.z); Quaternion.RotationYawPitchRollToRef(this.yaw + sx, this.pitch + sy, 0, cam.rotationQuaternion!);
    const wide = this.handle.engine.getAspectRatio(cam); let v = s.fov * deg; if (wide < 1) v = Math.min(1.75, 2 * Math.atan(Math.tan(v / 2) * Math.min(1.25, 1 / Math.sqrt(wide)))); const aimFov = 38 * deg * (wide < 0.75 ? 0.75 / Math.max(wide, 0.4) : 1); const rz = 2 * Math.atan(Math.tan(24 * deg) / this.rangeZoom); cam.fov = lerp(lerp(v, aimFov, smoothstep(0, 1, aim)), rz, g.device === 'range' ? smoothstep(0.4, 1, this.rangeUp) : 0);
  }
  private stride = 0;

  update(dt: number) {
    const g = game.get(), s = settings.get(); if (this.pendingPreset) { const p = this.pendingPreset; this.pendingPreset = null; if (p !== this.quality.name) this.setPreset(p); }
    this.t += dt; this.input.poll(dt); const look = this.input.takeLook(), live = g.screen === 'play', simDt = this.paused ? 0 : dt; let swing = { x: 0, y: 0 };
    if (g.screen === 'loading') return; const inputs = live && !g.panel;
    if (inputs) {
      const ranging = g.device === 'range'; this.rangeUp = damp(this.rangeUp, ranging && this.input.aim ? 1 : 0, 9, dt); if (!g.device || this.rangeUp > 0.3) { const scoped = this.gear.aim > 0.5, k = scoped ? (s.aimSens * 1.15) / Math.pow(this.scope.magnification, 0.92) : ranging ? 1 / this.rangeZoom : 1; swing = { x: look.x * k, y: look.y * k }; this.yaw += swing.x; this.pitch = clamp(this.pitch + swing.y, -1.35, 1.35); }
      const m = this.input.move, sp = STANCE_SPEED[this.stance]! * (this.gear.aim > 0.4 ? 0.45 : 1) * 2.1, gx = (Math.cos(this.yaw) * m.x + Math.sin(this.yaw) * m.y) * sp, gz = (-Math.sin(this.yaw) * m.x + Math.cos(this.yaw) * m.y) * sp; if (this.stance === 1 && Math.hypot(m.x, m.y) > 0.6) this.setStance(0); this.vel.x = damp(this.vel.x, gx, 7, dt); this.vel.z = damp(this.vel.z, gz, 7, dt); [this.pos.x, this.pos.z] = constrain(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.z * dt); this.speed = Math.hypot(this.vel.x, this.vel.z) / 2.1; this.stride += this.speed * dt * 8.5;
      const steady = this.input.breath && this.gear.aim > 0.5 && this.breath > 0.02; this.breath = clamp(this.breath + (steady ? -dt / 7 : dt / 5), 0, 1); this.hold = damp(this.hold, steady ? 1 : 0, 4, dt); if (this.breath <= 0.02) this.input.breath = false;
    } else { this.speed = damp(this.speed, 0, 8, dt); this.rangeUp = damp(this.rangeUp, 0, 9, dt); }
    this.weather.update(simDt); const w = this.weather.state; windUniform.x = w.windX; windUniform.z = w.windZ; windUniform.time += dt;
    if (live) { this.run.tick(simDt); this.targets.update(simDt, this.weather.windAt(60)); this.blocks.update(simDt); this.flight(simDt); this.inspecting = Math.max(0, this.inspecting - dt); if (this.record) this.record.seconds += simDt; } else if (g.screen === 'menu') this.targets.update(dt, this.weather.windAt(60));

    let pose: Pose = 'hip'; if (g.screen === 'showroom') pose = 'showroom'; else if (g.screen === 'photo' || g.screen === 'replay') pose = 'hidden'; else if (g.screen === 'menu') pose = 'hidden'; else if (g.device) pose = 'lowered'; else if (live && this.input.aim) pose = 'aim'; else if (this.inspecting > 0) pose = 'inspect'; else if (g.screen === 'pause' && this.gear.aim > 0.5) pose = 'aim';
    this.gear.update(dt, pose, swing, this.speed, s.reducedMotion); if (this.gear.model.root.isEnabled() !== !(pose === 'hidden' && this.gear.rig.position.y < -0.7)) this.gear.model.root.setEnabled(!(pose === 'hidden' && this.gear.rig.position.y < -0.7));
    if (g.screen === 'menu') this.menuCamera(dt); else if (g.screen === 'photo') this.photoCamera(dt, look); else if (g.screen === 'replay') this.replay.update(dt, this.camera); else if (g.screen === 'showroom') { this.camera.position.set(-1.7, 1.5, -1.7); Quaternion.RotationYawPitchRollToRef(0.5, 0.04, 0, this.camera.rotationQuaternion!); this.camera.fov = 0.72; } else this.placeCamera(dt);
    this.camera.computeWorldMatrix(); this.lighting.update(w, this.paused && g.screen !== 'photo' ? 0.016 : dt); this.terrain.update(this.lighting.sunDir, w.wetness, this.lighting.moonlit); this.lighting.localShade = this.terrain.shadeAt(this.camera.position.x, this.camera.position.z + 12); this.facility.update(dt, this.weather, this.lighting.night); this.targets.setNight(this.lighting.night); this.lib.setWetness(w.wetness * 0.6); this.fx.update(this.paused && g.screen !== 'replay' ? 0 : dt, this.camera, w, this.lighting.sunStrength + 0.3 * (1 - this.lighting.night), underRoof(this.camera.position.x, this.camera.position.z));
    const aim = this.gear.aim, lensH = (Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2)) * this.handle.engine.getRenderHeight(), heat = clamp((w.temp - 18) / 16, 0, 1) * this.lighting.sunStrength * (1 - w.rain); const subj = aim > 0.3 ? this.subject() : 100;
    this.scope.focus = this.autoFocus ? subj : this.focusSet; this.scope.update(dt, smoothstep(0.55, 0.98, aim), this.camera.position, this.camera.rotationQuaternion!, new Vector2(swing.x / Math.max(dt, 0.004), swing.y / Math.max(dt, 0.004)), this.gear.kick * this.gear.spec.kick, heat, subj, lensH, s.reducedMotion);
    this.tools.update(dt, this.rangeUp > 0.35, { x: Math.cos(this.stride * 0.5) * 0.004 * this.speed, y: Math.sin(this.stride) * 0.004 * this.speed }); this.post.update(this.lighting.exposure, smoothstep(0.4, 1, aim) * (live || g.screen === 'pause' ? 1 : 0), 0.5 * (Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2)) * 1.12, this.lighting.night);
    const cp = this.camera.position; this.audio.listener(cp, this.camera.getDirection(Vector3.Forward())); this.audio.update(dt, w, this.lighting.night, live ? this.speed * 2.1 : 0, onSlab(this.pos.x, this.pos.z) ? 'concrete' : gravelMask(this.pos.x, this.pos.z) > 0.4 ? 'gravel' : 'rock', underRoof(cp.x, cp.z) ? 1 : 0, true);
    if (live && this.run.done && !this.flying.length) this.end();
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.1; this.hud(); }
  }
  autoFocus = true; focusSet = 100; private subj = 100; private subjT = 0;
  private subject() { if ((this.subjT -= 1) < 0) { this.subjT = 8; this.subj = this.targets.rayDistance(this.camera.position, this.camera.getDirection(Vector3.Forward()), 420)?.dist ?? 420; } return this.subj; }
  private menuCamera(dt: number) { this.menuT += dt * (settings.get().reducedMotion ? 0 : 1); const a = this.menuT * 0.022, x = -7.4 + 1.6 * Math.sin(a * 1.7), z = -7.2 + 1.2 * Math.sin(a), y = 2.15 + 0.25 * Math.sin(a * 1.3); this.camera.position.set(x, Math.max(y, terrainHeight(x, z) + 1.4), z); Quaternion.RotationYawPitchRollToRef(0.3 + 0.07 * Math.sin(a * 1.1), -0.035 + 0.012 * Math.sin(a * 0.9), 0, this.camera.rotationQuaternion!); this.camera.fov = this.handle.engine.getAspectRatio(this.camera) < 1 ? 1.15 : 0.86; }
  private photoCamera(dt: number, look: { x: number; y: number }) { const m = this.input.move, c = this.camera; this.yaw += look.x; this.pitch = clamp(this.pitch + look.y, -1.4, 1.4); Quaternion.RotationYawPitchRollToRef(this.yaw, this.pitch, 0, c.rotationQuaternion!); const f = c.getDirection(Vector3.Forward()), r = c.getDirection(Vector3.Right()); c.position.addInPlace(f.scale(m.y * dt * 4)).addInPlace(r.scale(m.x * dt * 4)); c.position.x = clamp(c.position.x, -45, 45); c.position.z = clamp(c.position.z, -30, 330); c.position.y = clamp(c.position.y, terrainHeight(c.position.x, c.position.z) + 0.2, 60); c.fov = this.photo.fov * deg; this.post.setBias(this.photo.ev); this.post.setDepthOfField(this.photo.dof, this.photo.focus, this.photo.fstop); }
  private end() {
    const r = this.run, best0 = this.bestScores[r.def.id] ?? 0, best = r.score > best0; if (best) this.bestScores[r.def.id] = r.score; try { localStorage.setItem('prx.best.v1', JSON.stringify(this.bestScores)); } catch { /* storage may be blocked */ }
    game.set({ result: { mode: r.def.id, score: r.score, shots: r.shots, hits: r.hits, seconds: r.elapsed, stars: r.stars(), best, bestScore: Math.max(best0, r.score) } }); this.finishRecord(true); this.setScreen('results');
  }
  readonly bestScores: Partial<Record<ModeId, number>> = (() => { try { const o = JSON.parse(localStorage.getItem('prx.best.v1') ?? '{}') as Record<string, unknown>; return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'number')); } catch { return {}; } })();
  private hud() {
    const w = this.weather.state, e = this.handle.engine; const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    game.set({ aiming: this.gear.aim > 0.6, zoom: Math.round(this.scope.magnification * 10) / 10, breath: Math.round(this.breath * 50) / 50, ammo: this.gear.ammo, reloading: this.gear.reloading > 0, timeLeft: this.run.timeLeft, shotsLeft: this.run.shotsLeft, wind: Math.round(w.windNow * 10) / 10, windDir: Math.round(w.dirNow * 50) / 50, temp: Math.round(w.temp), humidity: Math.round(w.humidity), pressure: Math.round(w.pressure), time: Math.round(w.time * 60) / 60, visibility: Math.round(w.visibility * 10) / 10 });
    if (settings.get().perfMonitor) game.set({ perf: { fps: Math.round(1000 / this.perf.ms), ms: Math.round(this.perf.ms * 10) / 10, w: e.getRenderWidth(), h: e.getRenderHeight(), draws: this.scene.getActiveMeshes().length, tris: Math.round(this.scene.getActiveIndices() / 3), mem: Math.round(mem / 1048576), preset: this.quality.name } });
  }
  get rangeView() { return this.rangeUp; } get rangePower() { return this.rangeZoom; } get modeRun() { return this.run; }
  dispose() { this.disposed = true; clearInterval(this.guard); window.removeEventListener('pageshow', this.wake); window.removeEventListener('focus', this.wake); window.removeEventListener('pointerdown', this.wake, true); this.input.dispose(); window.removeEventListener('resize', this.resize); document.removeEventListener('visibilitychange', this.visibility); this.scene.dispose(); this.handle.engine.dispose(); }
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
