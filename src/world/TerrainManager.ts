import {
  Constants, MaterialPluginBase, Mesh, PBRMaterial, RawTexture, Scene, ShaderLanguage, Texture, VertexData, Color3, Vector4,
  type MaterialDefines, type UniformBuffer, type BaseTexture,
} from '../engine/babylon';
import { currentLand, gravelMask, setDrawn, terrainHeight } from '../sim/terrain';
import { clamp, smoothstep } from '../core/math';
import type { QualitySettings } from '../graphics/quality';

const URL_ = (n: string) => `assets/textures/${n}`;
import { CLOUD_GLSL, cloudShade, ridgeShade, SHADE } from './ShadePlugin';
import { noiseTexture } from './noiseTexture';

interface TerrainTextures { groundA: Texture; groundN: Texture; gravelA: Texture; gravelN: Texture; cliffA: Texture; cliffN: Texture; shade: RawTexture; noise: RawTexture }

/** Blends three scanned surfaces by slope, height and a painted gravel mask. */
class TerrainPlugin extends MaterialPluginBase {
  wetness = 0;
  /** Direction to the sun, and how strongly the air glows around it. */
  sun = new Vector4(0, 1, 0, 0);
  glow = new Color3(0, 0, 0);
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
  override getSamplers(s: string[]) { s.push('tGroundA', 'tGroundN', 'tGravelA', 'tGravelN', 'tCliffA', 'tCliffN', 'tShade', 'tNz'); }
  override getUniforms() {
    return { ubo: [{ name: 'uTerrain', size: 4, type: 'vec4' }, { name: 'uAirSun', size: 4, type: 'vec4' }, { name: 'uAirGlow', size: 4, type: 'vec4' }, { name: 'uDrift', size: 4, type: 'vec4' }], fragment: '#ifdef RANGE_TERRAIN\nuniform vec4 uTerrain;\nuniform vec4 uAirSun;\nuniform vec4 uAirGlow;\nuniform vec4 uDrift;\n#endif' };
  }
  override bindForSubMesh(u: UniformBuffer) {
    u.updateFloat4('uTerrain', this.wetness, currentLand() === 6 ? 0 : currentLand(), currentLand() === 6 ? 1 : 0, 0);
    u.updateFloat4('uAirSun', this.sun.x, this.sun.y, this.sun.z, this.sun.w); u.updateFloat4('uAirGlow', this.glow.r, this.glow.g, this.glow.b, 0); const d = cloudShade; u.updateFloat4('uDrift', d.x, d.z, d.k, d.cover);
    const t = this.tex;
    u.setTexture('tGroundA', t.groundA); u.setTexture('tGroundN', t.groundN); u.setTexture('tGravelA', t.gravelA); u.setTexture('tGravelN', t.gravelN);
    u.setTexture('tCliffA', t.cliffA); u.setTexture('tCliffN', t.cliffN); u.setTexture('tShade', t.shade); u.setTexture('tNz', t.noise);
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
uniform sampler2D tNz;
float gRough=0.9; float gShade=1.0; float gOcc=1.0;
${CLOUD_GLSL('tNz')}
float tNoise(vec2 p){ return textureLod(tNz,p*0.015625,0.0).r; }
vec3 unpackN(vec4 t){ vec2 n=t.xy*2.0-1.0; return vec3(n,sqrt(max(0.05,1.0-dot(n,n)))); }`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
{
  vec3 wp=vPositionW; vec3 gn=normalize(vNormalW); float dist=length(vEyePosition.xyz-wp);
  vec3 gx=dFdx(wp),gy=dFdy(wp); float lx=length(gx.xz),ly=length(gy.xz); float px=max(lx,ly);
  // The narrow side of the footprint decides when relief is too small to see; the wide side alone would blur the floor a few steps away.
  float slope0=1.0-gn.y; float soft=max(smoothstep(0.05,0.6,sqrt(lx*ly)),smoothstep(0.7,3.0,px)*0.85); float patchy=tNoise(wp.xz*0.018)*0.6+tNoise(wp.xz*0.11)*0.4;
  float isSand=step(0.5,uTerrain.y)*step(uTerrain.y,1.5); float isGreen=step(1.5,uTerrain.y)*(1.0-step(3.5,uTerrain.y)*step(uTerrain.y,4.5)); float isTerrace=step(2.5,uTerrain.y)*step(uTerrain.y,3.5); float isHall=step(3.5,uTerrain.y)*step(uTerrain.y,4.5); float isLawn=step(4.5,uTerrain.y); float isRock=step(uTerrain.y,0.5);
  // Two rotated scales break up visible tiling, and a third gives the ground shape at a distance.
  vec2 uvA=wp.xz*0.31; vec2 uvB=vec2(wp.z*0.83+wp.x*0.55,wp.x*0.83-wp.z*0.55)*0.083; vec2 uvC=vec2(wp.x*0.94-wp.z*0.34,wp.z*0.94+wp.x*0.34)*0.021;
  vec2 uvG=wp.xz*0.43;
#ifdef RANGE_TRIPLANAR
  if(dist<18.0){
    // Stones stand up from the floor: shift the lookup along the view by the height found there.
    vec3 vd=(vEyePosition.xyz-wp)/dist; vec2 po=vd.xz/max(vd.y,0.3)*0.05*(1.0-smoothstep(9.0,18.0,dist));
    float h1=textureGrad(tGroundA,uvA,gx.xz*0.31,gy.xz*0.31).a; float h2=textureGrad(tGroundA,uvA+po*0.31*(h1-0.6),gx.xz*0.31,gy.xz*0.31).a;
    uvA+=po*0.31*(h2-0.6); uvG+=po*0.43*(h2-0.6)*0.5;
  }
#endif
  vec2 dxA=gx.xz*0.31; vec2 dyA=gy.xz*0.31; vec2 dxG=gx.xz*0.43; vec2 dyG=gy.xz*0.43;
  vec4 gB=texture2D(tGroundA,uvB), gC=texture2D(tGroundA,uvC); vec4 gA=gB; vec4 groundN=vec4(0.5,0.5,0.85,1.0); if(soft<0.995&&slope0<0.45){ gA=textureGrad(tGroundA,uvA,dxA,dyA); groundN=textureGrad(tGroundN,uvA,dxA,dyA); }
  vec3 gMean=textureLod(tGroundA,vec2(0.5),9.0).rgb; float lumM=max(0.05,dot(gMean,vec3(0.333)));
  float farMix=clamp(0.1+0.3*patchy+soft*0.35,0.0,0.6);
  vec4 ground=mix(gA,gB,farMix);
  float broad=clamp(dot(gB.rgb,vec3(0.333))/lumM,0.35,1.8)*mix(1.0,clamp(dot(gC.rgb,vec3(0.333))/lumM,0.4,1.7),0.6);
  ground.rgb*=mix(1.0,broad,0.25+0.5*soft);
  vec4 gravel=ground; vec4 gravelN=groundN; if(vSplat.x>0.02||isTerrace+isHall>0.5){ gravel=textureGrad(tGravelA,uvG,dxG,dyG); gravelN=textureGrad(tGravelN,uvG,dxG,dyG); gravel.rgb*=mix(1.0,broad,0.3); }
  float gw=smoothstep(0.35,0.65,vSplat.x+(gravel.a-ground.a)*0.45+(patchy-0.5)*0.3);
  // Dark gaps between the stones, stronger close by where they can be seen.
  float gapG=mix(0.42,1.16,smoothstep(0.12,0.62,ground.a)); float gapR=mix(0.5,1.14,smoothstep(0.1,0.6,gravel.a)); float gap=mix(mix(gapG,gapR,gw),1.0,soft*0.8);
  vec3 alb=mix(ground.rgb,gravel.rgb*1.06,gw)*gap; vec4 nr=mix(groundN,gravelN,gw); gOcc=mix(gap,1.0,0.35);
  vec3 flatN=mix(unpackN(nr),vec3(0.0,0.0,1.0),soft*0.7); vec3 nW=normalize(vec3(gn.x+flatN.x*1.25,gn.y*flatN.z+0.001,gn.z+flatN.y*1.25)); float rgh=nr.z;
  float slope=1.0-gn.y;
  // Sun-bleached limestone gravel instead of grey mud.
  vec3 warmed=mix(vec3(dot(alb,vec3(0.333))),alb,0.72)*mix(vec3(1.04,0.93,0.78),vec3(0.94,0.90,0.83),smoothstep(0.25,0.75,tNoise(wp.xz*0.031+5.0))); alb=mix(alb,warmed,isRock*(1.0-gw*0.35));
  // Big rock faces: cracks and buttresses many metres across, so the mountains keep their detail far away.
  vec4 bigA=vec4(0.5); vec3 bigN=vec3(0.0); float bigAmt=0.0;
  vec3 bw=pow(abs(gn),vec3(4.0)); bw/=bw.x+bw.y+bw.z;
  if(slope>0.035&&isSand+isHall<0.5){
    float sb=0.0105; float bx=abs(gn.x)/(abs(gn.x)+abs(gn.z)+0.001); bx=smoothstep(0.38,0.62,bx); vec2 b1=(wp.zy+vec2(wp.x*0.3,0.0))*sb; vec2 b2=(wp.xy+vec2(0.0,wp.x*0.12))*sb*1.07+0.31;
    // Only the sides that show are looked up.
    vec4 A1=vec4(0.0),A2=vec4(0.0); vec3 N1=vec3(0.0),N2=vec3(0.0);
    if(bx>0.01){ A1=textureGrad(tCliffA,b1,gx.zy*sb,gy.zy*sb); N1=unpackN(textureGrad(tCliffN,b1,gx.zy*sb,gy.zy*sb)); }
    if(bx<0.99){ A2=textureGrad(tCliffA,b2,gx.xy*sb,gy.xy*sb); N2=unpackN(textureGrad(tCliffN,b2,gx.xy*sb,gy.xy*sb)); }
    bigA=mix(A2,A1,bx); bigN=mix(vec3(N2.x,N2.y,0.0),vec3(0.0,N1.y,N1.x),bx);
    bigAmt=smoothstep(0.035,0.16,slope);
  }
  float cw=smoothstep(0.16,0.34,slope+(patchy-0.5)*0.2+(ground.a-0.5)*0.12+(bigA.a-0.5)*0.42*isRock*bigAmt);
  // The land: dunes stay sand on every slope, green hills show rock only where steep.
  cw*=1.0-isSand; cw=mix(cw,smoothstep(0.34,0.5,slope+(patchy-0.5)*0.16),isGreen*(1.0-isTerrace)); cw*=1.0-isHall;
  // Loose scree below the faces takes their shape faintly.
  alb*=mix(1.0,mix(0.62,1.25,smoothstep(0.2,0.75,bigA.a)),bigAmt*0.75*(1.0-isGreen*0.6)); nW=normalize(nW+bigN*0.5*bigAmt*(1.0-isGreen*0.7));
  // Explicit gradients keep the sampling valid inside the branch on WebGPU.
  if(cw>0.003){
    float s=0.052; vec2 ux=wp.zy*s, uy=wp.xz*s, uz=wp.xy*s; vec4 cA,cN; vec3 cW; float dAg=0.0;
#ifdef RANGE_TRIPLANAR
    vec4 ax=vec4(0.0),ay=vec4(0.0),az=vec4(0.0),nx=vec4(0.5),ny=vec4(0.5),nz=vec4(0.5); bw=max(bw-0.07,vec3(0.0)); bw/=bw.x+bw.y+bw.z;
    if(bw.x>0.0){ ax=textureGrad(tCliffA,ux,gx.zy*s,gy.zy*s); nx=textureGrad(tCliffN,ux,gx.zy*s,gy.zy*s); }
    if(bw.y>0.0){ ay=textureGrad(tCliffA,uy,gx.xz*s,gy.xz*s); ny=textureGrad(tCliffN,uy,gx.xz*s,gy.xz*s); }
    if(bw.z>0.0){ az=textureGrad(tCliffA,uz,gx.xy*s,gy.xy*s); nz=textureGrad(tCliffN,uz,gx.xy*s,gy.xy*s); }
    cA=ax*bw.x+ay*bw.y+az*bw.z; cN=nx*bw.x+ny*bw.y+nz*bw.z;
    vec3 tx=unpackN(nx),ty=unpackN(ny),tz=unpackN(nz);
    cW=normalize(vec3(0.0,tx.y,tx.x)*bw.x+vec3(ty.x,0.0,ty.y)*bw.y+vec3(tz.x,tz.y,0.0)*bw.z+gn*0.7+bigN*0.8);
    vec2 du=wp.xy,d3=gx.xy,d4=gy.xy; if(bw.x>bw.z){ du=wp.zy; d3=gx.zy; d4=gy.zy; } if(dist<170.0){ vec4 dA=textureGrad(tCliffA,du*0.31+0.37,d3*0.31,d4*0.31); float nearby=1.0-smoothstep(110.0,170.0,dist); cA.rgb*=mix(1.0,0.45+1.25*dA.g,nearby); cA.a=mix(cA.a,dA.a,0.4*nearby); }
#else
    vec2 u1=bw.x>bw.z?ux:uz; vec2 d1=(bw.x>bw.z?gx.zy:gx.xy)*s,d2=(bw.x>bw.z?gy.zy:gy.xy)*s; if(bw.y>0.6){ u1=uy; d1=gx.xz*s; d2=gy.xz*s; } cA=textureGrad(tCliffA,u1,d1,d2); cN=textureGrad(tCliffN,u1,d1,d2); vec3 t1=unpackN(cN); cW=normalize(gn+vec3(t1.x,t1.y,t1.x)*0.35+bigN*0.8);
#endif
    float crack=mix(0.42,1.22,smoothstep(0.12,0.7,cA.a))*mix(0.5,1.25,smoothstep(0.15,0.75,bigA.a));
    // Bedding planes tinted from grey limestone to ochre, as in the Hajar range.
    float bed=wp.y*0.11+wp.x*0.016+tNoise(wp.xz*0.013)*3.5+(bigA.a-0.5)*0.9; float seen=1.0-smoothstep(0.8,3.0,length(vec2(gx.y,gy.y))+0.12*length(vec2(gx.x,gy.x))); float strata=tNoise(vec2(bed*1.7,3.5))*0.65+mix(0.5,tNoise(vec2(bed*6.0,9.5)),seen)*0.35;
    float grey=dot(cA.rgb,vec3(0.33)); vec3 lime=vec3(grey)*vec3(1.10,1.02,0.90); vec3 ochre=mix(vec3(grey),cA.rgb,0.6)*vec3(1.20,0.95,0.74);
    vec3 rock=mix(ochre,lime,smoothstep(0.25,0.75,strata))*mix(0.70,1.12,strata)*crack*mix(1.18,0.80,isRock);
    // Slope wash stains the lowest rock with the colour of the floor.
    float foot=(1.0-smoothstep(1.5,13.0,wp.y+(bigA.a-0.5)*9.0))*isRock; rock=mix(rock,vec3(0.60,0.50,0.38)*crack*(0.72+0.5*grey),foot*0.72);
    // Each bed ends in a ledge: a lit lip above a dark undercut.
    float ledge=fract(bed*1.7); float lip=smoothstep(0.80,0.95,ledge)*(1.0-smoothstep(0.95,1.0,ledge)); float under=1.0-smoothstep(0.0,0.16,ledge); float broken=smoothstep(0.30,0.72,tNoise(vec2(wp.x+wp.z,wp.z-wp.x)*0.021+floor(bed*1.7)*3.7)); lip*=broken; under*=broken; rock*=1.0+(lip*0.22-under*0.38)*seen*isRock; cW=normalize(cW+vec3(0.0,(lip-under)*0.4*seen*isRock,0.0));
    float edge=smoothstep(0.0,1.0,clamp(cw*1.6-0.3+(cA.a-ground.a)*0.6,0.0,1.0));
    alb=mix(alb,rock,edge); nW=normalize(mix(nW,cW,edge)); rgh=mix(rgh,cN.z*0.9+0.1,edge); gOcc=mix(gOcc,clamp(crack,0.0,1.0),edge);
  }
  // Sparse dry scrub seen as colour from far away.
  float bushy=max(texture2D(tNz,wp.xz*0.0111).g,texture2D(tNz,vec2(wp.z*0.8+wp.x*0.6,wp.x*0.8-wp.z*0.6)*0.0163+0.37).g);
  float scrub=bushy*smoothstep(0.012,0.06,slope)*smoothstep(0.30,0.62,tNoise(wp.xz*0.034+3.0)*0.6+patchy*0.4)*smoothstep(45.0,120.0,dist)*(1.0-smoothstep(0.35,0.6,slope))*(1.0-smoothstep(120.0,260.0,wp.y)*0.7);
  alb=mix(alb,vec3(0.29,0.30,0.17),clamp(scrub*1.25,0.0,0.85)*(1.0-isSand)*(1.0-isGreen)*(1.0-isHall));
  alb*=mix(mix(0.66,0.84,isRock),1.06,patchy); alb*=mix(vec3(1.0),vec3(0.93,0.95,0.86),(1.0-isRock)*smoothstep(0.35,0.7,tNoise(wp.xz*0.045+20.0)));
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
  if(uTerrain.z>0.5){
    // Snow lies on the high ledges and thins out down the slopes.
    float line=wp.y+(tNoise(wp.xz*0.009)-0.5)*130.0+(patchy-0.5)*50.0; float snow=smoothstep(130.0,250.0,line)*(1.0-smoothstep(0.20,0.46,slope-0.10*smoothstep(220.0,380.0,line)+(bigA.a-0.5)*0.3)); alb=mix(alb,vec3(0.90,0.93,0.97),snow); rgh=mix(rgh,0.7,snow); nW=normalize(mix(nW,gn,snow*0.55));
  }
  surfaceAlbedo=pow(max(alb,vec3(0.0)),vec3(2.2));
  float wet=uTerrain.x*mix(1.0,0.55,cw); float puddle=wet*(1.0-smoothstep(0.36,0.52,patchy+ground.a*0.35))*(1.0-smoothstep(0.02,0.08,slope))*(1.0-gw*0.6);
  surfaceAlbedo*=mix(1.0,0.5,wet); rgh=mix(rgh,0.34,wet*0.75); rgh=mix(rgh,0.05,puddle); nW=normalize(mix(nW,vec3(0.0,1.0,0.0),puddle*0.94));
  gRough=clamp(rgh,0.04,1.0);
  normalW=nW;
  vec2 su=(wp.xz-vec2(${SHADE.x.toFixed(1)},${SHADE.z.toFixed(1)}))/vec2(${SHADE.w.toFixed(1)},${SHADE.d.toFixed(1)});
  float inside=step(0.0,su.x)*step(su.x,1.0)*step(0.0,su.y)*step(su.y,1.0);
  gShade=mix(1.0,texture2D(tShade,su).r,inside); gOcc=clamp(gOcc,0.4,1.0);
}`,
      CUSTOM_FRAGMENT_UPDATE_MICROSURFACES: 'microSurface=1.0-gRough;',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'gShade*=cloudSun(vPositionW.xz); finalDiffuse*=gShade; finalSpecularScaled*=gShade;\n#ifdef REFLECTION\nfinalIrradiance*=gOcc; finalRadianceScaled*=gOcc;\n#endif',
      // Air between here and the far slopes, brighter towards the sun and thicker near the valley floor.
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: /* glsl */ `
{ vec3 ray=vPositionW-vEyePosition.xyz; float far=length(ray); float toSun=max(dot(ray/max(far,0.01),uAirSun.xyz),0.0);
  float air=(1.0-exp(-max(0.0,far-60.0)*0.00085))*exp(-max(0.0,vPositionW.y)*0.0045)*uAirSun.w; finalColor.rgb=mix(finalColor.rgb,uAirGlow.rgb*(0.55+0.9*pow(toSun,5.0)),clamp(air,0.0,0.75)); }`,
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
    const tex = (n: string) => { const t = new Texture(URL_(n), scene, false, false, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = q.name === 'low' ? 2 : n.startsWith('cliff') && q.name === 'medium' ? 3 : 8; return t; };
    this.shade = RawTexture.CreateRTexture(this.shadeData.fill(255), SHADE.n, SHADE.n, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    ridgeShade.map = this.shade; cloudShade.map = noiseTexture(scene); this.shade.wrapU = this.shade.wrapV = Texture.CLAMP_ADDRESSMODE;
    const mat = new PBRMaterial('terrain', scene);
    mat.metallic = 0; mat.roughness = 0.95; mat.albedoColor = Color3.White(); mat.specularIntensity = 0.6;
    this.plugin = new TerrainPlugin(mat, { groundA: tex('ground_ah.webp'), groundN: tex('ground_nr.jpg'), gravelA: tex('gravel_ah.webp'), gravelN: tex('gravel_nr.jpg'), cliffA: tex('cliff_ah.webp'), cliffN: tex('cliff_nr.jpg'), shade: this.shade, noise: noiseTexture(scene) }, q.triplanar);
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
    const tops = Float32Array.from({ length: count }, (_, v) => pos[v * 3 + 1]!); setDrawn((x, z) => {
      const i = Math.min(nx - 1, Math.max(0, Math.floor(((Math.asinh(x / ax) / kx + 1) / 2) * nx))), j = Math.min(nz - 1, Math.max(0, Math.floor(((Math.asinh((z - z0) / az) - ka) / (kb - ka)) * nz))), u = Math.min(1, Math.max(0, (x - xs[i]!) / (xs[i + 1]! - xs[i]!))), v = Math.min(1, Math.max(0, (z - zs[j]!) / (zs[j + 1]! - zs[j]!))), a = tops[j * w + i]!, b = tops[j * w + i + 1]!, c = tops[(j + 1) * w + i]!, d = tops[(j + 1) * w + i + 1]!;
      if ((i + j) & 1) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); return u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
    });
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
  update(sun: { x: number; y: number; z: number }, wetness: number, moonlit: boolean, air: { strength: number; color: Color3 }) {
    this.plugin.sun.set(sun.x, sun.y, sun.z, air.strength); this.plugin.glow.copyFrom(air.color);
    const l = this.lastSun;
    if (l.x * sun.x + l.y * sun.y + l.z * sun.z < 0.9996 || l.x === 9 || moonlit !== this.moonlit) { this.lastSun = { x: sun.x, y: sun.y, z: sun.z }; this.moonlit = moonlit; this.bakeShade(sun, moonlit); }
    this.plugin.wetness = wetness;
  }
  /** Rebuilds the ground after the land has changed. */
  reshape(q: QualitySettings) { this.build(q); this.lastSun = { x: 9, y: 9, z: 9 }; }
  applyQuality(q: QualitySettings) { this.build(q); this.plugin.setTriplanar(q.triplanar); }
}
