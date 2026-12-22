import { Color3, DynamicTexture, FreeCamera, Mesh, MeshBuilder, PBRMaterial, Quaternion, Scene, TransformNode, type AbstractMesh } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { VIEW_LAYER } from '../equipment/models';
import { damp, TAU } from '../core/math';
import { compassDegrees, type StatKey, type WeatherSim } from '../sim/weather';
import { stats } from '../data/analytics';
import type { Device } from '../core/state';
import { BENCH } from '../world/FacilityManager';
import { battery, graph, INK, label, lcdBase, seg7, type Ctx } from './lcd';

interface Unit { root: TransformNode; spin: TransformNode; lcd: DynamicTexture; lcdMat: PBRMaterial; mode: number; modes: number; light: boolean; on: boolean; boot: number; yaw: number; pitch: number; rotor: TransformNode | null; w: number; h: number; draw: (c: Ctx, u: Unit) => void; meshes: Mesh[]; press: Map<string, number>; keys: Map<string, Mesh> }
export interface RangeReading { dist: number; target: string | null }

/** Handheld weather meter, chronograph and rangefinder. Every number comes from the game's own simulation. */
export class InstrumentManager {
  open: Exclude<Device, null> | null = null;
  shots: number[] = []; ranges: RangeReading[] = [];
  charge = 1;
  onPress: (() => void) | null = null;
  private units: Record<Exclude<Device, null>, Unit>; private shown = 0; private current: Exclude<Device, null> = 'meter'; private t = 0; private redraw = 0;
  readonly casters: AbstractMesh[] = [];

  constructor(private scene: Scene, private lib: MaterialLibrary, private camera: FreeCamera, private weather: WeatherSim) {
    this.units = { meter: this.meter(), chrono: this.chrono(), range: this.range() };
    for (const u of Object.values(this.units)) { u.root.parent = camera; u.root.setEnabled(false); }
    this.benchChrono();
  }
  private unit(name: string, w: number, h: number, modes: number, draw: Unit['draw']): Unit {
    const root = new TransformNode(name, this.scene), spin = new TransformNode(`${name}:spin`, this.scene); spin.parent = root;
    const lcd = new DynamicTexture(`${name}:lcd`, { width: w, height: h }, this.scene, true); lcd.anisotropicFilteringLevel = 8; lcd.update();
    const m = new PBRMaterial(`${name}:screen`, this.scene); m.albedoTexture = lcd; m.metallic = 0; m.roughness = 0.5; m.emissiveTexture = lcd; m.emissiveColor = new Color3(0.55, 0.95, 0.8); m.emissiveIntensity = 0; m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0.05; m.clearCoat.intensity = 0.7;
    return { root, spin, lcd, lcdMat: m, mode: 0, modes, light: false, on: true, boot: 0, yaw: 0, pitch: 0, rotor: null, w, h, draw, meshes: [], press: new Map(), keys: new Map() };
  }
  private add(u: Unit, g: Geo, m: PBRMaterial, parent: TransformNode = u.spin): Mesh { const x = g.mesh('inst', this.scene, m); x.parent = parent; x.layerMask = VIEW_LAYER; x.receiveShadows = true; x.alwaysSelectAsActiveMesh = true; u.meshes.push(x); return x; }
  private screen(u: Unit, w: number, h: number, x: number, y: number, z: number) { const p = MeshBuilder.CreatePlane('lcd', { width: w, height: h }, this.scene); p.position.set(x, y, z); p.parent = u.spin; p.material = u.lcdMat; p.layerMask = VIEW_LAYER; p.isPickable = false; p.alwaysSelectAsActiveMesh = true; }
  private button(u: Unit, id: string, icon: string, x: number, y: number, z: number, w = 0.013, h = 0.0085) {
    const b = this.add(u, new Geo(20, 40).at(0, 0, 0, 0, Math.PI / 2).extrude([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], 0.005, 0.0012).pop(), this.lib.polymer('key', '#3b4448', 0.7)); b.position.set(x, y, z); b.isPickable = true; b.name = `btn:${id}`; u.keys.set(id, b); b.metadata = { z };
    const t = new DynamicTexture(`${id}:icon`, 64, this.scene, true), c = t.getContext() as unknown as Ctx; c.fillStyle = '#3b4448'; c.fillRect(0, 0, 64, 64); c.fillStyle = c.strokeStyle = '#e8ece8'; c.lineWidth = 6; c.lineCap = 'round';
    if (icon === 'mode') { for (const k of [18, 32, 46]) { c.beginPath(); c.moveTo(16, k); c.lineTo(48, k); c.stroke(); } } else if (icon === 'reset') { c.beginPath(); c.arc(32, 32, 15, 0.6, 5.6); c.stroke(); c.beginPath(); c.moveTo(45, 12); c.lineTo(45, 26); c.lineTo(32, 25); c.fill(); } else if (icon === 'power') { c.beginPath(); c.arc(32, 34, 15, -0.9, 4.05); c.stroke(); c.beginPath(); c.moveTo(32, 12); c.lineTo(32, 31); c.stroke(); } else { c.beginPath(); c.arc(32, 32, 9, 0, 7); c.fill(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.beginPath(); c.moveTo(32 + Math.cos(a) * 16, 32 + Math.sin(a) * 16); c.lineTo(32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22); c.stroke(); } }
    t.update(); const im = new PBRMaterial(`${id}:iconMat`, this.scene); im.albedoTexture = t; im.metallic = 0; im.roughness = 0.7; const p = MeshBuilder.CreatePlane('icon', { size: h * 0.72 }, this.scene); p.position.z = -0.00262; p.parent = b; p.material = im; p.layerMask = VIEW_LAYER; p.isPickable = false; p.alwaysSelectAsActiveMesh = true;
  }
  /** Outline is drawn in the screen plane and given thickness toward the viewer. */
  private slab(w: number, h: number, d: number, r: number, bevel: number, y = 0, z = 0) { const o: [number, number][] = []; const X = w / 2 - r, Y = h / 2 - r; for (const [cx, cy, a0] of [[X, Y, 0], [-X, Y, 90], [-X, -Y, 180], [X, -Y, 270]] as const) for (let i = 0; i <= 6; i++) { const a = ((a0 + i * 15) * Math.PI) / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return new Geo(8, 40).at(0, y, z, 0, Math.PI / 2).extrude(o, d, bevel, 4).pop(); }

  private meter(): Unit {
    const u = this.unit('meter', 512, 400, 4, (c) => this.drawMeter(c)), shell = this.lib.polymer('meterShell', '#c9a227', 0.55), dark = this.lib.polymer('dark', '#0c0d0e', 0.75), bezel = this.lib.polymer('bezel', '#22282b', 0.45), steel = this.lib.metal('bright', '#b9bcc0', 0.24);
    this.add(u, this.slab(0.062, 0.108, 0.024, 0.012, 0.006, -0.03), shell); this.add(u, this.slab(0.052, 0.044, 0.004, 0.004, 0.0015, -0.008, -0.0115), bezel);
    const ring = new Geo(8, 40).at(0, 0.052, 0).lathe([[-0.012, 0.0215], [-0.0125, 0.0235], [-0.0105, 0.0265], [0.0105, 0.0265], [0.0125, 0.0235], [0.012, 0.0215], [-0.012, 0.0215]], 48).pop(); this.add(u, ring, shell);
    this.screen(u, 0.0475, 0.0371, 0, -0.008, -0.0138);
    this.button(u, 'mode', 'mode', -0.0175, -0.045, -0.0125); this.button(u, 'reset', 'reset', 0, -0.045, -0.0125); this.button(u, 'light', 'light', 0.0175, -0.045, -0.0125);
    const cage = new Geo(8); for (let i = 0; i < 4; i++) cage.at(0, 0.052, 0.006, 0, 0, (i * Math.PI) / 4).box(0.043, 0.0009, 0.0009).pop(); this.add(u, cage, steel);
    const rotor = new TransformNode('rotor', this.scene); rotor.parent = u.spin; rotor.position.set(0, 0.052, 0); u.rotor = rotor;
    const bl = new Geo(8, 20); for (let i = 0; i < 7; i++) bl.at(0, 0, 0, 0, 0, (i / 7) * TAU).at(0, 0.0112, 0, 0, 0.62).box(0.0068, 0.0172, 0.0006, 0.0002).pop().pop(); bl.at(0, 0, 0).lathe([[-0.006, 0], [-0.004, 0.0032], [0.004, 0.0032], [0.004, 0]], 16).pop(); this.add(u, bl, this.lib.polymer('blade', '#e6e6df', 0.4), rotor);
    const grip = new Geo(8); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) grip.at(s * 0.0311, -0.062 + i * 0.006, 0).box(0.0012, 0.0028, 0.013, 0.0004).pop(); this.add(u, grip, dark); return u;
  }
  private chrono(): Unit {
    const u = this.unit('chrono', 640, 400, 3, (c, x) => this.drawChrono(c, x)), shell = this.lib.polymer('chronoShell', '#2f3a3c', 0.55), bezel = this.lib.polymer('bezel', '#22282b', 0.45), trim = this.lib.polymer('chronoTrim', '#c4502c', 0.5);
    this.add(u, this.slab(0.128, 0.098, 0.03, 0.012, 0.007), shell); this.add(u, this.slab(0.1, 0.066, 0.004, 0.004, 0.0015, 0.011, -0.0148), bezel); this.add(u, this.slab(0.13, 0.004, 0.031, 0.0015, 0.001, -0.0275), trim); this.screen(u, 0.0944, 0.059, 0, 0.011, -0.0171);
    this.button(u, 'power', 'power', -0.045, -0.038, -0.0155, 0.019, 0.011); this.button(u, 'mode', 'mode', -0.015, -0.038, -0.0155, 0.019, 0.011); this.button(u, 'reset', 'reset', 0.015, -0.038, -0.0155, 0.019, 0.011); this.button(u, 'light', 'light', 0.045, -0.038, -0.0155, 0.019, 0.011);
    return u;
  }
  private range(): Unit {
    const u = this.unit('range', 512, 300, 2, (c) => this.drawRange(c)), shell = this.lib.polymer('rangeShell', '#4b5548', 0.62), rubber = this.lib.polymer('rubber', '#161616', 0.9), bezel = this.lib.polymer('bezel', '#22282b', 0.45);
    // Shown side-on: lens left, eyepiece right, display on the flank.
    this.add(u, this.slab(0.118, 0.072, 0.036, 0.014, 0.011), shell); const g = new Geo(8, 40); g.at(-0.062, 0.012, 0.0, 0, -Math.PI / 2).lathe([[-0.006, 0.0165], [0.012, 0.0172], [0.016, 0.0172], [0.0165, 0.0155], [0.008, 0.0145]], 40).pop(); g.at(0.06, 0.012, 0, 0, Math.PI / 2).lathe([[-0.006, 0.0135], [0.012, 0.0145], [0.02, 0.0172], [0.0215, 0.0165], [0.0205, 0.0115], [0.01, 0.0112]], 40).pop(); g.at(0, 0.0375, 0).box(0.05, 0.004, 0.02, 0.0015).pop(); this.add(u, g, rubber);
    const gl = this.lib.metal('lensRed', '#40181c', 0.05, 0.4); this.add(u, new Geo(8).at(-0.0705, 0.012, 0, 0, -Math.PI / 2).lathe([[0, 0.0146], [0.0012, 0]], 32).pop(), gl);
    this.add(u, this.slab(0.074, 0.044, 0.004, 0.004, 0.0015, 0.005, -0.0178), bezel); this.screen(u, 0.0683, 0.04, 0, 0.005, -0.0201);
    this.button(u, 'mode', 'mode', -0.024, -0.0265, -0.0185); this.button(u, 'reset', 'reset', 0, -0.0265, -0.0185); this.button(u, 'light', 'light', 0.024, -0.0265, -0.0185);
    return u;
  }
  /** Sensor bars standing on the bench beside the firing point. */
  private benchChrono() {
    const x = BENCH.x + 0.45, y = BENCH.top, z = BENCH.z, g = new Geo(4, 35), w = new Geo(4); g.at(x, y + 0.045, z).rbox(0.09, 0.05, 0.36, 0.012, 0.008).pop();
    for (const d of [-0.14, 0.14]) { w.tube([[x - 0.04, y + 0.06, z + d], [x - 0.13, y + 0.27, z + d], [x + 0.13, y + 0.27, z + d], [x + 0.04, y + 0.06, z + d]], 0.0032, 8); g.at(x, y + 0.275, z + d).rbox(0.23, 0.012, 0.05, 0.004, 0.003).pop(); }
    g.at(x, y + 0.01, z).box(0.12, 0.02, 0.2, 0.004).pop();
    for (const [a, m] of [[g, this.lib.polymer('chronoShell', '#2f3a3c', 0.55)], [w, this.lib.metal('bright', '#b9bcc0', 0.24)]] as const) { const o = a.mesh('benchChrono', this.scene, m); o.receiveShadows = true; o.freezeWorldMatrix(); this.casters.push(o); }
  }

  private header(c: Ctx, w: number, title: string) { label(c, title, 18, 36, 26); battery(c, w - 72, 16, this.charge); c.fillStyle = INK; c.fillRect(14, 48, w - 28, 3); }
  private drawMeter(c: Ctx) {
    const u = this.units.meter, w = this.weather, s = w.state; lcdBase(c, 512, 400, u.light); const ghost = 'rgba(22,32,28,.05)';
    if (u.mode === 0) {
      this.header(c, 512, 'WIND  m/s'); seg7(c, s.windNow.toFixed(1), 286, 84, 170, INK, ghost, 'right');
      const max = Number.isFinite(w.stats.wind.max) ? w.stats.wind.max : s.windNow; label(c, 'GUST', 24, 312, 24); seg7(c, max.toFixed(1), 24, 326, 50, INK); label(c, 'AVG', 170, 312, 24); seg7(c, (w.stats.wind.sum / Math.max(1, w.stats.wind.n)).toFixed(1), 170, 326, 50, INK);
      c.save(); c.translate(400, 180); c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 86, 0, 7); c.stroke(); for (let i = 0; i < 12; i++) { c.save(); c.rotate((i / 12) * TAU); c.fillStyle = INK; c.fillRect(-2, -86, 4, i % 3 ? 10 : 18); c.restore(); } c.rotate(s.dirNow); c.beginPath(); c.moveTo(0, -62); c.lineTo(24, 36); c.lineTo(0, 18); c.lineTo(-24, 36); c.fill(); c.restore();
      seg7(c, compassDegrees(s.dirNow).toFixed(0).padStart(3, '0'), 400, 326, 50, INK, null, 'center'); label(c, 'DIR  deg', 400, 312, 24, 'center');
    } else if (u.mode === 1) {
      this.header(c, 512, 'CLIMATE'); [['TEMP', s.temp.toFixed(1), 'C'], ['HUMID', s.humidity.toFixed(0), '%'], ['BARO', s.pressure.toFixed(0), 'hPa'], ['VIS', s.visibility.toFixed(s.visibility < 10 ? 1 : 0), 'km']].forEach(([n, v, un], i) => { const y = 72 + i * 80; label(c, n!, 24, y + 44, 30); seg7(c, v!, 380, y, 54, INK, null, 'right'); label(c, un!, 400, y + 50, 30); });
    } else if (u.mode === 2) {
      this.header(c, 512, 'MIN     AVG     MAX'); (['wind', 'temp', 'humidity', 'pressure'] as StatKey[]).forEach((k, i) => { const y = 72 + i * 80, q = w.stats[k], d = k === 'wind' || k === 'temp' ? 1 : 0; label(c, { wind: 'W', temp: 'T', humidity: 'H', pressure: 'P' }[k], 18, y + 44, 34); [q.min, q.sum / Math.max(q.n, 1), q.max].forEach((v, j) => seg7(c, Number.isFinite(v) ? v.toFixed(d) : '-', 196 + j * 145, y, 48, INK, null, 'right')); });
    } else { this.header(c, 512, 'WIND  3 MIN'); graph(c, w.history.map((h) => h.wind), 24, 76, 400, 130, 1); label(c, 'TEMP', 24, 246, 24); graph(c, w.history.map((h) => h.temp), 24, 258, 400, 120, 1); }
  }
  private drawChrono(c: Ctx, u: Unit) {
    lcdBase(c, 640, 400, u.light); if (!u.on) { c.fillStyle = 'rgba(20,28,24,.32)'; c.fillRect(0, 0, 640, 400); return; }
    if (u.boot > 0) { seg7(c, '8888.8', 560, 110, 180, INK, null, 'right'); return; }
    const s = stats(this.shots), last = this.shots[this.shots.length - 1];
    if (u.mode === 0) { this.header(c, 640, `SHOT ${s.n}   m/s`); seg7(c, last ? last.toFixed(1) : '---.-', 600, 84, 190, INK, 'rgba(22,32,28,.05)', 'right'); [['AVG', s.mean], ['MIN', s.min], ['MAX', s.max]].forEach(([n, v], i) => { label(c, n as string, 30 + i * 205, 318, 24); seg7(c, s.n ? (v as number).toFixed(1) : '-', 30 + i * 205, 332, 46, INK); }); }
    else if (u.mode === 1) { this.header(c, 640, 'STATISTICS'); [['COUNT', String(s.n)], ['AVG', s.mean.toFixed(1)], ['SPREAD', s.spread.toFixed(1)], ['SD', s.sd.toFixed(2)]].forEach(([n, v], i) => { const y = 72 + i * 80; label(c, n!, 30, y + 44, 34); seg7(c, s.n ? v! : '-', 600, y, 54, INK, null, 'right'); }); }
    else { this.header(c, 640, 'SESSION GRAPH'); graph(c, this.shots.slice(-30), 28, 80, 510, 190, 1); this.shots.slice(-4).forEach((v, i) => seg7(c, v.toFixed(1), 28 + i * 152, 320, 44, INK)); }
  }
  private drawRange(c: Ctx) {
    const u = this.units.range, r = this.ranges; lcdBase(c, 512, 300, u.light); this.header(c, 512, 'DISTANCE  m');
    if (u.mode === 0) { const l = r[r.length - 1]; seg7(c, l ? l.dist.toFixed(1) : '---.-', 486, 78, 140, INK, 'rgba(22,32,28,.05)', 'right'); label(c, `GAME RANGE   ${r.length} READINGS`, 24, 274, 24); }
    else r.slice(-4).reverse().forEach((x, i) => { label(c, `${r.length - i}`, 24, 106 + i * 56, 30); seg7(c, x.dist.toFixed(1), 300, 68 + i * 56, 40, INK, null, 'right'); label(c, x.target ? 'TGT' : 'GND', 350, 106 + i * 56, 28); });
  }

  toggle(d: Exclude<Device, null>) { if (this.open === d) { this.open = null; return; } if (this.open) this.units[this.open].root.setEnabled(false); this.open = d; this.current = d; const u = this.units[d]; u.yaw = -0.16; u.pitch = 0.08; this.shown = 0; u.root.setEnabled(true); this.redraw = 0; }
  close() { this.open = null; }
  drag(dx: number, dy: number) { if (!this.open) return; const u = this.units[this.open]; u.yaw -= dx * 0.009; u.pitch = Math.max(-1.3, Math.min(1.3, u.pitch + dy * 0.009)); }
  press(id: string) {
    if (!this.open) return; const u = this.units[this.open]; u.press.set(id, 0.14); this.onPress?.(); this.redraw = 0;
    if (id === 'power') { u.on = !u.on; u.boot = u.on ? 0.9 : 0; return; } if (!u.on) return;
    if (id === 'mode') u.mode = (u.mode + 1) % u.modes; if (id === 'light') u.light = !u.light;
    if (id === 'reset') { if (this.open === 'meter') this.weather.resetStats(); if (this.open === 'chrono') this.shots = []; if (this.open === 'range') this.ranges = []; }
  }
  tap(x: number, y: number): boolean {
    if (!this.open) return false; const u = this.units[this.open], keys = [...u.keys.values()];
    const p = this.scene.pick(x, y, (m) => keys.includes(m as Mesh), false, this.camera); if (p?.hit && p.pickedMesh) { this.press(p.pickedMesh.name.slice(4)); return true; } return false;
  }
  modeOf(d: Exclude<Device, null>) { return this.units[d].mode; }
  record(speed: number) { if (this.units.chrono.on) { this.shots.push(speed); if (this.shots.length > 200) this.shots.shift(); } }
  resetSession() { this.shots = []; this.ranges = []; }
  /** hide: true while the rangefinder is held to the eye. */
  update(dt: number, hide: boolean, bob: { x: number; y: number }) {
    this.t += dt; const u = this.units[this.current]; this.charge = Math.max(0.35, this.charge - dt * 0.00004); this.shown = damp(this.shown, this.open && !hide ? 1 : 0, this.open ? 7 : 11, dt); u.root.setEnabled(this.shown > 0.01); if (!u.root.isEnabled()) return;
    const portrait = this.scene.getEngine().getAspectRatio(this.camera) < 1, d = u === this.units.meter ? 0.185 : 0.18; u.root.position.set(bob.x * 0.4, -0.004 - (1 - this.shown) * 0.24 + bob.y * 0.4 + 0.0012 * Math.sin(this.t * 1.3), portrait ? d * 1.3 : d); u.root.rotation.x = (1 - this.shown) * 0.9;
    u.spin.rotationQuaternion = Quaternion.RotationYawPitchRoll(u.yaw + 0.012 * Math.sin(this.t * 0.9), u.pitch + 0.01 * Math.sin(this.t * 1.2), 0);
    if (u.rotor) { const w = this.weather.state; u.rotor.rotation.z += (w.windNow * 5.5 + 0.2) * dt; }
    if (u.boot > 0) { u.boot -= dt; if (u.boot <= 0) this.redraw = 0; }
    for (const [id, t] of u.press) { const m = u.keys.get(id)!, z0 = (m.metadata as { z: number }).z; const n = t - dt; m.position.z = z0 + (n > 0 ? 0.0015 : 0); if (n <= 0) u.press.delete(id); else u.press.set(id, n); }
    u.lcdMat.emissiveIntensity = u.light && u.on ? 0.25 : 0;
    this.redraw -= dt; if (this.redraw <= 0) { this.redraw = 0.25; const c = u.lcd.getContext() as unknown as Ctx; u.draw(c, u); u.lcd.update(); }
  }
}
