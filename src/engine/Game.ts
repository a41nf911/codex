import { Color3, FreeCamera, Matrix, Mesh, PBRBaseMaterial, MeshBuilder, Quaternion, Scene, StandardMaterial, Vector2, Vector3 } from './babylon';
import type { EngineHandle } from './EngineManager';
import { MaterialLibrary } from './materials';
import { Geo } from './geo';
import { log } from '../core/log';
import { installRidgeShade } from '../world/ShadePlugin';
import { clamp, damp, deg, fineGain, lerp, smoothstep } from '../core/math';
import { Rng, Noise2 } from '../core/rng';
import { settings } from '../core/settings';
import { game, type Device, type Screen } from '../core/state';
import { TIME_PRESETS, WeatherSim, type WeatherPreset, type WeatherTargets } from '../sim/weather';
import { airThickness, highLift, MAX_AGE, STEP, stepProjectile, type ProjectileState, type ShotTuning } from '../sim/projectile';
import { solveAim } from '../sim/aim';
import { TOWERS, FORT, fortBase, fortFloor, fortLocal, fortTest, fortWorld } from '../sim/castle';
import { currentLand, gravelMask, LAND, setLand, HALL, shownHeight, solidHeight, terrainHeight, terrainNormal, type PlaceId } from '../sim/terrain';
import { guessPreset, PRESETS, type PresetName, type QualitySettings } from '../graphics/quality';
import { PostManager } from '../graphics/PostManager';
import { PerformanceManager } from '../graphics/PerformanceManager';
import { LightingManager } from '../world/LightingManager';
import { TerrainManager } from '../world/TerrainManager';
import { VegetationManager, windUniform } from '../world/VegetationManager';
import { FacilityManager, SLAB_TOP } from '../world/FacilityManager';
import { EffectsManager } from '../world/EffectsManager';
import { Wildfire } from '../world/Wildfire';
import { mobile } from '../core/device';
import { FlameJet } from '../world/FlameJet';
import { Hail } from '../world/Hail';
import { Craters } from '../world/Craters';
import { Pyres } from '../world/Pyres';
import { Cyclone } from '../world/Cyclone';
import { BeamManager } from '../world/BeamManager';
import { constrain, onSlab, STANCE_SPEED, STANCE_SWAY, STANCES, underRoof } from '../world/locomotion';
import { EquipmentManager, type Pose } from '../equipment/EquipmentManager';
import { SCOPE, VIEW_LAYER } from '../equipment/models';
import { ScopeRenderer } from '../optics/ScopeRenderer';
import { TargetManager, type TargetHit } from '../targets/TargetManager';
import { VenueManager } from '../world/VenueManager';
import { PropField } from '../targets/PropField';
import type { TargetKind } from '../targets/layout';
import { Raiders } from '../targets/Raiders';
import { ThiefCrew } from '../targets/ThiefCrew';
import { BeastPack } from '../targets/BeastPack';
import { CastleManager } from '../world/CastleManager';
import { MarkManager } from '../world/MarkManager';
import { cloudShade, driftClouds } from '../world/ShadePlugin';
import { Debris } from '../world/Debris';
import { EQUIPMENT, type EquipmentSpec } from '../equipment/catalog';
import { BlockStack } from '../targets/BlockStack';
import { InstrumentManager } from '../instruments/InstrumentManager';
import { AudioManager } from '../audio/AudioManager';
import { InputManager, type Action } from '../input/InputManager';
import { ModeRun, MODES, type ModeId } from '../modes/modes';
import { ReplayManager, type ShotTape } from '../modes/ReplayManager';
import { sessions, type SessionRecord, type ShotRecord } from '../data/analytics';

interface Flying extends ProjectileState { prev: Vector3; path: number[]; ticks: number; eye: Vector3; dir: Vector3; speed0: number; windAt0: number; trace: Mesh; spec: EquipmentSpec;
  /** Pellets of one shot share a tally, so a shot counts once. */
  group: { left: number; hit: boolean } | null;
  /** A deflected fragment: seen and heard, never scored. */
  ghost: boolean; slug: Mesh | null; leafed: boolean; smoke: number; /** The falling whistle has been heard. */ sung: boolean; /** Bursts in the air this far from the eye. */ fuse: number; /** How far out the wind of this shell has reached. */ swept: number }
/** Slow follow camera for one outstanding shot. */
interface Cine { f: Flying; pace: number; phase: 'fly' | 'hit'; t: number; end: Vector3; dir: Vector3; size: number; look: Vector3 }

/** One beam waiting to leave. The beams of one shot follow each other closely, so each burst is seen. */
interface Beam { t: number; d: Vector3; eye: Vector3; dir: Vector3; spec: EquipmentSpec; group: Flying['group']; tint: readonly [number, number, number]; /** Sideways position of the lens it leaves from. */ lens: number; aimed: boolean }

export interface Spot { x: number; y: number; turn: number | null }
/** One of the small charges a cluster round throws out. */
interface Bomb { p: Vector3; v: Vector3; age: number; m: Mesh; fuse: boolean; r: number }
/** Time between two small charges going off: never two in one frame. */
const BEAT = 0.05;
/** Colour of the earth under the surface of each land. */
const SOIL: [number, number, number][] = [[0.43, 0.34, 0.26], [0.64, 0.48, 0.32], [0.28, 0.22, 0.15], [0.42, 0.33, 0.24], [0.4, 0.39, 0.38], [0.36, 0.28, 0.19], [0.43, 0.33, 0.24]];
/** Seconds a reload takes with endless ammunition. */
export const QUICK = 0.15;
/** How far energy beams reach, metres. */
const REACH = 3200;
/** Longest flight of a launched round, seconds. */
const LIFE = 14;
/** Application Manager: owns every system and runs the frame. */
/** Indoors there is no haze between the viewer and the far wall. */
const NO_AIR = { strength: 0, color: new Color3() };

export class Game {
  readonly scene: Scene; readonly camera: FreeCamera; readonly weather = new WeatherSim(); readonly audio = new AudioManager(); readonly input: InputManager;
  quality!: QualitySettings; private autoPreset: PresetName;
  lighting!: LightingManager; terrain!: TerrainManager; plants!: VegetationManager; facility!: FacilityManager; fx!: EffectsManager; post!: PostManager; perf: PerformanceManager;
  gear!: EquipmentManager; scope!: ScopeRenderer; targets!: TargetManager; blocks!: BlockStack; tools!: InstrumentManager; replay!: ReplayManager; venue!: VenueManager; lib!: MaterialLibrary; props!: PropField; debris!: Debris; castle!: CastleManager; crew!: ThiefCrew; raiders!: Raiders; beasts!: BeastPack; marks!: MarkManager; beams!: BeamManager; wild!: Wildfire;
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
    const living = [fetchJson('beasts'), fetchJson('people')]; await step(0.06, 'terrain'); setLand(LAND[settings.get().place] ?? 0); installRidgeShade(); if (this.handle.backend === 'WebGPU') PBRBaseMaterial.ForceGLSL = true; this.lib = new MaterialLibrary(s); this.lighting = new LightingManager(s, q); this.terrain = new TerrainManager(s, q);
    await step(0.2, 'plants'); this.plants = new VegetationManager(s); let done = 0; const files = VegetationManager.FILES; await Promise.all(files.map(async (f) => { try { await this.plants.load(f); } catch (e) { log.error(`model ${f} skipped`, e); } done++; game.set({ load: 0.2 + 0.35 * (done / files.length) }); }));
    this.plants.scatter(q); await step(0.6, 'range'); this.facility = new FacilityManager(s, this.lib); this.venue = new VenueManager(s, this.lib); this.castle = new CastleManager(s, this.lib); this.venue.show(currentLand()); this.debris = new Debris(s, this.lib); this.debris.onSmoke = (p) => this.fx.smoke(p); this.marks = new MarkManager(s); this.crew = new ThiefCrew(s, this.lib, this.debris); this.crew.settle(fortBase(currentLand())); this.crew.onThud = (at) => this.audio.thud(at, this.camera.position, false); this.raiders = new Raiders(s, this.crew, this.debris); this.raiders.onThud = this.crew.onThud; this.beasts = new BeastPack(s); this.beasts.onCry = (k, at, hurt) => this.audio.cry(k, at, this.camera.position, hurt); this.beasts.onThud = (at, heavy) => { this.audio.thud(at, this.camera.position, heavy); this.fx.impact('ground', at, { x: 0, z: 0 }, this.weather.state.wetness); }; this.beasts.onBleed = (at, dir, size) => this.fx.blood(at, dir, size); this.beasts.onStain = (x, z, r) => { if (settings.get().blood) this.marks.stain(x, z, r); }; this.debris.onDrop = (p) => this.audio.tink(p, onSlab(p.x, p.z)); this.targets = new TargetManager(s, this.lib, this.debris); this.targets.onFling = (at, k) => { if (k !== 'paper') this.audio.fling(at); }; this.props = new PropField(s, this.lib, this.debris);
    this.props.onBreak = (b) => { if (b.kind === 'pot' || b.kind === 'bottle') this.audio.smash(b.kind, b.at); else this.burst(b.at, b.size * (1.2 + Vector3.Distance(b.at, this.camera.position) / 260), b.kind === 'barrel' ? 4.6 : 0, 1.5, b.tint); }; this.blocks = new BlockStack(s, this.lib);
    await Promise.all([living[0]!.then((d) => this.beasts.load(d as never)), living[1]!.then((d) => { this.crew.load(d as never); this.raiders.load(); })].map((p) => p.catch((e) => log.error('living targets skipped', e))));
    await step(0.7, 'equipment'); this.gear = new EquipmentManager(s, this.lib, this.camera, this.audio); this.scope = new ScopeRenderer(s, q); this.gear.onLens = (m) => { this.scope.attach(m.lens); this.lensPower(); }; this.gear.select(0, 0);
    this.tools = new InstrumentManager(s, this.lib, this.camera, this.weather); this.tools.onPress = () => { this.audio.mechanism('button'); this.input.haptic(8); }; this.fx = new EffectsManager(s, q); this.beams = new BeamManager(s); this.hail = new Hail(s, (x, z, p) => Math.max(solidHeight(x, z), fortFloor(x, p.y, z, currentLand()))); this.hail.onSweep = (q) => { const before = this.run.score; this.sweep(q.at.add(new Vector3(0, 0.6, 0)), q.r, 1.5); if (this.run.score > before) game.set({ score: this.run.score }); }; this.hail.onLand = (p, r, main) => { if (r) this.tear(p, r, main); else this.fx.impact('ground', p, this.weather.windAt(p.z), this.weather.state.wetness); }; this.craters = new Craters(s, mobile ? 90 : 160); this.pyres = new Pyres(s, mobile ? 90 : 160); this.cyclone = new Cyclone(s, mobile ? 0.7 : 1); this.cyclone.onPull = (p, r, n) => this.pull(p, r, n); this.pyres.onHiss = (q, k) => this.audio.crackle(q, this.camera.position, k); this.craters.open = (x, z, r) => { const l = currentLand(), f = fortLocal(x, z); return Math.hypot(x - this.pos.x, z - this.pos.z) > r + 6 && !onSlab(x, z) && (l !== 4 || (Math.abs(x) < HALL.half - r && z < HALL.back - r)) && !(fortBase(l) && Math.abs(f.x) < 17 + r && Math.abs(f.z) < 14 + r && Math.abs(x - FORT.x) < 34); }; this.jet = new FlameJet(s); this.replay = new ReplayManager(s); this.replay.onImpact = (t) => { if (t.surface) { this.fx.impact(t.surface, t.end, { x: 0, z: 0 }, 0); this.audio.impact(t.surface, t.end, this.camera.position, 0.25); } }; this.replay.onLaunch = (t) => this.audio.shot(t.sound);
    const cast = () => this.lighting.addCaster(...this.plants.casters, ...this.facility.casters, ...this.castle.casters, ...this.crew.casters, ...this.targets.casters, ...this.props.casters, ...this.tools.casters); this.lighting.applyQuality(q); cast(); this.castle.onMesh = (m, on) => (on ? this.lighting.addCaster(m) : this.lighting.removeCaster(m)); this.wild = new Wildfire(s, (x, y, z) => Math.max(solidHeight(x, z), fortFloor(x, y, z, currentLand())), (a, b) => !fortTest(a, b, currentLand()), mobile ? 16 : 28); this.wild.onHiss = (at, k) => this.audio.crackle(at, this.camera.position, k); this.wild.onBurn = (at, r) => this.scald(new Vector3(at.x, at.y, at.z), r); this.ruins(); this.post = new PostManager(s, this.camera, q);
    this.targets.onClayLost = () => this.run.miss(); this.applySettings(); settings.subscribe(() => this.applySettings());
    this.laneShown(); this.audio.setHall(currentLand() === 4); this.echoes(); this.climate(null); await step(0.82, 'light'); this.lighting.update(this.weather.state, 0); this.terrain.update(this.lighting.sunDir, 0, false, this.lighting.air); this.placeCamera(0);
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
    const s = settings.get(); this.gear.quick = s.endless ? QUICK : 0; if (s.endless && this.run.def.stars && game.get().screen !== 'menu') this.eased = true; this.props.calm = s.reducedMotion; this.audio.applySettings(s); this.scope.style = s.reticle; this.scope.light = s.reticleLight; this.scope.glow = Color3.FromHexString(s.reticleColor).toLinearSpace();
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
  /** Weather and hour that belong to the chosen place. Challenges keep their own wind, so scores stay comparable. */
  private climate(id: ModeId | null) {
    const p = settings.get().place, w = this.weather, own = id === 'environment'; if (p === 'night') { w.state.time = 21.4; if (!own) w.setTargets({ fog: 0, cloud: 0.12, dust: 0 }, true); }
    else if (p === 'dhofar' && !own) { if (!id || MODES[id].time !== null) w.state.time = 10.6; w.setTargets({ fog: 0.2, cloud: 0.72, rain: 0.1, humidity: 92, temp: 22, dust: 0 }, true); }
    else if (p === 'desert' && !own) { w.state.time = id && MODES[id].time !== null ? MODES[id].time! : 16.7; w.setTargets({ fog: 0, cloud: 0.06, temp: 36, humidity: 16, dust: 0.1, rain: 0 }, true); }
    else if (p === 'akhdar' && !own) { if (!id || MODES[id].time !== null) w.state.time = 8.1; w.setTargets({ fog: 0.04, cloud: 0.35, temp: 17, humidity: 48, dust: 0, rain: 0 }, true); }
    else if (p === 'peaks' && !own) { if (!id || MODES[id].time !== null) w.state.time = 15.8; w.setTargets({ fog: 0, cloud: 0.26, temp: 9, humidity: 30, dust: 0, rain: 0 }, true); }
    else if (p === 'indoor') { w.state.time = 12.2; w.setPreset('clear', true); w.setTargets({ wind: 0, gust: 0, temp: 23, humidity: 45, dust: 0 }, true); }
    else if (p === 'arena' && !own) { w.state.time = 16.1; w.setTargets({ fog: 0, cloud: 0.3, dust: 0, rain: 0, temp: 25 }, true); }
    else if (!id) { w.state.time = 15.1; w.setPreset('clear', true); }
  }
  /** Moves the range to another place. The lane and targets are the same everywhere; the land, plants, light and air change. */
  setPlace(p: PlaceId) {
    if (settings.get().place === p) return; settings.set({ place: p }); if (LAND[p] !== currentLand()) { setLand(LAND[p]); this.terrain.reshape(this.quality); this.plants.scatter(this.quality); this.wild.clear(); this.castle.settle(); this.crew.settle(fortBase(currentLand())); this.beasts.settle(); this.raiders.settle(); this.marks.clear(); this.craters.clear(); this.pyres.clear(); this.venue.show(currentLand()); this.audio.setHall(currentLand() === 4); this.echoes(); this.props.place(); this.laneShown(); this.lighting.addCaster(...this.plants.casters); } this.weather.setPreset('clear', true); this.climate(null); this.lighting.update(this.weather.state, 0); log.info(`place ${p}`);
  }
  /** The high shelf has no lane, only what lies across the gorge. */
  private laneShown() { const on = currentLand() !== 6; this.targets.show(on); this.blocks.show(on); this.facility.show(on); }
  /** Slopes and walls that answer a loud sound in this place. */
  private echoes() {
    const l = currentLand(), on = (x: number, z: number, k: number) => ({ p: { x, y: terrainHeight(x, z) + 4, z }, k }), fort = { p: { x: FORT.x + 4, y: fortBase(l) + 5, z: FORT.z - 6 }, k: 1 };
    this.audio.setWalls(l === 4 ? [] : l === 5 ? [on(-40, 70, 0.8), on(40, 90, 0.8), on(0, 345, 0.7)] : l === 1 ? [fort, on(-90, 90, 0.35), on(110, 180, 0.35), on(20, 420, 0.4)] : l === 6 ? [on(-190, 420, 0.9), on(150, 470, 0.9), on(20, 620, 0.8), on(-330, 700, 0.7), on(380, 780, 0.7), on(0, 1050, 0.6)] : [fort, on(88, 70, 0.85), on(-105, 60, 0.8), on(96, 270, 0.75), on(-40, 430, 0.8), on(150, 620, 0.7), on(-240, 820, 0.6)]);
  }
  /** Flight rules for one piece of equipment in the air of this moment. */
  private tune(sp: EquipmentSpec): ShotTuning { if (sp.laser) return sp.shot; const k = this.haste(sp); return { ...sp.shot, speed: sp.shot.speed * k, slowdown: (sp.shot.slowdown * this.air) / k }; }
  /** Across the gorge rounds fly much faster, so that a running animal can be led within the lens. A game rule only. */
  private haste(sp: EquipmentSpec) { return currentLand() === 6 && !sp.launcher ? 5 : 1; }
  private air = 1; readonly drift = cloudShade;
  /** Boulders, outcrops and the walls of the fort. */
  private stone(a: Vector3, b: Vector3) {
    const r = this.plants.rocks.test(a, b), f = fortTest(a, b, currentLand()); if (!f || (r && r.t <= f.t)) return r ? { ...r, wall: false, wood: false } : null; return { at: new Vector3(f.at.x, f.at.y, f.at.z), t: f.t, normal: new Vector3(f.normal.x, f.normal.y, f.normal.z), wall: true, wood: f.wood };
  }
  play(id: ModeId) {
    if (id === 'castle' && !fortBase(currentLand())) this.setPlace('mountain'); if (id === 'hunt' && !this.beasts.on) this.setPlace('mountain'); const high = currentLand() === 6 && (id === 'free' || id === 'sandbox' || id === 'siege' || id === 'hunt'); if (currentLand() === 6 && !high) this.setPlace('mountain'); this.crew.brisk = id === 'castle'; this.beasts.brisk = id === 'hunt';
    this.audio.unlock(); this.finishRecord(false); const d = MODES[id], held = this.gear.spec; if (d.gear && !(id === 'storm' && held.auto) && !(id === 'siege' && (held.launcher || held.laser)) && !(id === 'hunt' && (held.launcher || held.laser || held.homeDistance >= 100))) this.equip(EQUIPMENT.findIndex((e) => e.id === d.gear), 0); else if (high && !d.gear && !held.launcher && !held.laser && held.homeDistance < 100) this.equip(EQUIPMENT.findIndex((e) => e.id === 'hajar'), 0); this.run = new ModeRun(d); this.rng = new Rng(d.seed || 1 + Math.floor(Math.random() * 1e6)); this.endCine(); this.fuses = []; this.shake = 0; this.debris.clear(); this.marks.clear(); this.craters.clear(); this.pyres.clear(); this.beasts.seed(d.seed || this.rng.int(1e6)); this.standUp(); this.guide = null; this.targets.seed(d.seed || this.rng.int(1e6)); this.crew.seed(d.seed || this.rng.int(1e6)); this.raiders.seed(d.seed || this.rng.int(1e6)); this.raiders.want(this.run.counts('thief')); this.targets.clayRate = d.clayRate; this.targets.speed = d.moverSpeed || 1; this.targets.moverOn = d.moverSpeed > 0; this.replay.clear(); this.clearFlying(); this.tools.close(); this.tools.resetSession();
    if (d.weather) { this.weather.reseed(d.seed); this.weather.setPreset(d.weather, true); } if (d.time !== null) this.weather.state.time = d.time; if (d.weather || d.time !== null) this.weather.timeRate = 0; this.climate(id); this.weather.resetStats();
    if (high) { this.zoomLevel = Math.max(this.zoomLevel, 0.85); } this.lensPower(); this.pos.set(0, 0, -0.15); this.yaw = 0; this.pitch = 0.01; this.vel = { x: 0, z: 0 }; this.stance = 0; this.breath = 1; this.gear.ammo = this.gear.spec.capacity; this.gear.reloading = 0; this.gear.heat = 0; this.gear.hot = false; this.newRecord(id); this.eased = settings.get().endless;
    game.set({ mode: id, score: 0, shots: 0, hits: 0, streak: 0, result: null, lastHit: null, notice: '', left: this.targetsLeft(), stance: 0, device: null, timeLeft: d.seconds, shotsLeft: d.shots }); this.setScreen('play');
  }
  private standUp() { this.wild.clear(); this.craters.clear(); this.pyres.clear(); this.castle.reset(); this.props.reset(); this.targets.reset(); this.blocks.reset(); this.crew.reset(); this.raiders.reset(); this.beasts.reset(); }
  /** Whole range standing again without leaving practice. Score and position are kept. */
  freshRound() { const g = game.get(); if (g.screen !== 'play' || !this.open) return; this.clearFlying(); this.fuses = []; this.marks.clear(); this.standUp(); game.set({ notice: 'fresh', left: this.targetsLeft() }); }
  /** Practice and sandbox have no end of their own. */
  private get open() { return !this.run.def.stars; }
  /** Targets of this round that nobody has hit yet. Flying clays are not counted: they keep coming. */
  targetsLeft() { const c = (k: TargetKind) => this.run.counts(k); return this.targets.standing(c) + this.props.standing(c) + (c('block') ? this.blocks.standing() : 0) + (c('thief') ? this.crew.standing() + this.raiders.standing() : 0) + (c('beast') ? this.beasts.standing() : 0); }
  /** Shots, charges or walls whose outcome is still open. */
  private get pending() { return this.flying.length > 0 || this.fuses.length > 0 || this.waiting.length > 0 || this.bombs.length > 0 || this.hail.busy || this.cyclone.busy || this.castle.breach.busy; }
  /** Endless ammunition was on during this challenge, so its score is not kept as a best. */ private eased = false;
  /** When nothing is left, a challenge ends early with a bonus. Practice has no clock: it waits until the player asks for a new round. */
  private cleared() {
    if (this.open || this.run.done || !this.run.started || this.pending || this.targetsLeft()) return;
    if (this.run.def.clayRate === 0) { this.run.clear(); game.set({ score: this.run.score, notice: 'cleared' }); }
  }
  private newRecord(mode: ModeId) { const w = this.weather.state; this.record = { id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, start: Date.now(), seconds: 0, mode, equipment: this.gear.spec.id, score: 0, stars: 0, completed: false, shots: [], env: { wind: w.windNow, temp: w.temp, humidity: w.humidity, pressure: w.pressure, time: w.time } }; }
  /** Stores the session if anything was fired. */
  finishRecord(completed: boolean) { const r = this.record; this.record = null; if (!r || !r.shots.length) return; r.completed = completed; r.score = this.run.score; r.stars = this.run.stars(); void sessions.save(r); }
  quit() { this.finishRecord(false); this.clearFlying(); this.setScreen('menu'); }
  equip(i: number, f: number) { this.charging = 0; this.gear.select(i, f); this.lensPower(); game.set({ equipment: i, finish: f }); if (this.record && !this.record.shots.length) this.record.equipment = this.gear.spec.id; }
  setWeather(p: WeatherPreset) { this.weather.setPreset(p); } setWeatherValue(v: Partial<WeatherTargets>) { this.weather.setTargets(v); }
  setTime(h: number) { this.weather.state.time = h; game.set({ time: h }); } timePreset(k: keyof typeof TIME_PRESETS) { this.setTime(TIME_PRESETS[k]); }
  openDevice(d: Exclude<Device, null>) { this.tools.toggle(d); const open = this.tools.open; if (open) { this.input.release(); this.audio.mechanism('raise'); } game.set({ device: open }); }
  /** Magnification for the chosen zoom. Across the gorge every scope reaches further. */
  private lensPower(even = false) { const [a, b] = this.gear.spec.zoom, k = currentLand() === 6 ? 3.4 : 1, v = this.zoomLevel; this.scope.zoom = k * (even || k > 1 ? a * Math.pow(b / a, v) : lerp(a, b, v)); }
  setZoom(v: number) { this.zoomLevel = clamp(v, 0, 1); this.lensPower(true); this.audio.mechanism('zoom'); } get zoomFraction() { return this.zoomLevel; }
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
    const g = game.get(); if (g.screen !== 'play') return; if (this.cine && a === 'fire') { this.endCine(); return; } if (a === 'pause') { this.setScreen('pause'); return; }
    if (a === 'hud') settings.set({ hud: !settings.get().hud }); if (a === 'photo') { this.setScreen('photo'); return; }
    if (a === 'meter' || a === 'range' || a === 'chrono') { this.openDevice(a); return; } if (a === 'light') { if (g.device) this.tools.press('light'); else settings.set({ reticleLight: settings.get().reticleLight > 0.05 ? 0 : 0.6 }); }
    if (a === 'zoomIn' || a === 'zoomOut') { const d = a === 'zoomIn' ? 1 : -1; if (g.device === 'range') this.rangeZoom = clamp(this.rangeZoom + d, 4, 10); else this.setZoom(this.zoomLevel + d * 0.08); }
    if (g.device && a === 'interact') { this.tools.press('mode'); return; } if (a === 'fire') { if (g.device === 'range') this.measure(); else if (!g.device) this.shoot(); }
    if (g.device) return; if (a === 'swap') { if (g.input === 'gamepad') this.equip((g.equipment + 1) % EQUIPMENT.length, 0); else { this.input.release(); game.set({ panel: 'gear' }); } return; } if (a === 'reload' && this.gear.reload()) game.set({ reloading: true }); if (a === 'stance') this.setStance(((this.stance + 1) % 3) as 0 | 1 | 2); if (a === 'inspect') this.inspecting = this.inspecting > 0 ? 0 : 6;
  }
  private inspecting = 0;
  /** Distance along the sight line to the first target, breakable, rock or ground. Changes nothing. */
  private sightline(o = this.camera.position.clone(), d = this.camera.getDirection(Vector3.Forward())): { dist: number; target: string | null } | null {
    const end = o.add(d.scale(REACH)), hit = this.meet(o, end, 0, true), max = hit ? hit.t * REACH : REACH, a = new Vector3(), b = o.clone();
    for (let s = 0; s < max; ) {
      const from = s; s = Math.min(max, s + (s < 420 ? 1.2 : 4)); a.copyFrom(b); d.scaleToRef(s, b); b.addInPlace(o); const rock = s < 440 ? this.stone(a, b) : null; if (rock) return { dist: Vector3.Distance(o, rock.at), target: null };
      if (b.y < solidHeight(b.x, b.z)) { let lo = from, hi = s; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (o.y + d.y * m < solidHeight(o.x + d.x * m, o.z + d.z * m)) hi = m; else lo = m; } return { dist: lo, target: null }; }
    }
    return hit ? { dist: max, target: hit.id } : null;
  }
  private measure() { if (this.rangeUp < 0.6) return; const r = this.sightline(); this.audio.mechanism('button'); if (r) { this.tools.ranges.push(r); game.set({ lastHit: { text: 'range', value: r.dist, id: ++this.hitId } }); } }

  private shoot(charged = false) {
    const g = this.gear; if (this.charging > 0 && !charged) return; if (this.run.done || (this.run.def.shots && this.run.shots >= this.run.def.shots)) return; if (g.ammo <= 0 && g.reloading <= 0) { if (g.reload()) game.set({ reloading: true }); return; } if (!g.ready) return; this.inspecting = 0; const sp = g.spec, ray = sp.laser; if (ray?.charge && !charged) { this.charging = ray.charge; this.audio.charge(ray.charge); return; }
    const dir = this.camera.getDirection(Vector3.Forward()), up = this.camera.getDirection(Vector3.Up()), right = this.camera.getDirection(Vector3.Right()), aimed = g.aim > 0.8, loose = sp.spread * (1 + 1.6 * g.heat) + (aimed ? 0 : sp.mounted || ray ? 0.0016 : 0.0032) + this.speed * 0.0025;
    const eye = this.camera.position.clone(), o = eye.add(up.scale(-SCOPE.y)).add(dir.scale(0.35)), lift = sp.launcher || sp.flame ? this.arc(eye, dir, up, sp, 0, true) : currentLand() === 6 && !ray ? this.arc(eye, dir, up, sp, this.ranged(eye, dir)) : g.lift, n = sp.pellets?.n ?? 1, group = sp.pellets ? { left: n, hit: false } : null; let first: Flying | null = null, speed0 = 0;
    if (ray) for (let i = 0; i < n; i++) { const d = dir.add(right.scale((i - (n - 1) / 2) * (ray.fan ?? 0) + this.rng.gauss() * loose)).add(up.scale(this.rng.gauss() * loose)).normalize(); this.waiting.push({ t: i * 0.045, d, eye, dir, spec: sp, group, tint: ray.tints[i % ray.tints.length]!, lens: (i - (n - 1) / 2) * 0.0285, aimed }); }
    else for (let i = 0; i < n; i++) {
      const cone = i ? (sp.pellets?.cone ?? 0) * Math.sqrt(this.rng.next()) : 0, turn = this.rng.next() * 6.283, d = dir.scale(Math.cos(lift)).add(up.scale(Math.sin(lift) + this.rng.gauss() * loose + Math.sin(turn) * cone)).add(right.scale(this.rng.gauss() * loose + Math.cos(turn) * cone)).normalize(), speed = sp.shot.speed * this.haste(sp) * (1 + this.rng.gauss() * 0.0035);
      const f = this.launch(o, d, speed, eye, dir, sp); f.group = group; if (sp.launcher?.air) f.fuse = this.laid; if (sp.launcher?.gale) { this.cyclone.tint(SOIL[currentLand()] ?? SOIL[0]!); this.cyclone.wave(g.muzzle(), d, LIFE * speed, speed); this.audio.gale(eye.add(d.scale(6)), eye, 1.3); } this.flying.push(f); if (sp.flame) { f.trace.setEnabled(false); this.jet.add(f); } if (!first) { first = f; speed0 = speed; }
    }
    g.fire(); this.audio.shot(sp.sound); this.audio.answer(sp.sound, eye); this.input.haptic(sp.kick > 1.2 ? 60 : sp.kick > 0.5 ? 35 : 18); if (!ray && !sp.flame) this.fx.muzzle(g.muzzle(), dir, sp.auto ? 0.4 : Math.min(2.2, sp.kick * 0.8 + 0.12)); if (!ray) this.tools.record(speed0);
    if (sp.flash > 0 && !sp.launcher && !sp.flame) { const c = g.port(); this.debris.add('case', c.at, c.dir.scale(1.5 + Math.random()).add(new Vector3(this.vel.x, 0.6, this.vel.z)), sp.kick > 2 ? 2.1 : sp.pellets ? 1.7 : sp.id === 'khanjar' || sp.id === 'shihab' ? 0.8 : 1.1, 7); }
    const s = settings.get(), reduced = s.reducedMotion ? 0.35 : 1, low = [1, 0.85, 0.6][this.stance]!, k = sp.kick * reduced * low * (sp.mounted ? 0.3 : 1); this.pitch -= 0.0052 * k; this.yaw += (this.rng.next() - 0.45) * 0.0028 * k * (sp.auto ? 1.7 : 1); this.shake = Math.min(1.2, this.shake + sp.kick * 0.16 * reduced);
    const e = this.run.shot(); if (e) { this.weather.setPreset(e.preset); game.set({ notice: `weather:${e.preset}` }); } game.set({ shots: this.run.shots, ammo: g.ammo });
    if (first && aimed && !sp.auto && !sp.pellets && s.bulletCam && !s.reducedMotion && this.t > this.nextCine) this.follow(first); if (ray) this.release(0);
  }
  private jet!: FlameJet; private nextLick = 0;
  private waiting: Beam[] = []; private charging = 0;
  /** Sends out beams whose moment has come. */
  private release(dt: number) { for (const b of this.waiting) if ((b.t -= dt) <= 0) this.beam(b); this.waiting = this.waiting.filter((b) => b.t > 0); }
  /** An energy beam runs straight along the sight line and bursts on the first thing it meets. */
  private beam(q: Beam) {
    const sp = q.spec, ray = sp.laser!, f = this.launch(q.eye.add(q.d.scale(0.4)), q.d, sp.shot.speed, q.eye, q.dir, sp), a = new Vector3(), b = q.eye.add(q.d.scale(0.4)); f.trace.setEnabled(false); f.group = q.group; let at: Vector3 | null = null, hit: TargetHit | null = null, surface: ShotTape['surface'] = null;
    for (let s = 0.4; s < REACH && !at; ) {
      s += s < 420 ? 1.2 : 4; a.copyFrom(b); q.d.scaleToRef(s, b); b.addInPlace(q.eye); hit = a.z < 312 ? this.meet(a, b, sp.push, false) : this.afar(a, b); const rock = this.stone(a, b);
      if (rock && (!hit || rock.t < hit.t)) { at = rock.at; hit = null; surface = rock.wood ? 'block' : 'rock'; this.chip(rock, sp); } else if (hit) { at = new Vector3(hit.at.x, hit.at.y, hit.at.z); surface = hit.kind; }
      else if (b.y < solidHeight(b.x, b.z)) { const lo = a.clone(), hi = b.clone(); for (let i = 0; i < 7; i++) { const m = Vector3.Center(lo, hi); if (m.y < solidHeight(m.x, m.z)) hi.copyFrom(m); else lo.copyFrom(m); } at = lo; surface = terrainNormal(at.x, at.z).y < 0.86 ? 'rock' : 'ground'; }
    }
    const end = at ?? b, tip = this.gear.muzzle(q.lens), before = this.run.score; for (let i = 1; i < 14; i++) f.path.push(...Vector3.Lerp(q.eye, end, i / 14).asArray()); f.ticks = 60; this.beams.fire(tip, end, q.tint, ray.width, sp.auto ? 0.16 : ray.charge ? 0.6 : 0.34); this.beams.flash(tip, q.tint, ray.charge ? 0.3 : 0.1); this.land(f, hit, end, surface, q.tint);
    const s = settings.get(), far = Vector3.Distance(end, q.eye); if (q.aimed && surface && far > 95 && !sp.auto && !q.group && s.bulletCam && !s.reducedMotion && this.t > this.nextCine && (this.run.score > before || this.fuses.length)) { this.nextCine = this.t + 14; this.cine = { f, pace: 1, phase: 'hit', t: 0, end: end.clone(), dir: q.d.clone(), size: Math.max(ray.radius * 0.7, far > 380 ? 5 + far / 90 : 2.6), look: end.clone() }; game.set({ cine: true }); }
  }
  private launch(o: Vector3, d: Vector3, speed: number, eye: Vector3, dir: Vector3, spec: EquipmentSpec): Flying { return { pos: { x: o.x, y: o.y, z: o.z }, vel: { x: d.x * speed, y: d.y * speed, z: d.z * speed }, age: 0, prev: o.clone(), path: [o.x, o.y, o.z], ticks: 0, eye, dir, speed0: speed, windAt0: this.weather.state.windNow, trace: this.trace(), spec, group: null, ghost: false, slug: spec.launcher ? this.slug(spec.launcher.size, spec.launcher.shape) : null, leafed: false, smoke: 0, sung: false, fuse: Infinity, swept: 9 }; }
  /** On the high shelf every sight sets itself for the distance: of the target nearest the crosshair, or else of the slope behind it. Wind and movement are left to the player. */
  private ranged(eye: Vector3, dir: Vector3): number {
    let best = 0.04, far = 0; for (const m of this.marksInView()) { const v = m.at.subtract(eye), d = v.length(); if (m.id === this.guide?.id) return d; const off = Vector3.Distance(v.scale(1 / d), dir); if (off < best && (!m.beast || m.clear)) { best = off; far = d; } } return far || Math.min(1500, this.sightline(eye, dir)?.dist ?? 900);
  }
  /** Launcher sight: finds the arc that reaches whatever is under the crosshair if there were no wind. Wind is left to the player. */
  private laid = 0;
  /** With `over`, a shell that bursts in the air is laid above the mark, and `laid` is where it bursts. */
  private arc(eye: Vector3, dir: Vector3, up: Vector3, sp: EquipmentSpec, known = 0, over = false): number {
    const seen = known ? null : this.sightline(eye, dir), far = known || Math.min(1700, seen?.dist ?? 1500), p = known || seen?.target ? Infinity : this.props.sighted(eye, dir), dist = p < far + 40 ? p : far, air = over ? sp.launcher?.air : undefined, rise = air ? (currentLand() === 4 ? 1.4 : Math.min(air.rise, dist * 0.2)) : 0; if (air) this.laid = dist - Math.min(air.ahead, dist * 0.1);
    const off = (a: number) => { const v = dir.scale(Math.cos(a)).add(up.scale(Math.sin(a))).scale(sp.shot.speed * this.haste(sp)), q: ProjectileState = { pos: { x: 0, y: 0, z: 0 }, vel: { x: v.x, y: v.y, z: v.z }, age: 0 }; const shot = this.tune(sp); while (q.age < LIFE && q.pos.x * dir.x + q.pos.y * dir.y + q.pos.z * dir.z < dist) stepProjectile(q, shot, { x: 0, z: 0 }); return q.pos.x * up.x + q.pos.y * up.y + q.pos.z * up.z - SCOPE.y - rise; };
    if (sp.launcher?.high && currentLand() !== 4) {
      // High road: up steeply and down on top.
return highLift(sp.shot, Math.max(4, Math.hypot(dir.x, dir.z) * dist), dir.y * dist + SCOPE.y) - Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    }
    let a = 0, b = (sp.shot.pull * dist) / (2 * (sp.shot.speed * this.haste(sp)) ** 2), fa = off(a), fb = off(b); for (let i = 0; i < 6 && Math.abs(fb) > 0.03 && fb !== fa; i++) { const c = clamp(b - (fb * (b - a)) / (fb - fa), -0.1, 0.75); a = b; fa = fb; b = c; fb = off(b); } return b;
  }
  private slugs: Mesh[] = [];
  /** The visible round: used by launchers and by the follow camera. */
  private slug(size: number, shape: 'round' | 'rocket' | 'shell' = 'round'): Mesh {
    let m = this.slugs.find((x) => !x.isEnabled() && x.name === shape); if (!m) { const g = new Geo(6, 30); if (shape === 'round') g.lathe([[-0.05, 0], [-0.05, 0.026], [-0.04, 0.03], [0.02, 0.03], [0.055, 0.017], [0.07, 0]], 22); else { if (shape === 'rocket') g.lathe([[-0.26, 0], [-0.26, 0.014], [-0.24, 0.011], [-0.02, 0.011], [0.01, 0.03], [0.05, 0.036], [0.15, 0.012], [0.165, 0]], 22); else g.lathe([[-0.13, 0], [-0.13, 0.013], [-0.05, 0.013], [-0.01, 0.034], [0.05, 0.036], [0.1, 0.02], [0.125, 0]], 22); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2, z = shape === 'rocket' ? -0.22 : -0.11; g.at(Math.cos(a) * 0.03, Math.sin(a) * 0.03, z, 0, 0, a).box(0.044, 0.003, 0.05, 0.001).pop(); } } m = g.mesh(shape, this.scene, shape === 'round' ? this.lib.metal('slug', '#c08a4a', 0.3) : this.lib.metal('warhead', '#5d6345', 0.5)); m.isPickable = false; m.alwaysSelectAsActiveMesh = true; this.slugs.push(m); } m.scaling.setAll(size); m.setEnabled(true); return m;
  }
  private trace(): Mesh {
    const free = this.traces.find((m) => !m.isEnabled()); if (free) { free.setEnabled(true); return free; }
    const m = MeshBuilder.CreateCylinder('trace', { height: 1, diameterTop: 0.004, diameterBottom: 0.02, tessellation: 6 }, this.scene); m.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2));
    const k = (this.scene.getMaterialByName('trace') as StandardMaterial | null) ?? Object.assign(new StandardMaterial('trace', this.scene), { disableLighting: true, alpha: 0.5 }); k.emissiveColor = new Color3(0.95, 0.88, 0.72); m.material = k; m.isPickable = false; m.applyFog = false; this.traces.push(m); return m;
  }
  private clearFlying() { for (const b of this.bombs) b.m.setEnabled(false); this.bombs = []; for (const f of this.flying) { f.trace.setEnabled(false); f.slug?.setEnabled(false); } this.flying = []; this.waiting = []; this.charging = 0; this.gear.charge = 0; this.beams.clear(); this.jet.clear(); this.hail.clear(); this.cyclone.clear(); this.endCine(); }

  private flight(dt: number) {
    const show = settings.get().trace, born: Flying[] = [];
    for (const f of this.flying) {
      const sp = f.spec, life = f.ghost ? 0.9 : sp.launcher || sp.flame || currentLand() === 6 ? LIFE : MAX_AGE; let left = Math.min(dt, 0.1), over = false; const a = new Vector3(), b = new Vector3(), shot = this.tune(sp);
      while (left > 0 && !over) {
        left -= STEP; a.set(f.pos.x, f.pos.y, f.pos.z); stepProjectile(f, shot, this.weather.windAt(f.pos.z)); b.set(f.pos.x, f.pos.y, f.pos.z); f.ticks++; if (f.ticks % 4 === 0 && !f.ghost) f.path.push(b.x, b.y, b.z); const g = solidHeight(b.x, b.z);
        if (f.ghost) { if (b.y < g || f.age > life) over = true; continue; }
        if (sp.launcher?.gale) { const out = Vector3.Distance(b, f.eye); if (out > f.swept && b.y - g < 14) { f.swept = out + (out < 300 ? 5 : 12); this.brush(b, sp.launcher.gale * (1 + out / 300)); } }
        const hit = this.meet(a, b, sp.push, false), rock = this.stone(a, b);
        if (rock && (!hit || rock.t < hit.t)) { this.chip(rock, sp); this.land(f, null, rock.at, rock.wood ? 'block' : 'rock'); if (!rock.wood) this.glance(f, rock.at, rock.normal, born); over = true; }
        else if (hit) { this.land(f, hit, new Vector3(hit.at.x, hit.at.y, hit.at.z), hit.kind); over = true; }
        else if (sp.launcher && (this.props.fuse(b) || this.beasts.close(b) || this.raiders.close(b))) { this.land(f, null, b.clone(), 'ground'); over = true; }
        else if (b.y > g && Vector3.Distance(b, f.eye) >= f.fuse) { this.land(f, null, b.clone(), b.y - g < 60 ? 'ground' : null); over = true; }
        else if (b.y < g) { const ga = terrainHeight(a.x, a.z), t = clamp((a.y - ga) / (a.y - ga - (b.y - g) || 1), 0, 1), at = Vector3.Lerp(a, b, t), n = terrainNormal(at.x, at.z), steep = n.y < 0.86; this.land(f, null, at, steep ? 'rock' : 'ground'); if (steep) this.glance(f, at, new Vector3(n.x, n.y, n.z), born); over = true; }
        else if (f.age > life) { this.land(f, null, b.clone(), null); over = true; }
        else if (!f.leafed) for (const c of this.plants.crowns) if ((b.x - c.x) ** 2 + (b.y - c.y) ** 2 + (b.z - c.z) ** 2 < c.r * c.r) { f.leafed = true; this.fx.rustle(b, c.r); this.audio.rustle(b); break; }
      }
      if (over) { if (sp.flame) { const e = f.path.length; f.pos = { x: f.path[e - 3]!, y: f.path[e - 2]!, z: f.path[e - 1]! }; } f.trace.setEnabled(false); f.slug?.setEnabled(false); f.age = Infinity; continue; }
      const d = b.subtract(f.prev), l = Math.max(0.5, d.length()), mine = this.cine?.f === f; f.trace.setEnabled(show && !sp.flame && !mine && f.age > 0.015); f.trace.position.copyFrom(b); f.trace.lookAt(b.add(d)); const w = (f.group ? 0.5 : 1) * (1 + Vector3.Distance(b, this.camera.position) * 0.018 * (this.gear.aim > 0.5 ? 0.35 : 1)); f.trace.scaling.set(w, w, Math.min(2.4, l)); f.prev.copyFrom(b);
      if (f.slug) { f.slug.position.copyFrom(b); f.slug.lookAt(b.add(new Vector3(f.vel.x, f.vel.y, f.vel.z))); f.slug.rotate(Vector3.Forward(), f.age * 40); if (sp.launcher && (f.smoke -= dt) <= 0) { f.smoke = 0.02; this.fx.smoke(b, sp.launcher.shape === 'rocket' ? 2.2 : 1, d); } if (sp.launcher?.high && !f.sung && f.vel.y < 0 && (b.y - solidHeight(b.x, b.z)) < -f.vel.y * 1.5) { f.sung = true; this.audio.whistle(b, { x: f.vel.x, y: f.vel.y, z: f.vel.z }, this.camera.position); } }
    }
    this.flying = this.flying.filter((f) => f.age !== Infinity); this.flying.push(...born); if (!this.pending && this.gear.cycle < 0.3) { this.cleared(); this.run.settle(); }
    for (const q of this.fuses) if ((q.t -= dt) <= 0) this.breakProp(q.id, q.dir); this.fuses = this.fuses.filter((q) => q.t > 0);
  }
  private bombs: Bomb[] = []; private beat = 0;
  /** A cluster round throws its small charges out around the hit. */
  private scatter(at: Vector3, n: number, r: number, far: number) {
    const k = Math.min(mobile ? Math.round(n * 0.75) : n, 54 - this.bombs.length), turn = Math.random() * 6.283; for (let i = 0; i < k; i++) { const a = turn + i * 2.39996, d = (2.2 + 7.6 * Math.sqrt((i + 0.6) / n)) * far, m = this.slug(0.8, 'rocket'); this.bombs.push({ p: at.add(new Vector3(0, 0.5, 0)), v: new Vector3(Math.cos(a) * d, 6.5 + Math.random() * 4.5, Math.sin(a) * d), age: 0, m, fuse: false, r }); }
  }
  private rain(dt: number) {
    this.beat -= dt; if (!this.bombs.length || dt <= 0) return; const l = currentLand(); for (const b of this.bombs) { if (b.fuse) continue; b.age += dt; const a = b.p.clone(); b.v.y -= 15 * dt; b.p.addInPlace(b.v.scale(dt)); const w = this.stone(a, b.p), y = Math.max(solidHeight(b.p.x, b.p.z), fortFloor(b.p.x, a.y, b.p.z, l)); if (w) { b.p.copyFrom(w.at); b.fuse = true; } else if (b.p.y <= y) { b.p.y = y; b.fuse = true; } else if (b.age > 5 || (b.age > 0.4 && (this.props.fuse(b.p) || this.beasts.close(b.p) || this.raiders.close(b.p)))) b.fuse = true; b.m.position.copyFrom(b.p); if (!b.fuse) b.m.lookAt(b.p.add(b.v)); }
    if (this.beat > 0) return; const i = this.bombs.findIndex((b) => b.fuse); if (i < 0) return; this.beat = BEAT; const b = this.bombs.splice(i, 1)[0]!; b.m.setEnabled(false); const far = Vector3.Distance(b.p, this.camera.position); this.burst(b.p.add(new Vector3(0, 0.3, 0)), b.r * 0.42 * (1.3 + far / 170), b.r, 1.6, null, null, 0.45);
  }
  /** Flames reach whatever stands in them. */
  private scald(at: Vector3, r: number) {
    const mid = at.add(new Vector3(0, 0.9, 0)), up = new Vector3(0, 0.4, 0); for (const b of this.people(mid, r)) this.breakBoard(b.hit, up, this.gear.spec, 0.6); for (const b of this.beasts.near(mid, r)) { this.award(b.hit); this.beasts.fell(b.id, { dir: up, force: 0.5, apart: false, gore: false }, mid); } for (const h of this.targets.blast(mid, r + 0.4, 0.25)) this.award(h); for (const p of this.props.near(at, r)) if (!this.fuses.some((q) => q.id === p.id)) this.fuses.push({ id: p.id, t: 0.1 + Math.random() * 0.5, dir: up }); this.alarm(at, 26);
    const f = this.local(at); if (f) this.castle.breach.scorch(f, r);
  }
  /** A point in the fort's own axes, or nothing where there is no fort near. */
  private local(at: Vector3) { const base = fortBase(currentLand()); return base && Math.abs(at.x - FORT.x) < 34 && Math.abs(at.z - FORT.z) < 30 ? { ...fortLocal(at.x, at.z), y: at.y - base } : null; }
  /** What is seen and heard as the fort comes apart, and who comes down with it. */
  private ruins() {
    const B = this.castle.breach, wind = () => this.weather.windAt(FORT.z), calm = () => settings.get().reducedMotion, world = (p: { x: number; y: number; z: number }) => { const w = fortWorld(p.x, p.z); return new Vector3(w.x, p.y + fortBase(currentLand()), w.z); }, down = new Vector3(0, -0.2, 0); this.debris.adopt('shardbrick', this.castle.brick());
    const after = () => { for (const t of B.teeth()) this.debris.add('shardbrick', world(t), new Vector3((Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2), 1.3, 6); for (const b of this.crew.lost((x, y, z) => B.holds(x, y, z))) { this.award(b.hit); this.crew.tumble(b.id, down); } this.marks.lift((x, y, z) => { if (Math.abs(x - FORT.x) > 30 || Math.abs(z - FORT.z) > 26) return false; const l = this.local(new Vector3(x, y, z))!; return !B.cells.some((c) => c.live && Math.abs(l.x - c.x) < c.w / 2 + 0.08 && Math.abs(l.y - c.y) < c.h / 2 + 0.08 && Math.abs(l.z - c.z) < c.d / 2 + 0.08) && !fortTest({ x: x - 0.1, y, z: z - 0.25 }, { x: x + 0.1, y, z: z + 0.25 }, currentLand()); }); };
    B.onFall = (l, blown) => {
      const c = l.reduce((a, q) => a.addInPlaceFromFloats(q.x / l.length, q.y / l.length, q.z / l.length), new Vector3()), at = world(c), k = Math.min(1, l.length / 9), far = Vector3.Distance(at, this.camera.position), n = Math.min(l.length, calm() ? 3 : mobile ? 6 : 12); for (let i = 0; i < n; i++) { const q = l[Math.floor((i + Math.random()) * (l.length / n))]!; this.debris.add('shardbrick', world(q), new Vector3((Math.random() - 0.5) * (blown ? 7 : 2.4), blown ? 1 + Math.random() * 4 : -0.5, (Math.random() - 0.5) * (blown ? 7 : 2.4)), 1 + Math.random() * 1.2, 5 + Math.random() * 4); }
      this.fx.crumble(at.add(new Vector3(0, -Math.min(2, c.y * 0.3), 0)), 1.4 + 2.4 * k, 0.4 + 0.6 * k, calm()); if (l.length > 2) { this.audio.crumble(at, this.camera.position, k); if (!calm()) this.shake = Math.min(1.2, this.shake + (k * 9) / Math.max(25, far)); } for (let i = 0; i < l.length; i += 3) this.castle.heap(l[i]!, 1 + 0.7 * k); after();
    };
    B.onTower = (i, from, to) => { const t = TOWERS[i]!; for (let k = 0; k < 7; k++) { const a = k * 0.9, y = to + (from - to) * Math.random(); this.fx.crumble(world({ x: t.x + Math.sin(a) * t.r1 * 0.6, y, z: t.z + Math.cos(a) * t.r1 * 0.6 }), 3.4, 1, calm()); for (let j = 0; j < (mobile ? 2 : 4); j++) this.debris.add('shardbrick', world({ x: t.x + Math.sin(a + j) * t.r1, y: to + (from - to) * Math.random(), z: t.z + Math.cos(a + j) * t.r1 }), new Vector3(Math.sin(a + j) * 3, 1 + Math.random() * 2, Math.cos(a + j) * 3), 1.4 + Math.random() * 1.4, 7); this.castle.heap({ x: t.x + Math.sin(a) * (t.r0 + 0.7), y: 2, z: t.z + Math.cos(a) * (t.r0 + 0.7) }, 1.7); } const at = world({ x: t.x, y: to, z: t.z }); this.audio.crumble(at, this.camera.position, 1); if (!calm()) this.shake = Math.min(1.3, this.shake + 0.3); after(); };
    B.onCrate = (p) => { const at = world(p); this.debris.burst('wood', at, 16, 4, new Vector3(0, 2.4, 0), 1.5, 0.4); this.audio.impact('block', at, this.camera.position); };
    B.onCharge = (p) => { const at = world(p); this.fx.blast(at, 5, null, wind(), calm(), null, 0.5); this.audio.boom(at, this.camera.position, 7); for (const b of this.crew.near(at, 3.4)) this.breakBoard(b.hit, b.dir, this.gear.spec, 1.8); };
  }
  private fuses: { id: string; t: number; dir: Vector3 }[] = []; private shake = 0; private cine: Cine | null = null; private nextCine = 0;
  /** Past the range only the drums and the animals can be hit. */
  private afar(a: Vector3, b: Vector3): TargetHit | null { const p = this.props.test(a, b), w = this.wilds(a, b); return w && (!p || w.t < p.t) ? w : p; }
  /** The first animal or gang member on the far slopes. */
  private wilds(a: Vector3, b: Vector3): TargetHit | null { const w = this.beasts.test(a, b), m = this.raiders.test(a, b); return m && (!w || m.t < w.t) ? m : w; }
  /** Nearest target, block or breakable touched between two points. A dry check changes nothing. */
  private meet(a: Vector3, b: Vector3, push: number, dry: boolean): TargetHit | null {
    const prop = this.props.test(a, b), bl = this.blocks.test(a, b, dry ? 0 : push), wild = this.wilds(a, b), limit = Math.min(prop?.t ?? 2, bl?.t ?? 2, wild?.t ?? 2); const th = this.crew.test(a, b), near = Math.min(limit, th?.t ?? 2), wall = near < 2 ? fortTest(a, b, currentLand()) : null; if (th && th.t < limit && !(wall && wall.t < th.t)) return th; let hit = this.targets.test(a, limit < 1 ? Vector3.Lerp(a, b, limit) : b, push, dry);
    if (!hit && wild && wild.t <= limit) hit = wild; if (!hit && prop && (!bl || prop.t <= bl.t)) hit = prop; if (!hit && bl) hit = { id: 'block', kind: 'block', points: 4, ring: 0, inner: false, x: 0, y: 0, radius: 0, dist: bl.at.z, at: bl.at, t: bl.t }; return hit;
  }
  /** A pit in stone, some splinters off a crate, and boards nearby that duck. */
  private chip(h: { at: Vector3; normal: Vector3; wall: boolean; wood: boolean }, sp: EquipmentSpec) {
    if (h.wood) this.debris.burst('wood', h.at, 5, 2.4, h.normal.scale(2), 0.7, 0.05); else { const f = h.wall && !(sp.launcher || sp.flame || sp.laser?.radius) ? this.local(h.at) : null; if (!sp.flame && (!f || !this.castle.breach.shot(f, 38 * sp.push ** 1.3))) this.marks.pit(h.at, h.normal, 0.09 + Math.min(0.3, sp.push * 0.1)); if (h.wall) this.debris.burst('stone', h.at, 4, 2.6, h.normal.scale(2.4), 0.8, 0.05); }
    if (h.wall && this.crew.brisk) this.crew.scare(h.at);
  }
  /** Sends a fragment whining off a rock. */
  private glance(f: Flying, at: Vector3, n: Vector3, born: Flying[]) {
    if (f.spec.launcher || f.spec.flame || (f.spec.auto && Math.random() < 0.45) || (f.group && Math.random() < 0.7)) return; const v = new Vector3(f.vel.x, f.vel.y, f.vel.z), s = v.length(); v.scaleInPlace(1 / s); const d = v.subtract(n.scale(2 * Vector3.Dot(v, n))); d.addInPlaceFromFloats((Math.random() - 0.5) * 0.6, Math.random() * 0.35, (Math.random() - 0.5) * 0.6); d.normalize();
    this.audio.ricochet(at, d, this.camera.position); this.debris.burst('stone', at, 5, 3, n.scale(2), 0.8, 0.03); const g = this.launch(at.add(n.scale(0.05)), d, Math.min(130, s * 0.4), f.eye, f.dir, f.spec); g.ghost = true; born.push(g);
  }
  /** Everything alive near a strike hears it. */
  private alarm(at: Vector3, reach: number) { this.beasts.scare(at, reach); this.raiders.scare(at, reach * 0.8); }
  private people(at: Vector3, r: number) { return [...this.crew.near(at, r), ...this.raiders.near(at, r)]; }
  private breakBoard(hit: TargetHit, dir: Vector3, spec: EquipmentSpec, force = 1) { this.award(hit, spec); if (hit.id.startsWith('rd')) this.raiders.smash(hit.id, dir, force); else this.crew.smash(hit.id, dir, force); }
  /** Brings an animal down. Launchers, strong beams and bursts take it apart. */
  private fell(hit: TargetHit, dir: Vector3, spec: EquipmentSpec, burst = false) { this.award(hit, spec); this.beasts.fell(hit.id, { dir, force: burst ? 2.4 : Math.min(3, spec.push), apart: burst || !!spec.launcher || (spec.laser?.radius ?? 0) >= 5, gore: settings.get().blood && !spec.flame }, new Vector3(hit.at.x, hit.at.y, hit.at.z)); }
  private breakProp(id: string, dir: Vector3): boolean { const p = this.props.props.find((q) => q.id === id); if (!p?.alive) return false; this.award({ id, kind: p.kind, points: p.points, ring: 0, inner: false, x: 0, y: 0, radius: 0, dist: Math.hypot(p.home.x, p.home.z), at: { x: p.home.x, y: p.home.y + p.h / 2, z: p.home.z }, t: 0 }); this.props.smash(id, dir); return true; }
  /** Boom, light, colour and a push on everything near. A reach of zero is for show only. */
  private burst(at: Vector3, size: number, reach: number, energy: number, tint: readonly [number, number, number] | null, hot: readonly [number, number, number] | null = null, share = 1) {
    const s = settings.get(), d = Vector3.Distance(at, this.camera.position); this.fx.blast(at, size, tint, this.weather.windAt(at.z), s.reducedMotion, hot, share); if (hot) this.beams.boom(at, size, hot, s.reducedMotion); this.audio.boom(at, this.camera.position, size); if (!s.reducedMotion) this.shake = Math.min(1.6, this.shake + clamp((size * 9) / Math.max(d, 8), 0, 1.3)); if (d < 60) this.input.haptic(60);
    const ground = terrainHeight(at.x, at.z), wide = Math.min(size, 14); if (currentLand() !== 4 && at.y - ground < 2.2) { this.marks.scorch(at.x, at.z, wide * 0.55 + 0.6); this.debris.blow(new Vector3(at.x, ground + 0.15, at.z), share < 1 ? 8 : 18, 14 + wide * 5, 0.8 + wide * 0.22, ['stone'], true); }
    this.alarm(at, 60 + size * 9); if (reach) this.sweep(at, reach, energy);
  }
  private hail!: Hail;
  /** A shell that bursts in the air: the flash up there, and splinters over a wide circle below. */
  private shower(at: Vector3, dir: Vector3, air: NonNullable<NonNullable<EquipmentSpec['launcher']>['air']>, low: boolean) {
    const far = Vector3.Distance(at, this.camera.position), flat = Math.hypot(dir.x, dir.z) || 1, x = at.x + (dir.x / flat) * air.ahead, z = at.z + (dir.z / flat) * air.ahead, r = air.wide[0] + air.wide[1] * clamp(1 + (far - 80) / 220, 1, 1.6); this.burst(at, 3.4 * (1.3 + far / 170), 0, 1, [0.2, 0.19, 0.18], null, 0.4); if (low) this.hail.burst(at.add(new Vector3(0, 0.5, 0)), new Vector3(x, solidHeight(x, z), z), r, mobile ? 0.7 : 1, 9.6 * Math.min(3.2, 0.85 + far / 260));
  }
  private craters!: Craters; private pyres!: Pyres; private cyclone!: Cyclone;
  /** The wind behind a hurricane shell throws down what stands near its path. */
  private brush(at: Vector3, r: number) { const before = this.run.score; this.sweep(at, r, 0.9); if (this.run.score > before) game.set({ score: this.run.score }); }
  /** Where a hurricane shell lands: one great crater, smaller ones round it, and the whirlwind over them. */
  private whirl(at: Vector3) {
    const far = Vector3.Distance(at, this.camera.position), big = Math.min(3, 0.9 + far / 260), y = shownHeight(at.x, at.z); if (at.y - y < 5) { this.tear(new Vector3(at.x, y, at.z), 11 * big, true); const turn = Math.random() * 6.283; for (let i = 0; i < 4; i++) { const a = turn + i * 1.57, d = 15 * big, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d; this.tear(new Vector3(x, shownHeight(x, z), z), 5 * big, false); } }
    this.cyclone.tint(SOIL[currentLand()] ?? SOIL[0]!); this.cyclone.whirl({ x: at.x, y: Math.min(at.y, y + 3), z: at.z }, 18.5 * Math.min(2.2, 0.8 + far / 420)); this.audio.gale(at, this.camera.position, 3);
  }
  private pull(p: { x: number; y: number; z: number }, r: number, nth: number) { const at = new Vector3(p.x, p.y + 0.8, p.z); this.brush(at, Math.max(18.5, r)); this.alarm(at, 120); if (currentLand() !== 4) this.debris.blow(at, mobile ? 6 : 12, 16 + r, 0.8 + r * 0.05, ['stone'], true); if (!settings.get().reducedMotion) this.shake = Math.min(1.2, this.shake + clamp(16 / Math.max(20, Vector3.Distance(at, this.camera.position)), 0, 0.5) / (nth + 1)); }
  /** The ground is torn open: earth flies up, and the crater stays for the round. */
  private tear(p: Vector3, r: number, main: boolean) {
    const soil = SOIL[currentLand()] ?? SOIL[0]!; this.craters.tint(soil); const at = new Vector3(p.x, shownHeight(p.x, p.z), p.z); if (p.y - at.y > 1 || !this.craters.add(p.x, p.z, r, this.camera.position)) { this.fx.impact('ground', p, this.weather.windAt(p.z), this.weather.state.wetness); return; }
    this.fx.earth(at.add(new Vector3(0, 0.3, 0)), r * 0.8, soil); if (!main) return; if (currentLand() !== 4) this.marks.ravage(p.x, p.z, r * 3.2); this.debris.blow(at.add(new Vector3(0, 0.2, 0)), 10, 14 + r * 4, 0.7 + r * 0.16, ['stone'], true); this.audio.boom(at, this.camera.position, 6); if (!settings.get().reducedMotion) this.shake = Math.min(1.2, this.shake + clamp(40 / Math.max(20, Vector3.Distance(at, this.camera.position)), 0, 0.8));
  }
  /** Everything within reach of a point feels it. */
  private sweep(at: Vector3, reach: number, energy: number) {
    const wall = this.local(at); if (wall) this.castle.breach.strike(wall, Math.min(4.4, 0.4 + reach * 0.25)); for (const b of this.people(at, reach * 1.25)) this.breakBoard(b.hit, b.dir, this.gear.spec, 1.6); for (const b of this.beasts.near(at, reach * 1.1)) this.fell(b.hit, b.dir, this.gear.spec, true); for (const h of this.targets.blast(at, reach, energy)) this.award(h); this.blocks.blast(at, reach * 1.2, 9 * energy); for (const p of this.props.near(at, reach)) if (!this.fuses.some((q) => q.id === p.id)) { const v = p.home.subtract(at).normalize(); this.fuses.push({ id: p.id, t: 0.05 + Vector3.Distance(p.home, at) * 0.03, dir: v }); }
  }
  /** Adds the points for one thing hit and shows them where it happened. */
  private award(hit: TargetHit, spec = this.gear.spec): number {
    const pts = this.run.hit(hit.kind, hit.points, hit.id, !!spec.auto); if (pts) this.pop(hit.at, pts); game.set({ lastHit: { text: hit.kind === 'beast' ? this.beasts.kindOf(hit.id) : hit.kind !== 'thief' && this.targets.precise(hit) && !hit.ring ? 'flung' : hit.inner && hit.ring ? 'inner' : hit.ring ? 'ring' : hit.kind, value: hit.ring || pts, id: ++this.hitId }, score: this.run.score, hits: Math.min(this.run.hits, this.run.shots), streak: this.run.streak }); return pts;
  }
  private popId = 0;
  private pop(at: { x: number; y: number; z: number }, pts: number) {
    const s = this.onScreen(new Vector3(at.x, at.y, at.z)); if (s) game.set({ pops: [...game.get().pops.slice(-7), { id: ++this.popId, pts, x: clamp(s.x, 6, 94), y: clamp(s.y, 10, 84), n: this.run.streak }] });
  }
  /** Where a point in the world appears, in percent of the screen, through the scope when it is raised. */
  private onScreen(at: Vector3) {
    const p = Vector3.TransformCoordinates(at, this.camera.getWorldMatrix().clone().invert()); if (p.z < 0.1) return null; const t = Math.tan(this.camera.fov / 2), wide = this.handle.engine.getAspectRatio(this.camera), k = this.gear.aim > 0.6 && !this.cine ? Math.tan(ScopeRenderer.HALF) / t / this.scope.halfTan : 1 / t; return { x: 50 + (p.x / p.z) * k * 50 / wide, y: 50 - (p.y / p.z) * k * 50 };
  }

  /* ----- aim helper, practice only ----- */
  private guide: { id: string; dx: number; dy: number; at: Vector3; move: Vector3; seen: number; time: number } | null = null; private guideT = 0;
  /** Receives the aiming point every frame: place on the screen in percent, and whether the crosshair is on it. */
  onGuide: ((p: { x: number; y: number; tx: number; ty: number; on: boolean } | null) => void) | null = null;
  /** Receives, every frame, where the marks go: over what is in view, in percent of the screen, and as a turn from straight ahead for what is not. */
  onSpots: ((p: Spot[]) => void) | null = null; private shownSpots = 0;
  /** Small marks over what is left to hit in this round, nearest the crosshair first, and arrows to what is out of view. With those off, only far animals are pointed out, in practice and the predator challenge. */
  private spotter() {
    if (!this.onSpots) return; const out: Spot[] = [], s = settings.get(), aim = this.gear.aim, glass = aim > 0.85; if ((s.aimMarks || (s.spotter && (this.open || this.run.def.id === 'hunt'))) && game.get().screen === 'play' && !this.cine && !game.get().device && (aim < 0.15 || glass)) {
      const wide = this.handle.engine.getAspectRatio(this.camera), lens = (Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2)) * 47, e = this.camera.position, d = this.camera.getDirection(Vector3.Forward()), face = Math.atan2(d.x, d.z), seen: (Spot & { off: number })[] = [], aside: number[] = [];
      for (const m of this.marksInView()) {
        if (m.beast ? !m.clear : !s.aimMarks || !this.run.counts(m.kind)) continue; const p = this.onScreen(new Vector3(m.at.x, m.at.y + m.top, m.at.z)); if (p && (glass ? Math.hypot((p.x - 50) * wide, p.y - 50) < lens : p.x > 1 && p.x < 99 && p.y > 2 && p.y < 98)) seen.push({ ...p, turn: null, off: Math.hypot((p.x - 50) * wide, p.y - 50) }); else if (!glass && s.aimMarks) { const a = Math.atan2(m.at.x - e.x, m.at.z - e.z) - face; aside.push(a - Math.PI * 2 * Math.round(a / (Math.PI * 2))); }
      }
      seen.sort((a, b) => a.off - b.off); for (const p of seen) if (out.length < 12 && out.every((q) => Math.hypot((q.x - p.x) * wide, q.y - p.y) > 4.2)) out.push(p); aside.sort((a, b) => Math.abs(a) - Math.abs(b)); const far: number[] = []; for (const a of aside) if (far.length < 3 && Math.abs(a) > 0.3 && far.every((b) => Math.abs(a - b) > 0.6)) { far.push(a); out.push({ x: 0, y: 0, turn: a }); }
    }
    if (out.length || this.shownSpots) this.onSpots(out); this.shownSpots = out.length;
  }
  /** Everything that can be hit now, with its size. */
  private *marksInView(): Generator<{ id: string; at: Vector3; r: number; kind: TargetKind; /** From the middle to just above it. */ top: number; beast?: boolean; clear?: boolean }> {
    for (const t of this.targets.upright()) yield { ...t, top: t.r + 0.06 }; for (const p of this.props.props) if (p.alive) yield { id: p.id, at: new Vector3(p.mesh.position.x, p.mesh.position.y + p.h / 2, p.mesh.position.z), r: Math.min(p.r, p.h / 2), kind: p.kind, top: p.h * 0.62 }; for (const b of this.crew.visible()) yield { id: b.post.id, at: this.crew.centre(b), r: 0.2, kind: 'thief', top: 0.62 }; for (const m of this.raiders.visible()) yield { id: m.id, at: this.raiders.centre(m), r: 0.16, kind: 'thief', top: 0.62, beast: true, clear: m.clear }; for (const b of this.beasts.visible()) yield { id: b.id, at: this.beasts.centre(b), r: 0.16, kind: 'beast', top: b.shape.toes.height * 0.75, beast: true, clear: b.clear };
  }
  /** Finds the target nearest the crosshair and works out where to hold, from the game's own flight rules, wind, distance and air. */
  private assist(dt: number) {
    const s = settings.get(), show = s.aimHelp && this.open && game.get().screen === 'play' && !this.cine && this.gear.aim > 0.6 && !game.get().device; if (!show) { if (this.guide || this.guideT !== 0) { this.guide = null; this.guideT = 0; this.onGuide?.(null); } return; }
    const c = this.camera.position, inv = this.camera.getWorldMatrix().clone().invert(), off = (q: Vector3) => { const p = Vector3.TransformCoordinates(q, inv); return p.z > 4 ? Math.hypot(p.x, p.y) / p.z : 9; }, old = this.guide; let best: { id: string; at: Vector3; r: number } | null = null, score = this.scope.halfTan * 0.98, held: { id: string; at: Vector3; r: number } | null = null;
    for (const m of this.marksInView()) { const o = off(m.at) - Math.min(0.004, (m.r / Vector3.Distance(m.at, c)) * 0.5); if (m.id === old?.id && o < Math.max(this.scope.halfTan * 1.3, currentLand() === 6 ? 0.03 : 0)) held = m; if (o < score) { score = o; best = m; } }
    // Stay with one target unless another is clearly nearer the crosshair.
    const aimed = (at: Vector3, dx: number, dy: number) => { const d = at.subtract(c), yaw = Math.atan2(d.x, d.z) + dx, up = Math.atan2(d.y, Math.hypot(d.x, d.z)) + dy; return c.add(new Vector3(Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)).scale(100)); };
    if (held && old && best && best.id !== held.id && Math.min(off(held.at), off(aimed(held.at, old.dx, old.dy))) < off(best.at) * 1.8 + 0.0015) best = held; best ??= held; if (!best) { this.guide = null; this.guideT = -1; this.onGuide?.(null); return; }
    const sp = this.gear.spec, near = old && old.id === best.id ? old : null, g = near ?? (this.guide = { id: best.id, dx: 0, dy: 0, at: best.at.clone(), move: new Vector3(), seen: this.t, time: 0 }); if (near && dt > 0) { const v = best.at.subtract(near.at).scale(1 / dt), k = 1 - Math.exp(-dt * 9); near.move.addInPlace(v.subtract(near.move).scale(k)); near.at.copyFrom(best.at); }
    if (!near) this.guideT = 0; if ((this.guideT -= dt) <= 0) {
      this.guideT = sp.launcher ? 0.5 : currentLand() === 6 ? 0.25 : 0.1; if (sp.laser) g.dx = g.dy = 0; else {
        const own = sp.launcher || currentLand() === 6, lift = own ? (yaw: number, up: number) => this.arc(c, new Vector3(Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)), new Vector3(-Math.sin(yaw) * Math.sin(up), Math.cos(up), -Math.cos(yaw) * Math.sin(up)), sp, Vector3.Distance(c, best!.at)) : () => this.gear.lift;
        const r = solveAim({ eye: c, target: best.at, move: g.move, tuning: this.tune(sp), wind: this.weather.windAt, sight: SCOPE.y, ahead: 0.35, lift, life: own ? LIFE : MAX_AGE }, g, sp.launcher ? 3 : 5); if (r) { g.dx = r.dx; g.dy = r.dy; g.time = r.time; }
      }
    }
    const d = best.at.subtract(c), hold = aimed(best.at, g.dx, g.dy), a = this.onScreen(hold), b = this.onScreen(best.at); if (a && b) this.onGuide?.({ x: a.x, y: a.y, tx: b.x, ty: b.y, on: off(hold) < Math.max(0.0006, (best.r / d.length()) * 0.55) });
  }
  private land(f: Flying, hit: TargetHit | null, at: Vector3, surface: ShotTape['surface'], tint: Beam['tint'] | null = null) {
    const sp = f.spec, dir = new Vector3(f.vel.x, f.vel.y, f.vel.z).normalize(); if (this.cine?.f === f) { this.cine.phase = 'hit'; this.cine.t = 0; this.cine.end.copyFrom(at); this.cine.dir.copyFrom(dir); }
    if (surface && !sp.flame && !sp.launcher?.air && !(hit && ['pot', 'bottle', 'barrel', 'far', 'thief', 'beast'].includes(hit.kind))) { this.fx.impact(surface, at, this.weather.windAt(at.z), this.weather.state.wetness); this.audio.impact(surface, at, this.camera.position, hit && hit.kind === 'steel' ? 0.25 : 0.2); }
    if (surface && !(sp.launcher || sp.laser)) this.alarm(at, hit?.kind === 'beast' ? 0 : 22);
    const lead = !f.group || f.group.left === f.spec.pellets!.n; f.path.push(at.x, at.y, at.z); if (lead) this.replay.add({ path: f.path, step: STEP * 4, flight: f.ticks * STEP, eye: f.eye, dir: f.dir, hit, end: at, surface, speed: f.speed0, wind: f.windAt0, sound: sp.sound });
    if (f.group) f.group.left--; const before = this.run.score; let pts = 0, any = !!hit;
    if (hit) { if (hit.kind === 'pot' || hit.kind === 'bottle' || hit.kind === 'barrel' || hit.kind === 'far') this.breakProp(hit.id, dir); else if (hit.kind === 'thief') this.breakBoard(hit, dir, sp, Math.min(1.5, 0.75 + sp.push * 0.3)); else if (hit.kind === 'beast') this.fell(hit, dir, sp); else this.award(hit, sp); }
    if (sp.flame && surface && this.t >= this.nextLick) { this.nextLick = this.t + 0.22; const far = Vector3.Distance(at, this.camera.position); this.wild.light(at, sp.flame.fire[0], sp.flame.fire[1], Math.min(2.8, 1 + Math.max(0, far - 60) / 190)); this.marks.scorch(at.x, at.z, 0.9); }
    const reach = sp.launcher?.radius ?? sp.laser?.radius; if (sp.launcher?.air) this.shower(at, dir, sp.launcher.air, !!surface); else if (reach && surface) { const far = Vector3.Distance(at, this.camera.position); this.burst(at.add(new Vector3(0, 0.3, 0)), reach * (sp.launcher?.raze ? 0.95 : 0.5) * (1.3 + far / 170), reach, sp.push * 0.7, null, tint, sp.auto ? 0.3 : sp.pellets ? 0.6 : 1); any ||= this.run.score > before || this.fuses.length > 0;
      const l = sp.launcher, big = 1 + Math.max(0, far - 80) / 220; if (l?.fire) this.wild.light(at, ...l.fire, Math.min(2.6, big)); if (l?.swarm) this.scatter(at, l.swarm.n, l.swarm.radius, Math.min(1.6, big)); if (l?.raze) { const w = this.local(at); if (w) this.castle.breach.raze(w); } }
    if (sp.launcher?.gale) { this.cyclone.stop(at); if (surface) this.whirl(at); }
    const slow = !!sp.flame || !!surface && !!(sp.launcher?.fire || sp.launcher?.swarm || sp.launcher?.raze || sp.launcher?.air || sp.launcher?.gale);
    pts = this.run.score - before; if (f.group) { if (any) f.group.hit = true; if (f.group.left > 0) { if (!any) return; } else if (!any && f.group.hit) return; } if (!any && !slow) { this.run.miss(); this.missPending++; }
    const r: ShotRecord = { hit: any, kind: hit?.kind ?? (any ? 'blast' : 'none'), points: pts, ring: hit?.ring ?? 0, x: hit ? hit.x : 0, y: hit ? hit.y : 0, dist: Math.hypot(at.x - f.eye.x, at.z - f.eye.z), wind: f.windAt0, speed: f.speed0 }; if (hit && (hit.kind === 'paper' || hit.kind === 'electronic')) { const a = Math.atan2(hit.y, hit.x); r.x = Math.cos(a) * hit.radius; r.y = Math.sin(a) * hit.radius; }
    if (this.record) { if (sp.id !== this.record.equipment) r.gear = sp.id; if (!f.group || (any ? !this.counted.has(f.group) : f.group.left === 0)) { if (f.group) this.counted.add(f.group); this.record.shots.push(r); } }
    if (hit) { const delay = Math.min(900, (r.dist / 343) * 1000); if (hit.ring && pts > 1) setTimeout(() => this.audio.chime(hit.ring), delay); } else if (!any && !slow) game.set({ lastHit: { text: 'miss', value: 0, id: ++this.hitId }, streak: 0 });
  }
  private counted = new WeakSet<object>();

  /* ----- follow camera ----- */
  /** Looks ahead along the same rules the shot will follow. An outstanding hit far away earns the slow camera. */
  private follow(f: Flying) {
    const q: ProjectileState = { pos: { ...f.pos }, vel: { ...f.vel }, age: 0 }, a = new Vector3(), b = new Vector3(), life = f.spec.launcher || currentLand() === 6 ? LIFE : MAX_AGE, shot = this.tune(f.spec); let hit: TargetHit | null = null;
    while (q.age < life) { a.set(q.pos.x, q.pos.y, q.pos.z); stepProjectile(q, shot, this.weather.windAt(q.pos.z)); b.set(q.pos.x, q.pos.y, q.pos.z); hit = this.meet(a, b, 0, true); if (hit || (f.spec.launcher && (this.props.fuse(b) || this.beasts.close(b))) || b.y < solidHeight(b.x, b.z) || this.stone(a, b)) break; }
    const near = f.spec.launcher ? this.props.near(b, f.spec.launcher.radius).some((p) => p.home.z > 90) || this.beasts.near(b, f.spec.launcher.radius).length > 0 || this.raiders.near(b, f.spec.launcher.radius).length > 0 : false; if (!near && !(hit && hit.dist >= 95 && (hit.kind === 'far' || hit.kind === 'barrel' || (hit.kind === 'thief' && hit.inner && (!hit.id.startsWith('rd') || this.raiders.calm(hit.id))) || (hit.kind === 'beast' && this.beasts.calm(hit.id)) || this.targets.precise(hit)))) return;
    this.nextCine = this.t + 14; if (!f.slug) f.slug = this.slug(0.42); const size = hit?.kind === 'far' || b.z > 380 ? 5 + b.z / 90 : f.spec.launcher ? 2.6 : 1; this.cine = { f, pace: clamp(q.age / (f.spec.launcher ? 2.6 : 1.9), 0.06, 2.4), phase: 'fly', t: 0, end: b.clone(), dir: f.dir.clone(), size, look: b.clone() }; game.set({ cine: true });
  }
  private endCine() { if (!this.cine) return; if (!this.cine.f.spec.launcher) this.cine.f.slug?.setEnabled(false); this.cine = null; if (game.get().cine) game.set({ cine: false }); this.nextCine = Math.max(this.nextCine, this.t + 9); }
  /** How fast the world runs: slow while a shot is being followed. */
  private pace() { const c = this.cine; return !c ? 1 : c.phase === 'fly' ? c.pace : c.t < 1.1 ? 0.32 : 0.8; }
  private cineCamera(dt: number) {
    const c = this.cine!, cam = this.camera; c.t += dt; const at = c.phase === 'fly' ? new Vector3(c.f.pos.x, c.f.pos.y, c.f.pos.z) : c.end, d = c.phase === 'fly' ? new Vector3(c.f.vel.x, c.f.vel.y, c.f.vel.z).normalize() : c.dir, side = new Vector3(d.z, 0, -d.x).normalize(), k = c.f.spec.launcher ? 2.6 : 1, pos = new Vector3(), look = c.look;
    if (c.phase === 'fly') { const w = Math.min(1, c.t * 0.9); pos.copyFrom(at).subtractInPlace(d.scale((0.42 + 0.5 * w) * k)).addInPlace(side.scale((0.13 + 0.12 * Math.sin(c.t * 1.3)) * k)); pos.y += 0.07 * k; look.copyFrom(at.add(d.scale(3))); cam.fov = 0.95; }
    else { pos.copyFrom(c.end).subtractInPlace(d.scale(2.7 * c.size + c.t * 0.5)).addInPlace(side.scale(1.3 * c.size)); pos.y += 0.45 * c.size; look.x = damp(look.x, c.end.x, 9, dt); look.y = damp(look.y, c.end.y + 0.25 * c.size, 9, dt); look.z = damp(look.z, c.end.z, 9, dt); cam.fov = 0.85; if (c.t > 2.1) { this.endCine(); return; } }
    pos.y = Math.max(pos.y, terrainHeight(pos.x, pos.z) + 0.25); cam.position.copyFrom(pos); const v = look.subtract(pos); Quaternion.RotationYawPitchRollToRef(Math.atan2(v.x, v.z), -Math.atan2(v.y, Math.hypot(v.x, v.z)), 0, cam.rotationQuaternion!); if (c.phase === 'fly' && c.t > 6) this.endCine();
  }

  private placeCamera(dt: number) {
    const g = game.get(), s = settings.get(), cam = this.camera; const ground = onSlab(this.pos.x, this.pos.z) ? SLAB_TOP : terrainHeight(this.pos.x, this.pos.z); this.eye = damp(this.eye, STANCES[this.stance]!, 5, dt); this.pos.y = dt ? damp(this.pos.y, ground, 14, dt) : ground;
    const aim = this.gear.aim, calm = s.reducedMotion ? 0.4 : 1, bob = s.reducedMotion ? 0 : 1; const st = STANCE_SWAY[this.stance]!, amp = this.gear.spec.sway * s.sway * st * (1 - 0.88 * this.hold) * (1 + (1 - this.breath) * 0.9), n = this.swayNoise, t = this.t;
    // Breathing is a slow vertical figure, hand movement is smooth noise on top.
    const sx = (0.00115 * Math.sin(t * 0.83) + 0.0016 * n.at(t * 0.5, 3)) * amp * lerp(0.6, 1, aim) * calm, sy = (0.0019 * Math.sin(t * 1.66) + 0.0014 * n.at(t * 0.56, 9)) * amp * lerp(0.6, 1, aim) * calm; const step = Math.sin(this.stride) * 0.018 * this.speed * bob * (1 - aim * 0.7);
    cam.position.set(this.pos.x + Math.cos(this.stride * 0.5) * 0.012 * this.speed * bob, this.pos.y + this.eye + step + 0.003 * Math.sin(t * 1.6) * bob, this.pos.z); const q = this.shake * this.shake * 0.011 + this.shake * 0.002; this.shake = Math.max(0, this.shake - dt * (1.6 + this.shake * 3)); Quaternion.RotationYawPitchRollToRef(this.yaw + sx + q * n.at(t * 21, 40), this.pitch + sy + q * n.at(t * 23, 60), q * 1.6 * n.at(t * 17, 80), cam.rotationQuaternion!);
    const wide = this.handle.engine.getAspectRatio(cam); let v = s.fov * deg; if (wide < 1) v = Math.min(1.75, 2 * Math.atan(Math.tan(v / 2) * Math.min(1.25, 1 / Math.sqrt(wide)))); const aimFov = 38 * deg * (wide < 0.75 ? 0.75 / Math.max(wide, 0.4) : 1); const rz = 2 * Math.atan(Math.tan(24 * deg) / this.rangeZoom); cam.fov = lerp(lerp(v, aimFov, smoothstep(0, 1, aim)), rz, g.device === 'range' ? smoothstep(0.4, 1, this.rangeUp) : 0);
  }
  private stride = 0;

  private owed = { x: 0, y: 0 };
  /** Fine control through the scope: slow finger or stick movement turns less, and its uneven steps are evened out. Nothing is changed for a mouse. */
  private steady(look: { x: number; y: number }, dt: number) {
    const o = this.owed; if (this.gear.aim < 0.5 || !settings.get().fineAim || !['touch', 'gamepad'].includes(game.get().input)) { const all = { x: look.x + o.x, y: look.y + o.y }; o.x = o.y = 0; return all; }
    const gain = fineGain(Math.hypot(look.x, look.y) / Math.max(dt, 1e-3)); o.x += look.x * gain; o.y += look.y * gain; const k = 1 - Math.exp(-dt * 42), now = { x: o.x * k, y: o.y * k }; o.x -= now.x; o.y -= now.y; return now;
  }
  update(dt: number) {
    const g = game.get(), s = settings.get(); if (this.pendingPreset) { const p = this.pendingPreset; this.pendingPreset = null; if (p !== this.quality.name) this.setPreset(p); }
    this.t += dt; this.input.poll(dt); const look = this.steady(this.input.takeLook(), dt), live = g.screen === 'play', simDt = (this.paused ? 0 : dt) * this.pace(); let swing = { x: 0, y: 0 };
    if (g.screen === 'loading') return; const inputs = live && !g.panel && !this.cine; this.gear.floor = onSlab(this.pos.x, this.pos.z) ? SLAB_TOP : -1e9;
    if (inputs) {
      const ranging = g.device === 'range'; this.rangeUp = damp(this.rangeUp, ranging && this.input.aim ? 1 : 0, 9, dt); if (!g.device || this.rangeUp > 0.3) { const scoped = this.gear.aim > 0.5, k = scoped ? (s.aimSens * 1.15) / Math.pow(this.scope.magnification, 0.92) : ranging ? 1 / this.rangeZoom : 1; swing = { x: look.x * k, y: look.y * k }; this.yaw += swing.x; this.pitch = clamp(this.pitch + swing.y, -1.35, 1.35); }
      const m = this.input.move, sp = STANCE_SPEED[this.stance]! * this.gear.spec.pace * (this.gear.aim > 0.4 ? 0.45 : 1) * 2.1, gx = (Math.cos(this.yaw) * m.x + Math.sin(this.yaw) * m.y) * sp, gz = (-Math.sin(this.yaw) * m.x + Math.cos(this.yaw) * m.y) * sp; if (this.stance === 1 && Math.hypot(m.x, m.y) > 0.6) this.setStance(0); this.vel.x = damp(this.vel.x, gx, 7, dt); this.vel.z = damp(this.vel.z, gz, 7, dt); [this.pos.x, this.pos.z] = constrain(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.z * dt); this.speed = Math.hypot(this.vel.x, this.vel.z) / 2.1; this.stride += this.speed * dt * 8.5;
      const steady = this.input.breath && this.gear.aim > 0.5 && this.breath > 0.02; this.breath = clamp(this.breath + (steady ? -dt / 7 : dt / 5), 0, 1); this.hold = damp(this.hold, steady ? 1 : 0, 4, dt); if (this.breath <= 0.02) this.input.breath = false;
      if (this.gear.spec.auto && this.input.fire && !g.device && this.gear.cycle <= 0 && this.gear.reloading <= 0) this.shoot();
      if (this.gear.ammo <= 0 && this.gear.cycle <= 0 && this.gear.reloading <= 0 && !this.run.done && (!this.run.def.shots || this.run.shotsLeft > 0)) this.act('reload');
    } else { this.speed = damp(this.speed, 0, 8, dt); this.rangeUp = damp(this.rangeUp, 0, 9, dt); }
    // The hall is closed: weather changes stay outside.
    if (currentLand() === 4) Object.assign(this.weather.target, { wind: 0, gust: 0, rain: 0, fog: 0, dust: 0 });
    this.weather.update(simDt); const w = this.weather.state; this.air = airThickness(w); if (currentLand() !== 4) driftClouds(this.paused ? 0 : dt, w, this.lighting.sunStrength); else driftClouds(0, w, 0); windUniform.x = w.windX; windUniform.z = w.windZ; windUniform.time += dt;
    if (live || g.screen === 'menu') { this.crew.update(live ? simDt : dt); this.beasts.update(live ? simDt : dt); this.raiders.update(live ? simDt : dt); } if (live) { this.run.tick(simDt); this.targets.update(simDt, this.weather.windAt(60)); this.props.update(simDt); if (this.charging > 0) { const c = this.gear.spec.laser?.charge ?? 1; this.gear.charge = 1 - Math.max(0, (this.charging -= simDt)) / c; if (this.charging <= 0) { this.gear.charge = 0; this.shoot(true); } } this.release(simDt); this.rain(simDt); this.wild.update(simDt); this.flight(simDt); this.inspecting = Math.max(0, this.inspecting - dt); if (this.record) this.record.seconds += simDt; } else if (g.screen === 'menu') this.targets.update(dt, this.weather.windAt(60));

    const ray = this.gear.spec.laser; this.beams.charge(this.charging > 0 && ray && this.gear.aim < 0.6 && live ? this.gear.muzzle() : null, this.gear.charge, ray?.tints[0] ?? [1, 1, 1]); this.beams.update(this.paused ? 0 : dt * this.pace(), this.camera); this.jet.update(this.paused ? 0 : dt * this.pace(), this.camera.position, this.gear.muzzle(), lerp(1, 0.4, this.gear.aim)); this.cyclone.update(this.paused ? 0 : dt * this.pace(), this.camera.position, this.yaw, this.lighting.sunStrength + 0.3 * (1 - this.lighting.night), this.weather.windAt(60)); this.hail.update(this.paused ? 0 : dt * this.pace(), this.camera.position); this.craters.update(dt); { const w = this.weather.windAt(60); this.pyres.update(this.paused ? 0 : dt * this.pace(), this.craters.list, this.camera.position, Math.atan2(this.camera.getForwardRay(1).direction.x, this.camera.getForwardRay(1).direction.z), { x: w.x * 0.35, z: w.z * 0.35 }); }
    this.debris.update(this.paused ? 0 : dt * this.pace(), (x, z, y) => (onSlab(x, z) ? SLAB_TOP : Math.max(terrainHeight(x, z), z > 95 && x < 0 ? fortFloor(x, y, z, currentLand()) : -Infinity)));
    let pose: Pose = 'hip'; if (g.screen === 'showroom') pose = 'showroom'; else if (g.screen === 'photo' || g.screen === 'replay') pose = 'hidden'; else if (g.screen === 'menu') pose = 'hidden'; else if (g.device) pose = 'lowered'; else if (live && this.input.aim) pose = 'aim'; else if (this.inspecting > 0) pose = 'inspect'; else if (g.screen === 'pause' && this.gear.aim > 0.5) pose = 'aim';
    this.gear.update(this.cine ? 0 : dt, pose, swing, this.speed, s.reducedMotion); const seen = !this.cine && !(pose === 'hidden' && this.gear.rig.position.y < -0.7); if (this.gear.model.root.isEnabled() !== seen) this.gear.model.root.setEnabled(seen); if (this.cine) this.gear.model.stand?.setEnabled(false);
    if (g.screen === 'menu') this.menuCamera(dt); else if (g.screen === 'photo') this.photoCamera(dt, look); else if (g.screen === 'replay') this.replay.update(dt, this.camera); else if (g.screen === 'showroom') { this.camera.position.set(-1.7, 1.5, -1.7); Quaternion.RotationYawPitchRollToRef(0.5, 0.04, 0, this.camera.rotationQuaternion!); this.camera.fov = 0.72; } else if (this.cine && live) this.cineCamera(dt); else this.placeCamera(dt);
    this.camera.computeWorldMatrix(); this.lighting.update(w, this.paused && g.screen !== 'photo' ? 0.016 : dt); this.terrain.update(this.lighting.sunDir, w.wetness, this.lighting.moonlit, currentLand() === 4 ? NO_AIR : this.lighting.air); this.lighting.localShade = this.terrain.shadeAt(this.camera.position.x, this.camera.position.z + 12); this.facility.update(dt, this.weather, this.lighting.night); this.venue.update(currentLand(), this.lighting.night); this.castle.update(this.paused ? 0 : dt, w.windNow, this.lighting.night); this.targets.setNight(this.lighting.night); this.lib.setWetness(w.wetness * 0.6); this.fx.update(this.paused && g.screen !== 'replay' ? 0 : dt, this.camera, w, this.lighting.sunStrength + 0.3 * (1 - this.lighting.night), underRoof(this.camera.position.x, this.camera.position.z));
    this.assist(simDt); this.spotter();
    const aim = this.cine ? 0 : this.gear.aim, lensH = (Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2)) * this.handle.engine.getRenderHeight(), heat = clamp((w.temp - 18) / 16, 0, 1) * this.lighting.sunStrength * (1 - w.rain); const subj = aim > 0.3 ? this.subject() : 100;
    this.scope.focus = this.autoFocus ? subj : this.focusSet; this.scope.update(dt, smoothstep(0.55, 0.98, aim), this.camera.position, this.camera.rotationQuaternion!, new Vector2(swing.x / Math.max(dt, 0.004), swing.y / Math.max(dt, 0.004)), this.gear.kick * this.gear.spec.kick, heat, subj, lensH, s.reducedMotion);
    this.tools.update(dt, this.rangeUp > 0.35, { x: Math.cos(this.stride * 0.5) * 0.004 * this.speed, y: Math.sin(this.stride) * 0.004 * this.speed }); this.post.update(this.lighting.exposure, smoothstep(0.4, 1, aim) * (live || g.screen === 'pause' ? 1 : 0), 0.5 * (Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2)) * 1.12, this.lighting.night);
    const cp = this.camera.position; this.audio.listener(cp, this.camera.getDirection(Vector3.Forward())); this.audio.update(dt, w, this.lighting.night, live ? this.speed * 2.1 : 0, onSlab(this.pos.x, this.pos.z) ? 'concrete' : gravelMask(this.pos.x, this.pos.z) > 0.4 ? 'gravel' : 'rock', underRoof(cp.x, cp.z) ? 1 : 0, true);
    // A finished round waits a moment for shots still in the air, never longer: the result must not feel stuck.
    this.overT = live && this.run.done ? this.overT + dt : 0; if (live && this.run.done && ((!this.flying.length && !this.cine && (!this.run.cleared || this.overT > 1.1)) || this.overT > (this.cine ? 5 : 1.2))) { this.clearFlying(); this.end(); }
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.1; this.hud(); }
  }
  autoFocus = true; focusSet = 100; private subj = 100; private subjT = 0;
  private subject() { if ((this.subjT -= 1) < 0) { this.subjT = 8; this.subj = this.targets.rayDistance(this.camera.position, this.camera.getDirection(Vector3.Forward()), 420)?.dist ?? 420; } return this.subj; }
  private menuCamera(dt: number) { this.menuT += dt * (settings.get().reducedMotion ? 0 : 1); const a = this.menuT * 0.022, x = -7.4 + 1.6 * Math.sin(a * 1.7), z = -7.2 + 1.2 * Math.sin(a), y = 2.15 + 0.25 * Math.sin(a * 1.3); this.camera.position.set(x, Math.max(y, terrainHeight(x, z) + 1.4), z); Quaternion.RotationYawPitchRollToRef(0.3 + 0.07 * Math.sin(a * 1.1), -0.035 + 0.012 * Math.sin(a * 0.9), 0, this.camera.rotationQuaternion!); this.camera.fov = this.handle.engine.getAspectRatio(this.camera) < 1 ? 1.15 : 0.86; }
  private photoCamera(dt: number, look: { x: number; y: number }) { const m = this.input.move, c = this.camera; this.yaw += look.x; this.pitch = clamp(this.pitch + look.y, -1.4, 1.4); Quaternion.RotationYawPitchRollToRef(this.yaw, this.pitch, 0, c.rotationQuaternion!); const f = c.getDirection(Vector3.Forward()), r = c.getDirection(Vector3.Right()); c.position.addInPlace(f.scale(m.y * dt * 4)).addInPlace(r.scale(m.x * dt * 4)); c.position.x = clamp(c.position.x, -45, 45); c.position.z = clamp(c.position.z, -30, 330); c.position.y = clamp(c.position.y, terrainHeight(c.position.x, c.position.z) + 0.2, 60); c.fov = this.photo.fov * deg; this.post.setBias(this.photo.ev); this.post.setDepthOfField(this.photo.dof, this.photo.focus, this.photo.fstop); }
  private overT = 0;
  private end() {
    const r = this.run, best0 = this.bestScores[r.def.id] ?? 0, best = r.score > best0 && !this.eased; if (best) this.bestScores[r.def.id] = r.score; try { localStorage.setItem('prx.best.v1', JSON.stringify(this.bestScores)); } catch { /* storage may be blocked */ }
    game.set({ result: { mode: r.def.id, score: r.score, shots: r.shots, hits: Math.min(r.hits, r.shots), seconds: r.elapsed, stars: r.stars(), best, bestScore: best ? r.score : best0, eased: this.eased, cleared: r.cleared } }); this.finishRecord(true); this.setScreen('results');
  }
  readonly bestScores: Partial<Record<ModeId, number>> = (() => { try { const o = JSON.parse(localStorage.getItem('prx.best.v1') ?? '{}') as Record<string, unknown>; return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'number')); } catch { return {}; } })();
  private hud() {
    const w = this.weather.state, e = this.handle.engine; const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    game.set({ aiming: this.gear.aim > 0.6, zoom: Math.round(this.scope.magnification * 10) / 10, breath: Math.round(this.breath * 50) / 50, ammo: this.gear.ammo, reloading: this.gear.reloading > 0, heat: Math.round((this.charging > 0 ? this.gear.charge : this.gear.heat) * 40) / 40, left: this.targetsLeft(), hot: this.gear.hot, timeLeft: this.run.timeLeft, shotsLeft: this.run.shotsLeft, wind: Math.round(w.windNow * 10) / 10, windDir: Math.round(w.dirNow * 50) / 50, temp: Math.round(w.temp), humidity: Math.round(w.humidity), pressure: Math.round(w.pressure), time: Math.round(w.time * 60) / 60, visibility: Math.round(w.visibility * 10) / 10 });
    if (this.gear.aim > 0.6 && !this.cine && game.get().screen === 'play' && settings.get().aimRange) { const r = this.sightline(); game.set({ sight: r ? Math.round(r.dist) : 0, sightOn: !!r?.target, lens: Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2) / 2 }); }
    if (settings.get().perfMonitor) game.set({ perf: { fps: Math.round(1000 / this.perf.ms), ms: Math.round(this.perf.ms * 10) / 10, w: e.getRenderWidth(), h: e.getRenderHeight(), draws: this.scene.getActiveMeshes().length, tris: Math.round(this.scene.getActiveIndices() / 3), mem: Math.round(mem / 1048576), preset: this.quality.name } });
  }
  get rangeView() { return this.rangeUp; } get rangePower() { return this.rangeZoom; } get modeRun() { return this.run; }
  dispose() { this.disposed = true; this.audio.close(); clearInterval(this.guard); window.removeEventListener('pageshow', this.wake); window.removeEventListener('focus', this.wake); window.removeEventListener('pointerdown', this.wake, true); this.input.dispose(); window.removeEventListener('resize', this.resize); document.removeEventListener('visibilitychange', this.visibility); this.scene.dispose(); this.handle.engine.dispose(); }
}
const fetchJson = (name: string): Promise<unknown> => { const p = fetch(`assets/models/${name}.json`).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json() as Promise<unknown>; }); p.catch(() => undefined); return p; };
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
