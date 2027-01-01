import { Bone, BoundingInfo, Color3, Material, MaterialPluginBase, Matrix, Mesh, PBRMaterial, Quaternion, Scene, ShaderLanguage, Skeleton, Texture, Vector3, VertexData, type BaseTexture, type MaterialDefines, type UniformBuffer } from '../engine/babylon';
import type { BonePose, P3 } from '../sim/pose';
import { mobile, textureUrl } from '../core/device';
import { noiseTexture } from './noiseTexture';
import { RELIEF_GLSL, skins } from './plates';

/** A sculpted body as stored in public/assets/models/beasts.json and people.json. */
export interface PackedBody { n: number; lo: P3; hi: P3; v: string; i: string; joints: P3[]; /** Steps in a picture coordinate. */ uvs?: number; /** A white spot in the picture. */ white?: [number, number] }
interface Raw { pos: Float32Array; nor: Float32Array; col: Float32Array; uv: Float32Array; bi: Float32Array; bw: Float32Array; tri: Uint32Array }
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function unpack(b: PackedBody): Raw {
  const d = new DataView(bytes(b.v).buffer), n = b.n, r: Raw = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 4), uv: new Float32Array(n * 2), bi: new Float32Array(n * 4), bw: new Float32Array(n * 4), tri: Uint32Array.from(new Uint16Array(bytes(b.i).buffer)) };
  for (let i = 0, o = 0; i < n; i++, o += 26) { for (let k = 0; k < 3; k++) { r.pos[i * 3 + k] = b.lo[k]! + (d.getUint16(o + k * 2, true) / 65535) * (b.hi[k]! - b.lo[k]!); r.nor[i * 3 + k] = d.getInt8(o + 6 + k) / 127; } for (let k = 0; k < 4; k++) { r.col[i * 4 + k] = d.getUint8(o + 10 + k) / 255; r.bi[i * 4 + k] = d.getUint8(o + 18 + k); r.bw[i * 4 + k] = d.getUint8(o + 22 + k) / 255; } for (let k = 0; k < 2; k++) r.uv[i * 2 + k] = d.getInt16(o + 14 + k * 2, true) / (b.uvs ?? 4096); }
  return r;
}
/** The same skin cut into closed loose parts, each moved only by its own bones. Cut faces are plain dark red. */
export function loosen(m: Raw, parts: readonly (readonly number[])[], white?: readonly [number, number]): Raw {
  const n = m.pos.length / 3, own = new Uint8Array(n), pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], bi: number[] = [], bw: number[] = [], tri: number[] = [];
  for (let i = 0; i < n; i++) { let best = -1; parts.forEach((l, p) => { let w = 0; for (let k = 0; k < 4; k++) if (l.includes(m.bi[i * 4 + k]!)) w += m.bw[i * 4 + k]!; if (w > best) { best = w; own[i] = p; } }); }
  // A dressed figure is made of many open pieces, split along the seams of its picture: only edges that the cut itself opens are closed.
  const one = Int32Array.from({ length: n }, (_, i) => i), open = new Set<string>(); if (white) { const seen = new Map<string, number>(); for (let i = 0; i < n; i++) { const k = `${m.pos[i * 3]!.toFixed(4)},${m.pos[i * 3 + 1]!.toFixed(4)},${m.pos[i * 3 + 2]!.toFixed(4)}`, q = seen.get(k); if (q === undefined) seen.set(k, i); else one[i] = q; } for (let t = 0; t < m.tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = one[m.tri[t + e]!]!, b = one[m.tri[t + ((e + 1) % 3)]!]!; if (!open.delete(`${b}:${a}`)) open.add(`${a}:${b}`); } for (let i = 0; i < n; i++) own[i] = own[one[i]!]!; }
  parts.forEach((bones, part) => {
    const map = new Map<number, number>(), rim = new Map<string, [number, number]>(), centre = [0, 0, 0]; let count = 0;
    const put = (i: number, at?: number[], face?: number[], dark = 1) => { for (let k = 0; k < 3; k++) { pos.push(at ? at[k]! : m.pos[i * 3 + k]!); nor.push(face ? face[k]! : m.nor[i * 3 + k]!); } if (face) col.push(0.35 * dark, 0.06 * dark, 0.045 * dark, 0); else col.push(...m.col.subarray(i * 4, i * 4 + 4)); if (face && white) uv.push(white[0], white[1]); else uv.push(m.uv[i * 2]!, m.uv[i * 2 + 1]!); let t = 0; const w = [0, 0, 0, 0], b = [0, 0, 0, 0]; for (let k = 0; k < 4; k++) if (bones.includes(m.bi[i * 4 + k]!)) { b[k] = m.bi[i * 4 + k]!; w[k] = m.bw[i * 4 + k]!; t += w[k]!; } if (t < 1e-4) { b[0] = bones[0]!; w[0] = t = 1; } for (let k = 0; k < 4; k++) { bi.push(b[k]!); bw.push(w[k]! / t); } return pos.length / 3 - 1; };
    for (let t = 0; t < m.tri.length; t += 3) { const T = [m.tri[t]!, m.tri[t + 1]!, m.tri[t + 2]!], c = T.map((i) => own[i]!); if ((c[1] === c[2] ? c[1] : c[0]) !== part) continue; for (const i of T) { if (!map.has(i)) { map.set(i, put(i)); for (let k = 0; k < 3; k++) centre[k]! += m.pos[i * 3 + k]!; count++; } tri.push(map.get(i)!); } for (let e = 0; e < 3; e++) { const a = one[T[e]!]!, b = one[T[(e + 1) % 3]!]!, back = `${b}:${a}`; if (!rim.delete(back)) rim.set(`${a}:${b}`, [a, b]); } } for (const k of open) rim.delete(k);
    // Each open edge loop is closed with a fan around its middle.
    const next = new Map<number, number[]>(); for (const [a, b] of rim.values()) { for (const [x, y] of [[a, b], [b, a]] as const) { let l = next.get(x); if (!l) next.set(x, (l = [])); l.push(y); } } const left = new Set(next.keys());
    while (left.size) {
      const loop = [left.values().next().value!]; left.delete(loop[0]!); for (let q = 0; q < loop.length; q++) for (const y of next.get(loop[q]!)!) if (left.delete(y)) loop.push(y); const c = [0, 1, 2].map((k) => loop.reduce((a, i) => a + m.pos[i * 3 + k]!, 0) / loop.length), d = c.map((x, k) => x - centre[k]! / count), l = Math.hypot(...d) || 1, face = d.map((x) => x / l), hub = put(loop[0]!, c.map((x, k) => x + face[k]! * 0.015), face), edge = new Map(loop.map((i) => [i, put(i, undefined, face, 0.7)]));
      for (const [a, b] of rim.values()) if (edge.has(a) && edge.has(b)) tri.push(edge.get(b)!, edge.get(a)!, hub);
    }
  });
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(col), uv: new Float32Array(uv), bi: new Float32Array(bi), bw: new Float32Array(bw), tri: new Uint32Array(tri) };
}
export function bodyMesh(name: string, scene: Scene, r: Raw, m: Material): Mesh {
  const x = new Mesh(name, scene), v = new VertexData(); v.positions = r.pos; v.normals = r.nor; v.colors = r.col; v.uvs = r.uv; v.indices = r.tri.map((_, i) => r.tri[i - (i % 3) + [0, 2, 1][i % 3]!]!); v.matricesIndices = r.bi; v.matricesWeights = r.bw; v.applyToMesh(x); x.material = m; x.hasVertexAlpha = false; x.numBoneInfluencers = 4; x.isPickable = false; x.isVisible = false; return x;
}

export type CoatKind = 'fur' | 'spots' | 'dots' | 'cloth' | 'weave' | 'camo';
/** Keffiyeh of the game's own defenders: a diamond lattice with a small lozenge in each cell and a barred edge, in teal on undyed cotton. */
const WEAVE = ` float kf=smoothstep(0.68,0.82,vCoat.z); if(kf>0.0){ vec2 kp=vec2(at.x+at.y,at.x-at.y)*26.0; vec2 kc=abs(fract(kp)-0.5); float net=smoothstep(0.36,0.42,max(kc.x,kc.y)); float dot4=1.0-smoothstep(0.1,0.16,kc.x+kc.y); float bar=smoothstep(0.55,0.75,sin(at.y*34.0+sin(at.x*9.0)*0.6))*step(0.86,fract(at.y*3.1+0.2)); float ink=clamp(max(net*0.85,dot4)+bar,0.0,1.0); surfaceAlbedo=mix(surfaceAlbedo,surfaceAlbedo*vec3(0.09,0.3,0.29),ink*kf*0.92); }`;
/** Broken blotches of the invented army: two tones over the plain cloth, belonging to no real uniform. */
const CAMO = ' float c1=smoothstep(0.5,0.54,texture2D(tCoat,at*vec2(0.21,0.13)).r); float c2=smoothstep(0.6,0.63,texture2D(tCoat,at*vec2(0.16,0.27)+0.37).r); surfaceAlbedo*=mix(vec3(1.0),mix(mix(vec3(0.66,0.7,0.66),vec3(1.12,1.08,0.98),c1),vec3(0.42,0.43,0.42),c2),smoothstep(0.35,0.7,vCoat.z));';
/** Painted colour from the sculpture, with strands of hair, rosettes or a weave worked out on top. */
class Coat extends MaterialPluginBase {
  constructor(m: PBRMaterial, private kind: CoatKind, private noise: BaseTexture, private skin: BaseTexture) { super(m, 'Coat', 208, { COAT_FUR: false, COAT_SPOTS: false, COAT_DOTS: false, COAT_CLOTH: false, COAT_WEAVE: false, COAT_CAMO: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'Coat'; }
  override prepareDefinesBeforeAttributes(d: MaterialDefines) { d._needUVs = true; }
  override prepareDefines(d: MaterialDefines) { /* Compiled shaders are shared by their defines, so each kind of coat needs its own. */ (d as unknown as Record<string, boolean>)[`COAT_${this.kind.toUpperCase()}`] = true; }
  override isReadyForSubMesh() { return this.noise.isReady() && this.skin.isReady(); }
  override getSamplers(s: string[]) { s.push('tCoat', 'tSkins'); }
  override bindForSubMesh(u: UniformBuffer) { u.setTexture('tCoat', this.noise); u.setTexture('tSkins', this.skin); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'varying vec3 vCoat;', CUSTOM_VERTEX_MAIN_END: '#ifdef UV1\nvCoat=vec3(uv,color.a);\n#endif' };
    const cloth = this.kind === 'cloth' || this.kind === 'weave' || this.kind === 'camo', cells = this.kind === 'spots' || this.kind === 'dots' ? `vec2 coatHash(vec2 p){ vec2 q=fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); return q; }
float coatSpots(vec2 p){ vec2 c=floor(p); vec2 f=p-c; float d=9.0; float a=0.0; vec2 k=vec2(0.0); for(int j=-1;j<=1;j++){ for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 h=coatHash(c+g); vec2 r=g+0.5+(h-0.5)*0.62-f; float e=dot(r,r); if(e<d){ d=e; k=h; a=atan(r.y,r.x); } } } d=sqrt(d);
${this.kind === 'spots' ? 'float ring=0.33+0.05*k.x+0.035*sin(a*3.0+k.y*20.0); float w=1.0-smoothstep(0.075,0.13,abs(d-ring)); w*=smoothstep(-0.75,-0.45,sin(a*2.0+k.x*17.0)+0.35*sin(a*5.0)); return clamp(w+0.22*(1.0-smoothstep(ring-0.08,ring,d)),0.0,1.0);' : 'float ring=0.2+0.12*k.x; return (1.0-smoothstep(ring-0.06,ring+0.06,d*(1.0+0.12*sin(a*2.0+k.y*9.0))))*step(0.18,k.y);'} }` : '';
    return { CUSTOM_FRAGMENT_DEFINITIONS: `varying vec3 vCoat;\nuniform sampler2D tCoat;\nuniform sampler2D tSkins;\n${RELIEF_GLSL}\n${cells}`, CUSTOM_FRAGMENT_BEFORE_LIGHTS: `{ surfaceAlbedo*=vColor.rgb; surfaceAlbedo=mix(vec3(dot(surfaceAlbedo,vec3(0.3,0.55,0.15))),surfaceAlbedo,${cloth ? '0.8' : '0.78'}); vec2 at=vCoat.xy; vec2 ax=dFdx(at); vec2 ay=dFdy(at); vec3 px=dFdx(vPositionW); vec3 py=dFdy(vPositionW); ${cloth
      ? 'float thread=texture2D(tCoat,at*2.6).b; float weave=texture2D(tCoat,at*vec2(9.0,1.4)).r; float worn=texture2D(tCoat,at*0.5+0.3).b; float cloth=' + (this.kind === 'weave' ? 'min(1.0,vCoat.z*2.0)' : 'vCoat.z') + '; vec2 k1=at*vec2(0.11,0.05)+0.13; vec2 k2=at*vec2(0.07,0.19)+0.4; float f0=texture2D(tCoat,k1).r*0.6+texture2D(tCoat,k2).r*0.4; float yarn=texture2D(tSkins,at*9.0).g; float yx=texture2D(tSkins,(at+ax)*9.0).g; float yy=texture2D(tSkins,(at+ay)*9.0).g; float fx=texture2D(tCoat,k1+ax*vec2(0.11,0.05)).r*0.6+texture2D(tCoat,k2+ax*vec2(0.07,0.19)).r*0.4; float fy=texture2D(tCoat,k1+ay*vec2(0.11,0.05)).r*0.6+texture2D(tCoat,k2+ay*vec2(0.07,0.19)).r*0.4; normalW=relief(normalW,px,py,(f0*0.028+yarn*0.0012)*cloth,(fx*0.028+yx*0.0012)*cloth,(fy*0.028+yy*0.0012)*cloth); surfaceAlbedo*=mix(1.0,(0.74+0.34*thread+0.1*weave)*(0.78+0.42*worn)*(0.72+0.5*yarn)*(0.8+0.4*f0),0.2+0.8*cloth);' + (this.kind === 'weave' ? WEAVE : this.kind === 'camo' ? CAMO : '')
      : `float hair=texture2D(tSkins,at*2.8).r; float hx=texture2D(tSkins,(at+ax)*2.8).r; float hy=texture2D(tSkins,(at+ay)*2.8).r; normalW=relief(normalW,px,py,hair*0.0055,hx*0.0055,hy*0.0055); float strand=hair; float tuft=texture2D(tCoat,vec2(at.x*0.55,at.y*1.3)).b; float patches=texture2D(tCoat,at*0.22).b; surfaceAlbedo*=(0.66+0.5*tuft)*(0.62+0.72*strand)*(0.84+0.32*patches);${cells ? ` vec2 sp=at*${this.kind === 'spots' ? 'vec2(14.5,11.5)' : 'vec2(14.0,10.0)'}; sp+=(texture2D(tCoat,at*0.6).rb-0.5)*0.9; float mark=coatSpots(sp)*vCoat.z; surfaceAlbedo=mix(surfaceAlbedo,vec3(0.022,0.014,0.009),mark*${this.kind === 'spots' ? '0.9' : '0.62'});` : ''}`} float rimK=1.0-max(dot(normalW,normalize(vEyePosition.xyz-vPositionW)),0.0); surfaceAlbedo*=1.0+0.45*rimK*rimK; }` };
  }
}
export function coatMaterial(name: string, scene: Scene, kind: CoatKind): PBRMaterial {
  const m = new PBRMaterial(name, scene); m.albedoColor = Color3.White(); m.metallic = 0; const cloth = kind === 'cloth' || kind === 'weave' || kind === 'camo'; m.roughness = cloth ? 0.86 : 0.78; m.specularIntensity = cloth ? 0.35 : 0.5; new Coat(m, kind, noiseTexture(scene), skins(scene)); return m;
}

/** A figure painted in one picture: colour with the sheen in its alpha, and the fine relief of cloth and skin. */
export function heroMaterial(name: string, scene: Scene): PBRMaterial {
  const m = new PBRMaterial(name, scene), c = new Texture(textureUrl('hero_c'), scene), b = new Texture(textureUrl('hero_n'), scene); for (const t of [c, b]) { t.anisotropicFilteringLevel = mobile ? 2 : 8; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; }
  m.albedoTexture = c; m.metallicTexture = c; m.metallic = 0; m.roughness = 1; m.useRoughnessFromMetallicTextureAlpha = true; m.useRoughnessFromMetallicTextureGreen = false; m.useMetallnessFromMetallicTextureBlue = false; m.bumpTexture = b; b.level = 1.5; m.specularIntensity = 0.6; return m;
}

const T = new Matrix(), ZERO = Matrix.Scaling(1e-4, 1e-4, 1e-4), Qt = new Quaternion(), Vt = new Vector3(), ONE = Vector3.One();
/** One jointed body in the scene. Poses are written straight into its bones. */
export class Puppet {
  readonly mesh: Mesh; private sk: Skeleton; private bones: Bone[]; /** Bones drawn shrunk to nothing: parts that have come off. */ readonly gone = new Set<number>();
  constructor(name: string, scene: Scene, src: Mesh, joints: P3[], reach: number) {
    this.mesh = src.clone(name); this.mesh.isVisible = true; this.mesh.rotationQuaternion = Quaternion.Identity(); this.sk = new Skeleton(name, name, scene); this.bones = joints.map((j, i) => new Bone(`${name}${i}`, this.sk, null, Matrix.Translation(j[0], j[1], j[2]))); this.mesh.skeleton = this.sk; this.mesh.setEnabled(false);
    // Movement may take the skin outside its rest shape, so the culling box is generous.
    this.mesh.setBoundingInfo(new BoundingInfo(new Vector3(-reach, -reach * 0.6, -reach), new Vector3(reach, reach, reach)));
  }
  /** A lighter copy for a distance, moved by the same bones. */
  far: Mesh | null = null;
  lighten(src: Mesh) { const f = (this.far = src.clone(`${this.mesh.name}:far`)); f.isVisible = false; f.skeleton = this.sk; f.parent = this.mesh; f.position.setAll(0); f.rotationQuaternion = Quaternion.Identity(); f.setBoundingInfo(new BoundingInfo(this.mesh.getBoundingInfo().minimum, this.mesh.getBoundingInfo().maximum)); f.setEnabled(true); }
  near(yes: boolean) { if (this.far && this.mesh.isVisible !== yes) { this.mesh.isVisible = yes; this.far.isVisible = !yes; } }
  apply(pose: readonly BonePose[]) {
    for (let i = 0; i < this.bones.length; i++) { const p = pose[i]!; Qt.set(p.q[0], p.q[1], p.q[2], p.q[3]); Vt.set(p.p[0], p.p[1], p.p[2]); Matrix.ComposeToRef(ONE, Qt, Vt, T); if (this.gone.has(i)) ZERO.multiplyToRef(T, T); this.bones[i]!.updateMatrix(T, false, true); }
  }
}
