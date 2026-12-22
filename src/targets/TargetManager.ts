import { Color3, DynamicTexture, Matrix, Mesh, MeshBuilder, PBRMaterial, Scene, TransformNode, Vector3, type AbstractMesh } from '../engine/babylon';
import { Geo, type P2 } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { clamp, type Vec3 } from '../core/math';
import { mobile } from '../core/device';
import { Rng } from '../core/rng';
import { insideShape, isInnerTen, ringScore, type Shape } from '../sim/shapes';
import { terrainHeight } from '../sim/terrain';
import { MOVER, TARGETS, TRAP, type TargetKind, type TargetSpec } from './layout';

export interface TargetHit { id: string; kind: TargetKind; points: number; ring: number; inner: boolean; x: number; y: number; radius: number; dist: number; at: Vec3; t: number }
type Ctx = CanvasRenderingContext2D;
interface Live {
  spec: TargetSpec; node: TransformNode; face: Mesh; tex: DynamicTexture | null; paint: ((c: Ctx) => void) | null;
  /** Swing, spin or fall angle and its rate. */
  a: number; v: number; down: boolean; axis: 'x' | 'y'; inv: Matrix;
}
interface Clay { mesh: Mesh; pos: Vector3; vel: Vector3; age: number; alive: boolean }

/** Pixels across a printed target. Artwork is always laid out on a 1024 grid. */
const FACE = mobile ? 512 : 1024;
const outline = (s: Shape): P2[] => {
  if (s.kind === 'rect') return [[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2], [s.w / 2, s.h / 2], [-s.w / 2, s.h / 2]];
  const n = s.kind === 'circle' ? 40 : s.sides, t = s.kind === 'circle' ? 0 : s.turn;
  return Array.from({ length: n }, (_, i): P2 => [Math.cos(t + (i / n) * Math.PI * 2) * s.r, Math.sin(t + (i / n) * Math.PI * 2) * s.r]);
};
const extent = (s: Shape) => (s.kind === 'rect' ? Math.max(s.w, s.h) / 2 : s.r);

/** Builds, moves, tests and resets every target. Hit tests run on flat shapes, not on render meshes. */
export class TargetManager {
  readonly casters: AbstractMesh[] = [];
  /** Scales difficulty for movers and clays. */
  speed = 1; clayRate = 0; moverOn = true;
  onClayBreak: ((p: Vector3) => void) | null = null;
  onClayLost: (() => void) | null = null;
  private live: Live[] = [];
  private clays: Clay[] = [];
  private shards: { mesh: Mesh; v: Vector3; r: Vector3; age: number }[] = [];
  private clayMat: PBRMaterial; private nextClay = 0; private t = 0; private rng = new Rng(5); private rackTimer = 0;
  private display: { tex: DynamicTexture; mat: PBRMaterial; hits: { x: number; y: number; s: number }[] } | null = null;

  constructor(private scene: Scene, private lib: MaterialLibrary) {
    this.clayMat = lib.polymer('clay', '#d8551f', 0.55);
    for (const s of TARGETS) this.live.push(this.build(s));
    this.rails();
  }
  private emit(g: Geo, name: string, m: PBRMaterial, parent: TransformNode | null = null): Mesh {
    const x = g.mesh(name, this.scene, m); x.parent = parent; x.receiveShadows = true; if (!parent) x.freezeWorldMatrix(); this.casters.push(x); return x;
  }

  private build(s: TargetSpec): Live {
    const lib = this.lib, scene = this.scene, y = terrainHeight(s.x, s.z), node = new TransformNode(`t:${s.id}`, scene), r = extent(s.shape);
    const steel = lib.metal('frame', '#3a3d40', 0.45, 0.9), wood = lib.scanned('planks', 0.8, '#ffffff', 'frame');
    node.position.set(s.x, y + s.h, s.z);
    const live: Live = { spec: s, node, face: null as unknown as Mesh, tex: null, paint: null, a: 0, v: 0, down: false, axis: 'x', inv: new Matrix() };

    if (s.kind === 'paper') {
      const w = r * 2.5, f = new Geo(1);
      for (const k of [-1, 1]) f.at(s.x + k * (w / 2 + 0.02), y + s.h / 2 + 0.14, s.z + 0.03).box(0.045, s.h + w * 0.9, 0.045, 0.003).pop();
      f.at(s.x, y + s.h, s.z + 0.012).box(w + 0.02, w + 0.02, 0.014, 0.002).pop(); f.at(s.x, y + s.h + w / 2 + 0.04, s.z + 0.03).box(w + 0.16, 0.045, 0.05, 0.003).pop();
      this.emit(f, 'paperFrame', wood);
      live.tex = new DynamicTexture(`face:${s.id}`, FACE, scene, true); live.tex.anisotropicFilteringLevel = 8;
      const mat = new PBRMaterial(`paper:${s.id}`, scene); mat.albedoTexture = live.tex; mat.metallic = 0; mat.roughness = 0.92; mat.specularIntensity = 0.4;
      live.face = MeshBuilder.CreatePlane('paper', { size: w }, scene); live.face.material = mat; live.face.parent = node; live.face.receiveShadows = true;
      const px = 1024 / w;
      live.paint = (c) => {
        c.fillStyle = '#ece6d6'; c.fillRect(0, 0, 1024, 1024);
        for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(120,100,70,${Math.random() * 0.05})`; c.fillRect(Math.random() * 1024, Math.random() * 1024, 1 + Math.random() * 40, 1); }
        c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let i = 1; i <= 10; i++) { const R = r * px * (1 - (i - 1) / 10); c.beginPath(); c.arc(512, 512, R, 0, 7); c.fillStyle = i >= 6 ? '#17191a' : '#ece6d6'; if (i === 6 || i < 2) c.fill(); c.lineWidth = 2.5; c.strokeStyle = i >= 7 ? '#d9d3c4' : '#2a2c2c'; c.stroke(); if (i < 10) { c.fillStyle = i >= 6 ? '#d9d3c4' : '#2a2c2c'; c.font = '600 26px sans-serif'; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) c.fillText(String(i), 512 + dx * (R - (r * px) / 20), 512 + dy * (R - (r * px) / 20)); } }
        c.beginPath(); c.arc(512, 512, r * px * 0.05, 0, 7); c.strokeStyle = '#d9d3c4'; c.stroke();
      };
    } else if (s.kind === 'electronic') {
      const f = new Geo(1); f.at(0, 0, 0.05).rbox(1.12, 1.12, 0.1, 0.03, 0.02).pop(); f.at(0, 0.66, 0.05).rbox(1.12, 0.16, 0.1, 0.02, 0.012).pop();
      this.emit(f, 'eBody', lib.polymer('panel', '#1b1e20', 0.5), node);
      const p = new Geo(); for (const k of [-0.42, 0.42]) p.at(s.x + k, y + s.h / 2 - 0.3, s.z + 0.06).box(0.07, s.h, 0.06, 0.006).pop(); this.emit(p, 'ePost', steel);
      live.tex = new DynamicTexture('eface', FACE, scene, true); live.tex.anisotropicFilteringLevel = 8;
      const mat = new PBRMaterial('efaceMat', scene); mat.albedoColor = Color3.Black(); mat.metallic = 0; mat.roughness = 0.35; mat.emissiveTexture = live.tex; mat.emissiveColor = Color3.White(); mat.emissiveIntensity = 0.9;
      live.face = MeshBuilder.CreatePlane('eface', { width: 1.04, height: 1.04 }, scene); live.face.material = mat; live.face.parent = node; live.face.position.z = -0.002;
      this.display = { tex: live.tex, mat, hits: [] };
      live.paint = (c) => this.paintDisplay(c);
    } else {
      const plate = new Geo(1.5, 30).at(0, 0, 0.006).at(0, 0, 0, 0, -Math.PI / 2).extrude(outline(s.shape), 0.012, 0.002).pop().pop();
      live.tex = new DynamicTexture(`face:${s.id}`, 256, scene, true); live.tex.anisotropicFilteringLevel = 4;
      const mat = new PBRMaterial(`plate:${s.id}`, scene); mat.albedoTexture = live.tex; mat.metallic = 0.15; mat.roughness = 0.55;
      live.face = plate.mesh('plate', scene, mat); live.face.parent = node; live.face.receiveShadows = true; this.casters.push(live.face);
      const pos = live.face.getVerticesData('position')!, uv = new Float32Array((pos.length / 3) * 2);
      for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = 0.5 + pos[i * 3]! / (2.1 * r); uv[i * 2 + 1] = 0.5 + pos[i * 3 + 1]! / (2.1 * r); }
      live.face.setVerticesData('uv', uv);
      const color = { steel: '#e8e4da', geo: '#d9c23c', plate: '#e8e4da', mover: '#e2672b' }[s.kind as 'steel'] ?? '#e8e4da';
      live.paint = (c) => { c.fillStyle = color; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(70,60,50,${Math.random() * 0.09})`; c.beginPath(); c.arc(Math.random() * 256, Math.random() * 256, Math.random() * 9, 0, 7); c.fill(); } if (s.kind === 'steel' || s.kind === 'mover') { c.strokeStyle = s.kind === 'mover' ? '#f4efe2' : '#b8442a'; c.lineWidth = 9; c.beginPath(); c.arc(128, 128, 44, 0, 7); c.stroke(); } };
      const g = new Geo();
      if (s.kind === 'steel') {
        // Free-standing A-frame with two chains; the pivot is the top bar.
        const top = r + 0.32; node.position.y += top; live.face.position.y = -top;
        const cy = y + s.h + top, span = r + 0.24;
        g.at(s.x, cy, s.z, 0, Math.PI / 2).cyl(0.022, span * 2, 12).pop();
        for (const k of [-1, 1]) for (const d of [-1, 1]) g.tube([[s.x + k * span, cy, s.z], [s.x + k * (span + 0.08), terrainHeight(s.x + k * span, s.z + d * 0.45) - 0.05, s.z + d * 0.5]], 0.02, 8);
        this.emit(g, 'gongFrame', steel);
        const ch = new Geo(); for (const k of [-1, 1]) for (let i = 0; i < 9; i++) ch.at(k * r * 0.62, -0.03 - i * ((0.32 + r * 0.24) / 9), 0.004, 0, i % 2 ? 0 : Math.PI / 2).tube([[-0.007, -0.02, 0], [0.007, -0.02, 0], [0.011, 0, 0], [0.007, 0.02, 0], [-0.007, 0.02, 0], [-0.011, 0, 0]], 0.0035, 5, true).pop();
        this.emit(ch, 'chain', steel, node);
      } else if (s.kind === 'geo') {
        live.axis = 'y'; g.at(s.x, y + s.h * 0.5 - 0.1, s.z + 0.012, Math.PI / 2).cyl(0.022, s.h + 0.2 - r * 0.2, 12).pop(); g.at(s.x, y + 0.02, s.z).box(0.5, 0.03, 0.4, 0.004).pop(); g.at(s.x, y + s.h, s.z + 0.022, Math.PI / 2).cyl(0.014, r * 2.2, 10).pop(); this.emit(g, 'geoStand', steel);
      } else if (s.kind === 'plate') {
        node.position.y -= r + 0.01; live.face.position.y = r + 0.01; g.at(0, r * 0.35, 0.02).box(0.03, r * 0.7, 0.012, 0.002).pop(); this.emit(g, 'plateArm', steel, node);
      } else if (s.kind === 'mover') {
        g.at(0, -r - 0.22, 0.02).box(0.04, 0.5, 0.02, 0.003).pop().at(0, -r - 0.47, 0.03).rbox(0.34, 0.1, 0.16, 0.02, 0.01).pop(); this.emit(g, 'carriage', steel, node);
      }
    }
    live.face.isPickable = false; if (live.tex && FACE < 1024 && (s.kind === 'paper' || s.kind === 'electronic')) (live.tex.getContext() as unknown as Ctx).scale(FACE / 1024, FACE / 1024); this.repaint(live);
    return live;
  }

  private rails() {
    const steel = this.lib.metal('frame', '#3a3d40', 0.45, 0.9), g = new Geo(), z = 122, y = terrainHeight(-1, z) + 0.72;
    for (const d of [-0.05, 0.05]) g.at((MOVER.minX + MOVER.maxX) / 2, y, z + 0.03 + d, 0, Math.PI / 2).cyl(0.018, MOVER.maxX - MOVER.minX + 1.4, 10).pop();
    for (let x = MOVER.minX - 0.6; x <= MOVER.maxX + 0.7; x += 2) { const h = terrainHeight(x, z); g.at(x, (y + h) / 2 - 0.05, z + 0.03).box(0.06, y - h + 0.08, 0.14, 0.004).pop(); }
    const rack = TARGETS.filter((t) => t.kind === 'plate'), rx = rack[2]!.x, rz = rack[2]!.z, ry = terrainHeight(rx, rz);
    g.at(rx, ry + 1.14, rz + 0.03).rbox(2.2, 0.06, 0.08, 0.008, 0.005).pop(); for (const k of [-1, 1]) { g.at(rx + k, ry + 0.56, rz + 0.03).box(0.06, 1.14, 0.06, 0.005).pop(); g.at(rx + k, ry + 0.03, rz + 0.1).box(0.09, 0.04, 0.75, 0.005).pop(); }
    this.emit(g, 'rails', steel);
    const ty = terrainHeight(TRAP.x, TRAP.z), t = new Geo(1); t.at(TRAP.x, ty + 0.4, TRAP.z).rbox(1.5, 0.95, 1.2, 0.05, 0.03).pop(); this.emit(t, 'trapHouse', this.lib.scanned('plaster', 0.3, '#c9c8c6'));
    const l = new Geo(); l.at(TRAP.x + 0.35, ty + 1.0, TRAP.z, 0, 0, 0.5).box(0.7, 0.03, 0.22, 0.004).pop(); l.at(TRAP.x, ty + 0.94, TRAP.z).cyl(0.09, 0.2, 16).pop(); this.emit(l, 'trapArm', steel);
  }

  private repaint(l: Live) { if (!l.tex || !l.paint) return; const c = l.tex.getContext() as unknown as Ctx; l.paint(c); l.tex.update(); }

  private paintDisplay(c: Ctx) {
    const hits = this.display?.hits ?? []; c.fillStyle = '#050708'; c.fillRect(0, 0, 1024, 1024); const px = 1024 / 1.04, R = 0.4 * px;
    for (let i = 10; i >= 1; i--) { c.beginPath(); c.arc(512, 512, (R * i) / 10, 0, 7); c.fillStyle = i <= 4 ? '#e9efe9' : '#10201e'; if (i === 10 || i === 4) c.fill(); c.strokeStyle = i <= 4 ? '#26403c' : '#4d8f84'; c.lineWidth = 3; c.stroke(); }
    c.fillStyle = '#c4502c'; c.beginPath(); c.arc(512, 512, R * 0.05, 0, 7); c.fill();
    hits.slice(-12).forEach((h, i, a) => { const last = i === a.length - 1; c.beginPath(); c.arc(512 + h.x * px, 512 - h.y * px, last ? 15 : 10, 0, 7); c.fillStyle = last ? '#ff5a2e' : '#2f8f80'; c.fill(); c.strokeStyle = '#031210'; c.lineWidth = 3; c.stroke(); });
    c.font = '600 92px "IBM Plex Sans Arabic", monospace'; c.fillStyle = '#7fe0cd'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(String(hits.reduce((s, h) => s + h.s, 0)), 26, 96);
    if (hits.length) { c.textAlign = 'right'; c.fillStyle = '#ff7a4e'; c.fillText(String(hits[hits.length - 1]!.s), 998, 96); }
  }

  reset() {
    if (this.display) this.display.hits = [];
    for (const l of this.live) { l.a = l.v = 0; l.down = false; this.repaint(l); }
    for (const c of this.clays) c.mesh.dispose(); this.clays = []; for (const s of this.shards) s.mesh.dispose(); this.shards = []; this.nextClay = this.t + 1.5; this.rackTimer = 0;
  }
  seed(n: number) { this.rng = new Rng(n); }

  update(dt: number, wind: { x: number; z: number }) {
    this.t += dt;
    for (const l of this.live) {
      const k = l.spec.kind;
      if (k === 'steel') { const L = 0.75; l.v += (-(9.8 / L) * Math.sin(l.a) - 0.55 * l.v + wind.z * 0.012) * dt; l.a += l.v * dt; l.node.rotation.x = -l.a; }
      else if (k === 'geo') { l.v *= Math.exp(-0.9 * dt); l.v += -Math.sin(l.a * 2) * 1.6 * dt; l.a += l.v * dt; l.node.rotation.y = l.a; }
      else if (k === 'plate') { if (l.down) { l.v += 14 * dt; l.a = Math.min(1.5, l.a + l.v * dt); if (l.a >= 1.5) l.v *= -0.25; } else l.a = Math.max(0, l.a - 2.2 * dt); l.node.rotation.x = l.a; }
      else if (k === 'mover' && this.moverOn) { const w = (MOVER.maxX - MOVER.minX) / 2, c = (MOVER.maxX + MOVER.minX) / 2, p = this.t * 0.33 * this.speed; l.node.position.x = c + w * Math.sin(p) * (0.9 + 0.1 * Math.sin(p * 3.1)); }
    }
    const rack = this.live.filter((l) => l.spec.kind === 'plate');
    if (rack.every((l) => l.down)) { this.rackTimer += dt; if (this.rackTimer > 2.2) { for (const l of rack) { l.down = false; l.v = 0; } this.rackTimer = 0; } }
    if (this.clayRate > 0 && this.t > this.nextClay) { this.launchClay(); this.nextClay = this.t + 1 / this.clayRate; }
    for (const c of this.clays) {
      if (!c.alive) continue; c.age += dt; c.vel.y -= 5.2 * dt; c.vel.x += (wind.x * 0.25 - c.vel.x * 0.1) * dt; c.vel.z += (wind.z * 0.25 - c.vel.z * 0.1) * dt;
      c.pos.addInPlace(c.vel.scale(dt)); c.mesh.position.copyFrom(c.pos); c.mesh.rotation.y += 18 * dt; c.mesh.rotation.z = 0.22;
      if (c.pos.y < terrainHeight(c.pos.x, c.pos.z)) { c.alive = false; this.onClayLost?.(); this.shatter(c, 5); }
    }
    this.clays = this.clays.filter((c) => c.alive || (c.mesh.dispose(), false));
    for (const s of this.shards) { s.age += dt; s.v.y -= 7 * dt; const g = terrainHeight(s.mesh.position.x, s.mesh.position.z) + 0.01; if (s.mesh.position.y > g || s.v.y > 0) { s.mesh.position.addInPlace(s.v.scale(dt)); s.mesh.rotation.addInPlace(s.r.scale(dt)); } }
    this.shards = this.shards.filter((s) => s.age < 7 || (s.mesh.dispose(), false));
    if (this.display) this.display.mat.emissiveIntensity = 0.9;
  }
  setNight(night: number) { if (this.display) this.display.mat.emissiveIntensity = 0.9 - 0.62 * night; }

  launchClay() {
    const y = terrainHeight(TRAP.x, TRAP.z) + 1.1, r = this.rng, sp = 0.85 + 0.15 * this.speed;
    const mesh = new Geo(1, 25).at(0, 0, 0, -Math.PI / 2).lathe([[-0.012, 0], [-0.012, 0.05], [-0.006, 0.058], [0.008, 0.055], [0.014, 0.038], [0.016, 0]], 24).pop().mesh('clay', this.scene, this.clayMat);
    mesh.scaling.setAll(2.1); this.clays.push({ mesh, pos: new Vector3(TRAP.x + 0.6, y, TRAP.z), vel: new Vector3(r.range(8, 11.5) * sp, r.range(8.4, 10.4), r.range(1, 6)), age: 0, alive: true });
  }
  get claysInAir() { return this.clays.length; }
  private shatter(c: Clay, n: number) {
    for (let i = 0; i < n; i++) {
      const m = new Geo(1, 20).extrude([[-0.018, -0.012], [0.02, -0.016], [0.013, 0.02]], 0.006).mesh('shard', this.scene, this.clayMat); m.position.copyFrom(c.pos); m.scaling.setAll(this.rng.range(0.8, 2.2));
      this.shards.push({ mesh: m, v: c.vel.scale(0.55).add(new Vector3(this.rng.gauss() * 2.4, this.rng.gauss() * 2 + 1, this.rng.gauss() * 2.4)), r: new Vector3(this.rng.gauss() * 14, this.rng.gauss() * 14, 0), age: 0 });
    }
  }

  /** Tests one projectile step. Returns the nearest hit and applies the target's reaction. */
  test(a: Vector3, b: Vector3, energy: number): TargetHit | null {
    let best: TargetHit | null = null, live: Live | null = null; const la = new Vector3(), lb = new Vector3();
    for (const l of this.live) {
      if (l.down || l.node.position.z < a.z - 1.2 || l.node.position.z > b.z + 1.2) continue;
      const w = l.face.computeWorldMatrix(true); w.invertToRef(l.inv); Vector3.TransformCoordinatesToRef(a, l.inv, la); Vector3.TransformCoordinatesToRef(b, l.inv, lb);
      const side = la.z * lb.z; if (side > 0) continue; const t = la.z / (la.z - lb.z || 1e-9), x = la.x + (lb.x - la.x) * t, y = la.y + (lb.y - la.y) * t;
      if (!insideShape(l.spec.shape, x, y) || (best && t >= best.t)) continue;
      const rad = Math.hypot(x, y), rings = l.spec.kind === 'paper' || l.spec.kind === 'electronic', ring = rings ? ringScore(rad, extent(l.spec.shape)) : 0, inner = rings && isInnerTen(rad, extent(l.spec.shape));
      const at = Vector3.Lerp(a, b, t); best = { id: l.spec.id, kind: l.spec.kind, points: rings ? ring : l.spec.points, ring, inner, x, y, radius: rad / extent(l.spec.shape), dist: l.spec.z, at: { x: at.x, y: at.y, z: at.z }, t }; live = l;
    }
    for (const c of this.clays) {
      if (!c.alive) continue; const d = b.subtract(a), t = clamp(Vector3.Dot(c.pos.subtract(a), d) / d.lengthSquared(), 0, 1), p = a.add(d.scale(t));
      if (Vector3.Distance(p, c.pos) > 0.19 || (best && t >= best.t)) continue;
      c.alive = false; this.shatter(c, 14); this.onClayBreak?.(c.pos); return { id: 'clay', kind: 'clay', points: 15, ring: 0, inner: false, x: 0, y: 0, radius: 0, dist: Math.hypot(c.pos.x, c.pos.z), at: { x: c.pos.x, y: c.pos.y, z: c.pos.z }, t };
    }
    if (best && live) this.react(live, best, energy);
    return best;
  }
  private react(l: Live, h: TargetHit, energy: number) {
    const k = l.spec.kind, c = l.tex?.getContext() as unknown as Ctx | undefined;
    if (k === 'steel' || k === 'mover') l.v += k === 'steel' ? 2.6 * energy * (0.28 / extent(l.spec.shape)) : 0;
    if (k === 'geo') l.v += (h.x >= 0 ? -1 : 1) * (3 + 26 * Math.abs(h.x)) * energy;
    if (k === 'plate') { l.down = true; l.v = 2; }
    if (!c) return;
    if (k === 'paper') {
      const px = 1024 / (extent(l.spec.shape) * 2.5), x = 512 + h.x * px, y = 512 - h.y * px, R = Math.max(5, 0.0042 * px);
      c.fillStyle = 'rgba(40,34,26,.55)'; c.beginPath(); c.arc(x, y, R * 1.35, 0, 7); c.fill(); c.fillStyle = '#080807'; c.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; c.lineTo(x + Math.cos(a) * R * (0.85 + Math.random() * 0.3), y + Math.sin(a) * R * (0.85 + Math.random() * 0.3)); } c.fill();
      c.strokeStyle = 'rgba(236,230,214,.8)'; c.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const a = Math.random() * 6.283; c.beginPath(); c.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); c.lineTo(x + Math.cos(a) * R * 1.7, y + Math.sin(a) * R * 1.7); c.stroke(); }
    } else if (k === 'electronic') { this.display!.hits.push({ x: h.x, y: h.y, s: h.ring }); this.paintDisplay(c); } else {
      const R = extent(l.spec.shape), x = 128 + (h.x / (2.1 * R)) * 256, y = 128 - (h.y / (2.1 * R)) * 256, s = clamp(3.4 / R, 6, 26);
      c.fillStyle = '#5c5f62'; c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, q = s * (0.55 + Math.random() * 0.75); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); c.fillStyle = '#9da1a5'; c.beginPath(); c.arc(x, y, s * 0.42, 0, 7); c.fill();
    }
    l.tex!.update();
  }
  position(id: string): Vector3 | null { const l = this.live.find((x) => x.spec.id === id); return l ? l.face.getAbsolutePosition() : null; }
  /** Nearest target or ground distance along a ray, for the rangefinder. */
  rayDistance(o: Vector3, d: Vector3, max = 1500): { dist: number; target: string | null } | null {
    let prev = o.clone();
    for (let s = 1; s < max; s += s < 340 ? 0.5 : 3) {
      const p = o.add(d.scale(s));
      for (const l of this.live) if (Math.abs(l.node.position.z - p.z) < 1.5) { const w = l.face.computeWorldMatrix(true); w.invertToRef(l.inv); const a = Vector3.TransformCoordinates(prev, l.inv), b = Vector3.TransformCoordinates(p, l.inv); if (a.z * b.z <= 0) { const t = a.z / (a.z - b.z || 1e-9); if (insideShape(l.spec.shape, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return { dist: Vector3.Distance(o, l.face.getAbsolutePosition()), target: l.spec.id }; } }
      if (p.y < terrainHeight(p.x, p.z)) return { dist: s, target: null };
      prev = p;
    }
    return null;
  }
}
