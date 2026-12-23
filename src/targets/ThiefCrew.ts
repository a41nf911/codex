import { DynamicTexture, InstancedMesh, PBRMaterial, Scene, TransformNode, Vector3, type AbstractMesh, type Mesh } from '../engine/babylon';
import { Geo, type P2 } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { mobile } from '../core/device';
import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import { FORT, FORT_YAW, fortWorld, GATEWAY, POSTS, type Post } from '../sim/castle';
import type { Debris } from '../world/Debris';
import type { TargetHit } from './TargetManager';

type Ctx = CanvasRenderingContext2D;
interface Board { post: Post; node: InstancedMesh; down: boolean; up: boolean; r: number; v: number; wait: number; phase: number; pos: Vector3; vel: Vector3 }
/** Half width of a board one metre tall. */
const HALF = 0.36;
/** Where the planks of a board meet. */
const SEAMS = [-HALF, -0.17, 0.015, 0.19, HALF];
/** The painted medallion counts as the middle. */
export const MEDAL = { y: 0.3, r: 0.085 } as const;
const PIX = mobile ? 256 : 512;

/** Top edge of each cutout, for a board one metre tall. */
export function boardTop(look: number, x: number): number {
  const a = Math.abs(x), dome = (cx: number, cy: number, w: number, h: number) => (Math.abs(x - cx) < w ? cy + h * Math.sqrt(1 - ((x - cx) / w) ** 2) : 0), body = a > HALF ? 0 : 0.57 - 0.17 * (a / HALF) ** 2.4;
  if (look === 0) return Math.max(body, dome(0, 0.75, 0.17, 0.235), dome(0.23, 0.55, 0.125, 0.15));
  if (look === 1) return Math.max(body, a < 0.2 ? 0.72 + 0.28 * (1 - a / 0.2) ** 0.62 : 0);
  if (look === 2) return Math.max(body, a < 0.28 ? 0.835 - 0.02 * Math.cos(a * 11) : 0, dome(0, 0.85, 0.15, 0.14));
  return Math.max(body, a < 0.165 ? 0.955 : 0, a < 0.03 ? 1 : 0);
}

/**
 * Thief-shaped boards in the fort: painted planks on slides that pop up and duck.
 * They are flat wooden cutouts with a printed medallion, never people. A hit
 * breaks a board into its planks and spills its prop coins.
 */
export class ThiefCrew {
  readonly casters: AbstractMesh[] = []; readonly boards: Board[] = []; onBreak: ((at: Vector3) => void) | null = null;
  /** Shorter waits in the challenge. */
  brisk = false; private rng = new Rng(3); private on = false; private root: TransformNode; private src: Mesh[] = [];
  constructor(scene: Scene, lib: MaterialLibrary, private debris: Debris) {
    this.root = new TransformNode('crew', scene); const tex = new DynamicTexture('thieves', PIX * 2, scene, true); tex.anisotropicFilteringLevel = 8; const c = tex.getContext() as unknown as Ctx;
    for (let i = 0; i < 4; i++) { c.save(); c.beginPath(); c.rect((i % 2) * PIX, (i >> 1) * PIX, PIX, PIX); c.clip(); c.translate((i % 2) * PIX + PIX / 2, ((i >> 1) + 1) * PIX); c.scale(PIX / (HALF * 2), -PIX); paint(c, i); c.restore(); } tex.update();
    const mat = new PBRMaterial('thief', scene); mat.albedoTexture = tex; mat.metallic = 0; mat.roughness = 0.72; mat.specularIntensity = 0.6;
    const uv = (m: Mesh, look: number) => { const p = m.getVerticesData('position')!, o = new Float32Array((p.length / 3) * 2); for (let k = 0; k < p.length / 3; k++) { const x = clamp(p[k * 3]!, -HALF + 0.004, HALF - 0.004), y = clamp(p[k * 3 + 1]!, 0.004, 0.996); o[k * 2] = ((look % 2) + 0.5 + x / (HALF * 2)) / 2; o[k * 2 + 1] = (1 - (look >> 1) + y) / 2; } m.setVerticesData('uv', o); return m; };
    const plank = (g: Geo, look: number, i: number, gap: number) => { const a = SEAMS[i]! + gap, b = SEAMS[i + 1]! - gap, n = 9, p: P2[] = [[a, 0], [b, 0]]; for (let k = n; k >= 0; k--) { const x = a + ((b - a) * k) / n; p.push([x, boardTop(look, x)]); } g.at(0, 0, 0, 0, Math.PI / 2).extrude(p.map(([x, y]): P2 => [x, y]), 0.026, 0.003).pop(); };
    for (let look = 0; look < 4; look++) {
      const g = new Geo(1, 30); for (let i = 0; i < 4; i++) plank(g, look, i, 0.0012); const m = uv(g.mesh(`thief${look}`, scene, mat), look); m.isVisible = false; m.receiveShadows = true; this.src.push(m);
      for (let i = 0; i < 4; i++) { const q = new Geo(1, 30); plank(q, look, i, 0.0012); this.debris.adopt(`plank${look}${i}`, uv(q.mesh(`plank${look}${i}`, scene, mat), look)); }
    }
    this.debris.adopt('coin', new Geo(1, 30).lathe([[-0.004, 0], [-0.004, 0.03], [-0.002, 0.033], [0.002, 0.033], [0.004, 0.03], [0.004, 0]], 14).mesh('coin', scene, lib.metal('coin', '#d9a93a', 0.28)));
    for (const post of POSTS) { const node = this.src[post.look]!.createInstance(post.id); node.parent = this.root; node.isPickable = false; node.scaling.setAll(post.size); node.rotation.y = FORT_YAW; this.casters.push(node); this.boards.push({ post, node, down: false, up: false, r: 0, v: 0, wait: 0, phase: 0, pos: new Vector3(), vel: new Vector3() }); }
    this.reset();
  }
  /** Follows the fort: gone where the land has none. */
  settle(base: number) { this.on = base > 0; this.root.position.y = base; this.root.setEnabled(this.on); for (const b of this.boards) this.pose(b, 0); }
  seed(n: number) { this.rng = new Rng(n + 17); }
  reset() { this.boards.forEach((b, i) => { b.down = false; b.up = false; b.r = b.v = 0; b.wait = 0.4 + ((i * 7) % 11) * 0.32; b.phase = i * 1.7; b.node.setEnabled(true); this.pose(b, 0); }); }
  standing() { return this.on ? this.boards.reduce((n, b) => n + (b.down ? 0 : 1), 0) : 0; }

  private pose(b: Board, dt: number) {
    const p = b.post, r = b.r; let x = p.x, y = p.y, tilt = 0;
    if (p.move === 'rise') y -= (p.size + 0.12) * (1 - r); else if (p.move === 'left') x -= 1.32 * (1 - r); else if (p.move === 'right') x += 1.32 * (1 - r);
    else if (p.move === 'cross') { x = clamp(Math.sin(b.phase) * 1.35, -1, 1) * (GATEWAY.w / 2 + p.size * HALF + 0.05); tilt = Math.sin(b.phase * 9) * 0.03; } else { y += 1.7 * (1 + Math.sin(b.phase)); tilt = Math.sin(b.phase * 7) * 0.06; }
    const w = fortWorld(x, p.z), ox = b.pos.x, oy = b.pos.y, oz = b.pos.z; b.node.position.set(w.x, y, w.z); b.node.rotation.z = tilt + b.v * 0.012; b.pos.set(w.x, y + this.root.position.y, w.z);
    if (dt > 0) b.vel.set((b.pos.x - ox) / dt, (b.pos.y - oy) / dt, (b.pos.z - oz) / dt); else b.vel.setAll(0);
  }
  update(dt: number) {
    if (!this.on || dt <= 0) return; const k = this.brisk ? 0.62 : 1;
    for (const b of this.boards) {
      if (b.down) continue; if (b.post.move === 'cross') b.phase += dt * (this.brisk ? 0.95 : 0.62); else if (b.post.move === 'climb') b.phase += dt * (this.brisk ? 0.8 : 0.5);
      else { if ((b.wait -= dt) <= 0) { b.up = !b.up; b.wait = b.up ? this.rng.range(4.2, 8) * k : this.rng.range(1.1, 3.2) * k; } /* A sprung slide: quick, with a small overshoot. */ const goal = b.up ? 1 : 0; b.v += ((goal - b.r) * 190 - b.v * 19) * dt; b.r = clamp(b.r + b.v * dt, 0, 1.08); if (b.r === 0) b.v = 0; }
      this.pose(b, dt);
    }
  }
  /** Boards near a strike on the wall duck. */
  scare(at: Vector3) { for (const b of this.boards) if (!b.down && b.up && Vector3.Distance(at, this.centre(b)) < 1.7) { b.up = false; b.wait = this.rng.range(0.9, 1.8); } }
  centre(b: Board) { return new Vector3(b.pos.x, b.pos.y + MEDAL.y * b.post.size, b.pos.z); }
  /** Boards in view, for the aim helper. */
  visible() { return this.on ? this.boards.filter((b) => !b.down && (b.post.move === 'cross' ? Math.abs(Math.sin(b.phase)) < 0.5 : b.post.move === 'climb' || b.r > 0.9)) : []; }

  test(a: Vector3, b: Vector3): TargetHit | null {
    if (!this.on || Math.max(a.z, b.z) < FORT.z - 25 || Math.min(a.z, b.z) > FORT.z + 25 || Math.min(a.x, b.x) > -10) return null; let best: TargetHit | null = null; const s = Math.sin(FORT_YAW), c = Math.cos(FORT_YAW);
    for (const k of this.boards) {
      if (k.down) continue; const p = k.pos, da = (a.x - p.x) * s + (a.z - p.z) * c, db = (b.x - p.x) * s + (b.z - p.z) * c; if (da * db > 0) continue; const t = da / (da - db || 1e-9), x = ((a.x + (b.x - a.x) * t - p.x) * c - (a.z + (b.z - a.z) * t - p.z) * s) / k.post.size, y = (a.y + (b.y - a.y) * t - p.y) / k.post.size;
      if (y < 0 || Math.abs(x) > HALF || y > boardTop(k.post.look, x) || (best && t >= best.t)) continue; best = this.hit(k, Vector3.Lerp(a, b, t), t, Math.hypot(x, y - MEDAL.y) / MEDAL.r);
    }
    return best;
  }
  private hit(b: Board, at: Vector3, t: number, off: number): TargetHit { const mid = off < 1; return { id: b.post.id, kind: 'thief', points: b.post.points + (mid ? 8 : 0), ring: 0, inner: mid, x: 0, y: 0, radius: off, dist: Math.hypot(b.pos.x, b.pos.z), at: { x: at.x, y: at.y, z: at.z }, t }; }
  /** Breaks a board into its planks. */
  smash(id: string, push: Vector3, force = 1) {
    const b = this.boards.find((q) => q.post.id === id); if (!b || b.down) return; b.down = true; b.node.setEnabled(false); const s = b.post.size, R = () => Math.random() * 2 - 1, at = this.centre(b), c = Math.cos(FORT_YAW), n = Math.sin(FORT_YAW);
    // Planks spin away on both sides; some come back toward the firing line, clear of the wall.
    for (let i = 0; i < 4; i++) { const side = (SEAMS[i]! + SEAMS[i + 1]!) / 2 / HALF, v = push.scale(1.5 * force).add(new Vector3((side * 4.2 + R() * 1.4) * c * force, (4.2 + Math.random() * 3.6) * Math.sqrt(force), (side * -4.2 * n + (i % 2 ? -4.5 : 1.2) + R()) * force)); this.debris.add(`plank${b.post.look}${i}`, b.pos.clone(), v, s, 9, { exact: true, turn: FORT_YAW, flat: true }); }
    this.debris.burst('wood', at, 14, 5 * force, push.scale(2), 1.5, 0.35 * s); this.debris.burst('coin', at, 12, 3.4 * force, new Vector3(0, 2.4, -1.5), 1.25, 0.12); this.onBreak?.(at);
  }
  /** Everything a burst reaches. */
  near(at: Vector3, r: number) { return this.on ? this.boards.filter((b) => !b.down && Vector3.Distance(this.centre(b), at) < r + 0.4).map((b) => ({ id: b.post.id, hit: this.hit(b, this.centre(b), 0, 2), dir: this.centre(b).subtract(at).normalize() })) : []; }
}

/** Artwork in units of a board one metre tall, y up. Plain toy-like figures with thick outlines. */
function paint(c: Ctx, look: number) {
  c.fillStyle = '#b98f5c'; c.fillRect(-HALF, 0, HALF * 2, 1); for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${i % 3 ? '96,62,30' : '226,190,140'},${0.05 + Math.random() * 0.1})`; c.fillRect(-HALF + Math.random() * HALF * 2, Math.random(), 0.003, 0.05 + Math.random() * 0.4); }
  const ink = '#1c1713', shape = (fill: string, d: () => void, line = 0.014) => { c.beginPath(); d(); c.fillStyle = fill; c.fill(); if (line) { c.strokeStyle = ink; c.lineWidth = line; c.lineJoin = 'round'; c.stroke(); } }, oval = (x: number, y: number, w: number, h: number) => () => c.ellipse(x, y, w, h, 0, 0, 7), poly = (...p: number[]) => () => { for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.closePath(); };
  const coat = ['#e9e2cf', '#2f5d46', '#8f3f2a', '#8a9396'][look]!, torso = () => { c.moveTo(-0.33, -0.02); c.lineTo(-0.325, 0.36); c.quadraticCurveTo(-0.3, 0.5, -0.11, 0.555); c.lineTo(0.11, 0.555); c.quadraticCurveTo(0.3, 0.5, 0.325, 0.36); c.lineTo(0.33, -0.02); c.closePath(); };
  shape(coat, torso); c.save(); c.beginPath(); torso(); c.clip();
  if (look === 0) { c.fillStyle = '#23282e'; for (let y = 0.02; y < 0.6; y += 0.105) c.fillRect(-0.4, y, 0.8, 0.052); }
  if (look === 1) { shape('#24483a', poly(-0.09, 0.56, 0.09, 0.56, 0.2, -0.05, -0.2, -0.05)); c.fillStyle = '#c9a24a'; c.fillRect(-0.03, 0.5, 0.06, 0.03); }
  if (look === 2) { shape('#5b2a1e', poly(-0.36, 0.6, -0.1, 0.56, -0.15, -0.05, -0.36, -0.05)); shape('#5b2a1e', poly(0.36, 0.6, 0.1, 0.56, 0.15, -0.05, 0.36, -0.05)); }
  if (look === 3) { c.strokeStyle = '#4b5356'; c.lineWidth = 0.01; for (const y of [0.13, 0.46]) { c.beginPath(); c.moveTo(-0.4, y); c.lineTo(0.4, y); c.stroke(); for (let x = -0.3; x < 0.32; x += 0.1) { c.beginPath(); c.arc(x, y + 0.026, 0.0095, 0, 7); c.fillStyle = '#3c4447'; c.fill(); } } }
  shape('#5a3a20', () => c.rect(-0.4, 0.06, 0.8, 0.055), 0.01); shape('#d9b24a', () => c.rect(-0.05, 0.05, 0.1, 0.075), 0.01); c.restore();
  // Heads are wooden balls, a tin can or a hood: toys, not portraits.
  const mask = (y: number, w: number) => { shape(ink, () => { c.moveTo(-w, y + 0.03); c.quadraticCurveTo(0, y + 0.06, w, y + 0.03); c.lineTo(w, y - 0.03); c.quadraticCurveTo(w * 0.5, y - 0.075, 0, y - 0.022); c.quadraticCurveTo(-w * 0.5, y - 0.075, -w, y - 0.03); c.closePath(); }, 0); for (const k of [-1, 1]) { shape('#fbf6e6', oval(k * w * 0.47, y, 0.034, 0.025), 0); shape(ink, oval(k * w * 0.47 + 0.008, y - 0.002, 0.013, 0.017), 0); } }, nose = (y: number) => shape('#d4683c', oval(0, y, 0.026, 0.022), 0.008), wood = '#dcae74';
  if (look === 0) { shape(wood, oval(0, 0.735, 0.155, 0.175)); mask(0.755, 0.153); nose(0.7); c.strokeStyle = ink; c.lineWidth = 0.011; c.beginPath(); c.arc(0.01, 0.665, 0.055, 3.6, 6); c.stroke(); shape('#23282e', () => { c.moveTo(-0.162, 0.815); c.bezierCurveTo(-0.15, 1.01, 0.15, 1.01, 0.162, 0.815); c.closePath(); }); shape('#c0452e', () => c.rect(-0.166, 0.8, 0.332, 0.042), 0.01); shape('#cdb183', oval(0.225, 0.545, 0.118, 0.145)); c.fillStyle = '#6b4a22'; c.font = '700 0.15px sans-serif'; c.save(); c.translate(0.225, 0.5); c.scale(1, -1); c.textAlign = 'center'; c.fillText('★', 0, 0); c.restore(); }
  if (look === 1) { shape('#2f5d46', () => { c.moveTo(-0.19, 0.55); c.quadraticCurveTo(-0.21, 0.85, 0, 0.992); c.quadraticCurveTo(0.21, 0.85, 0.19, 0.55); c.closePath(); }); shape('#17241d', oval(0, 0.725, 0.127, 0.158)); shape(wood, oval(0, 0.7, 0.108, 0.125), 0); mask(0.74, 0.112); nose(0.69); }
  if (look === 2) { shape(wood, oval(0, 0.725, 0.14, 0.15)); mask(0.755, 0.138); shape('#3f7f86', poly(-0.142, 0.715, 0.142, 0.715, 0.07, 0.6, 0, 0.55, -0.07, 0.6)); c.fillStyle = '#f0e8d2'; for (const [x, y] of [[-0.07, 0.68], [0, 0.66], [0.07, 0.68], [-0.03, 0.62], [0.035, 0.615]] as const) { c.beginPath(); c.arc(x, y, 0.011, 0, 7); c.fill(); } shape('#4a2d18', () => { c.moveTo(-0.14, 0.835); c.bezierCurveTo(-0.13, 1.02, 0.13, 1.02, 0.14, 0.835); c.closePath(); }); shape('#5d3a20', oval(0, 0.828, 0.262, 0.03)); shape('#c9a24a', () => c.rect(-0.138, 0.853, 0.276, 0.025), 0.007); }
  if (look === 3) { shape('#a9b2b5', () => c.rect(-0.15, 0.56, 0.3, 0.38)); mask(0.77, 0.15); c.strokeStyle = ink; c.lineWidth = 0.01; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-0.08 + i * 0.04, 0.615); c.lineTo(-0.08 + i * 0.04, 0.665); c.stroke(); } c.strokeRect(-0.1, 0.612, 0.2, 0.055); shape('#c0452e', () => c.rect(-0.022, 0.94, 0.044, 0.05), 0.01); nose(0.71); for (const x of [-0.128, 0.128]) for (const y of [0.59, 0.905]) shape('#3c4447', oval(x, y, 0.009, 0.009), 0); }
  for (const [r, f] of [[MEDAL.r, '#f4efe2'], [MEDAL.r * 0.68, '#c0452e'], [MEDAL.r * 0.34, '#f4efe2']] as const) shape(f, oval(0, MEDAL.y, r, r), r === MEDAL.r ? 0.012 : 0);
  // Plank seams, nails and wear on top of the paint.
  for (const x of SEAMS.slice(1, 4)) { c.fillStyle = 'rgba(20,12,6,.75)'; c.fillRect(x - 0.0022, 0, 0.0044, 1); } for (const y of [0.09, 0.44]) for (const x of [-0.27, -0.08, 0.1, 0.27]) shape('#4b4640', oval(x, y - 0.055, 0.007, 0.006), 0);
  for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(196,158,108,${0.25 + Math.random() * 0.5})`; c.fillRect(-HALF + Math.random() * 0.72, Math.random(), 0.002 + Math.random() * 0.005, 0.01 + Math.random() * 0.04); }
}
