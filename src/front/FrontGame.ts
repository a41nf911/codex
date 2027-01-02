import { Color3, FreeCamera, PBRBaseMaterial, Quaternion, Scene, Vector2, Vector3 } from '../engine/babylon';
import type { EngineHandle } from '../engine/EngineManager';
import { MaterialLibrary } from '../engine/materials';
import { mobile } from '../core/device';
import { log } from '../core/log';
import { clamp, damp, deg, fineGain, lerp, smoothstep, type Vec3 } from '../core/math';
import { Noise2, Rng } from '../core/rng';
import { settings } from '../core/settings';
import { game, type Screen } from '../core/state';
import { WeatherSim } from '../sim/weather';
import { setGround } from '../sim/terrain';
import { guessPreset, PRESETS, type PresetName, type QualitySettings } from '../graphics/quality';
import { PostManager } from '../graphics/PostManager';
import { PerformanceManager } from '../graphics/PerformanceManager';
import { LightingManager } from '../world/LightingManager';
import { AudioManager } from '../audio/AudioManager';
import { InputManager, type Action } from '../input/InputManager';
import { EQUIPMENT } from '../equipment/catalog';
import { EquipmentManager, type Pose } from '../equipment/EquipmentManager';
import { VIEW_LAYER } from '../equipment/models';
import { ScopeRenderer } from '../optics/ScopeRenderer';
import { FlameJet } from '../world/FlameJet';
import { Hail } from '../world/Hail';
import { Craters } from '../world/Craters';
import { Pyres } from '../world/Pyres';
import { Cyclone } from '../world/Cyclone';
import { BeamManager } from '../world/BeamManager';
import { Debris } from '../world/Debris';
import { EffectsManager } from '../world/EffectsManager';
import { MarkManager } from '../world/MarkManager';
import type { PackedBody } from '../world/Puppet';
import { Arsenal, LOADOUT, LONG } from './Arsenal';
import { probe } from './bake';
import { Boom } from '../world/Boom';
import { Blaze } from './Blaze';
import { Campaign } from './Campaign';
import { BELOW, Guide, type Place } from './Guide';
import { Fires, type Burning } from './Fires';
import type { Fighter } from './hold';
import { eye, installFrontLight } from './light';
import { Machines, SIZE } from './Machines';
import { MachineView } from './MachineView';
import { EXITS, land, ROOMS, Town, tunnelWay, Ways } from './plan';
import { Ruin } from './Ruin';
import { Self } from './Self';
import { front, keep, KIT, type MissionId, type Stage } from './state';
import { TownView } from './TownView';
import { Troops, type Figure } from './Troops';
import { Walker, type Wish } from './Walker';
import { ARMS, War, type Order } from './War';

/** Tunnel Front: owns every system of this mode and runs its frame. Takes the place of the range's Game while the mode is open. */
export class FrontGame {
  readonly scene: Scene; readonly camera: FreeCamera; readonly weather = new WeatherSim(5, 'clear', 15.7); readonly audio = new AudioManager(); readonly input: InputManager;
  quality: QualitySettings; perf: PerformanceManager; lighting!: LightingManager; post!: PostManager; lib!: MaterialLibrary; readonly town = new Town(); view!: TownView;
  private autoPreset: PresetName; private pendingPreset: PresetName | null = null; private lastNow = 0; private disposed = false; autoLoop = true; private off: (() => void)[] = [];
  /** Where the camera is put by tests and films, instead of the player's eyes. */
  fly: { x: number; y: number; z: number; yaw: number; pitch: number } | null = null; private adapted = 1;
  readonly ways = new Ways(this.town); readonly war = new War(this.town, this.ways); readonly cars = new Machines(this.war); readonly walker = new Walker(this.town); readonly guide = new Guide(this.town, this.ways, (id) => this.war.exits.get(id) ?? 'safe'); gear!: EquipmentManager; scope!: ScopeRenderer; fx!: EffectsManager; marks!: MarkManager; debris!: Debris; beams!: BeamManager; jet!: FlameJet; private hail!: Hail; private craters!: Craters; private pyres!: Pyres; private cyclone!: Cyclone; troops!: Troops; carView!: MachineView; self!: Self; arsenal!: Arsenal; ruin!: Ruin; blaze!: Blaze; private flames!: Fires; fires!: Fires;
  readonly ready: Promise<void>;

  constructor(readonly handle: EngineHandle, readonly canvas: HTMLCanvasElement) {
    this.autoPreset = guessPreset(handle.device); this.quality = { ...PRESETS[settings.get().quality === 'auto' ? this.autoPreset : (settings.get().quality as PresetName)] };
    const s = (this.scene = new Scene(handle.engine)); s.skipPointerMovePicking = s.skipPointerDownPicking = s.skipPointerUpPicking = true; s.autoClear = true; s.clearColor.set(0, 0, 0, 1);
    this.camera = new FreeCamera('eye', new Vector3(0, 1.64, 0), s); this.camera.rotationQuaternion = new Quaternion(); this.camera.minZ = 0.045; this.camera.maxZ = 4300; this.camera.layerMask = 0x0fffffff | VIEW_LAYER; s.activeCamera = this.camera;
    this.perf = new PerformanceManager(handle.engine, (p) => { log.info('graphics preset lowered to', p); this.autoPreset = p; this.pendingPreset = p; }); this.perf.applyScale(this.quality);
    this.input = new InputManager(canvas); this.input.captureWanted = () => { const g = game.get(); return g.screen === 'play' && !g.panel; };
    this.input.onAction = (a) => this.act(a); this.input.onKey = (k) => this.key(k); game.set({ backend: handle.backend, panel: null, device: null }); this.ready = this.build();
  }
  private async build() {
    const packs = [json<Figure[]>('hero'), json<Figure[]>('fighter'), json<{ near: Pack }[]>('hands')] as const, s = this.scene, q = this.quality, step = (n: number, k: string) => { game.set({ load: n, loadStep: k }); return new Promise((r) => setTimeout(r, 0)); };
    await step(0.05, 'terrain'); setGround(land); installFrontLight(); if (this.handle.backend === 'WebGPU') PBRBaseMaterial.ForceGLSL = true;
    this.lib = new MaterialLibrary(s); this.lighting = new LightingManager(s, q); this.view = new TownView(s, this.town); await this.view.build((k) => step(0.08 + 0.6 * k, 'range'));
    await step(0.7, 'equipment'); this.lighting.applyQuality(q); this.lighting.addCaster(...this.view.casters); this.post = new PostManager(s, this.camera, q);
    this.gear = new EquipmentManager(s, this.lib, this.camera, this.audio); this.scope = new ScopeRenderer(s, q); this.gear.onLens = (m) => { this.scope.attach(m.lens); this.zoomTo(this.zoomLevel, true); }; this.fx = new EffectsManager(s, q); this.fires = new Fires(s); this.flames = new Fires(s, 140, 0.13); this.blaze = new Blaze(this.town, this.war, this.audio, mobile ? 16 : 28); this.beams = new BeamManager(s); this.jet = new FlameJet(s); this.craters = new Craters(s, mobile ? 90 : 160); this.pyres = new Pyres(s, mobile ? 90 : 160); this.cyclone = new Cyclone(s, mobile ? 0.7 : 1); this.cyclone.tint([0.42, 0.37, 0.31]); this.pyres.onHiss = (q, k) => this.audio.crackle(q, this.camera.position, k); this.craters.tint([0.35, 0.3, 0.24]); this.craters.open = (x, z, r) => this.town.bare(x, z, r) && Math.hypot(x - this.walker.pos.x, z - this.walker.pos.z) > r + 1.5; this.hail = new Hail(s, (x, z, p) => this.town.floor(x, z, p.y, 0.02, 0.1)); this.debris = new Debris(s, this.lib); this.debris.onSmoke = (p) => this.fx.smoke(p); this.debris.onDrop = (p) => this.audio.tink(p, true); this.marks = new MarkManager(s);
    this.view.onMesh = (m, on) => (on ? this.lighting.addCaster(m) : this.lighting.removeCaster(m)); this.ruin = new Ruin(s, { town: this.town, ways: this.ways, view: this.view, war: this.war, fx: this.fx, marks: this.marks, debris: this.debris, audio: this.audio, troops: () => this.troops });
    this.arsenal = new Arsenal(s, this.lib, { town: this.town, ways: this.ways, view: this.view, war: this.war, fx: this.fx, marks: this.marks, debris: this.debris, beams: this.beams, jet: this.jet, hail: this.hail, craters: this.craters, pyres: this.pyres, cyclone: this.cyclone, audio: this.audio, gear: this.gear, ruin: this.ruin, blaze: this.blaze }); this.arsenal.share = mobile ? 0.75 : 1; this.blaze.onWear = (x, z, h) => this.arsenal.scorch(x, z, h); this.troops = new Troops(s, this.town, this.war); this.carView = new MachineView(s, this.town, this.view.skin('armour')); this.carView.onMesh = this.troops.onSuit = (m) => this.lighting.addCaster(m); await step(0.74, 'equipment');
    const [army, own, arms] = await Promise.all(packs); this.troops.load([{ picture: 'hero', looks: army }, { picture: 'fighter', looks: own }], 14); this.lighting.addCaster(...this.troops.casters); this.self = new Self(s, this.camera, arms[0]!.near, own[0]!.near); this.self.show(false); this.gear.select(LOADOUT[1]!.index); this.wire();
    this.weather.setTargets({ dust: 0.42, cloud: 0.3, wind: 2.4, gust: 1.6 }, true); this.applySettings(); this.off.push(settings.subscribe(() => this.applySettings()));
    await step(0.82, 'light'); this.lighting.update(this.weather.state, 0); this.start(); if (this.autoLoop) await this.warm();
    if (this.handle.backend === 'WebGL 2') void Boom.make(s, [this.camera, this.scope.camera]).then((b) => { this.fx.boom = b; }); // arrives while the menu is open; until then the older explosion plays
    this.toMenu(); game.set({ load: 1 }); log.info(`tunnel front ready on ${this.handle.backend}, preset ${q.name}, ${this.view.corners} corners`);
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
  private visibility() { const h = document.hidden; this.audio.suspend(h); if (h) { this.handle.engine.stopRenderLoop(); if (game.get().screen === 'play') this.setScreen('pause'); } else this.wake(true); }
  private wake(force = false) { if (!this.autoLoop || this.disposed || document.hidden || (!force && performance.now() - this.lastTick < 1000)) return; this.audio.suspend(false); this.lastNow = this.lastTick = performance.now(); this.handle.engine.stopRenderLoop(); this.handle.engine.runRenderLoop(this.loop); }
  private loop = () => { this.lastTick = performance.now(); try { this.step(); this.faults = 0; } catch (e) { if (this.faults++ < 3) log.error('frame failed', e); if (this.faults === 90) this.fail(String(e)); } };
  private step() { const now = performance.now(); if (!this.perf.gate(now)) return; const ms = now - this.lastNow; this.lastNow = now; this.frame(Math.min(ms / 1000, 0.1)); if (game.get().screen !== 'loading') this.perf.frame(ms, this.quality); }
  frame(dt: number) { this.update(dt); this.scene.render(); }
  applySettings() { const s = settings.get(); this.audio.applySettings(s); if (this.scope) { this.scope.style = s.reticle; this.scope.light = s.reticleLight; this.scope.glow = Color3.FromHexString(s.reticleColor).toLinearSpace(); } if (this.troops) this.troops.gore = s.blood; if (this.arsenal) this.arsenal.calm = this.ruin.calm = s.reducedMotion; const want = s.quality === 'auto' ? this.autoPreset : s.quality; if (want !== this.quality.name) this.pendingPreset = want; else this.perf.applyScale(this.quality); }
  private setPreset(n: PresetName) { const q = (this.quality = { ...PRESETS[n] }); this.perf.applyScale(q); this.lighting.applyQuality(q); this.post.applyQuality(q); this.scope.applyQuality(q); this.fx.applyQuality(q); }

  /* ----- commands from the screens ----- */
  private run: Campaign | null = null; private rng = new Rng(1); private spare = LOADOUT.map((a) => a.spare); private held = LOADOUT.map(() => 0); private armAt = 1; private shots = 0; private hits = 0; private downed = 0; private wrecks = 0; private overT = 0; private menuT = 0; private paused = true; private hitId = 0;
  toMenu(stage?: Stage) { this.clear(); this.run = null; this.self.show(false); front.set({ stage: stage ?? (front.get().stage === 'notice' ? 'notice' : 'menu'), result: null, map: false, radio: null }); this.setScreen('menu'); this.stageScene(); }
  /** Someone to look at behind the menu. */
  private stageScene() { const w = this.war; w.clear(5); this.cars.clear(); w.order = 'wait'; w.player.under = false; w.player.dead = true; w.player.hidden = false; for (const [x, z, role] of [[-13, 3.4, 'assault'], [-14.4, 4.6, 'support']] as const) w.add('ours', role, x, z, { yaw: 1.4, fixed: true, look: role === 'assault' ? 2 : 3 }); }
  brief(m: MissionId) { front.set({ mission: m, stage: m === 'free' || m === 'train' || m === 'snipe' ? 'setup' : 'brief' }); }
  accept() { front.set({ stage: 'menu' }); keep(); }
  setScreen(s: Screen) { if (s !== 'play') this.input.release(); this.paused = s !== 'play'; game.set({ screen: s, panel: null }); this.audio.setMusic(s === 'menu'); }
  quit() { this.toMenu('menu'); }
  private clear() { this.fx?.boom?.clear();
    this.guide.stop();
    this.arsenal.clear(); this.ruin.clear(); this.blaze.clear(); this.flames.clear(); this.charging = 0; this.gear.charge = 0; this.debris.clear(); this.marks.clear(); this.craters.clear(); this.pyres.clear(); this.beams.clear(); this.fires.clear(); this.fx.clear(); this.troops.clear(); this.carView.clear(); for (const i of this.town.reset()) this.view.sheet(i); this.town.plan.props.forEach((p, i) => { if (p.y > -1) this.view.prop(i, true); }); this.cars.clear(); this.ways.refresh(-61, -46, 61, 46); this.view.flush(); this.said = []; this.saidT = 0; this.shake = 0; this.burning = [];
  }
  play(id: MissionId = front.get().mission) {
    const f = front.get(); this.audio.unlock(); this.clear(); const seed = 1 + Math.floor(Math.random() * 1e6); this.rng = new Rng(seed); this.war.clear(seed); this.cars.clear();
    const c = (this.run = new Campaign(id, f.level, { war: this.war, cars: this.cars, say: (k, w) => this.say(k, w), spare: () => { this.spare = LOADOUT.map((a) => a.spare); } }, f.free, f.hide)), b = c.begin, w = this.walker; w.place(b.x, b.z, b.y, b.yaw); this.yaw = b.yaw; this.pitch = 0; this.war.player.hp = 100; this.war.player.dead = false; this.war.player.under = b.y < -1.2; this.war.player.hidden = id === 'snipe' || f.stealth; this.veiled = f.stealth; this.town.spared = id === 'snipe' ? { ...w.pos } : null;
    this.spare = LOADOUT.map((a) => a.spare); this.held = LOADOUT.map((a) => EQUIPMENT[a.index]!.capacity); this.shots = this.hits = this.downed = this.wrecks = 0; this.overT = 0; this.fallen = 0; this.sinceHurt = 9; this.wasUnder = b.y < -1.2; this.ducked = id === 'snipe'; const arms = id === 'snipe' ? f.kit : (id === 'free' || id === 'train') && f.free.arms.length ? f.free.arms : KIT; front.set({ mission: id, arms, hp: 100, hurt: 0, order: 'cover', result: null, map: false, dash: false, route: null, trip: null, radio: null, mark: null, shot: null, exits: {}, spotted: false, detect: 0, prompt: null, wave: 0 });
    this.self.show(true); this.wasReloading = false; this.armAt = -1; this.arm(arms.includes(b.arm) ? b.arm : arms[0]!); for (const r of b.team) { const s = this.war.add('ours', r, b.x, b.z, { away: true }); s.away = true; } c.start(); this.view.flush(); this.setScreen('play');
  }
  /** Takes another weapon in hand, keeping what is loaded in the last one. */
  arm(i: number) { if (i === this.armAt || !front.get().arms.includes(i)) return; this.settle(); this.wasReloading = false; this.charging = 0; this.gear.charge = 0; if (this.armAt >= 0) this.held[this.armAt] = this.gear.ammo; this.armAt = i; this.gear.select(LOADOUT[i]!.index, LOADOUT[i]!.finish); this.gear.ammo = this.held[i]!; this.loaded = this.gear.ammo; this.audio.mechanism('raise'); front.set({ arm: i }); game.set({ equipment: LOADOUT[i]!.index }); }
  cycleArm(d: number) { const l = front.get().arms, k = l.indexOf(this.armAt); this.arm(l[(k + d + l.length) % l.length]!); }
  order(o?: Order) { const all: Order[] = ['cover', 'attack', 'wait', 'withdraw'], n = o ?? all[(all.indexOf(this.war.order) + 1) % 4]!; if (n === this.war.order && o) return; this.war.order = n; front.set({ order: n }); this.say(`order_${n}`, 'me'); for (const s of this.war.men) if (s.side === 'ours' && !s.down) { s.path = []; s.cover = null; if (n === 'wait') s.mood = s.mood === 'fight' ? 'fight' : 'calm'; } }
  toggleMap() { if (this.fixed) return; const v = !front.get().map; if (v) this.input.release(); front.set({ map: v }); this.audio.mechanism('button'); }
  /** Keeps running until pressed again. */
  /** Sets out for a place chosen on the map: the fighter runs there alone until the player takes over. */
  travel(to: Place) {
    const f = front.get(), P = this.war.player; if (this.fixed || !this.run || P.dead) return; if (f.map) this.toggleMap(); this.ducked = false; this.lookT = 9; const way = this.walker.gait === 'climb' ? null : this.guide.start(this.walker, to, !!P.hidden); if (way === null) { this.after = to; front.set({ trip: to.id ?? 'spot' }); return; } this.after = null;
    if (!way) { front.set({ trip: null }); this.say('no_way', 'me'); return; } front.set({ trip: to.id ?? 'spot', route: EXITS.some((e) => e.id === to.id) ? to.id : null });
  }
  /** The player walks on by hand. */
  halt() { this.guide.stop(); this.after = null; if (front.get().trip) front.set({ trip: null }); }
  /** Chosen while still on a ladder. */ private after: Place | null = null; private lookT = 9;
  /** Which way the guide wants the feet to go, seen from where the player looks. */
  private led(dt: number, look: { x: number; y: number }, free: boolean): { x: number; y: number } | null {
    const w = this.walker; if (this.after && w.gait !== 'climb') { const to = this.after; this.after = null; this.travel(to); } if (!this.guide.to) return this.after ? { x: 0, y: 1 } : null; const r = this.guide.step(dt, w); if (typeof r === 'string') { if (r === 'lost') this.say('no_way', 'me'); front.set({ trip: null, ...(this.war.player.under ? {} : { route: null }) }); return null; } if (r.climb) return { x: 0, y: 1 };
    this.lookT = look.x || look.y ? 0 : this.lookT + dt; if (free && this.lookT > 1) { const off = wrap(Math.atan2(r.x, r.z) - this.yaw), k = 1 - Math.exp(-dt * 5); this.yaw += clamp(off * k, -4 * dt, 4 * dt); this.pitch = damp(this.pitch, 0, 2.5, dt); }
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { x: r.x * c - r.z * s, y: r.x * s + r.z * c };
  }
  private veiled = false;
  /** Stealth on or off, before a round or in the middle of one. */
  stealth(on: boolean) { front.set({ stealth: on }); keep(); if (!this.run || this.fixed) return; if (on) { this.veiled = true; this.war.vanish(); this.cars.forget(); } else this.war.player.hidden = false; }
  toggleRun() { if (this.fixed) return; const v = !front.get().dash; if (v) this.ducked = false; front.set({ dash: v }); }
  /** Into or out of the shaft at hand. */
  use() { if (this.fixed) return; const n = this.walker.near((id) => this.war.exits.get(id) === 'blocked'); if (n) { this.walker.climb(n.exit, n.up); this.audio.mechanism('raise'); } }
  private key(c: string) { if (game.get().screen !== 'play') return; const n = /^Digit([0-9])$/.exec(c); if (n) { this.arm(front.get().arms[(Number(n[1]) + 9) % 10] ?? -1); } else if (c === 'KeyM' || c === 'Tab') this.toggleMap(); else if (c === 'KeyT') this.order(); }
  act(a: Action) {
    if (game.get().screen !== 'play') return; const pad = game.get().input === 'gamepad'; if (front.get().map) { if (a === 'pause' || (pad && (a === 'range' || a === 'stance'))) this.toggleMap(); return; } if (a === 'pause') this.setScreen('pause'); if (this.war.player.dead) return;
    if (a === 'fire') { if (!this.gear.spec.auto) this.shoot(); } else if (a === 'reload') this.reload(); else if (a === 'stance') { this.ducked = !this.ducked; if (this.ducked) front.set({ dash: false }); } else if (a === 'interact') this.use(); else if (a === 'swap') this.cycleArm(1); else if (a === 'zoomIn') this.zoomTo(this.zoomLevel + 0.12); else if (a === 'zoomOut') { if (pad) this.order(); else this.zoomTo(this.zoomLevel - 0.12); } else if (a === 'hud') settings.set({ hud: !settings.get().hud });
    if (pad) { if (a === 'meter') this.cycleArm(-1); if (a === 'chrono') this.cycleArm(1); if (a === 'range') this.toggleMap(); }
  }
  private zoomLevel = 0.3; get zoomFraction() { return this.zoomLevel; }
  /** The streets are short, so the glass is used at the low half of its range. */
  setZoom(v: number) { this.zoomTo(v); } pinch(k: number) { this.zoomTo(this.zoomLevel + Math.log2(k) * 0.55); }
  private zoomTo(v: number, quiet = false) { this.zoomLevel = clamp(v, 0, 1); const [a, b] = this.gear.spec.zoom, long = LONG.includes(this.armAt), lo = Math.min(a, long ? 4 : 2), hi = long ? Math.min(b, 12) : Math.min(b, 5); this.scope.zoom = lo * Math.pow(hi / lo, this.zoomLevel); if (!quiet) this.audio.mechanism('zoom'); }

  /* ----- weapon in hand ----- */
  private loaded = 0; /** Running is set aside for a moment by a shot, which leaves as soon as the weapon is up. */ private rest = 0; private owing = false;
  private reload() { const g = this.gear; if (g.reloading > 0 || !this.spare[this.armAt]) { if (!this.spare[this.armAt]) this.audio.mechanism('dry'); return; } this.loaded = g.ammo; g.reload(); }
  private charging = 0;
  private shoot(charged = false) {
    if (this.charging > 0 && !charged) return;    const g = this.gear, w = this.walker; if (w.running && !g.spec.auto) { this.rest = 0.7; this.owing = true; } if (w.gait !== 'walk' || w.running || this.war.player.dead) return; this.settle(); if (g.ammo <= 0) { this.reload(); return; } if (!g.ready) return; const sp = g.spec; if (sp.laser?.charge && !charged) { this.charging = sp.laser.charge; this.audio.charge(sp.laser.charge); return; } const a = LOADOUT[this.armAt]!, c = this.camera, dir = c.getDirection(Vector3.Forward()), up = c.getDirection(Vector3.Up()), right = c.getDirection(Vector3.Right()), s = settings.get(), calm = s.reducedMotion ? 0.35 : 1;
    const loose = sp.spread * (1 + 1.6 * g.heat) + (g.aim > 0.8 ? 0 : a.key === 'shotgun' ? 0.004 : 0.009) * (1 - 0.35 * w.crouch) + Math.min(1, w.speed / 3) * 0.008; this.arsenal.fire(a, c.position.clone(), dir, up, right, loose, () => this.rng.next()); g.fire(); this.held[this.armAt] = g.ammo; this.shots++; this.audio.shot(sp.sound); if (this.buried < 0.5) this.audio.answer(sp.sound, c.position); this.input.haptic(sp.kick > 1.2 ? 60 : sp.kick > 0.5 ? 35 : 18); if (!sp.laser && !sp.flame) this.fx.muzzle(g.muzzle(), dir, sp.auto ? 0.4 : Math.min(2.2, sp.kick * 0.8 + 0.12));
    if (sp.flash > 0 && !sp.launcher && !sp.flame && sp.auto) { const q = g.port(); this.debris.add('case', q.at, q.dir.scale(1.5 + this.rng.next()).add(new Vector3(w.vel.x, 0.6, w.vel.z)), 1.1, 7); } const k = sp.kick * calm * (1 - 0.3 * w.crouch) * (sp.mounted ? 0.5 : 1); this.pitch -= 0.0052 * k; this.yaw += (this.rng.next() - 0.45) * 0.0028 * k * (sp.auto ? 1.7 : 1); this.shake = Math.min(1.2, this.shake + sp.kick * 0.16 * calm);
    const loud = w.under ? 6 : sp.launcher ? 80 : sp.laser ? 34 : 58; if (this.fixed) this.war.crack(85); else if (this.war.player.hidden) this.war.crack(loud); else this.war.hear(c.position, loud, 'ours'); if (sp.launcher) this.fx.smoke(c.position.subtract(dir.scale(0.9)), 2.4);
  }

  /* ----- what the others do, made seen and heard ----- */
  private said: { who: string; key: string }[] = []; private saidT = 0; private sayId = 0;
  say(key: string, who: string) { if (this.said.some((q) => q.key === key) || this.said.length > 3) return; this.said.push({ who, key }); }
  private wire() {
    const w = this.walker, a = this.audio, war = this.war, at = (p: Vec3) => new Vector3(p.x, p.y, p.z), eyeAt = () => this.camera.position; w.onStep = (h) => { a.step(w.under ? 'gravel' : 'concrete'); if (h > 0.9 && !w.under && !war.player.hidden) war.hear(w.pos, 13, 'ours'); }; w.onLand = (v) => { a.step('gravel'); if (v > 3) { a.thud(w.pos, eyeAt(), false); if (v > 9) this.harm((v - 9) * 9, null); } }; w.onRung = () => a.impact('steel', { x: w.pos.x, y: w.pos.y + 1.5, z: w.pos.z }, eyeAt(), 0.12); w.onOut = (_e, up) => { if (up) a.mechanism('raise'); };
    war.on = {
      shot: (s, from, to, hit) => { const m = this.troops.muzzle(s) ?? at(from), e = eyeAt(), kind = ARMS[s.role].sound; a.far(kind, m, e); this.arsenal.streak(m, to); this.beams.flash(m, [1, 0.62, 0.25], 0.2); const d = at(to).subtract(at(from)), l = d.length() || 1, t = clamp(((e.x - from.x) * d.x + (e.y - from.y) * d.y + (e.z - from.z) * d.z) / (l * l), 0, 1), miss = at(from).add(d.scale(t)); if (s.side === 'army' && t > 0.1 && t < 1 && Vector3.Distance(miss, e) < 1.8) { a.whiz(miss); this.shake = Math.min(0.7, this.shake + 0.05); } if (hit) this.arsenal.chip(hit, at(to), d.scale(1 / l), 6, Math.hypot(to.x - e.x, to.z - e.z) > 26); },
      rocket: (from, dir, side) => { a.far('rocket', from, eyeAt()); this.arsenal.shell(from, dir, side); this.fx.smoke(at(from), 2.4); }, cry: (s, kind) => a.scream(kind, { x: s.p.x, y: s.p.y + 1.6, z: s.p.z }, eyeAt(), s.id),
      fall: (s, dir, force, p, zone, apart) => { this.troops.strike(s, dir, force, p, zone, apart); if (s.down) { if (s.side === 'army') { this.downed++; if (this.fixed) this.scored(s.p, zone === 'head'); } else this.say('mate_down', 'team'); } }, hurt: (h, from) => this.harm(h, from), exit: (id, st) => { front.set({ exits: { ...front.get().exits, [id]: st } }); },
      call: (k, s) => { if (s && (k === 'contact' || k === 'what')) a.scream('shout', { x: s.p.x, y: s.p.y + 1.6, z: s.p.z }, eyeAt(), s.id); if (k !== 'what' && k !== 'contact') this.say(k, 'base'); }, step: () => {}, thud: (s) => { a.thud(s.p, eyeAt(), true); if (s.p.y > -1) this.fx.impact('ground', at(s.p), { x: 0, z: 0 }, 0); },
    };
    this.troops.onBleed = (p, d, k) => { if (settings.get().blood) this.fx.blood(p, d, k, 0.42); }; this.troops.onStain = (x, y, z, r) => { if (settings.get().blood && Math.abs(y - land(x, z)) < 0.4) this.marks.stain(x, z, r); }; this.troops.onDrop = (p, heavy) => a.thud(p, eyeAt(), heavy);
    this.cars.on = {
      stage: (m, s) => { const p = new Vector3(m.p.x, m.p.y + 1, m.p.z); if (s === 'wreck') { if (m.kind !== 'drone') this.wrecks++; if (m.kind === 'heli') this.downed += m.crew; this.say(m.kind === 'drone' ? 'drone_down' : m.kind === 'heli' ? 'heli_down' : 'car_dead', 'team'); return; } a.impact('steel', p, eyeAt(), 1.6); this.debris.burst('ember', p, 8, 5, new Vector3(0, 3, 0), 0.7, 0.4); this.fx.impact('rock', p, { x: 0, z: 0 }, 0); if (s === 'track') this.say(m.kind === 'tank' ? 'track_off' : 'wheels_off', 'team'); if (s === 'turret') this.say('turret_off', 'team'); if (s === 'fire') a.far('rocket', p, eyeAt()); },
      shell: (_m, from, dir) => { a.far('cannon', from, eyeAt()); this.fx.blast(at(from), 0.9, null, { x: 0, z: 0 }, true); this.beams.flash(at(from), [1, 0.62, 0.25], 0.9); this.shake = Math.min(0.9, this.shake + 7 / Math.max(10, Vector3.Distance(at(from), eyeAt()))); this.arsenal.shell(from, dir, 'army'); }, shot: (_m, from, to) => { const e = eyeAt(); a.far('mounted', from, e); this.arsenal.streak(at(from), to); this.beams.flash(at(from), [1, 0.62, 0.25], 0.26); const d = at(to).subtract(at(from)), hit = this.town.cast(from, at(from).add(d.scale(1.01))); if (hit) this.arsenal.chip(hit, at(hit.at), d.normalize(), 9, Vector3.Distance(at(to), e) > 26); },
      burst: (p, r, power) => { this.arsenal.burst(at(p), r, power, power > 0.6 ? 'me' : null, power > 0.6 ? r * 0.3 : 0); if (power > 0.6) this.debris.blow(at(p), 16, 26, 2.2, ['paint'], settings.get().reducedMotion); },
      unload: (m, n) => { for (let i = 0; i < n; i++) { const k = SIZE[m.kind].l / 2 + 0.9 + Math.floor(i / 2) * 0.9, q = (i % 2 ? 0.7 : -0.7), s = Math.sin(m.yaw), c = Math.cos(m.yaw), z = this.war.add('army', i === 0 ? 'gunner' : 'patrol', m.p.x - s * k + c * q, m.p.z - c * k - s * q); if (m.seen) this.war.notice(z, m.seen, 4); else this.war.notice(z, m.p, 12); } }, spotted: (m) => this.say(m.kind === 'drone' ? 'drone_sees' : 'car_sees', 'base'),
    };
    this.arsenal.onHit = (down) => { this.hits++; front.set({ mark: { id: ++this.hitId, kind: down ? 'down' : 'hit' } }); }; this.arsenal.onHull = () => { this.hits++; front.set({ mark: { id: ++this.hitId, kind: 'hull' } }); }; this.ruin.onProp = (i) => this.arsenal.fell(i); this.ruin.onShake = this.arsenal.onShake = (k) => { this.shake = Math.min(1.5, this.shake + k); if (k > 0.3) this.input.haptic(60); };
  }
  /** In training a hit is felt, but it never ends the round, and ammunition never runs out. */
  /** Unseen rounds never run dry and reload in a blink. */
  private get swift() { return !!this.run && !!this.war.player.hidden; }
  private get safe() { return this.run?.id === 'train' || this.fixed; }
  /** In the hide: no walking, nobody finds the place, nothing reaches it. */
  private get fixed() { return this.run?.id === 'snipe'; }
  private scored(p: Vec3, head: boolean) { const f = front.get(), e = this.camera.position, m = Math.round(Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z)), best = m > f.bestShot; front.set({ shot: { id: (f.shot?.id ?? 0) + 1, m, head, best }, ...(best ? { bestShot: m } : {}) }); if (best) keep(); }
  more() { this.run?.more(); }
  private sinceHurt = 9; private fallen = 0; /** Direction of the last few hits, for the edge of the screen. */ onHarm: ((angle: number | null, k: number) => void) | null = null;
  private harm(h: number, from: Vec3 | null) { const p = this.war.player; if (p.dead || this.paused || h <= 0 || this.fixed) return; p.hp = Math.max(this.safe ? 25 : 0, p.hp - h); this.sinceHurt = 0; const calm = settings.get().reducedMotion ? 0.3 : 1; this.shake = Math.min(1.2, this.shake + h * 0.012 * calm); this.pitch += this.rng.range(-0.012, 0.004) * calm; this.input.haptic(40); this.audio.thud(this.camera.position, this.camera.position, false); front.set({ hurt: front.get().hurt + 1 }); this.onHarm?.(from ? Math.atan2(from.x - this.walker.pos.x, from.z - this.walker.pos.z) - this.yaw : null, h); if (p.hp <= 0) { p.dead = true; this.fallen = 0.001; this.input.release(); } }

  private t = 0; yaw = 0; pitch = 0; private ducked = false; private owed = { x: 0, y: 0 }; private shake = 0; private sway = new Noise2(77); private lean = 0; private leanTo = 0; private slowT = 0; private near = 1; private pushT = 0; private get buried() { return this.walker.buried; } private wasUnder = true; private burning: Burning[] = []; private motorT = 0; private boomT = 12; private hold = 0; private breath = 1;
  update(dt: number) {
    if (this.pendingPreset) { this.setPreset(this.pendingPreset); this.pendingPreset = null; } const g = game.get(), s = settings.get(); this.input.poll(dt); this.weather.update(dt); if (g.screen === 'loading') { this.camera.computeWorldMatrix(); this.light(dt); return; }
    const live = g.screen === 'play' && !this.paused, sim = live ? dt : 0, f = front.get(); this.t += dt; const look = this.steady(this.input.takeLook(), dt), w = this.walker, c = this.camera; let swing = { x: 0, y: 0 };
    if (live) {
      const P = this.war.player, able = !P.dead && !f.map, aim = this.gear.aim, k = (aim > 0.5 ? (s.aimSens * 1.25) / Math.pow(this.scope.magnification, 0.9) : 1) * this.near; if (able) { swing = { x: look.x * k, y: look.y * k }; this.yaw += swing.x; this.pitch = clamp(this.pitch + swing.y, -1.4, 1.4); }
      const m = this.input.move, full = m.y > 0.9; this.pushT = full && Math.abs(m.x) < 0.5 ? this.pushT + dt : 0; this.rest = Math.max(0, this.rest - dt); if (front.get().trip && (P.dead || (able && Math.hypot(m.x, m.y) > 0.3))) this.halt(); const calmHands = !this.input.aim && !this.input.fire && aim < 0.4, led = able && !this.fixed && f.trip ? this.led(sim, swing, calmHands) : null, wants = led ?? (able && !this.fixed ? m : { x: 0, y: 0 }), wish: Wish = { x: wants.x, y: wants.y, run: !this.fixed && !this.input.aim && aim < 0.4 && !this.input.fire && !this.rest && (!!led || f.dash || (g.input === 'touch' ? this.pushT > 0.25 : this.input.breath)), crouch: this.ducked, pace: (0.8 + 0.2 * Math.min(1, this.gear.spec.pace)) * (aim > 0.4 ? 0.5 : 1) }; if (wish.run && this.ducked && this.pushT > 0.8) this.ducked = false; if (this.owing && !w.running) { this.owing = false; if (able && this.rest > 0) this.shoot(); }
      w.yaw = this.yaw; const top = w.gait; w.step(sim, wish); if (this.fixed && this.town.spared) { Object.assign(w.pos, this.town.spared); w.vel.x = w.vel.y = w.vel.z = 0; } if (w.turn !== null) { const d = wrap(w.turn - this.yaw), q = 1 - Math.exp(-dt * 5); this.yaw += d * q; this.pitch = damp(this.pitch, 0, 4, dt); } if (top === 'climb' && w.gait === 'walk') this.ducked = false;
      const steady = this.input.breath && aim > 0.5 && this.breath > 0.02; this.breath = clamp(this.breath + (steady ? -dt / 7 : dt / 5), 0, 1); this.hold = damp(this.hold, steady ? 1 : 0, 4, dt); if (able && this.gear.spec.auto && this.input.fire && this.gear.cycle <= 0 && this.gear.reloading <= 0) this.shoot(); if (this.gear.ammo <= 0 && this.gear.cycle <= 0 && this.gear.reloading <= 0 && this.spare[this.armAt]) this.reload(); this.body(dt); this.war.update(sim); this.cars.update(sim); this.arsenal.update(sim); this.ruin.update(sim); this.blaze.update(sim); if (this.charging > 0) { const c = this.gear.spec.laser?.charge ?? 1; this.charging -= sim; this.gear.charge = 1 - Math.max(0, this.charging) / c; if (this.charging <= 0) { this.gear.charge = 0; this.shoot(true); } } this.run?.update(sim); this.course(dt);
    } else if (g.screen === 'menu') this.war.update(dt);
    const world = live || g.screen === 'menu' ? dt : 0; this.gearFrame(dt, live, swing, s.reducedMotion); if (this.fly) { const q = this.fly; c.position.set(q.x, q.y, q.z); Quaternion.RotationYawPitchRollToRef(q.yaw, q.pitch, 0, c.rotationQuaternion!); c.fov = s.fov * deg; } else if (g.screen === 'menu') this.menuView(dt); else this.head(dt, s.reducedMotion);
    c.computeWorldMatrix(); const e = c.position; if (g.screen !== 'menu') { this.self.update(dt, w, this.gear.model, this.gear.spec, this.gear.reloading > 0 ? 1 - this.gear.reloading / this.gear.span : -1, this.gear.cycle / this.gear.spec.cycle, this.gear.aim); }
    this.troops.update(world, e, this.gear.aim > 0.5 ? this.scope.magnification : 1); this.carView.update(world, this.cars.list); this.debris.update(world, (x, z, y) => this.town.floor(x, z, y, 0.02, 0.1)); this.beams.charge(this.charging > 0 && this.gear.aim < 0.6 && live ? this.gear.muzzle() : null, this.gear.charge, this.gear.spec.laser?.tints[0] ?? [1, 1, 1]); this.beams.update(world, c); this.jet.update(world, c.position, this.gear.muzzle(), lerp(1, 0.4, this.gear.aim)); this.hail.update(world, c.position); { const v = c.getForwardRay(1).direction; this.cyclone.update(world, c.position, Math.atan2(v.x, v.z), this.lighting.sunStrength + 0.3, { x: 0.6, z: 0.3 }); } this.craters.update(dt); { const v = c.getForwardRay(1).direction; this.pyres.update(world, this.craters.list, c.position, Math.atan2(v.x, v.z), { x: 0.35, z: 0.12 }); } this.fire(world); this.fx.update(world, c, this.weather.state, this.lighting.sunStrength + 0.3, true); this.light(dt);
    const a = this.gear.aim, lens = this.lensShare() * this.handle.engine.getRenderHeight(); this.scope.update(dt, this.fly || g.screen === 'menu' ? 0 : smoothstep(0.55, 0.98, a), e, c.rotationQuaternion!, new Vector2(swing.x / Math.max(dt, 0.004), swing.y / Math.max(dt, 0.004)), this.gear.kick * this.gear.spec.kick, 0, 60, lens, s.reducedMotion); this.scope.focus = 60;
    this.sound(dt, live); this.pointers(live); if ((this.slowT -= dt) <= 0) { this.slowT = 0.1; this.slow(live); }
  }
  /** Small, slow corrections while aiming with a thumb. */
  private steady(l: { x: number; y: number }, dt: number) { const o = this.owed; if (this.gear.aim < 0.5 || !settings.get().fineAim || !['touch', 'gamepad'].includes(game.get().input)) { const all = { x: l.x + o.x, y: l.y + o.y }; o.x = o.y = 0; return all; } const gain = fineGain(Math.hypot(l.x, l.y) / Math.max(dt, 1e-3)); o.x += l.x * gain; o.y += l.y * gain; const k = 1 - Math.exp(-dt * 42), now = { x: o.x * k, y: o.y * k }; o.x -= now.x; o.y -= now.y; return now; }
  private lensShare() { return Math.tan(ScopeRenderer.HALF) / Math.tan(this.camera.fov / 2); }
  /** Tells the soldiers where the player is, and lets wounds close when it has been quiet. */
  private body(dt: number) {
    const w = this.walker, P = this.war.player, y = w.pos.y; P.p = { ...w.pos }; P.eye = { x: w.pos.x, y: y + w.eye, z: w.pos.z }; P.chest = { x: w.pos.x, y: y + w.eye - 0.42, z: w.pos.z }; P.speed = w.speed; P.crouch = w.crouch; P.under = y < -1.2; this.sinceHurt += dt; if (P.dead) this.fallen = Math.min(1, this.fallen + dt * 0.9); else if (this.sinceHurt > 5) P.hp = Math.min(P.under ? 100 : Math.max(P.hp, 60), P.hp + dt * (P.under ? 14 : 7));
    if (P.under !== this.wasUnder) { this.wasUnder = P.under; if (!P.under) { const e = EXITS.slice().sort((a, b) => Math.hypot(a.x - w.pos.x, a.z - w.pos.z) - Math.hypot(b.x - w.pos.x, b.z - w.pos.z))[0]; if (this.war.order === 'withdraw') { this.war.order = 'cover'; front.set({ order: 'cover' }); } for (const s of this.war.men) if (s.side === 'ours' && !s.down && s.away) this.war.emerge(s, e?.id); } }
    this.gear.quick = this.swift ? 0.15 : 0; if (this.safe || this.swift) this.spare = LOADOUT.map((a) => a.spare);
    if (P.under) for (const r of ROOMS) if (r.id !== 'library0' && Math.hypot(r.x - w.pos.x, r.z - w.pos.z) < 3.6) { let took = false; LOADOUT.forEach((a, i) => { if (this.spare[i]! < a.spare) { this.spare[i] = a.spare; took = true; } }); if (took) { this.audio.mechanism('magIn'); this.say('resupply', 'me'); } }
    // Dark ammunition boxes under cover are found by walking into the two store rooms; nothing is left lying in the streets.
    this.settle();
  }
  private wasReloading = false;
  /** Takes what a finished reload used from the spare rounds, before anything is fired from it. */
  private settle() { const g = this.gear; if (g.reloading <= 0 && this.wasReloading) { const got = Math.min(g.spec.capacity - this.loaded, this.spare[this.armAt]!); g.ammo = this.loaded + got; this.spare[this.armAt]! -= got; this.held[this.armAt] = g.ammo; } this.wasReloading = g.reloading > 0; }
  private gearFrame(dt: number, live: boolean, swing: { x: number; y: number }, calm: boolean) {
    const w = this.walker, screen = game.get().screen; let pose: Pose = 'hip'; if (screen === 'menu' || this.fly || this.war.player.dead || w.gait === 'climb') pose = 'hidden'; else if (w.gait === 'vault' || w.running || front.get().map) pose = 'lowered'; else if (this.input.aim || (!live && this.gear.aim > 0.5)) pose = 'aim'; this.gear.floor = w.pos.y; this.gear.update(live || screen === 'menu' ? dt : 0, pose, swing, w.speed / 2.4, calm); const seen = !(pose === 'hidden' && this.gear.rig.position.y < -0.6); if (this.gear.model.root.isEnabled() !== seen) this.gear.model.root.setEnabled(seen);
  }
  /** The player's eyes: carried by the steps, leaning round corners, thrown by blasts. */
  private head(dt: number, calm: boolean) {
    const w = this.walker, c = this.camera, s = settings.get(), a = this.gear.aim, n = this.sway, t = this.t, m = calm ? 0.15 : 1, run = w.running ? 1 : 0, go = w.gait === 'walk' && w.grounded ? Math.min(1, w.speed / 1.6) : 0, ph = w.stride * Math.PI, up = -Math.abs(Math.sin(ph)) * lerp(0.03, 0.055, run) * go * (1 - a * 0.75) * m + 0.02 * go * m, side = Math.sin(ph) * lerp(0.018, 0.034, run) * go * (1 - a * 0.8) * m; this.lean = damp(this.lean, a > 0.4 ? this.leanTo : 0, 7, dt);
    const C = Math.cos(this.yaw), S = Math.sin(this.yaw), ahead = 0.09 * (1 - w.crouch * 0.3), x = side + this.lean * 0.42, fall = smoothstep(0, 1, this.fallen); c.position.set(w.pos.x + C * x + S * ahead, w.pos.y + lerp(w.eye + up + 0.003 * Math.sin(t * 1.6) * m, 0.28, fall) - Math.abs(this.lean) * 0.05, w.pos.z - S * x + C * ahead);
    const amp = this.gear.spec.sway * s.sway * (1 - 0.88 * this.hold) * (1 - 0.45 * w.crouch) * 0.8 * (calm ? 0.4 : 1), sx = (0.00115 * Math.sin(t * 0.83) + 0.0016 * n.at(t * 0.5, 3)) * amp, sy = (0.0019 * Math.sin(t * 1.66) + 0.0014 * n.at(t * 0.56, 9)) * amp; const q = (this.shake * this.shake * 0.012 + this.shake * 0.002) * (calm ? 0.25 : 1); this.shake = Math.max(0, this.shake - dt * (1.6 + this.shake * 3));
    Quaternion.RotationYawPitchRollToRef(this.yaw + sx + q * n.at(t * 21, 40) + side * 0.12, this.pitch + w.tilt - w.dip * 0.32 * m + sy + up * 0.18 + q * n.at(t * 23, 60) - fall * 0.35, -this.lean * 0.13 + w.roll * m + q * 1.6 * n.at(t * 17, 80) + Math.sin(ph) * 0.0045 * go * (1 + run) * m * (1 - a) + fall * 1.25, c.rotationQuaternion!);
    const wide = this.handle.engine.getAspectRatio(c); let v = s.fov * deg + run * go * 0.05 * m; if (wide < 1) v = Math.min(1.75, 2 * Math.atan(Math.tan(v / 2) * Math.min(1.25, 1 / Math.sqrt(wide)))); const near = 38 * deg * (wide < 0.75 ? 0.75 / Math.max(wide, 0.4) : 1); c.fov = lerp(v, near, smoothstep(0, 1, a));
  }
  private menuView(dt: number) { this.menuT += dt * (settings.get().reducedMotion ? 0 : 1); const t = this.menuT, c = this.camera; c.position.set(-20.5 + 1.1 * Math.sin(t * 0.07), 1.75 + 0.12 * Math.sin(t * 0.11), 2.1 + 0.5 * Math.sin(t * 0.05)); Quaternion.RotationYawPitchRollToRef(1.42 + 0.06 * Math.sin(t * 0.06), -0.03 + 0.012 * Math.sin(t * 0.09), 0, c.rotationQuaternion!); c.fov = this.handle.engine.getAspectRatio(c) < 1 ? 1.15 : 0.9; }
  /** Everything that burns: vehicles, and two old fires far off. */
  private fire(dt: number) {
    this.burning.length = 0; for (const [x, z, y] of [[-49, 36, 6], [51, -36, 9.5]] as const) this.burning.push({ x, y, z, flame: 0, size: 2.2, dark: 0.8 }); for (const m of this.cars.list) if (m.kind !== 'drone' && m.smoking) { const s = Math.sin(m.yaw), c = Math.cos(m.yaw), k = m.kind === 'truck' ? 0.3 : -0.3, l = SIZE[m.kind].l * k, b = { x: m.p.x + s * l, y: m.p.y + SIZE[m.kind].h, z: m.p.z + c * l, flame: m.burning > 0 ? (m.dead ? clamp(1 - (m.age - 60) / 60, 0.45, 1) : 0.8) : 0, size: m.dead ? 1.25 : 0.9, dark: m.burning > 0 ? 1 : 0.4 }; this.burning.push(b, b, b); } this.fires.update(dt, this.burning); this.flames.update(dt, this.blaze.shown());
    if (dt && (this.dustT -= dt) <= 0) { this.dustT = 0.11; for (const m of this.cars.list) if (m.kind === 'heli' && !m.dead && m.p.y < 13) { const a = Math.random() * 6.283, r = 1.5 + Math.random() * 4, x = m.p.x + Math.sin(a) * r, z = m.p.z + Math.cos(a) * r; this.fx.impact('ground', new Vector3(x, this.town.floor(x, z, m.p.y), z), { x: Math.sin(a) * 9, z: Math.cos(a) * 9 }, 0); } }
  }
  private dustT = 0;
  private sound(dt: number, live: boolean) {
    const c = this.camera.position, w = this.walker; this.audio.listener(c, this.camera.getDirection(Vector3.Forward())); this.audio.bury(game.get().screen === 'menu' ? 0 : w.buried); this.audio.update(dt, this.weather.state, 0, 0, 'concrete', w.buried, w.buried < 0.5); if (!live) return;
    if ((this.motorT -= dt) <= 0) { this.motorT = 0.3; for (const m of this.cars.list) if (m.kind === 'heli') { if (!m.dead) this.audio.rotor(m.p); } else if (!m.dead && !m.smoking && Math.hypot(m.p.x - c.x, m.p.z - c.z) < 75) this.audio.motor(m.p, m.kind === 'drone' ? 2.6 : m.v / 3, m.kind === 'tank'); } if ((this.boomT -= dt) <= 0) { this.boomT = 11 + this.rng.next() * 22; const a = this.rng.next() * 6.283; this.audio.far(this.rng.next() < 0.4 ? 'cannon' : 'mounted', { x: Math.cos(a) * 160, y: 4, z: Math.sin(a) * 160 }, c); }
  }
  /** Where things are on the screen, in percent, for the marks drawn over the picture. */
  onPoints: ((goal: { x: number; y: number; off: boolean; m: number } | null, mates: { x: number; y: number }[], foes: Foe[]) => void) | null = null; private inSight = new Set<object>();
  /** Where to go next: the goal itself in the open, the next corner while below. */
  private lead(e: Vec3): (Vec3 & { m: number }) | null {
    if (this.walker.gait === 'climb') return null; if (this.guide.to) { const t = this.guide.to, n = this.guide.line[0], m = this.guide.left(e); if (!n) return null; return e.y < -1 || BELOW[t.id ?? ''] ? { x: n[0], y: Math.min(e.y, 0) - (e.y < -1 ? 1.9 : -0.6), z: n[1], m } : { x: t.x, y: 1.4, z: t.z, m }; }
    const f = front.get(), goal = this.run?.step?.mark?.() ?? null, P = this.war.player, far = (p: Vec3) => ({ ...p, m: Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) }); if (!P.under) { if (f.route) front.set({ route: null }); return goal && far(goal); } if (this.run?.step?.key === 'withdraw') return null;
    let id = f.route; if (!id && goal) { let best = 1e9; for (const x of EXITS) { const d = Math.hypot(x.x - goal.x, x.z - goal.z); if (this.war.exits.get(x.id) !== 'blocked' && d < best) { best = d; id = x.id; } } } if (!id) return null; const r = tunnelWay(e.x, e.z, id), n = r.way[0]!; return { x: n[0], y: Math.min(e.y, 0) - 1.9, z: n[1], m: r.m };
  }
  private pointers(live: boolean) {
    if (!this.onPoints) return; if (!live || !this.run || this.war.player.dead) { this.onPoints(null, [], []); return; } const c = this.camera, inv = c.getWorldMatrix().clone().invert(), tan = Math.tan(c.fov / 2), wide = this.handle.engine.getAspectRatio(c), see = (p: Vec3) => { const v = Vector3.TransformCoordinates(new Vector3(p.x, p.y, p.z), inv); return { x: 50 + ((v.x / Math.max(0.1, Math.abs(v.z))) / tan / wide) * 50, y: 50 - (v.y / Math.max(0.1, Math.abs(v.z)) / tan) * 50, back: v.z < 0.1 }; };
    const q = this.lead(c.position), on = q && this.gear.aim < 0.5; let goal = null; if (on) { const m = q.m, up = see({ x: q.x, y: q.y + 1.9, z: q.z }), x = up.back ? (up.x > 50 ? 97 : 3) : up.x; goal = { x: clamp(x, 5, 95), y: clamp(up.back ? 55 : up.y, 14, 80), off: up.back || up.x < 5 || up.x > 95, m }; }
    const mates = this.gear.aim < 0.5 ? this.war.men.filter((s) => s.side === 'ours' && !s.down && !s.away).map((s) => see({ x: s.p.x, y: s.p.y + 2.05 - 0.5 * s.move.crouch, z: s.p.z })).filter((p) => !p.back && p.x > 1 && p.x < 99 && p.y > 2 && p.y < 98) : []; this.onPoints(goal, mates, settings.get().foeMarks ? this.foes(see) : []);
  }
  /** Soldiers and vehicles worth pointing out: over their heads when in view, as an arrow round the centre when not. Through the scope they sit where the glass shows them. */
  private foes(see: (p: Vec3) => { x: number; y: number; back: boolean }): Foe[] {
    const c = this.camera, e = c.position, aim = this.gear.aim; if (aim > 0.15 && aim < 0.85) return []; const glass = aim >= 0.85, mag = glass ? this.scope.magnification : 1, wide = this.handle.engine.getAspectRatio(c), lens = this.lensShare() * 47, d = c.getDirection(Vector3.Forward()), face = Math.atan2(d.x, d.z), all: { p: Vec3; car: boolean; o: object; m: number }[] = [];
    for (const s of this.war.men) if (s.side === 'army' && !s.down && !s.away) all.push({ p: { x: s.p.x, y: s.p.y + 2.05 - 0.5 * s.move.crouch, z: s.p.z }, car: false, o: s, m: Math.hypot(s.p.x - e.x, s.p.z - e.z) }); for (const m of this.cars.list) if (!m.dead) all.push({ p: { x: m.p.x, y: m.p.y + SIZE[m.kind].top + 0.5, z: m.p.z }, car: true, o: m, m: Math.hypot(m.p.x - e.x, m.p.z - e.z) * (m.kind === 'heli' ? 0.6 : 1) });
    all.sort((a, b) => a.m - b.m); const out: Foe[] = []; let side = 0, seen = 0; for (const a of all) {
      if (a.m > (this.fixed ? 140 : 95)) break; const q = see(a.p), x = 50 + (q.x - 50) * mag, y = 50 + (q.y - 50) * mag, clear = this.inSight.has(a.o), on = !q.back && (glass ? Math.hypot((x - 50) * wide, y - 50) < lens : x > 1 && x < 99 && y > 3 && y < 97); if (on) { if (seen < 14 && (clear || !glass)) { seen++; out.push({ x, y, car: a.car, clear, turn: null }); } } else if (!glass && side < 4 && a.m < 60) { side++; out.push({ x: 0, y: 0, car: a.car, clear, turn: wrap(Math.atan2(a.p.x - e.x, a.p.z - e.z) - face) }); }
    } return out;
  }
  /** Things worked out ten times a second. */
  private slow(live: boolean) {
    const f = front.get(), w = this.walker, P = this.war.player, g = this.gear, e = this.camera.position; if (!live) return; const d = this.camera.getDirection(Vector3.Forward());
    // Leans out when a corner is right beside the line of sight.
    this.leanTo = 0; if (g.aim > 0.4 && w.gait === 'walk') { const C = Math.cos(this.yaw), S = Math.sin(this.yaw), eyeAt = { x: P.eye.x, y: P.eye.y, z: P.eye.z }, open = (k: number, l: number) => { const a = { x: eyeAt.x + C * k, y: eyeAt.y, z: eyeAt.z - S * k }; if (k && this.town.cast(eyeAt, { x: a.x + C * Math.sign(k) * 0.2, y: a.y, z: a.z - S * Math.sign(k) * 0.2 }, false)) return false; return !this.town.cast(a, { x: a.x + d.x * l, y: a.y + d.y * l, z: a.z + d.z * l }, false); }; if (!open(0, 1.3)) this.leanTo = open(0.44, 2.6) ? 1 : open(-0.44, 2.6) ? -1 : 0; }
    // A thumb slows down a little as it passes over a foe.
    this.near = 1; if (game.get().input !== 'keyboard') for (const s of this.war.men) { if (s.side !== 'army' || s.down || s.away) continue; const q = this.war.chest(s), x = q.x - e.x, y = q.y - e.y, z = q.z - e.z, l = Math.hypot(x, y, z), k = (x * d.x + y * d.y + z * d.z) / l; if (l < (this.fixed ? 140 : 90) && Math.acos(clamp(k, -1, 1)) < 0.012 + 0.7 / l && this.town.sees(e, q)) { this.near = 0.52; break; } }
    this.inSight.clear(); if (settings.get().foeMarks) { for (const s of this.war.men) if (s.side === 'army' && !s.down && !s.away && this.town.sees(e, { x: s.p.x, y: s.p.y + 1.75 - 0.5 * s.move.crouch, z: s.p.z })) this.inSight.add(s); for (const m of this.cars.list) if (!m.dead && this.town.sees(e, { x: m.p.x, y: m.p.y + SIZE[m.kind].top + 0.3, z: m.p.z })) this.inSight.add(m); }
    let detect = 0, seen = false; for (const s of this.war.men) if (s.side === 'army' && !s.down && !s.away) { if (s.mood === 'fight' && s.foe === -2 && this.war.time - s.seenAt < 4) seen = true; else if (s.sense > detect && Math.hypot(s.p.x - w.pos.x, s.p.z - w.pos.z) < 75) detect = s.sense; } for (const m of this.cars.list) if (!m.dead) { if (m.seen && this.war.time - m.seenAt < 4) seen = true; detect = Math.max(detect, m.sense); } if (P.under || P.hidden) { detect = 0; seen = false; }
    const n = w.near((id) => this.war.exits.get(id) === 'blocked'), shut = !n && w.near(), prompt = w.gait !== 'walk' || this.fixed ? null : n ? (n.up ? 'up' : 'down') : shut ? 'blocked' : null, c = this.run, step = c?.step, k = step?.now?.() ?? [0, 0]; let far = 0, foe = false; if (g.aim > 0.55) { const end = e.add(d.scale(400)), h = this.town.cast(e, end), q = this.war.test(e, end, 'ours'); let u = Math.min(h?.t ?? 2, q?.t ?? 2); foe = !!q && q.t <= (h?.t ?? 2); const z = this.cars.test(e, end); if (z && z.t < u) { u = z.t; foe = true; } far = u <= 1 ? u * 400 : 0; }
    game.set({ aiming: this.input.aim, zoom: this.scope.magnification, breath: this.breath, ammo: g.ammo, reloading: g.reloading > 0, heat: g.heat, hot: g.hot, stance: this.ducked ? 1 : 0, sight: far, sightOn: foe, lens: this.lensShare() / 2 }); const ours = this.war.men.filter((s) => s.side === 'ours' && !s.down).length;
    front.set({ hp: Math.round(P.hp), under: P.under, ducked: this.ducked, detect: Math.min(1, Math.round(detect * 20) / 20), spotted: seen, prompt, reserve: this.safe || this.swift ? -1 : this.spare[this.armAt] ?? 0, step: step?.key ?? f.step, count: k[0], total: k[1], quiet: !!c?.clear, clock: Math.floor(c?.time ?? 0), wave: c?.wave ?? 0, left: this.war.alive('army') + this.war.reserve, team: ours, dark: this.adapted > 3.2 });
    if ((this.saidT -= 0.1) <= 0) { const q = this.said.shift(); if (q) { this.saidT = 4.2; this.audio.radio(); front.set({ radio: { id: ++this.sayId, ...q } }); } else if (f.radio) front.set({ radio: null }); }
  }
  /** Ends the mission a moment after it is decided. */
  private course(dt: number) {
    const c = this.run; if (!c?.over) return; this.overT += dt; if (this.overT < (c.over === 'won' ? 2.4 : 2.8)) return; const f = front.get(), won = c.over === 'won', acc = this.shots ? this.hits / this.shots : 0, stars = !won ? 0 : 1 + (this.war.player.hp > 45 && acc > 0.35 ? 1 : 0) + (c.id === 'roofs' ? (c.quiet ? 1 : 0) : f.level > 0 && c.time < 900 ? 1 : 0), best = c.id === 'waves' ? c.wave > f.bestWave && !this.veiled : stars > (f.done[c.id] ?? 0);
    front.set({ result: { won, mission: c.id, kills: this.downed, cars: this.wrecks, seconds: Math.floor(c.time), shots: this.shots, hits: this.hits, wave: c.wave, best, stars }, ...(best && c.id === 'waves' ? { bestWave: c.wave } : {}), ...(best && won && c.id !== 'waves' ? { done: { ...f.done, [c.id]: stars } } : {}), map: false, radio: null }); keep(); this.run = null; this.setScreen('results');
  }
  /** Eyes open in the dark and close in daylight, slowly enough to be felt. */
  private light(dt: number) {
    const p = this.camera.position; eye.probe = probe(this.town, p.x, p.y, p.z); this.view.update(dt); this.view.show(p.y < 1.2 || EXITS.some((e) => Math.hypot(e.x - p.x, e.z - p.z) < 9), p.y > -4.3 || eye.probe > 0);
    this.lighting.update(this.weather.state, dt); const goal = eye.probe > 0 ? clamp(1.25 / (0.35 + eye.probe * 0.9), 0.95, 2.3) : 3.5; this.adapted = dt ? damp(this.adapted, goal, goal > this.adapted ? 0.9 : 1.7, dt) : goal; const aim = this.fly ? 0 : this.gear.aim; this.post.update(this.adapted, smoothstep(0.4, 1, aim), 0.5 * this.lensShare() * 1.12, 0);
  }
  dispose() { this.disposed = true; this.audio.close(); clearInterval(this.guard); this.handle.engine.stopRenderLoop(); for (const f of this.off) f(); this.input.dispose(); setGround(null); this.scene.dispose(); this.handle.engine.dispose(); }
}
const json = <T>(name: string): Promise<T> => { const p = fetch(`assets/models/${name}.json`).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json() as Promise<T>; }); p.catch(() => undefined); return p; };
type Pack = PackedBody & Fighter;
/** A mark over an opponent, in percent of the screen, or the way to turn to see them. */
export interface Foe { x: number; y: number; car: boolean; clear: boolean; turn: number | null }
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
