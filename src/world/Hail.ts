import { Color3, Matrix, Mesh, MeshBuilder, Quaternion, StandardMaterial, Vector3, type Scene } from '../engine/babylon';

/** Share of the splinters that are heavy enough to tear the ground: one in so many. */
const HEAVY = 3;
/** Splinters of one shell, and how many are drawn at once. */
const EACH = 44, MOST = 264;
/** Seconds from the burst until the first and the last splinter are down. */
const FIRST = 0.26, LAST = 0.72;
interface Splinter { from: Vector3; to: Vector3; t: number; life: number; /** Size of the crater it tears, or 0. */ pit: number; /** The heavy one in the middle. */ main: boolean }
interface Salvo { t: number; from: Vector3; at: Vector3; r: number }
/**
 * What comes down from a shell that bursts in the air: glowing splinters over a
 * wide circle, drawn in one call. The harm is one sweep of the whole circle, made
 * while they land, so rapid fire costs a phone little.
 */
export class Hail {
  private list: Splinter[] = []; private salvos: Salvo[] = []; private mesh: Mesh; private buf = new Float32Array(MOST * 16); private due: Splinter[] = [];
  /** The circle is swept now. */ onSweep: ((s: { from: Vector3; at: Vector3; r: number }) => void) | null = null;
  /** A splinter lands: never more than one a frame. */ onLand: ((p: Vector3, pit: number, main: boolean) => void) | null = null;
  constructor(scene: Scene, private floor: (x: number, z: number, from: Vector3) => number) {
    const m = (this.mesh = MeshBuilder.CreateCylinder('hail', { height: 1, diameterTop: 1, diameterBottom: 0.15, tessellation: 5 }, scene)); m.bakeTransformIntoVertices(Matrix.RotationX(-Math.PI / 2)); const k = new StandardMaterial('hail', scene); k.disableLighting = true; k.emissiveColor = new Color3(1, 0.8, 0.42); m.material = k; m.isPickable = false; m.applyFog = false; m.alwaysSelectAsActiveMesh = true; m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0; m.setEnabled(false); k.forceCompilation(m, undefined, { useInstances: true });
  }
  /** Splinters in the air. */ get size() { return this.list.length; }
  /** Something is still to come down. */ get busy() { return this.salvos.length > 0; }
  /** `from` is where the shell burst, `at` the middle of the circle on the ground. */
  burst(from: Vector3, at: Vector3, r: number, share = 1, pit = 0) {
    this.salvos.push({ t: (FIRST + LAST) / 2, from: from.clone(), at: at.clone(), r }); const n = Math.min(Math.round(EACH * share), MOST - this.list.length), turn = Math.random() * 6.283;
    for (let i = 0; i < n; i++) { const a = turn + i * 2.39996, d = i ? r * Math.sqrt((i + 0.5) / n) : 0, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d; this.list.push({ from: from.clone(), to: new Vector3(x, this.floor(x, z, from), z), t: 0, life: FIRST + (LAST - FIRST) * (0.35 * Math.random() + 0.65 * (d / r)), pit: i % HEAVY ? 0 : i ? pit * (0.42 + 0.3 * Math.random()) : pit, main: !i }); }
  }
  clear() { this.list = []; this.salvos = []; this.due = []; this.mesh.thinInstanceCount = 0; this.mesh.setEnabled(false); }
  update(dt: number, eye: Vector3) {
    if (!this.list.length && !this.salvos.length && !this.due.length) { if (this.mesh.isEnabled(false)) this.mesh.setEnabled(false); return; } if (dt <= 0) return;
    const now = this.salvos.filter((s) => (s.t -= dt) <= 0); this.salvos = this.salvos.filter((s) => s.t > 0); for (const s of now) this.onSweep?.(s);
    this.list = this.list.filter((s) => { if ((s.t += dt) < s.life) return true; if (s.pit) this.due.unshift(s); else if (this.due.length < 24) this.due.push(s); return false; }); const p = this.due.shift(); if (p) this.onLand?.(p.to, p.pit, p.main);
    const q = new Quaternion(), M = new Matrix(), S = new Vector3(), P = new Vector3(), D = new Vector3(), up = Vector3.Forward(); this.list.forEach((s, i) => { s.to.subtractToRef(s.from, D); const l = D.length() || 1; Vector3.LerpToRef(s.from, s.to, s.t / s.life, P); const w = 0.05 + Vector3.Distance(P, eye) * 0.0034; S.set(w, w, Math.min(l * 0.3, 1.4 + w * 18)); D.scaleInPlace(1 / l); Quaternion.FromUnitVectorsToRef(up, D, q); Matrix.ComposeToRef(S, q, P, M); M.copyToArray(this.buf, i * 16); });
    this.mesh.thinInstanceCount = this.list.length; this.mesh.thinInstanceBufferUpdated('matrix'); this.mesh.setEnabled(this.list.length > 0);
  }
}
