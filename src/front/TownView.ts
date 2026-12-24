import { Color3, Mesh, PBRMaterial, Texture, type Material, type Scene } from '../engine/babylon';
import { mobile, textureUrl } from '../core/device';
import { backdrop, Buf, CHUNKS, chunkOf, groundMesh, join, sheetChunk, sheetMesh, skinName, trim, tunnelMesh, type Bit, type Bufs, type Skin } from './build';
import { DugSkin, GroundSkin } from './light';
import { propMesh } from './props';
import type { Sheet, Town } from './plan';

/** A wall that is being broken is drawn by itself, so that only the wall is made anew and not the whole block. */
interface Hot { meshes: Map<Skin, Mesh>; stale: boolean; quiet: number; fine: boolean }
const HOT = mobile ? 14 : 26;
/** Draws the town and the tunnels: a dozen blocks, each one mesh per material, redrawn when something in it breaks. */
export class TownView {
  readonly casters: Mesh[] = []; private parts: Map<string, Bufs>[] = Array.from({ length: CHUNKS }, () => new Map()); private meshes = new Map<string, Mesh>(); private mats = new Map<Skin, Material>(); private dirty = new Set<number>(); private lit: Map<number, number>[] = []; private bits: Bit[] = []; private hot = new Map<number, Hot>(); private wide = false; private pause = 0; private below: Mesh[] = []; private over: Mesh[] = []; corners = 0;
  constructor(private scene: Scene, private town: Town) {}
  /** The scratched steel of the town, shared with the vehicles. */
  skin(s: Skin) { return this.material(s) as PBRMaterial; }
  private tex(n: string, gamma = true) { const t = new Texture(textureUrl(n), this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = mobile ? 4 : 8; t.gammaSpace = gamma; return t; }
  private material(s: Skin): Material {
    let m = this.mats.get(s) as PBRMaterial | undefined; if (m) return m; m = new PBRMaterial(skinName(s), this.scene); m.metallic = 0; m.roughness = 0.94; m.specularIntensity = 0.5; m.albedoColor = Color3.White();
    if (s === 'ground') new GroundSkin(m, { roadC: this.tex('road_c'), roadN: this.tex('road_n', false), mudC: this.tex('mud_c'), mudN: this.tex('mud_n', false), rubC: this.tex('rubble_c'), rubN: this.tex('rubble_n', false) });
    else if (s === 'dug') new DugSkin(m, this.tex('soil_c'), this.tex('soil_n', false)), (m.backFaceCulling = false);
    else if (s !== 'dark') { const f = s === 'sack' ? 'fabric' : s; m.albedoTexture = this.tex(`${f}_c`); m.bumpTexture = this.tex(`${f}_n`, false); if (s === 'rust' || s === 'armour') { m.metallic = 0.25; m.roughness = 0.72; } }
    this.mats.set(s, m); return m;
  }
  async build(step: (k: number) => Promise<unknown>) {
    const T = this.town, sheets = T.plan.sheets; for (let i = 0; i < sheets.length; i++) { this.parts[sheetChunk(sheets[i]!)]!.set(`s${i}`, sheetMesh(T, i, sheets[i]!, (this.lit[i] = new Map()))); if (i % 12 === 11) await step(0.5 * (i / sheets.length)); }
    const extra = trim(T); extra.out.forEach((b, i) => this.parts[i]!.set('trim', b)); this.bits = extra.bits; this.bits.forEach((b, i) => this.parts[b.c]!.set(`t${i}`, b.b)); await step(0.62); groundMesh(T).forEach((b, i) => this.parts[i]!.set('ground', b)); await step(0.75);
    T.plan.props.forEach((p, i) => { if (p.y > -1) this.parts[chunkOf(p.x, p.z)]!.set(`p${i}`, propMesh(T, p, i)); }); await step(0.82); const low = tunnelMesh(); T.plan.props.forEach((p, i) => { if (p.y < -1) { const b = propMesh(T, p, i); for (const k of Object.keys(b) as Skin[]) (low[k] ??= new Buf()).add(b[k]!); } }); await step(0.94);
    this.below = this.make('low', low); this.over = this.make('far', backdrop()); for (const m of this.below) m.receiveShadows = true; for (let c = 0; c < CHUNKS; c++) this.redraw(c);
  }
  private make(tag: string, b: Bufs) { return (Object.keys(b) as Skin[]).filter((k) => b[k]!.i.length).map((k) => { const m = new Mesh(`${tag}:${k}`, this.scene); b[k]!.data().applyToMesh(m); m.material = this.material(k); m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; m.hasVertexAlpha = false; this.corners += b[k]!.p.length / 3; return m; }); }
  /** One loose piece in the skins of the town, all of it in one skin. */
  model(name: string, b: Bufs): Mesh { const m = this.make(name, b)[0]!; m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false; return m; }
  private redraw(c: number) {
    const all = new Map<Skin, Buf[]>(); for (const p of this.parts[c]!.values()) for (const k of Object.keys(p) as Skin[]) { let l = all.get(k); if (!l) all.set(k, (l = [])); l.push(p[k]!); }
    for (const [k, l] of all) { const id = `${c}:${k}`, old = this.meshes.get(id); if (old) { join(l).applyToMesh(old, false); old.refreshBoundingInfo(); continue; } const one = new Buf(); for (const b of l) one.add(b); const m = this.make(String(c), { [k]: one })[0]; if (!m) continue; m.receiveShadows = true; this.meshes.set(id, m); this.casters.push(m); }
  }
  /** Tells the lights about a mesh made after the start. */
  onMesh: ((m: Mesh, on: boolean) => void) | null = null;
  /** Draws a broken or repaired wall again. */
  sheet(i: number) {
    let h = this.hot.get(i); if (!h) { this.hot.set(i, (h = { meshes: new Map(), stale: true, quiet: 0, fine: false })); } h.stale = true; h.quiet = 0; h.fine = false; const s = this.town.plan.sheets[i]!;
    this.bits.forEach((b, n) => { if (!b.on.some((o) => o[0] === i)) return; const id = `t${n}`, on = b.on.every(([q, k]) => this.town.plan.sheets[q]!.cell[k]), l = this.parts[b.c]!; if (on === l.has(id)) return; if (on) l.set(id, b.b); else { l.delete(id); this.onLoose?.(s, b); } this.dirty.add(b.c); });
  }
  /** Something fixed to a wall came down with it. */
  onLoose: ((s: Sheet, b: Bit) => void) | null = null;
  private paint(i: number, h: Hot, quick: boolean) {
    const s = this.town.plan.sheets[i]!, c = sheetChunk(s), b = sheetMesh(this.town, i, s, this.lit[i], quick), l = this.parts[c]!; if (l.delete(`s${i}`)) this.dirty.add(c); h.stale = false; h.fine = !quick;
    for (const [k, m] of h.meshes) if (!b[k]?.i.length) { this.onMesh?.(m, false); m.dispose(); h.meshes.delete(k); } for (const k of Object.keys(b) as Skin[]) { if (!b[k]!.i.length) continue; const old = h.meshes.get(k); if (old) { b[k]!.data().applyToMesh(old, false); old.refreshBoundingInfo(); old.setEnabled(!this.wide); continue; } const m = this.make(`s${i}`, { [k]: b[k]! })[0]!; m.receiveShadows = true; m.setEnabled(!this.wide); h.meshes.set(k, m); this.onMesh?.(m, true); }
  }
  /** Back into its block, once it has been left alone. */
  private cool(i: number, h: Hot) { const s = this.town.plan.sheets[i]!, c = sheetChunk(s); this.parts[c]!.set(`s${i}`, sheetMesh(this.town, i, s, this.lit[i])); for (const m of h.meshes.values()) { this.onMesh?.(m, false); m.dispose(); } this.hot.delete(i); this.dirty.add(c); }
  /** Takes away a crate, drum or sack wall that gave way, or puts it back. */
  prop(i: number, on: boolean) { const p = this.town.plan.props[i]!, c = chunkOf(p.x, p.z), id = `p${i}`; if (on === this.parts[c]!.has(id)) return; if (on) this.parts[c]!.set(id, propMesh(this.town, p, i)); else this.parts[c]!.delete(id); this.dirty.add(c); }
  /** One block or one wall a frame, so a big burst never costs more than a blink. */
  update(dt: number) {
    this.pause -= dt; let n = 1; for (const [i, h] of this.hot) { h.quiet += dt; if (h.stale && n > 0) { n--; this.paint(i, h, true); this.hot.delete(i); this.hot.set(i, h); } } if (n && !this.dirty.size && this.pause <= 0) for (const [i, h] of this.hot) if (!h.fine && h.quiet > 0.7) { this.paint(i, h, false); n = 0; this.pause = 0.12; break; }
    if (n && this.hot.size > HOT) for (const [i, h] of this.hot) if (h.quiet > 3) { this.cool(i, h); const c = sheetChunk(this.town.plan.sheets[i]!); this.dirty.delete(c); this.redraw(c); break; }
    if (n) for (const c of this.dirty) { this.dirty.delete(c); this.redraw(c); break; }
  }
  flush() { for (const [i, h] of [...this.hot]) this.cool(i, h); for (const c of this.dirty) this.redraw(c); this.dirty.clear(); }
  /** From deep in the tunnels nothing above can be seen, and the other way round. */
  show(low: boolean, high: boolean) { this.wide = !high; for (const h of this.hot.values()) for (const m of h.meshes.values()) if (m.isEnabled() === !high) m.setEnabled(high); for (const m of this.below) if (m.isEnabled() !== low) m.setEnabled(low); for (const m of [...this.meshes.values(), ...this.over]) if (m.isEnabled() !== high) m.setEnabled(high); }
}
