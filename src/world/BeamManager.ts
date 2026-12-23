import { Constants, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, Vector3, VertexData, type FreeCamera, type Scene } from '../engine/babylon';

export type Tint = readonly [number, number, number];
type Look = 'beam' | 'orb' | 'ring';
interface Beam { mesh: Mesh; pos: Float32Array; from: Vector3; to: Vector3; width: number; end: number; t: number; life: number; on: boolean }
interface Glow { mesh: Mesh; look: Look; t: number; life: number; size: number; flat: boolean }

const PARTS = 14;
const css = (c: Tint, a: number, white = 0) => `rgba(${c.map((v) => Math.round((v + (1 - v) * white) * 255)).join(',')},${a})`;

/** Light effects of the fictional energy equipment: beams, flashes and expanding rings. Everything here is only for show. */
export class BeamManager {
  private beams: Beam[] = []; private glows: Glow[] = []; private mats = new Map<string, StandardMaterial>(); private charging: Mesh | null = null; private t = 0;
  constructor(private scene: Scene) {}

  private material(look: Look, tint: Tint): StandardMaterial {
    const key = `${look}:${tint.join()}`, old = this.mats.get(key); if (old) return old;
    const w = look === 'beam' ? 4 : 128, h = look === 'beam' ? 64 : 128, tex = new DynamicTexture(key, { width: w, height: h }, this.scene, true), c = tex.getContext() as unknown as CanvasRenderingContext2D; tex.hasAlpha = true;
    if (look === 'beam') { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, css(tint, 0)); g.addColorStop(0.3, css(tint, 0.3)); g.addColorStop(0.43, css(tint, 0.95, 0.25)); g.addColorStop(0.5, css(tint, 1, 0.95)); g.addColorStop(0.57, css(tint, 0.95, 0.25)); g.addColorStop(0.7, css(tint, 0.3)); g.addColorStop(1, css(tint, 0)); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    else { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); if (look === 'orb') { g.addColorStop(0, css(tint, 1, 0.95)); g.addColorStop(0.22, css(tint, 0.95, 0.5)); g.addColorStop(0.5, css(tint, 0.4)); g.addColorStop(1, css(tint, 0)); } else { g.addColorStop(0, css(tint, 0)); g.addColorStop(0.68, css(tint, 0.04)); g.addColorStop(0.88, css(tint, 0.85, 0.3)); g.addColorStop(0.93, css(tint, 0.95, 0.7)); g.addColorStop(1, css(tint, 0)); } c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
    tex.update(); const m = new StandardMaterial(key, this.scene); m.emissiveTexture = tex; m.opacityTexture = tex; m.disableLighting = true; m.backFaceCulling = false; m.fogEnabled = false; m.disableDepthWrite = true; m.alphaMode = look === 'beam' ? Constants.ALPHA_COMBINE : Constants.ALPHA_ADD; this.mats.set(key, m); return m;
  }

  /** Draws one beam. It is widest in the middle of its short life and grows with distance so its far end can still be seen. */
  fire(from: Vector3, to: Vector3, tint: Tint, width: number, life = 0.32) {
    let b = this.beams.find((x) => !x.on);
    if (!b) {
      const mesh = new Mesh('beam', this.scene), pos = new Float32Array((PARTS + 1) * 6), uv: number[] = [], idx: number[] = []; for (let i = 0; i <= PARTS; i++) { uv.push(i / PARTS, 0, i / PARTS, 1); if (i < PARTS) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const v = new VertexData(); v.positions = pos; v.uvs = uv; v.indices = idx; v.applyToMesh(mesh, true); mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; b = { mesh, pos, from: new Vector3(), to: new Vector3(), width: 0, end: 0, t: 0, life: 1, on: false }; this.beams.push(b);
    }
    b.from.copyFrom(from); b.to.copyFrom(to); b.width = width; b.end = Math.max(width, Vector3.Distance(from, to) * 0.0042 + width * 1.6); b.t = 0; b.life = life; b.on = true; b.mesh.material = this.material('beam', tint); b.mesh.setEnabled(true);
  }
  private glow(look: Look, at: Vector3, tint: Tint, size: number, life: number, flat = false) {
    let g = this.glows.find((x) => x.t >= x.life); if (!g) { if (this.glows.length >= 28) g = this.glows.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b)); else { const mesh = MeshBuilder.CreatePlane('glow', { size: 2 }, this.scene); mesh.isPickable = false; g = { mesh, look, t: 0, life, size, flat }; this.glows.push(g); } }
    Object.assign(g, { look, t: 0, life, size, flat }); g.mesh.material = this.material(look, tint); g.mesh.billboardMode = flat ? Mesh.BILLBOARDMODE_NONE : Mesh.BILLBOARDMODE_ALL; g.mesh.rotation.set(flat ? Math.PI / 2 : 0, 0, 0); g.mesh.position.copyFrom(at); g.mesh.scaling.setAll(0.01); g.mesh.setEnabled(true);
  }
  /** Flash, shock rings and, for the largest, a column of light. The size is a radius in metres. */
  boom(at: Vector3, size: number, tint: Tint, calm: boolean) {
    const up = at.add(new Vector3(0, 0.25, 0)); this.glow('ring', up, tint, size * 2, 0.75, true); if (calm) return;
    this.glow('orb', up, tint, size * 1.5, 0.5); if (size > 4) this.glow('ring', up, tint, size * 1.35, 0.5); if (size > 9) { this.glow('ring', up, tint, size * 3, 1.25, true); this.fire(at, at.add(new Vector3(0, size * 7, 0)), tint, size * 0.3, 0.85); }
  }
  flash(at: Vector3, tint: Tint, size: number) { this.glow('orb', at, tint, size, 0.1); }
  /** Light gathering at the front of charged equipment, 0 to 1. */
  charge(at: Vector3 | null, k: number, tint: Tint) {
    if (!at || k <= 0) { this.charging?.setEnabled(false); return; }
    const m = (this.charging ??= (() => { const p = MeshBuilder.CreatePlane('charge', { size: 2 }, this.scene); p.isPickable = false; p.billboardMode = Mesh.BILLBOARDMODE_ALL; return p; })()); m.material = this.material('orb', tint); m.position.copyFrom(at); m.scaling.setAll((0.02 + 0.09 * k * k) * (1 + 0.14 * Math.sin(this.t * 55))); m.setEnabled(true);
  }
  update(dt: number, cam: FreeCamera) {
    this.t += dt; const dir = new Vector3(), side = new Vector3(), p = new Vector3(), eye = new Vector3();
    for (const b of this.beams) {
      if (!b.on) continue; b.t += dt; const k = b.t / b.life; if (k >= 1) { b.on = false; b.mesh.setEnabled(false); continue; }
      b.to.subtractToRef(b.from, dir); const swell = (0.55 + 0.45 * Math.min(1, k * 8)) * (1 - 0.75 * k * k);
      for (let i = 0; i <= PARTS; i++) { const f = (i / PARTS) ** 2, w = (b.width + (b.end - b.width) * f) * swell * 0.5; dir.scaleToRef(f, p); p.addInPlace(b.from); cam.position.subtractToRef(p, eye); Vector3.CrossToRef(dir, eye, side); side.normalize(); for (const [n, s] of [[0, 1], [3, -1]] as const) { const o = i * 6 + n; b.pos[o] = p.x + side.x * w * s; b.pos[o + 1] = p.y + side.y * w * s; b.pos[o + 2] = p.z + side.z * w * s; } }
      b.mesh.updateVerticesData('position', b.pos); b.mesh.visibility = 1 - k * k;
    }
    for (const g of this.glows) {
      if (g.t >= g.life) continue; g.t += dt; const k = g.t / g.life; if (k >= 1) { g.mesh.setEnabled(false); continue; }
      const grow = g.look === 'ring' ? 1 - (1 - k) ** 3 : 0.55 + 0.45 * Math.min(1, k * 4); g.mesh.scaling.setAll(Math.max(0.01, g.size * grow)); g.mesh.visibility = (1 - k) ** (g.look === 'ring' ? 1.1 : 1.6);
      // A ring lying on the ground would show as a hard line when seen from the side.
      if (g.flat) g.mesh.visibility *= Math.min(1, Math.max(0, (Math.abs(cam.position.y - g.mesh.position.y) / Math.max(1, Vector3.Distance(cam.position, g.mesh.position)) - 0.03) * 7));
    }
  }
  clear() { for (const b of this.beams) { b.on = false; b.mesh.setEnabled(false); } for (const g of this.glows) { g.t = g.life; g.mesh.setEnabled(false); } this.charge(null, 0, [1, 1, 1]); }
}
