import { Color4, Constants, DynamicTexture, Mesh, ParticleSystem, StandardMaterial, Vector3, VertexData, type Scene } from '../engine/babylon';
import type { Vec3 } from '../core/math';

/** Anything on its way through the air. An age past 50 means that it has struck something. */
export interface Drop { pos: Vec3; age: number }
interface Node { f: Drop; p: Vector3; t: number; dead: number; flow: number; /** First of a new stream. */ first: boolean }
const MOST = 80, LAG = 0.17, ROLL = 4.2, /** Extra corners on the way to the first drop, in metres, so that the stream opens out and wavers near the mouth. */ NEAR = [0.5, 1.2, 2.4, 4.2, 7, 11];
/** Draws a stream of fire through the drops of a flame weapon: two ribbons that face the eye, and loose flames along the near part. Only for show. */
export class FlameJet {
  private nodes: Node[] = []; private flow = 0; private since = 9; private skins: { mesh: Mesh; pos: Float32Array; col: Float32Array; uv: Float32Array; wide: number; glow: boolean }[] = []; private puffs: ParticleSystem; private t = 0; private near: Vector3[] = [];
  constructor(scene: Scene) {
    const art = new DynamicTexture('jetArt', { width: 64, height: 128 }, scene, true), c = art.getContext() as unknown as CanvasRenderingContext2D; art.hasAlpha = true; c.clearRect(0, 0, 64, 128);
    for (let i = 0; i < 44; i++) { const a = (i * 0.618034) % 1, x = 32 + Math.sin(i * 2.39996) * 15 * Math.sqrt(a), y = (i * 47.3) % 128, r = 7 + ((i * 7) % 5) * 2; for (const o of [-128, 0, 128]) { const g = c.createRadialGradient(x, y + o, 0, x, y + o, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 128); } } art.update(); art.wrapU = 0;
    for (const glow of [false, true]) {
      const m = new StandardMaterial(glow ? 'jetCore' : 'jet', scene); m.diffuseTexture = art; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor.set(1, 1, 1); m.backFaceCulling = false; m.fogEnabled = false; m.alphaMode = glow ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE; m.disableDepthWrite = true;
      const mesh = new Mesh(m.name, scene), n = MOST * 2, pos = new Float32Array(n * 3), col = new Float32Array(n * 4), uv = new Float32Array(n * 2), v = new VertexData(), idx: number[] = []; for (let i = 0; i < MOST - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      v.positions = pos; v.colors = col; v.uvs = uv; v.normals = new Float32Array(n * 3).fill(0); v.indices = idx; v.applyToMesh(mesh, true); mesh.hasVertexAlpha = true; mesh.material = m; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.alphaIndex = glow ? 41 : 40; mesh.setEnabled(false); this.skins.push({ mesh, pos, col, uv, wide: glow ? 0.5 : 1, glow });
    }
    const p = (this.puffs = new ParticleSystem('jetPuffs', 260, scene)); p.particleTexture = art.clone(); p.emitter = Vector3.Zero(); p.emitRate = 0; p.preventAutoStart = true; p.blendMode = ParticleSystem.BLENDMODE_STANDARD; p.minLifeTime = 0.14; p.maxLifeTime = 0.42; p.color1 = new Color4(1, 0.78, 0.26, 0.8); p.color2 = new Color4(1, 0.4, 0.06, 0.75); p.colorDead = new Color4(0.25, 0.05, 0.02, 0); p.minInitialRotation = 0; p.maxInitialRotation = 6.28; p.minAngularSpeed = -3; p.maxAngularSpeed = 3; p.addSizeGradient(0, 0.5); p.addSizeGradient(0.5, 1.1); p.addSizeGradient(1, 0.6);
    // Each loose flame starts somewhere on the near part of the stream, and larger the farther out.
    let k = 0; p.startPositionFunction = (_, at) => { const l = this.near; if (l.length < 2) { at.set(0, -99, 0); return; } let left = 0.8 * 60 ** Math.random(), i = 0; k = 0; for (; i < l.length - 2; i++) { const d = Vector3.Distance(l[i]!, l[i + 1]!); if (left < d) break; left -= d; k += d; } const d = Vector3.Distance(l[i]!, l[i + 1]!) || 1; left = Math.min(left, d); k += left; Vector3.LerpToRef(l[i]!, l[i + 1]!, left / d, at); }; p.startDirectionFunction = (_, d, q) => { const s = 0.1 + Math.min(2.6, k * 0.085); q.scale.set(s, s); d.set((Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 1.6, (Math.random() - 0.5) * 1.6); }; p.start();
  }
  get meshes(): Mesh[] { return this.skins.map((s) => s.mesh); }
  /** Points of the stream still in the air or just burnt out. */ get length() { return this.nodes.length; }
  add(f: Drop) { this.flow += ROLL; this.nodes.unshift({ f, p: new Vector3(f.pos.x, f.pos.y, f.pos.z), t: 0, dead: 0, flow: this.flow, first: this.since > LAG }); this.since = 0; if (this.nodes.length > MOST - 20) this.nodes.pop(); }
  clear() { this.nodes = []; this.near = []; this.since = 9; for (const s of this.skins) s.mesh.setEnabled(false); this.puffs.reset(); }
  /** `mouth` is where the stream leaves the weapon; `slim` narrows it while looking along it through a sight. */
  update(dt: number, eye: Vector3, mouth: Vector3, slim: number) {
    this.t += dt; this.since += dt; for (const n of this.nodes) { n.t += dt; if (n.f.age > 50) n.dead += dt; n.p.set(n.f.pos.x, n.f.pos.y, n.f.pos.z); } this.nodes = this.nodes.filter((n) => n.dead < 0.13); this.puffs.updateSpeed = dt; this.puffs.manualEmitCount = 0;
    if (!this.nodes.length) { this.near = []; for (const s of this.skins) if (s.mesh.isEnabled()) s.mesh.setEnabled(false); return; }
    // From the mouth outward. A pause in the fire leaves a gap that nothing is drawn across.
    const pts: { p: Vector3; a: number; v: number }[] = [], lit = this.since < LAG; if (lit) pts.push({ p: mouth, a: 0.9, v: this.flow + (this.since / 0.07) * ROLL }); if (lit) { const n = this.nodes[0]!.p, d = Vector3.Distance(n, mouth), v0 = pts[0]!.v; for (const q of NEAR) if (q < d * 0.9) pts.push({ p: Vector3.Lerp(mouth, n, q / d), a: 1, v: v0 + (this.flow - v0) * (q / d) }); } this.nodes.forEach((n, i) => { const a = (1 - n.dead / 0.13) * (i === 0 && !lit ? 0 : n.first ? 0.25 : 0.95); pts.push({ p: n.p, a, v: n.flow }); if (n.first && i < this.nodes.length - 1) { pts.push({ p: n.p, a: 0, v: n.flow }); pts.push({ p: this.nodes[i + 1]!.p, a: 0, v: n.flow }); } });
    const from = pts[0]!.p; this.near = []; for (const q of pts) { if (!q.a && q !== pts[0]) break; this.near.push(q.p); if (Vector3.Distance(q.p, from) > 60) break; } if (lit && dt > 0) this.puffs.manualEmitCount = Math.min(12, Math.round(dt * 420 * Math.max(0.35, slim)));
    const T = new Vector3(), V = new Vector3(), S = new Vector3(); for (const s of this.skins) {
      for (let i = 0; i < MOST; i++) {
        const q = pts[Math.min(i, pts.length - 1)]!, a = pts[Math.min(Math.max(0, i - 1), pts.length - 1)]!.p, b = pts[Math.min(i + 1, pts.length - 1)]!.p; b.subtractToRef(a, T); if (T.lengthSquared() < 1e-6) T.copyFrom(S.lengthSquared() ? V : Vector3.Forward()); q.p.subtractToRef(eye, V); Vector3.CrossToRef(T, V, S); if (S.lengthSquared() < 1e-8) S.set(0, 1, 0); S.normalize();
        const d = Vector3.Distance(q.p, eye), w = (0.05 + Math.min(4.5, Math.min(d, 9) * 0.06 + d * 0.013) * slim) * s.wide * (0.82 + 0.18 * Math.sin(this.t * 31 + q.v * 1.7)), sway = w * 0.35 * Math.sin(q.v * 1.3 + this.t * 9), j = i * 6, c = i * 8, hot = Math.max(0, 1 - d / 90), al = q.a * (s.glow ? 0.8 : 1); s.pos[j] = q.p.x + S.x * (sway + w); s.pos[j + 1] = q.p.y + S.y * (sway + w); s.pos[j + 2] = q.p.z + S.z * (sway + w); s.pos[j + 3] = q.p.x + S.x * (sway - w); s.pos[j + 4] = q.p.y + S.y * (sway - w); s.pos[j + 5] = q.p.z + S.z * (sway - w);
        for (const o of [0, 4]) { s.col[c + o] = 1; s.col[c + o + 1] = s.glow ? 0.5 + 0.16 * hot : 0.3 + 0.1 * hot; s.col[c + o + 2] = s.glow ? 0.1 + 0.12 * hot : 0.02; s.col[c + o + 3] = al; } s.uv[i * 4] = 0; s.uv[i * 4 + 2] = 1; s.uv[i * 4 + 1] = s.uv[i * 4 + 3] = q.v * s.wide + (s.glow ? this.t * 2.6 : 0);
      }
      s.mesh.updateVerticesData('position', s.pos); s.mesh.updateVerticesData('color', s.col); s.mesh.updateVerticesData('uv', s.uv); s.mesh.setEnabled(true);
    }
  }
}
