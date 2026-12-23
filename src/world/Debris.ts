import { InstancedMesh, Scene, Vector3, type Mesh, type PBRMaterial } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { terrainHeight } from '../sim/terrain';
import { mobile } from '../core/device';

/** The built-in kinds, plus any pieces other systems have added with `adopt`. */
export type DebrisKind = 'clay' | 'pot' | 'glass' | 'paint' | 'wood' | 'stone' | 'case' | 'paper' | 'ember' | 'coin' | `plank${string}` | `shard${string}`;
interface Bit { m: InstancedMesh; v: Vector3; r: Vector3; age: number; life: number; kind: DebrisKind; rest: boolean; /** Lies down flat once it has stopped. */ flat: boolean; /** Leaves smoke for this many seconds. */ smoke: number }
interface Extra { /** Keep the given size and start upright. */ exact?: boolean; turn?: number; flat?: boolean; smoke?: number }
const LIMIT = mobile ? 150 : 340;

/** Flying fragments with simple bouncing motion. Pieces are recycled, so long bursts never pile up. */
export class Debris {
  private src: Partial<Record<DebrisKind, Mesh>>; private bits: Bit[] = []; private spare = new Map<DebrisKind, InstancedMesh[]>();
  /** Called when an ejected case first touches the ground. */
  onDrop: ((at: Vector3) => void) | null = null;
  /** Called along the path of a smoking piece. */
  onSmoke: ((at: Vector3) => void) | null = null; private puffT = 0;
  constructor(scene: Scene, lib: MaterialLibrary) {
    const chip = (w: number) => new Geo(1, 20).extrude([[-0.02 * w, -0.013], [0.021 * w, -0.017], [0.014, 0.022], [-0.012, 0.017]], 0.006), make = (k: DebrisKind, g: Geo, m: PBRMaterial) => { const x = g.mesh(`bit:${k}`, scene, m); x.isVisible = false; x.isPickable = false; return x; };
    const glass = lib.polymer('bottle', '#2c5c3c', 0.08); glass.alpha = 0.62;
    this.src = { clay: make('clay', chip(1), lib.polymer('clay', '#d8551f', 0.55)), pot: make('pot', chip(2.1), lib.polymer('pottery', '#a8623c', 0.85)), glass: make('glass', chip(1.2), glass), paint: make('paint', chip(2.6), lib.metal('drum', '#c4502c', 0.5, 0.5)), wood: make('wood', new Geo(1).box(0.018, 0.02, 0.15, 0.002), lib.scanned('planks', 1.6, '#ffffff', 'block')), stone: make('stone', new Geo(1, 20).rbox(0.035, 0.03, 0.045, 0.011, 0.007), lib.polymer('chip', '#8b7a66', 0.95)), case: make('case', new Geo(1, 30).lathe([[-0.013, 0], [-0.013, 0.0045], [-0.011, 0.004], [0.006, 0.0042], [0.01, 0.003], [0.013, 0.003]], 10), lib.metal('brass', '#b08d4f', 0.3)), paper: make('paper', chip(2), lib.polymer('sheet', '#ece6d6', 0.95)) };
    const hot = lib.polymer('ember', '#2a1a10', 0.9); hot.emissiveColor.set(1, 0.32, 0.06); hot.emissiveIntensity = 2.4; this.src.ember = make('ember', chip(1.1), hot);
  }
  /** Adds a kind of piece made elsewhere. */
  adopt(kind: DebrisKind, m: Mesh) { m.isVisible = false; m.isPickable = false; this.src[kind] = m; }
  add(kind: DebrisKind, at: Vector3, v: Vector3, size = 1, life = 6, x: Extra = {}) {
    if (this.bits.length >= LIMIT) this.drop(0); const m = this.spare.get(kind)?.pop() ?? this.src[kind]!.createInstance(kind); m.setEnabled(true); m.isPickable = false; m.position.copyFrom(at); m.scaling.setAll(size); if (x.exact) m.rotation.set(0, x.turn ?? 0, 0); else m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    const s = kind === 'case' ? 26 : 16; this.bits.push({ m, v, r: new Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s), age: 0, life, kind, rest: false, flat: !!x.flat, smoke: x.smoke ?? 0 });
  }
  burst(kind: DebrisKind, at: Vector3, n: number, speed: number, push = Vector3.ZeroReadOnly, size = 1, spread = 0.05) {
    if (mobile) n = Math.ceil(n * 0.6); const R = () => (Math.random() + Math.random() - 1); for (let i = 0; i < n; i++) this.add(kind, at.add(new Vector3(R() * spread, R() * spread, R() * spread)), new Vector3(R() * speed + push.x, Math.abs(R()) * speed * 0.9 + speed * 0.2 + push.y, R() * speed + push.z), size * (0.6 + Math.random() * 1.1), 4 + Math.random() * 3);
  }
  /**
   * Throws the pieces of a burst far and wide. Most fall close by, a few travel a long way,
   * and the heaviest trail smoke. `reach` is roughly how far the longest throw goes, in metres.
   */
  blow(at: Vector3, n: number, reach: number, size: number, kinds: readonly DebrisKind[], calm = false) {
    if (mobile) n = Math.ceil(n * 0.7); const top = Math.sqrt(reach * 9.8);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, up = 0.25 + Math.random() * 1.05, far = i % 5 === 0 ? 0.75 + Math.random() * 0.3 : 0.18 + Math.random() * 0.5, s = top * far, big = i % 5 === 0 ? 1.45 : 0.55 + Math.random() * 0.75;
      this.add(kinds[i % kinds.length]!, at.add(new Vector3(Math.cos(a) * 0.12 * size, (Math.random() - 0.3) * 0.2 * size, Math.sin(a) * 0.12 * size)), new Vector3(Math.cos(a) * Math.cos(up) * s, Math.sin(up) * s, Math.sin(a) * Math.cos(up) * s), size * big, 6 + Math.random() * 4, { smoke: !calm && i % 5 === 0 && i < 40 ? 1.1 + Math.random() * 0.7 : 0 });
    }
  }
  private drop(i: number) { const b = this.bits.splice(i, 1)[0]!; b.m.setEnabled(false); let l = this.spare.get(b.kind); if (!l) this.spare.set(b.kind, (l = [])); l.push(b.m); }
  update(dt: number, floor: (x: number, z: number, y: number) => number = terrainHeight) {
    const puff = (this.puffT -= dt) <= 0 && dt > 0; if (puff) this.puffT = 0.045;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!, p = b.m.position; b.age += dt; if (b.age > b.life) { this.drop(i); continue; } if (b.rest) { if (b.flat) { const k = Math.min(1, dt * 9); b.m.rotation.x += (Math.PI / 2 - b.m.rotation.x) * k; b.m.rotation.z -= b.m.rotation.z * k; } continue; } if (puff && b.age < b.smoke) this.onSmoke?.(p); const drag = b.kind === 'paper' ? 2.2 : 0.15; b.v.scaleInPlace(Math.exp(-drag * dt)); b.v.y -= (b.kind === 'paper' ? 2.4 : 9.8) * dt; p.addInPlaceFromFloats(b.v.x * dt, b.v.y * dt, b.v.z * dt); b.m.rotation.addInPlaceFromFloats(b.r.x * dt, b.r.y * dt, b.r.z * dt);
      const g = floor(p.x, p.z, p.y) + (b.flat ? 0.03 : 0.008); if (p.y < g) { p.y = g; if (b.kind === 'case' && b.v.y < -1) this.onDrop?.(p); if (Math.abs(b.v.y) < 0.9) { b.rest = true; if (b.flat) { b.m.rotation.x %= Math.PI * 2; b.m.rotation.z %= Math.PI; } b.m.rotation.x = b.kind === 'case' ? 0 : b.m.rotation.x; continue; } b.v.set(b.v.x * 0.5, -b.v.y * 0.32, b.v.z * 0.5); b.r.scaleInPlace(0.5); }
    }
  }
  clear() { while (this.bits.length) this.drop(0); }
}
