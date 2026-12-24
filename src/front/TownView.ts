import { Color3, Mesh, PBRMaterial, Texture, type Material, type Scene } from '../engine/babylon';
import { mobile, textureUrl } from '../core/device';
import { backdrop, Buf, CHUNKS, chunkOf, groundMesh, sheetChunk, sheetMesh, skinName, trim, tunnelMesh, type Bufs, type Skin } from './build';
import { DugSkin, GroundSkin } from './light';
import { propMesh } from './props';
import type { Town } from './plan';

/** Draws the town and the tunnels: a dozen blocks, each one mesh per material, redrawn when something in it breaks. */
export class TownView {
  readonly casters: Mesh[] = []; private parts: Map<string, Bufs>[] = Array.from({ length: CHUNKS }, () => new Map()); private meshes = new Map<string, Mesh>(); private mats = new Map<Skin, Material>(); private dirty = new Set<number>(); private below: Mesh[] = []; private over: Mesh[] = []; corners = 0;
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
    const T = this.town, sheets = T.plan.sheets; for (let i = 0; i < sheets.length; i++) { this.parts[sheetChunk(sheets[i]!)]!.set(`s${i}`, sheetMesh(T, i, sheets[i]!)); if (i % 12 === 11) await step(0.5 * (i / sheets.length)); }
    trim(T).forEach((b, i) => this.parts[i]!.set('trim', b)); await step(0.62); groundMesh(T).forEach((b, i) => this.parts[i]!.set('ground', b)); await step(0.75);
    T.plan.props.forEach((p, i) => { if (p.y > -1) this.parts[chunkOf(p.x, p.z)]!.set(`p${i}`, propMesh(T, p, i)); }); await step(0.82); const low = tunnelMesh(); T.plan.props.forEach((p, i) => { if (p.y < -1) { const b = propMesh(T, p, i); for (const k of Object.keys(b) as Skin[]) (low[k] ??= new Buf()).add(b[k]!); } }); await step(0.94);
    this.below = this.make('low', low); this.over = this.make('far', backdrop()); for (const m of this.below) m.receiveShadows = true; for (let c = 0; c < CHUNKS; c++) this.redraw(c);
  }
  private make(tag: string, b: Bufs) { return (Object.keys(b) as Skin[]).filter((k) => b[k]!.i.length).map((k) => { const m = new Mesh(`${tag}:${k}`, this.scene); b[k]!.data().applyToMesh(m); m.material = this.material(k); m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; m.hasVertexAlpha = false; this.corners += b[k]!.p.length / 3; return m; }); }
  private redraw(c: number) {
    const all: Bufs = {}; for (const p of this.parts[c]!.values()) for (const k of Object.keys(p) as Skin[]) (all[k] ??= new Buf()).add(p[k]!);
    for (const k of Object.keys(all) as Skin[]) { const id = `${c}:${k}`, old = this.meshes.get(id); if (old) { all[k]!.data().applyToMesh(old, false); old.refreshBoundingInfo(); continue; } const m = this.make(String(c), { [k]: all[k]! })[0]; if (!m) continue; m.receiveShadows = true; this.meshes.set(id, m); this.casters.push(m); }
  }
  /** Draws a broken or repaired wall again. */
  sheet(i: number) { const s = this.town.plan.sheets[i]!, c = sheetChunk(s); this.parts[c]!.set(`s${i}`, sheetMesh(this.town, i, s)); this.dirty.add(c); }
  /** Takes away a crate, drum or sack wall that gave way, or puts it back. */
  prop(i: number, on: boolean) { const p = this.town.plan.props[i]!, c = chunkOf(p.x, p.z), id = `p${i}`; if (on === this.parts[c]!.has(id)) return; if (on) this.parts[c]!.set(id, propMesh(this.town, p, i)); else this.parts[c]!.delete(id); this.dirty.add(c); }
  /** One block a frame, so a big burst never costs more than a blink. */
  update(under: boolean) { for (const c of this.dirty) { this.dirty.delete(c); this.redraw(c); break; } void under; }
  flush() { for (const c of this.dirty) this.redraw(c); this.dirty.clear(); }
  /** From deep in the tunnels nothing above can be seen, and the other way round. */
  show(low: boolean, high: boolean) { for (const m of this.below) if (m.isEnabled() !== low) m.setEnabled(low); for (const m of [...this.meshes.values(), ...this.over]) if (m.isEnabled() !== high) m.setEnabled(high); }
}
