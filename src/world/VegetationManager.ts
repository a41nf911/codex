import {
  Color3, LoadAssetContainerAsync, MaterialPluginBase, Matrix, Mesh, PBRMaterial, Quaternion, Scene, ShaderLanguage, StandardMaterial, Vector3, VertexData,
  type AbstractMesh, type BaseTexture, type MaterialDefines, type UniformBuffer,
} from '../engine/babylon';
import { RockField } from './RockField';
import { noiseTexture } from './noiseTexture';
import { modelUrl } from '../core/device';
import { Rng, Noise2 } from '../core/rng';
import { currentLand, terrainHeight, terrainNormal } from '../sim/terrain';
import { FORT, FORT_YAW, fortBase, fortLocal } from '../sim/castle';
import { peakPlaces } from '../targets/PropField';
import type { QualitySettings } from '../graphics/quality';

/** Shared wind state; one object read by every swaying material. */
export const windUniform = { x: 0, z: 0, time: 0 };

class SwayPlugin extends MaterialPluginBase {
  constructor(m: PBRMaterial, private stiffness: number) { super(m, 'Sway', 210, { SWAY: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'SwayPlugin'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).SWAY = true; }
  override getUniforms() { return { ubo: [{ name: 'uSway', size: 4, type: 'vec4' }], vertex: '#ifdef SWAY\nuniform vec4 uSway;\n#endif' }; }
  override bindForSubMesh(u: UniformBuffer) { u.updateFloat4('uSway', windUniform.x, windUniform.z, windUniform.time, this.stiffness); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type !== 'vertex') return null;
    return {
      CUSTOM_VERTEX_UPDATE_WORLDPOS: /* glsl */ `
{ float hg=max(0.0,positionUpdated.y)*length(finalWorld[1].xyz); float ph=dot(finalWorld[3].xz,vec2(0.13,0.17)); float t=uSway.z;
  float amt=(0.55+0.35*sin(t*1.6+ph)+0.22*sin(t*4.1+ph*3.1+positionUpdated.x*5.0)+0.1*sin(t*9.0+positionUpdated.z*9.0+ph))*pow(hg,1.35)*uSway.w;
  worldPos.xz+=uSway.xy*amt; worldPos.y-=length(uSway.xy)*amt*0.18; }`,
    };
  }
}

/** Rocks take the colour of the land they lie on, collect dust on top, and darken towards the soil. */
class RockPlugin extends MaterialPluginBase {
  constructor(m: PBRMaterial, private noise: BaseTexture) { super(m, 'Rock', 205, { LANDROCK: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'RockPlugin'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).LANDROCK = true; }
  override isReadyForSubMesh() { return this.noise.isReady(); }
  override getSamplers(s: string[]) { s.push('tRockNz'); }
  override getUniforms() { return { ubo: [{ name: 'uRock', size: 4, type: 'vec4' }, { name: 'uRockDust', size: 4, type: 'vec4' }], fragment: '#ifdef LANDROCK\nuniform vec4 uRock;\nuniform vec4 uRockDust;\n#endif' }; }
  override bindForSubMesh(u: UniformBuffer) { const r = rockLook; u.updateFloat4('uRock', r.r, r.g, r.b, r.keep); u.updateFloat4('uRockDust', r.dust[0], r.dust[1], r.dust[2], r.cover); u.setTexture('tRockNz', this.noise); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'varying vec2 vRock;', CUSTOM_VERTEX_MAIN_END: 'vRock=vec2((worldPos.y-finalWorld[3].y)/max(0.05,length(finalWorld[1].xyz)),fract(finalWorld[3].x*0.37+finalWorld[3].z*0.71));' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec2 vRock;\nuniform sampler2D tRockNz;\nfloat gRockOcc=1.0;',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
{ float g=dot(surfaceAlbedo,vec3(0.333)); vec3 c=mix(g*uRock.rgb,surfaceAlbedo,uRock.w)*(0.78+0.44*vRock.y);
  float n=texture2D(tRockNz,vPositionW.xz*0.03+vPositionW.y*0.021).b; float base=1.0-smoothstep(0.16,0.42,vRock.x+(n-0.5)*0.3);
  float dust=clamp(smoothstep(0.62,0.95,normalW.y+(n-0.5)*0.5)*0.55+base*0.8,0.0,1.0)*uRockDust.w; surfaceAlbedo=mix(c,uRockDust.rgb*(0.75+0.5*n),dust); gRockOcc=mix(1.0,0.45,base); }`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: '#ifdef REFLECTION\nfinalIrradiance*=gRockOcc;\n#endif',
    };
  }
}
/** Tint of bare rock, how much of the scan's own colour stays, and the dust that settles on it. */
const rockLook = { r: 1, g: 1, b: 1, keep: 1, dust: [0.3, 0.24, 0.16] as [number, number, number], cover: 0 };

interface Variant { lods: [Mesh[], Mesh[]] }
interface Item { variant: number; m: Matrix; x: number; z: number }

/** Scatters scanned rocks and plants with instancing, grouped so that off-screen groups are culled. */
export class VegetationManager {
  readonly casters: AbstractMesh[] = []; readonly rocks = new RockField(); /** Leafy crowns: centre and radius. */ readonly crowns: { x: number; y: number; z: number; r: number }[] = [];
  private models = new Map<string, Variant[]>();
  private groups: Mesh[] = [];
  constructor(private scene: Scene) {}

  static readonly FILES = ['boulder_a', 'boulder_b', 'boulder_c', 'cliff_a', 'cliff_b', 'stones', 'bush_low', 'grass_dry', 'shrub_green', 'tree'] as const;

  async load(file: (typeof VegetationManager.FILES)[number]): Promise<void> {
    const url = modelUrl(file); let source = url;
    if (__PREVIEW__) { const r = await fetch(`${url}.json`); if (!r.ok) throw new Error(`${file}: ${r.status}`); source = `data:;base64,${((await r.json()) as { glb: string }).glb}`; }
    const c = await LoadAssetContainerAsync(source, this.scene, { pluginExtension: '.glb' });
    c.addAllToScene();
    const byNode = new Map<string, Mesh[]>();
    for (const m of c.meshes) {
      if (!(m instanceof Mesh) || !m.getTotalVertices()) continue;
      const name = m.name.replace(/_primitive\d+$/, ''); let l = byNode.get(name); if (!l) byNode.set(name, l = []); l.push(m);
    }
    const variants: Variant[] = [];
    for (const [name, meshes] of byNode) {
      for (const m of meshes) {
        m.computeWorldMatrix(true); const w = m.getWorldMatrix().clone(); m.setParent(null);
        m.position.setAll(0); m.rotationQuaternion = null; m.rotation.setAll(0); m.scaling.setAll(1); m.bakeTransformIntoVertices(w);
        const mat = m.material as PBRMaterial; m.isPickable = false; m.setEnabled(false);
        const stiff = { grass_dry: 0.055, bush_low: 0.022, shrub_green: 0.012, tree: 0.0032 }[file as string];
        if (/^(boulder|cliff|stones)/.test(file) && !mat.pluginManager?.getPlugin('Rock')) { new RockPlugin(mat, noiseTexture(this.scene)); if (mat.albedoTexture) mat.albedoTexture.anisotropicFilteringLevel = 4; }
        if (stiff && !mat.pluginManager?.getPlugin('Sway')) { new SwayPlugin(mat, stiff); mat.environmentIntensity = 1; mat.specularIntensity = 0.35; mat.roughness = 1; if (mat.albedoTexture) mat.albedoTexture.anisotropicFilteringLevel = 4; }
      }
      const lod = name.endsWith('_L1') ? 1 : 0, base = name.replace(/_L[01]$/, '');
      let v = variants.find((x) => (x as Variant & { base: string }).base === base);
      if (!v) { v = { lods: [[], []], base } as unknown as Variant; variants.push(v); }
      v.lods[lod] = meshes;
    }
    for (const n of c.transformNodes) n.dispose(); c.meshes.find((m) => m.name === '__root__')?.dispose(true);
    this.models.set(file, variants);
  }

  /** Leaf colours follow the land: dusty in the mountains and desert, fresh green in the monsoon hills. */
  private tint(land: number) {
    Object.assign(rockLook, land === 0 || land === 6 ? { r: 1.12, g: 0.98, b: 0.82, keep: 0.3, cover: 0.8, dust: [0.33, 0.26, 0.18] } : { r: 1, g: 1, b: 1, keep: 1, cover: 0 });
    const set = (f: string, r: number, g: number, b: number) => { for (const v of this.models.get(f) ?? []) for (const m of [...v.lods[0], ...v.lods[1]]) (m.material as PBRMaterial).albedoColor.set(r, g, b); };
    if (land === 2) { set('grass_dry', 0.42, 0.72, 0.2); set('bush_low', 0.55, 0.9, 0.4); set('shrub_green', 0.7, 1, 0.55); set('tree', 0.62, 0.92, 0.5); } else if (land === 3) { set('grass_dry', 0.62, 0.85, 0.36); set('bush_low', 0.62, 0.85, 0.5); set('shrub_green', 0.85, 0.9, 0.72); set('tree', 0.5, 0.72, 0.52); } else { set('grass_dry', 1.5, 1.32, 1); set('bush_low', 1.9, 2.1, 1.35); set('shrub_green', 1.15, 1.1, 0.95); set('tree', 0.92, 0.96, 0.8); }
  }
  /** Soft dark patches where trunks, bushes and rocks meet the soil, all drawn in one call. */
  private contact(items: Map<string, Item[]>) {
    const SIZE: Record<string, [number, number]> = { boulder_a: [1.1, 0.6], boulder_b: [1.1, 0.6], boulder_c: [1.1, 0.6], bush_low: [0.42, 0.5], shrub_green: [0.75, 0.6], tree: [0.62, 0.85] };
    const pos: number[] = [], col: number[] = [], idx: number[] = [], RING = 8;
    for (const [f, list] of items) { const k = SIZE[f]; if (!k) continue; for (const it of list) {
      if (it.z > 150 || terrainNormal(it.x, it.z, 1.5).y < 0.93) continue; const s = Math.hypot(it.m.m[0]!, it.m.m[1]!, it.m.m[2]!), r = k[0] * s, base = pos.length / 3;
      pos.push(it.x, terrainHeight(it.x, it.z) + 0.02, it.z); col.push(0, 0, 0, k[1]);
      for (const [q, a] of [[0.55, 0.55], [1.15, 0]] as const) for (let i = 0; i < RING; i++) { const t = (i / RING) * Math.PI * 2, x = it.x + Math.cos(t) * r * q, z = it.z + Math.sin(t) * r * q; pos.push(x, terrainHeight(x, z) + 0.02, z); col.push(0, 0, 0, k[1] * a); }
      for (let i = 0; i < RING; i++) { const j = (i + 1) % RING, a = base + 1 + i, b = base + 1 + j, c = a + RING, d = b + RING; idx.push(base, a, b, a, c, b, b, c, d); }
    } }
    if (!idx.length) return;
    const m = new Mesh('contact', this.scene), v = new VertexData(); v.positions = pos; v.colors = col; v.indices = idx; v.applyToMesh(m); m.hasVertexAlpha = true; m.isPickable = false; m.freezeWorldMatrix();
    if (!this.contactMat) { const c = (this.contactMat = new StandardMaterial('contact', this.scene)); c.disableLighting = true; c.emissiveColor = Color3.Black(); c.specularColor = Color3.Black(); c.zOffset = -2; c.backFaceCulling = false; c.disableDepthWrite = true; c.alpha = 0.999; }
    m.material = this.contactMat; this.groups.push(m);
  }
  private contactMat: StandardMaterial | null = null;
  scatter(q: QualitySettings) {
    for (const g of this.groups) g.dispose(false, false);
    this.groups = []; this.casters.length = 0; this.rocks.clear(); this.crowns.length = 0;
    const land = currentLand(), sand = land === 1, green = land === 2, terrace = land === 3, built = land === 4 || land === 5, high = land === 6; this.tint(land); const rng = new Rng(90210), patch = new Noise2(55), items = new Map<string, Item[]>();
    const put = (f: string, x: number, z: number, s: number, o: { sink?: number; /** Footprint radius: on a slope the piece is lowered so that its downhill side still meets the soil. */ reach?: number; align?: number; sy?: number; turn?: number } = {}) => {
      const n = terrainNormal(x, z), k = o.align ?? 0; const up = new Vector3(n.x * k, 1 - k + n.y * k, n.z * k).normalize();
      const yaw = Quaternion.RotationAxis(Vector3.UpReadOnly, o.turn ?? rng.range(0, 6.283)); const tilt = new Quaternion(); Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, up, tilt);
      const m = Matrix.Compose(new Vector3(s, s * (o.sy ?? 1), s), tilt.multiply(yaw), new Vector3(x, terrainHeight(x, z) - ((o.sink ?? 0) + (o.reach ?? 0) * (1 - k) * (Math.sqrt(1 - n.y * n.y) / n.y)) * s, z));
      if (inFort(x, z) || (screens.test(f) && beforeFort(x, z))) return; let l = items.get(f); if (!l) items.set(f, l = []); l.push({ variant: rng.int(this.models.get(f)?.length ?? 1), m, x, z });
    };
    // The fort stays clear, and nothing tall grows between it and the firing line.
    const fort = fortBase(land) > 0, screens = /^(tree|shrub|boulder|cliff)/, inFort = (x: number, z: number) => { if (!fort) return false; const p = fortLocal(x, z); return Math.abs(p.x) < 17 && p.z > -15 && p.z < 9.5; }, beforeFort = (x: number, z: number) => fort && z > 8 && z < FORT.z && Math.abs(Math.atan2(x, z) - FORT_YAW) < 0.17;
    const lane = (x: number, z: number) => high ? Math.hypot(x, z) < 12 || z > 150 : Math.abs(x) < 20.5 && z > -9 && z < 322;
    const slope = (x: number, z: number) => 1 - terrainNormal(x, z, 1.5).y;

    // Stratified outcrops that frame the valley.
    if (!land) for (const [x, z, s, f, t] of [[-41, 62, 1.15, 'cliff_a', 1.35], [45, 118, 1.4, 'cliff_a', -1.75], [-50, 182, 1.7, 'cliff_a', 1.2], [52, 226, 1.6, 'cliff_b', -1.2], [-37, 24, 1.3, 'cliff_b', 1.7], [40, 47, 1.5, 'cliff_b', -1.5], [-28, 342, 2.2, 'cliff_a', 0.2], [31, 348, 2.4, 'cliff_a', -0.2], [6, 357, 2.1, 'cliff_b', 0.1]] as const)
      put(f, x, z, s, { sink: 1.9, align: 0.7, turn: t, reach: 2.8 });
    for (let i = 0; i < (sand || built ? 0 : high ? 420 : green ? 420 : terrace ? 380 : 1500) * q.vegetation; i++) {
      const x = rng.range(-135, 135), z = rng.range(-60, 420), big = rng.next(); if (lane(x, z)) continue;
      if (Math.hypot(x, z) < 11) continue; if (rng.next() > 0.25 + slope(x, z) * 2.4) continue;
      put(['boulder_a', 'boulder_b', 'boulder_c'][rng.int(3)]!, x, z, big > 0.93 && !terrace ? rng.range(1.6, 3) : rng.range(0.35, 1.25), { sink: 0.22, align: 0.6, reach: 1.25 });
    }
    for (let i = 0; i < (built ? 0 : high ? 1500 : sand ? 700 : green ? 1800 : 5200) * q.vegetation; i++) {
      const x = rng.gauss() * 26, z = high ? rng.range(-20, 20) : rng.range(-20, 320); if (Math.abs(x) < 6 && z > -5 && z < 8) continue;
      if (patch.at(x * 0.09, z * 0.09) < -0.05) continue;
      put('stones', x, z, rng.range(0.8, 3) * (rng.next() > 0.94 ? 2.2 : 1), { sink: 0.012, align: 0.9 });
    }
    for (let i = 0; i < (built ? 0 : sand ? 2600 : high ? 2400 : green || terrace ? 24000 : 15000) * q.grass; i++) {
      const x = rng.gauss() * 34, z = high ? rng.range(-28, 20) : rng.range(-28, 330), near = lane(x, z);
      if (patch.fbm(x * 0.055, z * 0.055, 2) < (green ? -0.4 : sand ? 0.12 : near ? -0.06 : -0.16) || slope(x, z) > 0.3) continue;
      if (Math.abs(x) < 6 && z > -5 && z < 7) continue;
      // Fewer, larger tufts with distance: at range the ground texture carries the detail.
      const keep = z < 42 ? 1 : z < 100 ? 0.42 : 0.16; if (rng.next() > keep) continue;
      put('grass_dry', x, z, (near ? rng.range(0.9, 1.5) : rng.range(1.6, 3.2)) * (keep < 0.2 ? 1.35 : 1), { align: 0.4 });
    }
    for (let i = 0; i < (built ? 0 : high ? 500 : sand ? 260 : green ? 4200 : terrace ? 3600 : 2600) * q.vegetation; i++) {
      const x = rng.range(-120, 120), z = rng.range(-45, 400); if (lane(x, z) || slope(x, z) > 0.42 || patch.at(x * 0.03 + 9, z * 0.03) < -0.1) continue;
      if (z > 150 && rng.next() < 0.45) continue;
      if (rng.next() < (green || terrace ? 0.45 : 0.78)) put('bush_low', x, z, rng.range(1.6, 3.4)); else put('shrub_green', x, z, rng.range(0.7, 1.5));
    }
    if (green || terrace) for (let i = 0, k = 0; i < 900 && k < 110 * Math.max(0.5, q.vegetation); i++) { const x = rng.range(-150, 150), z = rng.range(-50, 430), s = rng.range(1.5, 2.5); if (Math.abs(x) < 31 && z < 345) continue; if (slope(x, z) > 0.3 || patch.at(x * 0.02 - 4, z * 0.02) < 0.02) continue; k++; put('tree', x, z, s, { sink: 0.05 }); if (z < 340) if (!inFort(x, z) && !beforeFort(x, z)) this.crowns.push({ x, y: terrainHeight(x, z) + 2.1 * s, z, r: 1.35 * s }); }
    if (!built) for (const [x, z, s] of [[-11.5, 9, 1.5], [14.5, 17, 1.7], [-24, 47, 1.75], [25, 78, 1.6], [-26, 104, 1.9], [24.5, 140, 1.8], [-25, 168, 1.6], [27, 205, 2.0], [-27, 262, 1.9], [26, 286, 1.7], [17, -13, 1.8], [-19, -10, 1.6], [31, 30, 1.5]] as const)
      { if (high && z > 5) continue; put('tree', x, z, s, { sink: 0.05 }); if (!inFort(x, z) && !beforeFort(x, z)) this.crowns.push({ x, y: terrainHeight(x, z) + 2.1 * s, z, r: 1.35 * s }); }

    // Across the gorge: large blocks on the steep parts and trees on the lower ledges, never in front of anything that can be hit.
    if (high) {
      const p = peakPlaces(), keep = [...p.big, ...p.small]; for (let i = 0; i < 900 * Math.max(0.45, q.vegetation); i++) {
        const a = rng.range(-0.75, 0.75), d = rng.range(400, 1150), x = Math.sin(a) * d, z = Math.cos(a) * d, k = slope(x, z), tree = d < 800 && k < 0.16 && rng.next() < 0.3; if ((!tree && k < 0.2) || keep.some((o) => { const e = Math.hypot(o.x, o.z); return d < e + 12 && Math.abs(Math.atan2(o.x, o.z) - a) < 9 / d + (o.s * 0.5) / e; })) continue;
        if (tree) put('tree', x, z, rng.range(1.7, 3), { sink: 0.05 }); else put(['boulder_a', 'boulder_b', 'boulder_c'][rng.int(3)]!, x, z, rng.range(1.6, 5) * (d / 800), { sink: 0.35, align: 0.6, reach: 1.2 });
      }
    }
    // Broken rock gathers where the slopes meet the floor.
    if (!land) for (let i = 0; i < 1500 * q.vegetation; i++) {
      const z = rng.range(-30, 335), side = rng.next() < 0.5 ? -1 : 1; let x = 21; while (x < 60 && slope(side * x, z) < 0.035) x += 1.5;
      x = side * (x + rng.gauss() * 2.6 - 0.5); if (lane(x, z) && Math.abs(x) < 18) continue; const s = rng.next();
      if (s > 0.86) put(['boulder_a', 'boulder_b', 'boulder_c'][rng.int(3)]!, x, z, rng.range(0.25, 0.85), { sink: 0.42, align: 0.5, reach: 1 }); else put('stones', x, z, rng.range(1.6, 5.5), { sink: 0.012, align: 0.9 });
    }
    for (const [f, list] of items) if (/^(boulder|cliff)/.test(f)) for (const it of list) { const v = this.models.get(f)?.[it.variant]; for (const m of v ? (v.lods[1].length ? v.lods[1] : v.lods[0]) : []) this.rocks.add(m, it.m, Math.hypot(it.m.m[0]!, it.m.m[1]!, it.m.m[2]!)); }
    this.contact(items);
    // Build instance groups: bands down range, detailed models only near the firing line.
    for (const [f, list] of items) {
      const cells = new Map<string, Item[]>();
      for (const it of list) { const reach = f === 'grass_dry' ? 13 : f === 'shrub_green' ? 24 : 34, near = it.z < reach && it.z > -reach && Math.abs(it.x) < reach * 1.2, key = `${it.variant}|${near ? 'n' : Math.floor((it.z + 60) / 85)}|${near ? 0 : it.x < 0 ? 'l' : 'r'}`; let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(it); }
      for (const [key, c] of cells) {
        const near = key.includes('|n|'), v = this.models.get(f)?.[c[0]!.variant]; if (!v) continue;
        const cliff = f.startsWith('cliff'), fine = q.highModels && (near || cliff || (f === 'tree' && c[0]!.z < 80)) ? 0 : 1, src = v.lods[fine]!.length ? v.lods[fine]! : v.lods[1 - fine]!;
        const buf = new Float32Array(c.length * 16); c.forEach((it, i) => it.m.copyToArray(buf, i * 16));
        for (const s of src) {
          const g = s.clone(`${f}:${key}`, null, true)!; g.makeGeometryUnique(); g.setEnabled(true); g.isPickable = false; g.receiveShadows = f !== 'grass_dry' || near;
          g.thinInstanceSetBuffer('matrix', buf, 16, true); g.thinInstanceRefreshBoundingInfo(); g.freezeWorldMatrix(); g.doNotSyncBoundingInfo = true;
          this.groups.push(g);
          if (f !== 'grass_dry' && f !== 'stones' && (near || f === 'tree' || cliff)) this.casters.push(g);
        }
      }
    }
  }
}
