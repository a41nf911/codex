import { Mesh, Scene, Vector3, type AbstractMesh } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { currentLand, onLane, SHELF, shownHeight, terrainHeight, terrainNormal } from '../sim/terrain';
import type { Debris } from '../world/Debris';
import type { TargetHit } from './TargetManager';
import { FORT_DRUMS, fortBase, fortShadow, fortWorld } from '../sim/castle';

export type PropKind = 'pot' | 'bottle' | 'barrel' | 'far';
interface Prop { id: string; kind: PropKind; mesh: Mesh; home: Vector3; r: number; h: number; points: number; alive: boolean; /** Not present in this place. */ off?: boolean; /** Paint colour of a drum, 0 to 3. */ tone: number }
export interface PropBreak { kind: PropKind; at: Vector3; size: number; tint: [number, number, number] }

/** Finds shelves on the far slopes that can be seen from the firing line. Each entry is a bearing in degrees, the nearest distance and a size. */
const WANT: [number, number, number][] = [[-10, 430, 3.4], [10, 440, 3.4], [-3, 520, 3.8], [4, 560, 4], [15, 640, 4.6], [-9, 680, 4.8], [-18, 760, 5.6], [-12, 880, 6.8], [-15, 1080, 8.5]];
export function farPlaces(): { x: number; z: number; s: number }[] {
  // Indoors the farthest drums stand on top of the backstop.
  if (currentLand() === 4) return WANT.map((_, i) => ({ x: (i - 4) * 5.4, z: 321, s: 1.5 }));
  const eye = terrainHeight(0, 0) + 1.6, out: { x: number; z: number; s: number }[] = [];
  for (const [deg, from, s] of WANT) {
    let done = false; for (let k = 0; k < 7 && !done; k++) { const a = ((deg + [0, 1.5, -1.5, 3, -3, 4.5, -4.5][k]!) * Math.PI) / 180; for (let d = from; d < from * 1.32 && !done; d += 14) { const x = Math.sin(a) * d, z = Math.cos(a) * d, y = terrainHeight(x, z) + s * 0.35; if (terrainNormal(x, z, 2).y < 0.76) continue; let clear = true; for (let q = 24; q < d - 12; q += 7) { const f = q / d; if (Math.max(terrainHeight(x * f, z * f) + 0.6, fortShadow(x * f, z * f, currentLand())) > eye + (y - eye) * f) { clear = false; break; } } if (clear) { out.push({ x, z, s }); done = true; } } }
    if (!done) { const a = (deg * Math.PI) / 180, d = 330 + out.length * 3; out.push({ x: Math.sin(a) * d * 0.4, z: d * 0.93, s: 1.4 }); }
  }
  return out;
}
/** Across the gorge: bearing, nearest distance and size of the large drums, then of the groups of three that set each other off. */
const PEAKS: [number, number, number][] = [[-7, 450, 3], [12, 520, 3.4], [-19, 590, 3.8], [3, 660, 4.2], [20, 740, 4.8], [-12, 820, 5.4], [8, 920, 6.2], [-3, 1040, 7.2], [15, 1160, 8.4]], TRIOS: [number, number, number][] = [[4, 470, 2.4], [-14, 640, 2.9], [14, 800, 3.6]];
/** Visible ledges for all of them, well apart from each other. */
export function peakPlaces(): { big: { x: number; z: number; s: number }[]; small: { x: number; z: number; s: number }[] } {
  const eye = terrainHeight(0, 0) + 1.6, taken: { x: number; z: number }[] = [], clear = (x: number, z: number, s: number) => { const d = Math.hypot(x, z), y = shownHeight(x, z) + s * 0.2; for (let q = 16; q < d - 8; q += q < 60 ? 2 : 8) { const f = q / d; if (shownHeight(x * f, z * f) + 0.4 > eye + (y - eye) * f) return false; } return true; };
  const find = ([deg, from, s]: [number, number, number], flat: number, all: (x: number, z: number) => boolean) => { for (const slack of [0, 0.05, 0.12]) for (let k = 0; k < 17; k++) for (let d = from; d < Math.min(SHELF.far, from * 1.2); d += 11) { const a = ((deg + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.3) * Math.PI) / 180, x = Math.sin(a) * d, z = Math.cos(a) * d; if (terrainNormal(x, z, 3).y < flat - slack || !clear(x, z, s) || taken.some((q) => Math.abs(Math.atan2(q.x, q.z) - a) < 0.022 && Math.hypot(q.x - x, q.z - z) < 160) || !all(x, z)) continue; taken.push({ x, z }); return { x, z, s }; } const a = (deg * Math.PI) / 180; return { x: Math.sin(a) * from, z: Math.cos(a) * from, s }; };
  const trio = (x: number, z: number, s: number) => [[-0.62, 0], [0.62, 0.1], [0.05, 0.85]].map(([u, v]) => ({ x: x + u! * s, z: z + v! * s, s })); const small = TRIOS.flatMap((w) => { const c = find(w, 0.9, (x, z) => trio(x, z, w[2]).slice(0, 2).every((q) => clear(q.x, q.z, q.s))); return trio(c.x, c.z, c.s); }); return { big: PEAKS.map((w) => find(w, 0.86, (x, z) => { const u = 0.33 * w[2] / Math.hypot(x, z); return clear(x + z * u, z - x * u, w[2]) && clear(x - z * u, z + x * u, w[2]); })), small };
}
/** Drums stand clear of the lines of sight to the scored targets. */
const BARRELS: [number, number][] = [[-9.6, 44], [11.2, 61], [-3.4, 84], [12.5, 112], [-13.2, 137], [2.2, 168], [-14, 218], [12.8, 252], [-9.5, 291]];
/** Torn drum plate first, so the heavy smoking pieces are plate. */
const scrap = (i: number) => [`shard${i % 4}`, 'ember', `shard${i % 4}`, 'paint', 'ember'] as const;
const SHELLS = ['drum0', 'drum1', 'drum2', 'drum3'].map((n) => `metal:${n}`);
const TINTS: [number, number, number][] = [[0.95, 0.42, 0.16], [0.16, 0.62, 0.66], [0.93, 0.74, 0.2], [0.72, 0.2, 0.4]];

/** Things that break: pottery jars, bottles, powder drums and large drums on far slopes. Broken ones are gone until the next round. */
export class PropField {
  readonly casters: AbstractMesh[] = []; readonly props: Prop[] = [];
  /** Reduced motion: no smoke trails. */
  calm = false;
  onBreak: ((b: PropBreak) => void) | null = null;
  private lane: Mesh[] = [];
  constructor(private scene: Scene, private lib: MaterialLibrary, private debris: Debris) { onLane(() => this.make(lib, debris, scene)); this.place(); }
  private make(lib: MaterialLibrary, debris: Debris, scene: Scene) {
    const clay = lib.polymer('pottery', '#a8623c', 0.85), band = lib.polymer('potband', '#5b3a28', 0.8), glass = lib.polymer('bottle', '#2c5c3c', 0.08); glass.alpha = 0.62;
    const jar = this.source('jar', new Geo(1, 30).at(0, 0, 0, -Math.PI / 2).lathe(JAR, 26).pop(), clay), rim = this.source('jarband', new Geo(1, 30).at(0, 0, 0, -Math.PI / 2).lathe([[0.15, 0.151], [0.155, 0.154], [0.185, 0.154], [0.19, 0.15]], 26).pop(), band);
    const bottle = this.source('bottle', new Geo(1, 30).at(0, 0, 0, -Math.PI / 2).lathe([[0, 0], [0, 0.036], [0.01, 0.039], [0.17, 0.039], [0.21, 0.03], [0.235, 0.015], [0.3, 0.0135], [0.302, 0.017], [0.315, 0.017], [0.317, 0]], 18).pop(), glass);
    // Low stone wall for the jars and a plank shelf for the bottles.
    const wall = new Geo(1), wx = 0.9, wz = 33, wy = terrainHeight(wx, wz); for (let r = 0; r < 3; r++) for (let i = 0; i < 9 - (r % 2); i++) wall.at(wx - 1.95 + i * 0.49 + (r % 2) * 0.24, wy + 0.1 + r * 0.2, wz + ((i * 7) % 3) * 0.012, 0, ((i * 5) % 7) * 0.02).rbox(0.47, 0.19, 0.4, 0.05, 0.03).pop(); this.solid(wall, lib.polymer('drystone', '#8f8069', 0.95));
    for (let i = 0; i < 7; i++) { const s = 0.72 + ((i * 3) % 4) * 0.1, m = jar.clone(`pot${i}`), b = rim.clone('band'); b.parent = m; this.add('pot', `pot${i}`, m, new Vector3(wx - 1.6 + i * 0.52, wy + 0.6, wz), 0.14 * s, 0.38 * s, 6, s); b.isVisible = true; }
    const bx = -9.6, bz = 19, by = terrainHeight(bx, bz), shelf = new Geo(1); shelf.at(bx, by + 0.95, bz).box(2.1, 0.045, 0.24, 0.005).pop(); shelf.at(bx, by + 1.42, bz + 0.05).box(2.1, 0.045, 0.2, 0.005).pop(); for (const k of [-1, 1]) shelf.at(bx + k * 0.98, by + 0.72, bz + 0.03).box(0.06, 1.5, 0.2, 0.005).pop(); this.solid(shelf, lib.scanned('planks', 0.8, '#ffffff', 'frame'));
    for (let i = 0; i < 12; i++) this.add('bottle', `bt${i}`, bottle.clone(`bt${i}`), new Vector3(bx - 0.78 + (i % 6) * 0.31, by + (i < 6 ? 0.973 : 1.443), bz), 0.05, 0.31, 7, 0.9 + ((i * 5) % 3) * 0.06);
    const drum = this.drum('drum', 1); for (let i = 0; i < 4; i++) { const plate: [number, number][] = [[-0.19, 0.3], [-0.05, 0.31], [0.17, 0.297], [0.17, 0.289], [-0.05, 0.302], [-0.19, 0.292], [-0.19, 0.3]]; debris.adopt(`shard${i}`, new Geo(1, 30).at(-0.28, 0, 0).lathe(plate, 7, -0.5, 1.05).pop().mesh(`shard${i}`, scene, lib.metal(`drum${i}`, '#c4502c', 0.5, 0.35))); } BARRELS.forEach(([x, z], i) => this.add('barrel', `dr${i}`, drum(i), new Vector3(x, terrainHeight(x, z), z), 0.31, 0.9, 12 + Math.round(z / 25), 1));
    FORT_DRUMS.forEach(([x, z], i) => { const p = fortWorld(x, z); this.add('barrel', `fd${i}`, drum(i + 2), new Vector3(p.x, terrainHeight(p.x, p.z), p.z), 0.31, 0.9, 16, 1); });
    WANT.forEach(([, , s], i) => this.add('far', `far${i}`, drum(i + 1), new Vector3(0, 0, 400), 0.31 * s, 0.9 * s, 0, s));
  }
  /** Puts the far drums back on visible ground after the landscape has changed. */
  place() {
    // The high shelf has no lane: jars and bottles are away, and the drums of the lane stand in groups across the gorge.
    const high = currentLand() === 6, far = high ? peakPlaces() : null; for (const m of this.lane) m.setEnabled(!high);
    for (const p of this.props) { if (p.kind === 'pot' || p.kind === 'bottle') { p.off = high; if (high) { p.alive = false; p.mesh.setEnabled(false); } else this.stand(p); } else if (p.kind === 'barrel' && !p.id.startsWith('fd')) { const i = +p.id.slice(2), q = far?.small[i], [x, z] = q ? [q.x, q.z] : BARRELS[i]!, s = q?.s ?? 1; p.home.set(x, q ? shownHeight(x, z) - 0.05 * s : terrainHeight(x, z), z); p.r = 0.31 * s; p.h = 0.9 * s; p.points = q ? Math.round(Math.hypot(x, z) / 16) : 12 + Math.round(z / 25); this.stand(p); } }
    const l = far?.big ?? farPlaces(), fort = fortBase(currentLand()); for (const p of this.props) if (p.id.startsWith('fd')) { p.off = !fort; p.home.y = fort - 0.02; p.mesh.position.copyFrom(p.home); if (p.off) { p.alive = false; p.mesh.setEnabled(false); } else this.stand(p); } this.props.filter((p) => p.kind === 'far').forEach((p, i) => { const f = l[i]!; p.home.set(f.x, (high ? shownHeight(f.x, f.z) : terrainHeight(f.x, f.z)) - 0.04 * f.s, f.z); p.mesh.position.copyFrom(p.home); p.mesh.scaling.setAll(f.s); p.points = Math.round(Math.hypot(f.x, f.z) / 12); p.r = 0.31 * f.s; p.h = 0.9 * f.s; });
  }
  private source(n: string, g: Geo, m: Parameters<Geo['mesh']>[2]) { const x = g.mesh(n, this.scene, m); x.isVisible = false; x.isPickable = false; return x; }
  private solid(g: Geo, m: Parameters<Geo['mesh']>[2]) { const x = g.mesh('propStand', this.scene, m); x.receiveShadows = true; x.freezeWorldMatrix(); this.casters.push(x); this.lane.push(x); }
  private drum(n: string, uv: number) {
    const shell: [number, number][] = [[0, 0], [0, 0.29], [0.012, 0.302], [0.28, 0.295], [0.29, 0.308], [0.31, 0.308], [0.32, 0.295], [0.58, 0.295], [0.59, 0.308], [0.61, 0.308], [0.62, 0.295], [0.885, 0.302], [0.9, 0.292], [0.9, 0.275], [0.885, 0.27], [0.885, 0]], paints = ['#c4502c', '#1f7f86', '#c99a22', '#9b2f52'], src = paints.map((c, i) => this.source(`${n}${i}`, new Geo(uv, 30).at(0, 0, 0, -Math.PI / 2).lathe(shell, 28).pop(), this.lib.metal(`drum${i}`, c, 0.5, 0.35))), label = this.source(`${n}l`, new Geo(uv, 30).at(0, 0, 0, -Math.PI / 2).lathe([[0.35, 0.2958], [0.351, 0.2975], [0.549, 0.2975], [0.55, 0.2958]], 28).pop(), this.lib.polymer('druml', '#ece6d6', 0.6));
    return (i: number) => { const m = src[i % 4]!.clone(`${n}`); const l = label.clone('l'); l.parent = m; l.isVisible = true; return m; };
  }
  private add(kind: PropKind, id: string, mesh: Mesh, home: Vector3, r: number, h: number, points: number, scale: number) { mesh.isVisible = true; mesh.scaling.setAll(scale); mesh.position.copyFrom(home); mesh.rotation.y = (this.props.length * 2.4) % 6.28; mesh.receiveShadows = true; if (home.z < 150) this.casters.push(mesh); this.props.push({ id, kind, mesh, home, r, h, points, alive: true, tone: Math.max(0, SHELLS.indexOf(mesh.material?.name ?? '')) }); }

  /** Distance along a sight line to the breakable it points at, with some allowance for a hand that is not quite still. */
  sighted(eye: Vector3, dir: Vector3): number {
    let best = Infinity, off = 1; for (const p of this.props) { if (!p.alive) continue; const x = p.mesh.position.x - eye.x, y = p.mesh.position.y + p.h / 2 - eye.y, z = p.mesh.position.z - eye.z, d = x * dir.x + y * dir.y + z * dir.z; if (d < 5) continue; const miss = Math.hypot(x - dir.x * d, y - dir.y * d, z - dir.z * d) / (p.r + 0.4 + d * 0.007); if (miss < off) { off = miss; best = d; } }
    return best;
  }
  test(a: Vector3, b: Vector3): TargetHit | null {
    let best: Prop | null = null, bt = 2; const dx = b.x - a.x, dz = b.z - a.z, dd = dx * dx + dz * dz || 1e-9;
    for (const p of this.props) {
      if (!p.alive || p.home.z + p.r < Math.min(a.z, b.z) - 6 || p.home.z - p.r > Math.max(a.z, b.z) + 6) continue; const c = p.mesh.position, t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / dd)), x = a.x + dx * t, z = a.z + dz * t, y = a.y + (b.y - a.y) * t;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 > p.r * p.r || y < c.y - 0.02 || y > c.y + p.h || t >= bt) continue; best = p; bt = t;
    }
    if (!best) return null; const at = Vector3.Lerp(a, b, bt); return { id: best.id, kind: best.kind, points: best.points, ring: 0, inner: false, x: 0, y: 0, radius: 0, dist: Math.hypot(best.home.x, best.home.z), at: { x: at.x, y: at.y, z: at.z }, t: bt };
  }
  /** Breaks one item. Drums light their neighbours a moment later. */
  smash(id: string, push: Vector3) {
    const p = this.props.find((q) => q.id === id); if (!p || !p.alive) return; p.alive = false; const at = p.mesh.position.add(new Vector3(0, p.h * 0.5, 0)); p.mesh.setEnabled(false);
    if (p.kind === 'pot') this.debris.burst('pot', at, 22, 2.6, push.scale(2.2), 1.5, 0.1); else if (p.kind === 'bottle') this.debris.burst('glass', at, 18, 2.2, push.scale(1.8), 1, 0.05); else if (p.kind === 'barrel' && p.h < 1) { this.debris.blow(at, 60, 52, 1.05, scrap(p.tone), this.calm); this.debris.blow(at, 16, 26, 2.4, ['stone']); }
    else { this.debris.blow(at, 54, 60 + p.h * 26, p.h * 1.7, scrap(p.tone), this.calm); this.debris.blow(at, 14, 40 + p.h * 14, p.h * 3, ['stone']); }
    this.onBreak?.({ kind: p.kind, at, size: p.kind === 'far' || p.h > 1 && p.kind === 'barrel' ? p.h * 1.7 : p.kind === 'barrel' ? 1.5 : 0, tint: TINTS[p.tone]! });
  }
  /** Launched rounds go off beside a drum as well as on it. */
  fuse(at: Vector3) { return this.props.some((p) => p.alive && (p.kind === 'barrel' || p.kind === 'far') && Math.abs(p.mesh.position.z - at.z) < 3 && Math.hypot(p.mesh.position.x - at.x, p.mesh.position.y + p.h / 2 - at.y, p.mesh.position.z - at.z) < 1.9 + p.r); }
  /** Everything standing within a radius. */
  near(at: Vector3, r: number) { return this.props.filter((p) => p.alive && Math.hypot(p.mesh.position.x - at.x, p.mesh.position.y + p.h / 2 - at.y, p.mesh.position.z - at.z) < r + p.r); }
  /** Unbroken things of these kinds. */
  standing(counts: (k: PropKind) => boolean) { return this.props.reduce((n, p) => n + (p.alive && counts(p.kind) ? 1 : 0), 0); }
  update(dt: number) {
    for (const p of this.props) { if (p.alive) { const s = p.mesh.scaling.y, w = p.h / { pot: 0.38, bottle: 0.31, barrel: 0.9, far: 0.9 }[p.kind]; if (s < w) p.mesh.scaling.setAll(Math.min(w, s + dt * w * 3)); } }
  }
  private stand(p: Prop) { p.alive = true; p.mesh.position.copyFrom(p.home); p.mesh.scaling.setAll(0.02); p.mesh.setEnabled(true); }
  reset() { for (const p of this.props) if (!p.alive && !p.off) this.stand(p); }
}
const JAR: [number, number][] = [[0, 0], [0, 0.075], [0.03, 0.105], [0.12, 0.15], [0.2, 0.148], [0.28, 0.1], [0.32, 0.062], [0.355, 0.06], [0.375, 0.085], [0.385, 0.085], [0.385, 0.07], [0.35, 0.05]];
