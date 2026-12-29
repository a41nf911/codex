import { Color3, Mesh, PBRMaterial, Texture, VertexData, type Scene } from '../engine/babylon';
import { textureUrl } from '../core/device';
import { shownHeight, shownNormal } from '../sim/terrain';

/** Rings from the middle outward, as a share of the reach, and spokes. */
const RINGS = [0.16, 0.32, 0.46, 0.56, 0.68, 0.84, 1], SPOKES = 18, EACH = 1 + RINGS.length * SPOKES;
/** Height of the thrown-up earth, kept low enough to see a target over it, at each ring, and its brightness: burnt inside, fresh earth on the rim. */
const RISE = [0.02, 0.1, 0.62, 1, 0.52, 0.14, -0.3], TONE = [0.2, 0.36, 0.72, 1.12, 1, 0.86, 0.74], DEEP = 0.12;
/** Mean colour of the scanned earth, so that `tint` can say what the ground should look like. */
const MUD = [0.062, 0.043, 0.026] as const;
export interface Pit { x: number; z: number; r: number; /** Where it burns. */ seats: Seat[] }
/** One fire: where it stands, how big it is, and whether it smokes. */
export interface Seat { x: number; y: number; z: number; s: number; smoky: boolean }
/**
 * Craters that stay until the round is over: a burnt bowl inside a ring of
 * thrown-up earth, all in one mesh. A strike on an old crater widens it instead of
 * adding another, so hours of fire on one place cost no more than a minute of it.
 */
export class Craters {
  private pits: (Pit & { seed: number; grown: number; /** Way the shell was going: the earth is thrown forward, so the near side stays low and the bowl shows. */ ax: number; az: number })[] = []; private next = 0; private mesh: Mesh; private pos: Float32Array; private nor: Float32Array; private col: Float32Array; private dirty = false; private wait = 0; private soil: [number, number, number] = [0.4, 0.31, 0.22];
  /** Where the ground may be torn up. */ open: (x: number, z: number, r: number) => boolean = () => true;
  constructor(scene: Scene, private most: number) {
    const t = new Texture(textureUrl('mud_c'), scene, false, false, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = 4;
    const m = new PBRMaterial('crater', scene); m.albedoTexture = t; m.albedoColor = new Color3(1, 1, 1); m.metallic = 0; m.roughness = 1; m.specularIntensity = 0.15; m.backFaceCulling = false; m.zOffset = -1;
    const n = most * EACH, v = new VertexData(), idx: number[] = [], uv: number[] = []; this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.col = new Float32Array(n * 4).fill(1);
    for (let k = 0; k < most; k++) { const o = k * EACH; uv.push(0.5, 0.5); for (const q of RINGS) for (let i = 0; i < SPOKES; i++) { const a = (i / SPOKES) * 6.283; uv.push(0.5 + Math.cos(a) * q * 1.9, 0.5 + Math.sin(a) * q * 1.9); } for (let i = 0; i < SPOKES; i++) { const j = (i + 1) % SPOKES; idx.push(o, o + 1 + i, o + 1 + j); for (let q = 0; q < RINGS.length - 1; q++) { const a = o + 1 + q * SPOKES; idx.push(a + i, a + SPOKES + i, a + j, a + j, a + SPOKES + i, a + SPOKES + j); } } }
    v.positions = this.pos; v.normals = this.nor; v.colors = this.col; v.uvs = uv; v.indices = idx; const mesh = (this.mesh = new Mesh('craters', scene)); v.applyToMesh(mesh, true); mesh.material = m; mesh.isPickable = false; mesh.receiveShadows = true; mesh.alwaysSelectAsActiveMesh = true; mesh.setEnabled(false);
  }
  get count() { return this.pits.length; } get list(): readonly Pit[] { return this.pits; }
  /** Colour of the earth below the surface. */
  tint(c: readonly [number, number, number]) { this.soil = [c[0] ** 2.2 / MUD[0], c[1] ** 2.2 / MUD[1], c[2] ** 2.2 / MUD[2]]; }
  /** Tears up the ground. Returns the crater that is there afterwards, or nothing where the ground cannot be torn up. */
  add(x: number, z: number, r: number, from: { x: number; z: number }): Pit | null {
    const old = this.pits.findIndex((p) => Math.hypot(p.x - x, p.z - z) < Math.max(p.r, r) * 0.62);
    if (old >= 0) { const p = this.pits[old]!; const w = Math.max(p.r, Math.min(p.r * 1.14, r * 1.7)); if ((w > p.r + 0.05 || r > p.r) && this.open(p.x, p.z, Math.max(w, r))) { p.r = Math.max(w, r); p.grown++; this.shape(old); } return p; }
    if (!this.open(x, z, r)) return null; const l = Math.hypot(x - from.x, z - from.z) || 1, p = { x, z, r, ax: (x - from.x) / l, az: (z - from.z) / l, seed: Math.random() * 100, grown: 0, seats: [] }; let k = this.pits.length; if (k < this.most) this.pits.push(p); else { k = this.next; this.next = (this.next + 1) % this.most; this.pits[k] = p; } this.shape(k); return p;
  }
  private shape(k: number) {
    const p = this.pits[k]!, o = k * EACH, far = Math.hypot(p.x, p.z), lift = 0.025 + far * 0.0005, high = Math.min(p.r * 0.18, 0.8 + Math.max(0, far - 150) * 0.002), S = this.soil, wob = (i: number, f: number) => Math.sin(p.seed + i * f) * 0.6 + Math.sin(p.seed * 1.7 + i * f * 2.3) * 0.4;
    const put = (v: number, x: number, z: number, h: number, nx: number, nz: number, tone: number, grey: number) => { const q = (o + v) * 3, n = shownNormal(x, z, 0.8), l = Math.hypot(n.x + nx, n.y, n.z + nz); this.pos[q] = x; this.pos[q + 1] = shownHeight(x, z) + lift + h; this.pos[q + 2] = z; this.nor[q] = (n.x + nx) / l; this.nor[q + 1] = n.y / l; this.nor[q + 2] = (n.z + nz) / l; for (let c = 0; c < 3; c++) this.col[(o + v) * 4 + c] = (S[c]! * (1 - grey) + (0.19 - c * 0.035) * grey) * tone; };
    put(0, p.x, p.z, 0, 0, 0, 0.55, 0.9); RINGS.forEach((q, j) => { for (let i = 0; i < SPOKES; i++) {
      // The rim wanders, and earth lies in tongues where it was thrown furthest. Slopes for the light are those of a real, deep bowl.
      const t = (i / SPOKES) * 6.283, w = 1 + 0.12 * wob(Math.sin(t) * 3 + Math.cos(t) * 2, 1.3) + (j > 4 ? 0.24 * wob(i, 2.1) : 0), d = p.r * q * w, x = p.x + Math.cos(t) * d, z = p.z + Math.sin(t) * d, h = high * RISE[j]! * (1 + 0.3 * wob(i + j * 5, 1.9)) * (1.02 + 0.62 * (Math.cos(t) * p.ax + Math.sin(t) * p.az)) - (j === RINGS.length - 1 ? 0.05 + lift : 0), out = [-0.3, -0.85, -1, 0.1, 0.55, 0.35, 0.1][j]!;
      put(1 + j * SPOKES + i, x, z, h, Math.cos(t) * out, Math.sin(t) * out, TONE[j]! * (1 + 0.2 * wob(i * 3 + j, 2.7)), [0.9, 0.72, 0.35, DEEP, 0.08, 0.14, 0.2][j]!);
    } }); this.dirty = true;
    // Three fires: one in the bowl, two on the far slope. Wide craters far off burn higher, so the flames show from the line, but never so high that they hide a target.
    const s = Math.min(p.r * 0.34, 1.5 + far * 0.008); p.seats = [0, 1, 2].map((i) => { const t = Math.atan2(p.az, p.ax) + (i === 1 ? 0.95 : -1.1) + 0.3 * wob(i, 2), d = i ? p.r * 0.62 : p.r * 0.12, x = p.x + Math.cos(t) * d, z = p.z + Math.sin(t) * d; return { x, y: shownHeight(x, z) + (i ? high * 0.7 : 0.05), z, s: s * (i ? 0.7 : 1), smoky: !i && k % 2 === 0 }; });
  }
  /** The buffers go to the graphics chip at most ten times a second. */
  update(dt: number) { this.wait -= dt; if (!this.dirty || this.wait > 0) return; this.wait = 0.1; this.dirty = false; this.mesh.updateVerticesData('position', this.pos); this.mesh.updateVerticesData('normal', this.nor); this.mesh.updateVerticesData('color', this.col); this.mesh.setEnabled(this.pits.length > 0); }
  clear() { this.pits = []; this.next = 0; this.pos.fill(0); this.dirty = true; this.wait = 0; this.mesh.setEnabled(false); }
}
