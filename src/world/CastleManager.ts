import { Color3, InstancedMesh, Material, MaterialPluginBase, Mesh, PBRMaterial, Scene, ShaderLanguage, TransformNode, type AbstractMesh, type BaseTexture, type MaterialDefines, type UniformBuffer } from '../engine/babylon';
import { Geo, type P2 } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { CRATES, FORT, FORT_YAW, BLOCKS, fortBase, fortFloor, fortWorld, GATE, GATEWAY, KEEP, KEEP_WINDOWS, MASONRY, TEETH, TOOTH, tops, TOWERS, towerTeeth, WALL, WINDOWS, type Opening } from '../sim/castle';
import { currentLand } from '../sim/terrain';
import { Breach, type Cell } from '../sim/breach';
import { Rng } from '../core/rng';
import { mobile } from '../core/device';
import { noiseTexture } from './noiseTexture';

/** Weathered mud plaster: uneven tone, rain streaks from the top, splashed soil at the foot and patches where the stones show. */
class AgedWall extends MaterialPluginBase {
  constructor(m: PBRMaterial, private noise: BaseTexture, private base: () => number) { super(m, 'AgedWall', 209, { AGED: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'AgedWall'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).AGED = true; }
  override isReadyForSubMesh() { return this.noise.isReady(); }
  override getSamplers(s: string[]) { s.push('tAged'); }
  override getUniforms() { return { ubo: [{ name: 'uAged', size: 4, type: 'vec4' }], fragment: '#ifdef AGED\nuniform vec4 uAged;\n#endif' }; }
  override bindForSubMesh(u: UniformBuffer) { u.updateFloat4('uAged', this.base(), Math.cos(FORT_YAW), Math.sin(FORT_YAW), 0); u.setTexture('tAged', this.noise); }
  override getCustomCode(type: string): Record<string, string> | null {
    return type === 'fragment' ? {
      CUSTOM_FRAGMENT_DEFINITIONS: 'uniform sampler2D tAged;',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
{ float hy=vPositionW.y-uAged.x; float along=vPositionW.x*uAged.y-vPositionW.z*uAged.z; float deep=vPositionW.x*uAged.z+vPositionW.z*uAged.y; float flatTop=smoothstep(0.6,0.9,vNormalW.y);
  float s=mix(deep,along,step(0.6,abs(dot(vNormalW,vec3(uAged.z,0.0,uAged.y))))); vec2 uv=vec2(s,hy);
  float wide=texture2D(tAged,uv*0.0035+0.2).b; float mid=texture2D(tAged,uv*0.017+0.6).b; float fine=texture2D(tAged,uv*0.09).b;
  float streak=texture2D(tAged,vec2(s*0.05,hy*0.0022+0.4)).r; streak=smoothstep(0.52,0.86,streak*0.75+fine*0.25)*(1.0-flatTop);
  float bare=smoothstep(0.60,0.68,mid*0.62+wide*0.38+(fine-0.5)*0.10+0.10*exp(-max(hy,0.0)*0.8))*(1.0-flatTop);
  // Courses of rough stone under the plaster.
  float row=floor(hy/0.34); float shift=fract(sin(row*17.3)*43.7)*0.7; vec2 cell=vec2(fract(s/0.62+shift),fract(hy/0.34)); vec2 e=min(cell,1.0-cell)*vec2(0.62,0.34); float joint=smoothstep(0.012,0.05,min(e.x,e.y)+(fine-0.5)*0.03);
  float tone=fract(sin(dot(vec2(floor(s/0.62+shift),row),vec2(12.9,78.2)))*437.5); vec3 stone=mix(vec3(0.15,0.115,0.08),vec3(0.29,0.235,0.17),tone)*mix(0.42,1.0,joint);
  surfaceAlbedo=mix(vec3(dot(surfaceAlbedo,vec3(0.33))),surfaceAlbedo,0.62)*1.32; surfaceAlbedo*=0.74+0.42*wide+0.20*(mid-0.5); surfaceAlbedo*=mix(vec3(1.0),vec3(0.60,0.54,0.47),streak*0.62); surfaceAlbedo=mix(surfaceAlbedo,stone,bare);
  float rim=bare*(1.0-bare)*4.0; surfaceAlbedo*=1.0-0.22*rim; surfaceAlbedo*=mix(0.62,1.0,smoothstep(-0.1,1.1,hy+(fine-0.5)*0.9)); }`,
    } : null;
  }
}

const PILES = mobile ? 26 : 48;
/** The hillside fort: curtain wall, two round towers, gatehouse and keep, with timber, crates, banners and lamps. */
export class CastleManager {
  readonly casters: AbstractMesh[] = []; readonly root: TransformNode; private all: Mesh[] = []; private flame: PBRMaterial; private cloths: Mesh[] = []; private t = 0;
  readonly breach = new Breach(); /** A part has been drawn anew, or taken away. */ onMesh: ((m: Mesh, on: boolean) => void) | null = null;
  private stone: PBRMaterial; private whole: Mesh; private parts = new Map<number, Mesh>(); private trim: Mesh[] = []; private shades: Mesh[] = []; private slits: { m: Mesh; y: number; tower: number }[] = []; private heaps: Mesh[] = []; private piles: InstancedMesh[] = []; private pile = 0; private wait = 0; private trimmed = true; private wood: PBRMaterial; private iron: PBRMaterial;
  constructor(private scene: Scene, lib: MaterialLibrary) {
    this.root = new TransformNode('fort', scene); this.root.position.set(FORT.x, 0, FORT.z); this.root.rotation.y = FORT_YAW;
    const wall = lib.scanned('plaster', 0.3, '#fff6e6', 'fort'), planks = lib.scanned('planks', 0.5), steel = lib.metal('frame', '#3a3d40', 0.45, 0.9), dark = lib.polymer('gloom', '#0b0908', 1), sack = lib.scanned('fabric', 1.2, '#b59a6c', 'sack');
    if (!wall.pluginManager?.getPlugin('AgedWall')) new AgedWall(wall, noiseTexture(scene), () => this.base); wall.roughness = 1;
    this.stone = wall; this.wood = planks; this.iron = steel; this.flame = new PBRMaterial('fortFlame', scene); this.flame.albedoColor = Color3.Black(); this.flame.metallic = 0; this.flame.roughness = 1; this.flame.emissiveColor = new Color3(1, 0.52, 0.16);
    TOWERS.forEach((t, i) => { for (const [a, y] of [[Math.PI - 0.5, 0.36], [Math.PI + 0.45, 0.56], [Math.PI - 0.1, 0.62]] as const) { const r = t.r0 + (t.r1 - t.r0) * y - 0.02; this.slits.push({ m: this.slit(t.x + Math.sin(a) * r, t.h * y, t.z + Math.cos(a) * r, a, dark), y: t.h * y + 0.5, tower: i }); } });
    const s = new Geo(1, 40); for (const [x, z, r, a] of [[-7.7, -7.8, 0.42, 0.3], [-7.4, -8.7, 0.36, 1.4], [-4.7, -8.4, 0.34, 2.2], [9, -8.5, 0.4, 0.8], [5.8, -8.4, 0.35, 2.7]] as const) this.sack(s, x, z, r, a);
    const g = new Geo(1, 32); for (let i = 0; i < 6; i++) this.masonry(g, i); this.whole = this.keep(g, 'fortWall', wall); this.dress(); this.keep(s, 'fortSacks', sack);
    // Shade behind the openings of the wall: a covered walk, open at the ends.
    const gloom = lib.scanned('plaster', 0.3, '#a89a86', 'shade'); for (const k of [-1, 0, 1]) { const g = new Geo(1); if (k) g.at(k * 6.4, 5.2, WALL.z + 2.1).box(7.2, 0.2, 3.2).pop().at(k * 6.4, 2.4, WALL.z + 3.7).box(7.2, 5.6, 0.2).pop(); else g.at(0, 2.4, GATE.z + GATE.t / 2 + 3).box(5.6, 5.6, 0.2).pop(); this.shades.push(this.keep(g, 'fortShade', gloom)); } this.banners(lib);
    const rng = new Rng(41); for (const [n, R, h] of [[15, 1, 0.42], [18, 1.2, 0.6], [12, 0.85, 0.3]] as const) { const p = new Geo(1); for (let i = 0; i < n; i++) { const a = i * 2.4, d = R * Math.sqrt(i / n), q = 0.26 + 0.36 * rng.next(); this.lump(p, rng, Math.cos(a) * d, h * (1 - (d / R) ** 1.5) * rng.next() + q * 0.1, Math.sin(a) * d, q); } const m = p.mesh('heap', scene, wall); m.isVisible = false; m.isPickable = false; m.receiveShadows = true; this.heaps.push(m); }
    this.settle();
  }
  /** A rough block lying any way up. */
  private lump(g: Geo, rng: Rng, x: number, y: number, z: number, q: number) { g.at(x, y, z, rng.next() * 6, rng.next() * 6, rng.next() * 6).box(q, q * (0.6 + 0.3 * rng.next()), q * (0.7 + 0.3 * rng.next()), q * 0.09).pop(); }
  /** A loose piece of wall for the flying debris. */
  brick(): Mesh { const g = new Geo(1); this.lump(g, new Rng(8), 0, 0, 0, 0.46); return g.mesh('brick', this.scene, this.stone); }
  /** Walls, arches, courses and teeth of one part, as they stand now. */
  private masonry(g: Geo, part: number) {
    if (part > 3) { this.tower(g, part - 4); return; } const B = this.breach, rng = new Rng(90 + part), up = (x: number, y: number, z: number) => B.holds(x, y, z); let last = -1;
    for (const c of B.cells) {
      if (c.part !== part) continue; const k = BLOCKS[c.block]!; if (!k.cells) { if (c.block === last) continue; last = c.block; const b = MASONRY[c.block]!, y0 = b.y - b.h / 2 < 0.01 ? -1.6 : b.y - b.h / 2, y1 = b.y + b.h / 2; g.at(b.x, (y0 + y1) / 2, b.z).box(b.w, y1 - y0, b.d).pop(); continue; }
      if (!c.live) continue; const y0 = c.y - c.h / 2 < 0.05 ? -1.6 : c.y - c.h / 2, y1 = c.y + c.h / 2; g.at(c.x, (y0 + y1) / 2, c.z).box(c.w, y1 - y0, c.d).pop();
      // Broken edges: rough blocks where a neighbour is gone.
      const bare = [...c.beside, ...c.below].filter((i) => !B.cells[i]!.live); for (const i of bare) { const n = B.cells[i]!; for (let m = 0; m < 2; m++) { const f = 0.42 + 0.16 * rng.next(), j = (s: number) => (rng.next() - 0.5) * s * 0.7; this.lump(g, rng, c.x + (n.x - c.x) * f + (Math.abs(n.x - c.x) < 0.1 ? j(c.w) : 0), c.y + (n.y - c.y) * f + (Math.abs(n.y - c.y) < 0.1 ? j(c.h) : 0), c.z + (n.z - c.z) * f + (Math.abs(n.z - c.z) < 0.1 ? j(c.d) : 0), Math.min(0.62, c.d * 0.75) * (0.7 + 0.5 * rng.next())); } }
      const top = B.above[B.cells.indexOf(c)]!.some((i) => !B.cells[i]!.live); if (top) for (let m = 0; m < 2; m++) this.lump(g, rng, c.x + (rng.next() - 0.5) * c.w * 0.7, y1, c.z + (rng.next() - 0.5) * c.d * 0.6, 0.3 + 0.3 * rng.next());
    }
    const own = part === 0 ? WINDOWS.map((o) => [o, WALL.z, WALL.t] as const) : part === 1 ? [[GATEWAY, GATE.z, GATE.t] as const] : part === 2 ? KEEP_WINDOWS.map((o) => [o, KEEP.z - KEEP.d / 2 + KEEP.t / 2, KEEP.t] as const) : []; for (const [o, z, t] of own) if (up(o.x - 0.1, o.y + o.h + 0.3, z)) this.arch(g, o, z, t);
    // Teeth with a stepped, softened crown; a string course under each parapet; a low parapet between the teeth.
    TEETH.forEach((t, i) => { if (!BLOCKS[MASONRY.length + i]!.gone && (t.z > 0 ? 2 : t.z < -5.5 ? 1 : 0) === part) this.tooth(g, t.x, t.y, t.z); });
    const course = (x0: number, x1: number, y: number, z: number, h: number, d: number, at: number) => { const n = Math.max(1, Math.round((x1 - x0) / 1.3)), w = (x1 - x0) / n; for (let i = 0; i < n; i++) if (up(x0 + (i + 0.5) * w, at, z + 0.35)) g.at(x0 + (i + 0.5) * w, y, z).box(w, h, d, B.hurt ? 0 : 0.02).pop(); };
    if (part === 0) for (const [a, b] of [[-WALL.half, -GATE.half], [GATE.half, WALL.half]] as const) { course(a, b, WALL.h - 0.16, WALL.z - WALL.t / 2, 0.16, 0.18, WALL.h - 0.3); course(a, b, WALL.h + 0.11, WALL.z - WALL.t / 2 + 0.2, 0.26, 0.34, WALL.h - 0.3); }
    if (part === 1) course(-GATE.half, GATE.half, GATE.h - 0.16, GATE.z - GATE.t / 2, 0.16, 0.18, GATE.h - 0.3); if (part === 2) for (const y of [KEEP.h - 0.16, 9.95]) course(KEEP.x - KEEP.half, KEEP.x + KEEP.half, y, KEEP.z - KEEP.d / 2, 0.16, 0.18, y - 0.05);
  }
  private tooth(g: Geo, x: number, y: number, z: number, a = 0) { g.at(x, y + TOOTH.h / 2, z, 0, a).extrude([[-TOOTH.d / 2, -TOOTH.h / 2 - 0.02], [TOOTH.d / 2, -TOOTH.h / 2 - 0.02], [TOOTH.d / 2, 0.24], [0.13, TOOTH.h / 2], [-0.13, TOOTH.h / 2], [-TOOTH.d / 2, 0.24]], TOOTH.w, 0.05).pop(); }
  private tower(g: Geo, i: number) {
    const t = TOWERS[i]!, h = tops[i]!; if (h >= t.h) { g.at(t.x, 0, t.z, -Math.PI / 2).lathe([[-1.8, t.r0 + 0.12], [0, t.r0], [t.h * 0.8, t.r1 + (t.r0 - t.r1) * 0.2], [t.h * 0.8, t.r1 + 0.24], [t.h * 0.8 + 0.26, t.r1 + 0.24], [t.h * 0.8 + 0.3, t.r1 + 0.1], [t.h + 0.26, t.r1 + 0.02], [t.h + 0.26, t.r1 - 0.34], [t.h, t.r1 - 0.34], [t.h, 0]], 40).pop(); for (const k of towerTeeth(t)) this.tooth(g, k.x, t.h, k.z, k.a); return; }
    // What is left: a broken drum with an uneven rim and its own rubble inside.
    const r = t.r0 + (t.r1 - t.r0) * (h / t.h), rng = new Rng(17 + i); g.at(t.x, 0, t.z, -Math.PI / 2).lathe([[-1.8, t.r0 + 0.12], [0, t.r0], [h, r], [h - 0.1, r - 0.7], [h - 0.7, r - 0.8], [h - 0.3, 0]], 32).pop(); const n = 26; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, q = 0.55 + 0.5 * rng.next(), up = Math.max(0, Math.sin(a * 2 + i) + Math.sin(a * 3)) * 0.7; g.at(t.x + Math.sin(a) * (r - 0.38), h + up * 0.5, t.z + Math.cos(a) * (r - 0.38), 0.15 * (rng.next() - 0.5), a, 0.2 * (rng.next() - 0.5)).box(q + 0.25, up + q * 0.6, 0.7, 0.04).pop(); } for (let k = 0; k < 16; k++) { const a = rng.next() * 6.3, d = (r - 1) * Math.sqrt(rng.next()); this.lump(g, rng, t.x + Math.cos(a) * d, h - 0.2, t.z + Math.sin(a) * d, 0.5 + 0.5 * rng.next()); }
  }
  /** Timber, iron and lamps, less whatever has lost its wall. */
  private dress() {
    for (const m of this.trim) { this.all.splice(this.all.indexOf(m), 1); this.lose(m); } this.trim = []; const w = new Geo(1), m = new Geo(), glow = new Geo(), B = this.breach, up = (x: number, y: number, z: number) => B.holds(x, y, z);
    for (const [o, z, t] of [...WINDOWS.map((o) => [o, WALL.z, WALL.t] as const), ...KEEP_WINDOWS.map((o) => [o, KEEP.z - KEEP.d / 2 + KEEP.t / 2, KEEP.t] as const)]) if (up(o.x, o.y - 0.3, z)) w.at(o.x, o.y - 0.06, z - t / 2 - 0.05).box(o.w + 0.34, 0.12, 0.24, 0.012).pop();
    TOWERS.forEach((t, n) => { if (tops[n]! >= t.h) for (let i = 0; i < 9; i++) { const a = Math.PI + (i - 4) * 0.42, r = t.r1 + 0.24; w.at(t.x + Math.sin(a) * r, t.h * 0.8 - 0.14, t.z + Math.cos(a) * r, 0, a).box(0.13, 0.13, 0.7, 0.015).pop(); } }); for (const q of this.slits) q.m.setEnabled(tops[q.tower]! > q.y);
    // Gate leaves stand open; beams, wall-walk boards, a ladder and the crates.
    for (const k of [-1, 1]) if (up(k * (GATE.half - 0.4), 2, GATE.z)) { for (let i = 0; i < 5; i++) w.at(k * (GATEWAY.w / 2 + 0.05), 1.9, GATE.z + GATE.t / 2 + 0.24 + i * 0.27, 0, 0).box(0.09, 3.7, 0.255, 0.012).pop(); for (const y of [0.7, 1.9, 3.1]) m.at(k * (GATEWAY.w / 2 - 0.01), y, GATE.z + GATE.t / 2 + 0.8).box(0.03, 0.09, 1.3, 0.004).pop(); }
    for (let x = -9.4; x <= 9.5; x += 1.25) if (Math.abs(x) > GATE.half + 0.2 && up(x, WALL.h - 0.55, WALL.z)) w.at(x, WALL.h - 0.55, WALL.z - WALL.t / 2 - 0.12).box(0.14, 0.14, 0.62, 0.015).pop();
    for (const x of [-4.9, -3.1, -1.2, 0.7, 2.5]) if (up(x, 9.6, KEEP.z - KEEP.d / 2 + 0.2)) w.at(x, 9.6, KEEP.z - KEEP.d / 2 - 0.12).box(0.14, 0.14, 0.62, 0.015).pop();
    if (up(6, 5.7, WALL.z)) { const lz = WALL.z - WALL.t / 2 - 0.16; for (const k of [-0.26, 0.26]) w.at(6 + k, 3.1, lz - 0.16, 0.035).box(0.07, 6.7, 0.07, 0.01).pop(); for (let i = 0; i < 17; i++) w.at(6, 0.2 + i * 0.38, lz - 0.27 + i * 0.0133).box(0.56, 0.05, 0.05, 0.01).pop(); }
    CRATES.forEach((c, i) => { if (!BLOCKS[BLOCKS.length - CRATES.length + i]!.gone) this.crate(w, m, c.x, c.y, c.z, c.w); });
    // Lamps either side of the gate and in the windows' shade.
    for (const x of [-2.1, 2.1]) if (up(x, 3.1, GATE.z)) { m.at(x, 3.05, GATE.z - GATE.t / 2 - 0.2).tube([[0, -0.3, 0.2], [0, 0, 0], [0, 0.08, 0]], 0.02, 6).pop(); m.at(x, 3.2, GATE.z - GATE.t / 2 - 0.2, -Math.PI / 2).lathe([[-0.1, 0.03], [-0.06, 0.1], [0.08, 0.14], [0.09, 0.12], [-0.02, 0.05]], 12).pop(); glow.at(x, 3.26, GATE.z - GATE.t / 2 - 0.2, -Math.PI / 2).lathe([[-0.04, 0], [0, 0.085], [0.1, 0.07], [0.26, 0.012], [0.3, 0]], 10).pop(); }
    if (!w.empty) this.trim.push(this.keep(w, 'fortWood', this.wood)); if (!m.empty) this.trim.push(this.keep(m, 'fortIron', this.iron)); if (!glow.empty) this.trim.push(this.keep(glow, 'fortFlame', this.flame, false)); for (const x of this.trim) { this.still(x); this.onMesh?.(x, true); }
    // The rooms behind go with the wall that hid them.
    this.shades.forEach((m, i) => m.setEnabled(i === 1 ? up(0, 5, GATE.z) : up(i ? 6 : -6, 5.2, WALL.z)));
    this.cloths.forEach((c) => c.setEnabled(up(c.position.x, 7.4, GATE.z)));
  }
  private lose(m: Mesh) { this.onMesh?.(m, false); const i = this.casters.indexOf(m); if (i >= 0) this.casters.splice(i, 1); m.dispose(); }
  private still(m: Mesh) { m.unfreezeWorldMatrix(); m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
  private draw(part: number) {
    const old = this.parts.get(part); if (old) { this.all.splice(this.all.indexOf(old), 1); this.lose(old); this.parts.delete(part); } const g = new Geo(1, 32); this.masonry(g, part); if (g.empty) return; const m = this.keep(g, 'fortPart', this.stone); this.parts.set(part, m); this.still(m); this.onMesh?.(m, true);
  }
  /** The first piece to go turns the one large mesh into its parts, so only what changes is drawn anew. */
  private split() { this.whole.setEnabled(false); this.onMesh?.(this.whole, false); for (let i = 0; i < 6; i++) this.draw(i); }
  /** Rubble under what fell: position on the ground in world space. */
  heap(c: Cell | { x: number; y: number; z: number }, k: number) {
    const p = fortWorld(c.x, c.z), y = fortFloor(p.x, this.base + c.y - 0.6, p.z, currentLand()), g = Number.isFinite(y) ? y : this.base; if (this.piles.some((q) => q.isEnabled() && Math.hypot(q.position.x - p.x, q.position.z - p.z) < 1 && Math.abs(q.position.y - g) < 0.7)) return; const n = this.pile++ % PILES; let m = this.piles[n]; if (!m) { m = this.heaps[n % 3]!.createInstance('heap'); m.isPickable = false; this.piles[n] = m; } m.setEnabled(true); m.position.set(p.x, g, p.z); m.rotation.y = n * 2.1; m.scaling.set(k, k * 0.85, k);
  }
  reset() { if (this.breach.hurt) { this.breach.reset(); this.clean(); } else this.breach.reset(); }
  private clean() { for (const m of this.parts.values()) { this.all.splice(this.all.indexOf(m), 1); this.lose(m); } this.parts.clear(); for (const p of this.piles) p.setEnabled(false); if (!this.whole.isEnabled(false)) { this.whole.setEnabled(true); this.onMesh?.(this.whole, true); } this.dress(); this.trimmed = true; }
  private get base() { return fortBase(currentLand()); }
  private keep(g: Geo, n: string, m: Material, cast = true) { const x = g.mesh(n, this.scene, m as PBRMaterial); x.parent = this.root; x.receiveShadows = true; x.isPickable = false; this.all.push(x); if (cast) this.casters.push(x); return x; }
  /** Fills the corners above an opening, leaving a rounded head. Each side is its own piece. */
  private arch(g: Geo, o: Opening, z: number, t: number) {
    const top = o.y + o.h, w = o.w / 2; for (const k of [-1, 1]) { const p: P2[] = [[k * w, 0]]; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; p.push([k * w * Math.cos(a), -o.arch + o.arch * Math.sin(a) * 0.985]); } for (let i = 1; i < p.length - 1; i++) { const q = [p[0]!, p[i]!, p[i + 1]!]; g.at(o.x, top, z, 0, -Math.PI / 2).extrude(q, t).pop(); } }
  }
  private slit(x: number, y: number, z: number, a: number, m: PBRMaterial) { const g = new Geo(1).at(x, y, z, 0, a).box(0.2, 0.85, 0.1).pop(); return this.keep(g, 'fortSlit', m, false); }
  private crate(w: Geo, m: Geo, x: number, y: number, z: number, s: number) {
    w.at(x, y, z); const h = s / 2; w.box(s * 0.94, s * 0.94, s * 0.94); for (const k of [-1, 1]) { for (const y2 of [-1, 1]) { w.at(0, y2 * (h - 0.06), k * h * 0.97).box(s, 0.12, 0.05, 0.008).pop(); w.at(k * h * 0.97, y2 * (h - 0.06), 0).box(0.05, 0.12, s, 0.008).pop(); } for (const x2 of [-1, 1]) w.at(x2 * (h - 0.06), 0, k * h * 0.97).box(0.12, s, 0.052, 0.008).pop(); w.at(0, 0, k * h * 0.96, 0, 0, 0.75).box(0.1, s * 1.15, 0.03, 0.006).pop(); } w.pop();
    for (const k of [-1, 1]) m.at(x + k * (h - 0.06), y + h - 0.06, z - h - 0.03).box(0.05, 0.05, 0.02, 0.004).pop();
  }
  /** A filled sack, slumped to one side and tied at the neck. */
  private sack(g: Geo, x: number, z: number, r: number, a: number) { g.at(x, 0, z, 0, a).at(0, 0, 0, -Math.PI / 2 + 0.1).lathe([[-0.03, 0], [-0.02, r * 0.8], [r * 0.25, r * 1.02], [r * 0.8, r * 0.92], [r * 1.25, r * 0.55], [r * 1.5, r * 0.2], [r * 1.6, r * 0.17], [r * 1.85, r * 0.34], [r * 1.86, 0]], 18).pop().pop(); }
  /** Long cloths hanging on the front wall; they stir in the wind. */
  private banners(lib: MaterialLibrary) {
    const red = lib.scanned('fabric', 1.2, '#8c2f22', 'banner'), green = lib.scanned('fabric', 1.2, '#23635a', 'banner2'); red.backFaceCulling = green.backFaceCulling = false;
    [[-2.05, 7.6, GATE.z - GATE.t / 2 - 0.1, 3.3], [2.05, 7.6, GATE.z - GATE.t / 2 - 0.1, 3.3], [KEEP.x - 1.6, 7.2, KEEP.z - KEEP.d / 2 - 0.12, 0], [KEEP.x + 1.6, 7.2, KEEP.z - KEEP.d / 2 - 0.12, 0]].forEach(([x, y, z, len], i) => { if (!len) return; const W = 0.95, n = 10, g = new Geo(1, 60); for (let j = 0; j < n; j++) { const a = -(j / n) * len, b = -((j + 1) / n) * len, c = (v: number) => (v < -len * 0.86 ? 1 - ((-v - len * 0.86) / (len * 0.14)) : 1); g.quad([-W / 2 * c(a), a, 0], [W / 2 * c(a), a, 0], [W / 2 * c(b), b, 0], [-W / 2 * c(b), b, 0]); } const m = this.keep(g, 'fortBanner', i % 2 ? green : red); m.position.set(x!, y!, z!); this.cloths.push(m); });
  }
  /** Shows the fort where the land has one, at the height of its terrace. */
  settle() { this.reset(); const on = this.base > 0; this.root.position.y = this.base; this.root.setEnabled(on); this.root.computeWorldMatrix(true); for (const m of this.all) if (!this.cloths.includes(m)) { m.unfreezeWorldMatrix(); m.computeWorldMatrix(true); m.freezeWorldMatrix(); } }
  update(dt: number, wind: number, night: number) {
    if (!this.root.isEnabled()) return; this.t += dt; const B = this.breach; B.update(dt);
    if (B.dirty.size && (this.wait -= dt) <= 0) { this.wait = 0.05; this.trimmed = false; if (!this.parts.size && this.whole.isEnabled(false) && [...B.dirty].some((i) => i >= 0)) { this.split(); B.dirty.clear(); } else { const i = [...B.dirty][0]!; B.dirty.delete(i); if (i >= 0) this.draw(i); else { this.dress(); this.trimmed = true; } } } else if (!this.trimmed && !B.dirty.size && (this.wait -= dt) <= (B.busy ? -0.35 : 0)) { this.dress(); this.trimmed = true; }
    this.cloths.forEach((m, i) => { m.rotation.x = 0.03 + Math.min(0.24, wind * 0.018) * (0.6 + 0.4 * Math.sin(this.t * (1.7 + i * 0.3) + i * 2)); m.rotation.z = 0.02 * Math.sin(this.t * 1.2 + i); });
    this.flame.emissiveIntensity = (0.6 + 2.6 * night) * (0.86 + 0.14 * Math.sin(this.t * 17) * Math.sin(this.t * 7.3));
  }
}
