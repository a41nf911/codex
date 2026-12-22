import {
  Constants, MaterialPluginBase, Mesh, PBRMaterial, RawTexture, Scene, ShaderLanguage, Texture, VertexData, Color3, Vector4,
  type MaterialDefines, type UniformBuffer, type BaseTexture,
} from '../engine/babylon';
import { currentLand, gravelMask, terrainHeight } from '../sim/terrain';
import { clamp, smoothstep } from '../core/math';
import type { QualitySettings } from '../graphics/quality';

const URL_ = (n: string) => `assets/textures/${n}`;
import { ridgeShade, SHADE } from './ShadePlugin';

interface TerrainTextures { groundA: Texture; groundN: Texture; gravelA: Texture; gravelN: Texture; cliffA: Texture; cliffN: Texture; shade: RawTexture }

/** Blends three scanned surfaces by slope, height and a painted gravel mask. */
class TerrainPlugin extends MaterialPluginBase {
  wetness = 0;
  sun = new Vector4(0, 1, 0, 0);
  constructor(material: PBRMaterial, private tex: TerrainTextures, private triplanar: boolean) {
    super(material, 'RangeTerrain', 200, { RANGE_TERRAIN: false, RANGE_TRIPLANAR: false });
    this.triplanar = triplanar;
    this._enable(true);
  }
  setTriplanar(v: boolean) { this.triplanar = v; this.markAllDefinesAsDirty(); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'TerrainPlugin'; }
  override prepareDefines(d: MaterialDefines) { const x = d as unknown as Record<string, boolean>; x.RANGE_TERRAIN = true; x.RANGE_TRIPLANAR = this.triplanar; }
  override isReadyForSubMesh() { return Object.values(this.tex).every((t: BaseTexture) => t.isReady()); }
  override getAttributes(a: string[]) { a.push('splat'); }
  override getSamplers(s: string[]) { s.push('tGroundA', 'tGroundN', 'tGravelA', 'tGravelN', 'tCliffA', 'tCliffN', 'tShade'); }
  override getUniforms() {
    return { ubo: [{ name: 'uTerrain', size: 4, type: 'vec4' }], fragment: '#ifdef RANGE_TERRAIN\nuniform vec4 uTerrain;\n#endif' };
  }
  override bindForSubMesh(u: UniformBuffer) {
    u.updateFloat4('uTerrain', this.wetness, currentLand(), 0, 0);
    const t = this.tex;
    u.setTexture('tGroundA', t.groundA); u.setTexture('tGroundN', t.groundN); u.setTexture('tGravelA', t.gravelA); u.setTexture('tGravelN', t.gravelN);
    u.setTexture('tCliffA', t.cliffA); u.setTexture('tCliffN', t.cliffN); u.setTexture('tShade', t.shade);
  }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: 'attribute vec2 splat;\nvarying vec2 vSplat;',
      CUSTOM_VERTEX_MAIN_END: 'vSplat=splat;',
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
varying vec2 vSplat;
uniform sampler2D tGroundA;
uniform sampler2D tGroundN;
uniform sampler2D tGravelA;
uniform sampler2D tGravelN;
uniform sampler2D tCliffA;
uniform sampler2D tCliffN;
uniform sampler2D tShade;
float gRough=0.9; float gShade=1.0;
float tHash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float tNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(tHash(i),tHash(i+vec2(1.,0.)),f.x),mix(tHash(i+vec2(0.,1.)),tHash(i+vec2(1.,1.)),f.x),f.y); }
vec3 unpackN(vec4 t){ vec2 n=t.xy*2.0-1.0; return vec3(n,sqrt(max(0.05,1.0-dot(n,n)))); }`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
{
  vec3 wp=vPositionW; vec3 gn=normalize(vNormalW); float dist=length(vEyePosition.xyz-wp);
  float px=max(length(dFdx(wp.xz)),length(dFdy(wp.xz))); float soft=smoothstep(0.03,0.45,px); float patchy=tNoise(wp.xz*0.018)*0.6+tNoise(wp.xz*0.11)*0.4;
  // Two rotated scales break up visible tiling.
  vec2 uvA=wp.xz*0.31; vec2 uvB=vec2(wp.z*0.83+wp.x*0.55,wp.x*0.83-wp.z*0.55)*0.083;
  vec4 gA=texture2D(tGroundA,uvA), gB=texture2D(tGroundA,uvB); vec4 gN=texture2D(tGroundN,uvA), gNB=texture2D(tGroundN,uvB);
  float farMix=clamp(0.1+0.35*patchy+soft*0.3,0.0,0.6);
  vec4 ground=mix(gA,gB,farMix); vec4 groundN=mix(gN,gNB,farMix);
  vec2 uvG=wp.xz*0.43; vec4 gravel=texture2D(tGravelA,uvG); vec4 gravelN=texture2D(tGravelN,uvG);
  float gw=smoothstep(0.35,0.65,vSplat.x+(gravel.a-ground.a)*0.45+(patchy-0.5)*0.3);
  vec3 alb=mix(ground.rgb,gravel.rgb*1.06,gw); vec4 nr=mix(groundN,gravelN,gw);
  vec3 flatN=mix(unpackN(nr),vec3(0.0,0.0,1.0),soft*0.75); vec3 nW=normalize(vec3(gn.x+flatN.x,gn.y*flatN.z+0.001,gn.z+flatN.y)); float rgh=nr.z;
  float slope=1.0-gn.y; float cw=smoothstep(0.16,0.34,slope+(patchy-0.5)*0.2+(ground.a-0.5)*0.12);
  // The land: dunes stay sand on every slope, green hills show rock only where steep.
  float isSand=step(0.5,uTerrain.y)*step(uTerrain.y,1.5); float isGreen=step(1.5,uTerrain.y)*(1.0-step(3.5,uTerrain.y)*step(uTerrain.y,4.5)); float isTerrace=step(2.5,uTerrain.y)*step(uTerrain.y,3.5); float isHall=step(3.5,uTerrain.y)*step(uTerrain.y,4.5); float isLawn=step(4.5,uTerrain.y);
  cw*=1.0-isSand; cw=mix(cw,smoothstep(0.34,0.5,slope+(patchy-0.5)*0.16),isGreen*(1.0-isTerrace)); cw*=1.0-isHall;
  // Explicit gradients keep the sampling valid inside the branch on WebGPU.
  vec3 gx=dFdx(wp),gy=dFdy(wp);
  if(cw>0.003){
    float s=0.052; vec3 bw=pow(abs(gn),vec3(4.0)); bw/=bw.x+bw.y+bw.z;
    vec2 ux=wp.zy*s, uy=wp.xz*s, uz=wp.xy*s; vec4 cA,cN; vec3 cW;
#ifdef RANGE_TRIPLANAR
    vec4 ax=textureGrad(tCliffA,ux,gx.zy*s,gy.zy*s),ay=textureGrad(tCliffA,uy,gx.xz*s,gy.xz*s),az=textureGrad(tCliffA,uz,gx.xy*s,gy.xy*s);
    vec4 nx=textureGrad(tCliffN,ux,gx.zy*s,gy.zy*s),ny=textureGrad(tCliffN,uy,gx.xz*s,gy.xz*s),nz=textureGrad(tCliffN,uz,gx.xy*s,gy.xy*s);
    cA=ax*bw.x+ay*bw.y+az*bw.z; cN=nx*bw.x+ny*bw.y+nz*bw.z;
    vec3 tx=unpackN(nx),ty=unpackN(ny),tz=unpackN(nz);
    cW=normalize(vec3(0.0,tx.y,tx.x)*bw.x+vec3(ty.x,0.0,ty.y)*bw.y+vec3(tz.x,tz.y,0.0)*bw.z+gn*0.8);
    vec2 du=wp.xy,d3=gx.xy,d4=gy.xy; if(bw.x>bw.z){ du=wp.zy; d3=gx.zy; d4=gy.zy; } vec4 dA=textureGrad(tCliffA,du*0.31+0.37,d3*0.31,d4*0.31); cA.rgb*=0.45+1.25*dA.g; cA.a=mix(cA.a,dA.a,0.4);
#else
    vec2 u1=bw.x>bw.z?ux:uz; vec2 d1=(bw.x>bw.z?gx.zy:gx.xy)*s,d2=(bw.x>bw.z?gy.zy:gy.xy)*s; if(bw.y>0.6){ u1=uy; d1=gx.xz*s; d2=gy.xz*s; } cA=textureGrad(tCliffA,u1,d1,d2); cN=textureGrad(tCliffN,u1,d1,d2); vec3 t1=unpackN(cN); cW=normalize(gn+vec3(t1.x,t1.y,t1.x)*0.35);
#endif
    // Bedding planes tinted from grey limestone to ochre, as in the Hajar range.
    float bed=wp.y*0.11+wp.x*0.016+tNoise(wp.xz*0.013)*3.5; float strata=tNoise(vec2(bed*1.7,3.0))*0.65+tNoise(vec2(bed*6.0,9.0))*0.35;
    float grey=dot(cA.rgb,vec3(0.33)); vec3 lime=vec3(grey)*vec3(1.12,1.05,0.95); vec3 ochre=cA.rgb*vec3(1.06,0.95,0.84);
    vec3 rock=mix(ochre,lime,smoothstep(0.3,0.7,strata))*mix(0.66,1.12,strata);
    float edge=smoothstep(0.0,1.0,clamp(cw*1.6-0.3+(cA.a-ground.a)*0.6,0.0,1.0));
    alb=mix(alb,rock,edge); nW=normalize(mix(nW,cW,edge)); rgh=mix(rgh,cN.z*0.9+0.1,edge);
  }
  // Sparse dry scrub seen as colour from far away.
  float scrub=smoothstep(0.56,0.78,tNoise(wp.xz*0.24)*0.55+tNoise(wp.xz*0.06)*0.45)*smoothstep(50.0,140.0,dist)*(1.0-smoothstep(0.3,0.5,slope));
  alb=mix(alb,vec3(0.2,0.215,0.12),scrub*0.7*(1.0-isSand)*(1.0-isGreen)*(1.0-isHall));
  alb*=mix(0.66,1.06,patchy); alb*=mix(vec3(1.0),vec3(0.93,0.95,0.86),smoothstep(0.35,0.7,tNoise(wp.xz*0.045+20.0)));
  if(isSand>0.5){
    float tone=tNoise(wp.xz*0.013+7.0); float grain=dot(ground.rgb,vec3(0.33));
    vec3 sand=mix(vec3(0.83,0.60,0.40),vec3(0.90,0.70,0.50),tone)*(0.82+0.32*grain)*mix(0.93,1.04,patchy);
    float floorW=(1.0-gw*0.55)*mix(0.72,1.0,smoothstep(0.02,0.12,slope)); alb=mix(alb,sand,floorW);
    // Wind ripples: a slope change close by, fading before it can shimmer.
    float wob=tNoise(wp.xz*0.35)*2.2+tNoise(wp.xz*0.07)*7.0; float ph=dot(wp.xz,vec2(3.1,9.4))+wob*2.0; float rip=(1.0-smoothstep(0.02,0.09,px))*(1.0-gw)*0.17;
    nW=normalize(nW*vec3(0.6,1.0,0.6)+vec3(0.31,0.0,0.94)*cos(ph)*rip); alb*=1.0+0.10*sin(ph)*rip*5.0; rgh=mix(rgh,0.88,floorW);
  }
  if(isGreen>0.5){
    float g1=tNoise(wp.xz*0.05+3.0)*0.5+tNoise(wp.xz*0.4)*0.3+tNoise(wp.xz*1.9)*0.2; float grain=0.72+0.7*dot(ground.rgb,vec3(0.33));
    vec3 grass=mix(vec3(0.23,0.29,0.11),vec3(0.44,0.49,0.23),g1)*grain; float cover=(1.0-gw*0.9)*(1.0-0.85*smoothstep(0.2,0.8,cw))*mix(0.72,1.0,smoothstep(0.35,0.6,patchy+0.12));
    float woods=smoothstep(0.52,0.66,tNoise(wp.xz*0.021+40.0)*0.6+tNoise(wp.xz*0.13)*0.4)*smoothstep(60.0,170.0,dist)*smoothstep(0.0,30.0,abs(wp.x)-26.0+max(0.0,wp.z-335.0));
    float farm=smoothstep(0.30,0.52,tNoise(wp.xz*0.03+11.0)*0.6+tNoise(wp.xz*0.17)*0.4); float high=smoothstep(90.0,190.0,wp.y); cover*=mix(1.0,farm*(1.0-high*0.85),isTerrace); woods*=1.0-isTerrace; grass=mix(grass,vec3(0.40,0.42,0.22)*grain,isTerrace*0.35);
    float mow=smoothstep(-0.25,0.25,sin(wp.z*0.63))*step(abs(wp.x),31.0); grass*=mix(1.0,mix(0.84,1.14,mow),isLawn*(1.0-smoothstep(0.4,2.0,px))); woods*=1.0-isLawn*step(length(wp.xz-vec2(0.0,160.0)),260.0);
    alb=mix(alb,grass,cover); alb=mix(alb,vec3(0.13,0.21,0.08)*(0.7+0.6*tNoise(wp.xz*0.5)),woods*0.8);
  }
  if(isTerrace>0.5){
    // Dry stone walls hold up each field, seen as pale steps along the contour.
    float lev=(wp.y-0.016*max(0.0,wp.z-16.0))/3.4+0.10*tNoise(wp.xz*0.3); float u=fract(lev); float fields=smoothstep(0.35,0.6,lev)*(1.0-smoothstep(70.0,115.0,wp.y))*(1.0-smoothstep(0.35,0.6,px/3.4))*(1.0-smoothstep(0.45,0.6,cw*slope*2.0));
    float rampW=max(0.10,px*0.35); float stone=smoothstep(0.74,0.74+rampW,u)*(1.0-smoothstep(0.97,1.0,u))*fields; float joint=0.62+0.75*dot(gravel.rgb,vec3(0.33))+0.25*tNoise(vec2(wp.x+wp.z,wp.y*3.0)*2.4);
    alb=mix(alb,vec3(0.56,0.52,0.45)*joint,stone); alb*=1.0-0.35*smoothstep(0.0,0.10,u)*(1.0-smoothstep(0.10,0.24,u))*fields*step(0.05,slope); nW=normalize(mix(nW,vec3(0.0,1.0,0.0),fields*(1.0-stone)*0.55));
  }
  if(isHall>0.5){
    // Sealed floor with lane lines; the backstop stays sand.
    float bank=smoothstep(0.05,0.14,slope); float grain=0.75+0.75*dot(gravel.rgb,vec3(0.33)); vec3 floorC=mix(vec3(0.45,0.37,0.29),vec3(0.52,0.44,0.35),tNoise(wp.xz*0.4))*mix(1.0,grain,0.35);
    float lane=1.0-smoothstep(0.05,0.05+px,abs(abs(wp.x)-10.0)); float rung=1.0-smoothstep(0.05,0.05+px,abs(fract(wp.z/25.0+0.5)-0.5)*25.0); floorC=mix(floorC,vec3(0.86,0.66,0.22),max(lane,rung*step(abs(wp.x),10.0))*0.8*step(4.0,wp.z)*step(wp.z,305.0));
    alb=mix(floorC,vec3(0.72,0.58,0.42)*grain,bank); nW=normalize(mix(vec3(0.0,1.0,0.0)+nW*0.12,nW,bank)); rgh=mix(0.5,0.95,bank);
  }
  surfaceAlbedo=pow(max(alb,vec3(0.0)),vec3(2.2));
  float wet=uTerrain.x*mix(1.0,0.55,cw); float puddle=wet*(1.0-smoothstep(0.36,0.52,patchy+ground.a*0.35))*(1.0-smoothstep(0.02,0.08,slope))*(1.0-gw*0.6);
  surfaceAlbedo*=mix(1.0,0.5,wet); rgh=mix(rgh,0.34,wet*0.75); rgh=mix(rgh,0.05,puddle); nW=normalize(mix(nW,vec3(0.0,1.0,0.0),puddle*0.94));
  gRough=clamp(rgh,0.04,1.0);
  normalW=nW;
  vec2 su=(wp.xz-vec2(${SHADE.x.toFixed(1)},${SHADE.z.toFixed(1)}))/vec2(${SHADE.w.toFixed(1)},${SHADE.d.toFixed(1)});
  float inside=step(0.0,su.x)*step(su.x,1.0)*step(0.0,su.y)*step(su.y,1.0);
  gShade=mix(1.0,texture2D(tShade,su).r,inside);
}`,
      CUSTOM_FRAGMENT_UPDATE_MICROSURFACES: 'microSurface=1.0-gRough;',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'finalDiffuse*=gShade; finalSpecularScaled*=gShade;',
    };
  }
}

export class TerrainManager {
  readonly mesh: Mesh;
  private plugin: TerrainPlugin;
  private shade: RawTexture;
  private shadeData = new Uint8Array(SHADE.n * SHADE.n);
  private heights!: Float32Array;
  private lastSun = { x: 9, y: 9, z: 9 };

  constructor(scene: Scene, q: QualitySettings) {
    const tex = (n: string) => { const t = new Texture(URL_(n), scene, false, false, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = q.name === 'low' ? 2 : 8; return t; };
    this.shade = RawTexture.CreateRTexture(this.shadeData.fill(255), SHADE.n, SHADE.n, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    ridgeShade.map = this.shade; this.shade.wrapU = this.shade.wrapV = Texture.CLAMP_ADDRESSMODE;
    const mat = new PBRMaterial('terrain', scene);
    mat.metallic = 0; mat.roughness = 0.95; mat.albedoColor = Color3.White(); mat.specularIntensity = 0.6;
    this.plugin = new TerrainPlugin(mat, { groundA: tex('ground_ah.webp'), groundN: tex('ground_nr.jpg'), gravelA: tex('gravel_ah.webp'), gravelN: tex('gravel_nr.jpg'), cliffA: tex('cliff_ah.webp'), cliffN: tex('cliff_nr.jpg'), shade: this.shade }, q.triplanar);
    this.mesh = new Mesh('terrain', scene);
    this.mesh.material = mat; this.mesh.receiveShadows = true; this.mesh.alwaysSelectAsActiveMesh = true; this.mesh.isPickable = false;
    this.build(q);
  }

  /** One warped grid: dense along the lane, wide triangles far away, no seams. */
  private build(q: QualitySettings) {
    const nx = Math.round(300 * q.terrainDetail), nz = Math.round(500 * q.terrainDetail);
    const ax = 30, kx = Math.asinh(1500 / ax), az = 130, z0 = 105, ka = Math.asinh(-760 / az), kb = Math.asinh(2700 / az);
    const xs = Float32Array.from({ length: nx + 1 }, (_, i) => ax * Math.sinh(kx * ((i / nx) * 2 - 1)));
    const zs = Float32Array.from({ length: nz + 1 }, (_, i) => z0 + az * Math.sinh(ka + (kb - ka) * (i / nz)));
    const w = nx + 1, count = w * (nz + 1);
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), splat = new Float32Array(count * 2), idx = new Uint32Array(nx * nz * 6);
    for (let j = 0, v = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, v++) {
      pos[v * 3] = xs[i]!; pos[v * 3 + 2] = zs[j]!; pos[v * 3 + 1] = terrainHeight(xs[i]!, zs[j]!);
      splat[v * 2] = Math.abs(xs[i]!) < 40 && zs[j]! > -30 && zs[j]! < 330 ? gravelMask(xs[i]!, zs[j]!) : 0;
    }
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      if ((i + j) & 1) { idx.set([a, b, c, b, d, c], k); } else { idx.set([a, b, d, a, d, c], k); }
      k += 6;
    }
    for (let j = 0, v = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, v++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz, j + 1);
      const dx = (pos[(j * w + i1) * 3 + 1]! - pos[(j * w + i0) * 3 + 1]!) / (xs[i1]! - xs[i0]!);
      const dz = (pos[(j1 * w + i) * 3 + 1]! - pos[(j0 * w + i) * 3 + 1]!) / (zs[j1]! - zs[j0]!);
      const l = Math.hypot(dx, 1, dz);
      nor[v * 3] = -dx / l; nor[v * 3 + 1] = 1 / l; nor[v * 3 + 2] = -dz / l;
    }
    const vd = new VertexData(); vd.positions = pos; vd.normals = nor; vd.indices = idx;
    vd.applyToMesh(this.mesh);
    this.mesh.setVerticesData('splat', splat, false, 2);
    const n = SHADE.n; this.heights = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.heights[j * n + i] = terrainHeight(SHADE.x + ((i + 0.5) / n) * SHADE.w, SHADE.z + ((j + 0.5) / n) * SHADE.d);
  }

  /** Marches each cell toward the sun to find where the ridges throw shade. */
  private bakeShade(s: { x: number; y: number; z: number }, open: boolean) {
    // Under the hall roof only a little daylight arrives, through the roof lights.
    if (currentLand() === 4) { this.shade.update(this.shadeData.fill(0)); return; }
    // Moonlight is soft and the range lamps share this map, so nights are left unshaded.
    if (open) { this.shade.update(this.shadeData.fill(255)); return; }
    const n = SHADE.n, cx = SHADE.w / n, cz = SHADE.d / n, h = this.heights, flat = Math.hypot(s.x, s.z) || 1e-3;
    const ux = s.x / flat / cx, uz = s.z / flat / cz, tan = s.y / flat, soft = 0.035;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const y0 = h[j * n + i]! + 1.5; let lit = 1;
      for (let d = 12; d < 900; d *= 1.17) {
        const x = i + ux * d, z = j + uz * d, xi = Math.floor(x), zi = Math.floor(z);
        if (xi < 0 || zi < 0 || xi >= n - 1 || zi >= n - 1) break;
        const fx = x - xi, fz = z - zi, k = zi * n + xi;
        const y = (h[k]! * (1 - fx) + h[k + 1]! * fx) * (1 - fz) + (h[k + n]! * (1 - fx) + h[k + n + 1]! * fx) * fz;
        lit = Math.min(lit, clamp((tan - (y - y0) / d) / soft + 0.5, 0, 1));
        if (lit <= 0) break;
      }
      this.shadeData[j * n + i] = Math.round(255 * smoothstep(0, 1, lit));
    }
    this.shade.update(this.shadeData);
  }
  private moonlit = false;
  /** Sun visibility on the ground at a point, 0..1. */
  shadeAt(x: number, z: number): number {
    const i = clamp(Math.floor(((x - SHADE.x) / SHADE.w) * SHADE.n), 0, SHADE.n - 1), j = clamp(Math.floor(((z - SHADE.z) / SHADE.d) * SHADE.n), 0, SHADE.n - 1);
    return this.shadeData[j * SHADE.n + i]! / 255;
  }
  update(sun: { x: number; y: number; z: number }, wetness: number, moonlit: boolean) {
    const l = this.lastSun;
    if (l.x * sun.x + l.y * sun.y + l.z * sun.z < 0.9996 || l.x === 9 || moonlit !== this.moonlit) { this.lastSun = { x: sun.x, y: sun.y, z: sun.z }; this.moonlit = moonlit; this.bakeShade(sun, moonlit); }
    this.plugin.wetness = wetness;
  }
  /** Rebuilds the ground after the land has changed. */
  reshape(q: QualitySettings) { this.build(q); this.lastSun = { x: 9, y: 9, z: 9 }; }
  applyQuality(q: QualitySettings) { this.build(q); this.plugin.setTriplanar(q.triplanar); }
}
