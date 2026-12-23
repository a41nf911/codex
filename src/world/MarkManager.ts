import { DynamicTexture, Matrix, Mesh, PBRMaterial, Quaternion, Scene, Vector3, VertexData } from '../engine/babylon';
import { terrainHeight, terrainNormal } from '../sim/terrain';

const HOLES = 72, BURNS = 8, GRID = 9;
/** Marks that stay after a strike: chipped pits on walls and rock, scorched ground under a burst. The oldest are reused. */
export class MarkManager {
  private holes: Mesh; private buf = new Float32Array(HOLES * 16); private next = 0; private burns: Mesh[] = []; private burn = 0;
  constructor(scene: Scene) {
    const art = (n: string, draw: (c: CanvasRenderingContext2D) => void) => { const t = new DynamicTexture(n, 128, scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D; c.clearRect(0, 0, 128, 128); draw(c); t.hasAlpha = true; t.update(); const m = new PBRMaterial(n, scene); m.albedoTexture = t; m.useAlphaFromAlbedoTexture = true; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.metallic = 0; m.roughness = 1; m.specularIntensity = 0.2; m.zOffset = -2; return m; };
    const pit = art('pit', (c) => { const g = c.createRadialGradient(64, 64, 14, 64, 64, 62); g.addColorStop(0, 'rgba(238,224,196,.95)'); g.addColorStop(0.45, 'rgba(226,210,180,.6)'); g.addColorStop(1, 'rgba(220,204,176,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); for (let k = 0; k < 3; k++) { c.fillStyle = ['rgba(150,124,92,.95)', 'rgba(84,66,48,.95)', 'rgba(30,23,17,.95)'][k]!; c.beginPath(); for (let i = 0; i < 15; i++) { const a = (i / 15) * 6.283, r = [30, 20, 10][k]! * (0.7 + Math.random() * 0.6); c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.fill(); } c.strokeStyle = 'rgba(60,46,34,.6)'; for (let i = 0; i < 6; i++) { const a = Math.random() * 6.283; c.lineWidth = 1.4; c.beginPath(); c.moveTo(64 + Math.cos(a) * 18, 64 + Math.sin(a) * 18); c.lineTo(64 + Math.cos(a + 0.2) * 44, 64 + Math.sin(a + 0.2) * 44); c.stroke(); } });
    const soot = art('soot', (c) => { for (let i = 0; i < 90; i++) { const a = i * 2.39996, d = Math.sqrt(i / 90) * 40, r = 10 + Math.random() * 12, g = c.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r), k = 0.3 * (1 - d / 52); g.addColorStop(0, `rgba(16,13,11,${k})`); g.addColorStop(1, 'rgba(16,13,11,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); } for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, g = c.createLinearGradient(64, 64, 64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); g.addColorStop(0, 'rgba(18,14,12,.5)'); g.addColorStop(1, 'rgba(18,14,12,0)'); c.strokeStyle = g; c.lineWidth = 2 + Math.random() * 5; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); c.stroke(); } });
    const quad = new VertexData(); quad.positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]; quad.normals = [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]; quad.uvs = [0, 0, 1, 0, 1, 1, 0, 1]; quad.indices = [0, 1, 2, 0, 2, 3];
    pit.backFaceCulling = false; this.holes = new Mesh('pits', scene); quad.applyToMesh(this.holes); this.holes.material = pit; this.holes.isPickable = false; this.holes.receiveShadows = true; this.holes.alwaysSelectAsActiveMesh = true; this.holes.thinInstanceSetBuffer('matrix', this.buf, 16, false); this.holes.setEnabled(false);
    for (let k = 0; k < BURNS; k++) { const m = new Mesh('burn', scene), v = new VertexData(), n = GRID * GRID; v.positions = new Float32Array(n * 3); v.normals = new Float32Array(n * 3); v.uvs = Array.from({ length: n * 2 }, (_, i) => (i % 2 ? Math.floor(i / 2 / GRID) : (i / 2) % GRID) / (GRID - 1)); v.indices = []; for (let j = 0; j < GRID - 1; j++) for (let i = 0; i < GRID - 1; i++) { const a = j * GRID + i; (v.indices as number[]).push(a, a + 1, a + GRID + 1, a, a + GRID + 1, a + GRID); } v.applyToMesh(m, true); m.material = soot; m.isPickable = false; m.receiveShadows = true; m.setEnabled(false); this.burns.push(m); }
    soot.backFaceCulling = false;
  }
  /** A chipped pit facing along the surface normal. */
  pit(at: Vector3, normal: { x: number; y: number; z: number }, size: number) {
    const n = new Vector3(-normal.x, -normal.y, -normal.z), q = new Quaternion(); Quaternion.FromUnitVectorsToRef(Vector3.Forward(), n, q); const s = size * (0.8 + Math.random() * 0.5); Matrix.Compose(new Vector3(s, s, 1), q.multiply(Quaternion.RotationAxis(Vector3.Forward(), Math.random() * 6.283)), at.subtract(n.scale(0.012))).copyToArray(this.buf, this.next * 16); this.next = (this.next + 1) % HOLES; this.holes.thinInstanceBufferUpdated('matrix'); this.holes.setEnabled(true);
  }
  /** Scorched ground that follows the shape of the land. */
  scorch(x: number, z: number, r: number) {
    const m = this.burns[this.burn]!; this.burn = (this.burn + 1) % BURNS; const p = new Float32Array(GRID * GRID * 3), n = new Float32Array(GRID * GRID * 3), turn = Math.random() * 6.283, c = Math.cos(turn) * r, s = Math.sin(turn) * r;
    for (let j = 0, k = 0; j < GRID; j++) for (let i = 0; i < GRID; i++, k += 3) { const u = (i / (GRID - 1)) * 2 - 1, v = (j / (GRID - 1)) * 2 - 1, X = x + u * c - v * s, Z = z + u * s + v * c, N = terrainNormal(X, Z, 1); p[k] = X; p[k + 1] = terrainHeight(X, Z) + 0.03 + r * 0.012 + Math.hypot(X, Z) * 0.0004; p[k + 2] = Z; n[k] = N.x; n[k + 1] = N.y; n[k + 2] = N.z; }
    m.updateVerticesData('position', p); m.updateVerticesData('normal', n); m.refreshBoundingInfo(); m.setEnabled(true);
  }
  clear() { this.buf.fill(0); this.holes.thinInstanceBufferUpdated('matrix'); this.holes.setEnabled(false); this.next = 0; for (const m of this.burns) m.setEnabled(false); }
}
