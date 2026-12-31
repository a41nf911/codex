import { MaterialPluginBase, PBRMaterial, RegisterMaterialPlugin, ShaderLanguage, type BaseTexture, type Material, type MaterialDefines, type UniformBuffer } from '../engine/babylon';

import { noiseTexture } from '../world/noiseTexture';

/**
 * Light worked out ahead of time. Every corner of the town carries one number:
 * above zero is how much open sky it sees, below zero is how much lamp light it
 * gets underground. Things that move read the same number from the spot they are at.
 */
export const eye = { probe: 1 };
/** Materials whose corners carry the number. */
export const BAKED = 'town:';
export const probes = new WeakMap<Material, { v: number }>();

class FrontLight extends MaterialPluginBase {
  private own: { v: number } | null = null; private baked: boolean;
  constructor(m: Material) { super(m as PBRMaterial, 'RidgeShade', 190, { FRONT_BAKED: false }); this.baked = m.name.startsWith(BAKED); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'FrontLight'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).FRONT_BAKED = this.baked; }
  override isReadyForSubMesh() { return !this.baked || noiseTexture(this._material.getScene()).isReady(); }
  override getSamplers(s: string[]) { if (this.baked) s.push('tGrime'); }
  override getUniforms() { return { ubo: [{ name: 'uFront', size: 4, type: 'vec4' }], fragment: 'uniform vec4 uFront;' }; }
  override bindForSubMesh(u: UniformBuffer) { this.own ??= probes.get(this._material) ?? null; u.updateFloat4('uFront', this.own ? this.own.v : eye.probe, 0, 0, 0); if (this.baked) u.setTexture('tGrime', noiseTexture(this._material.getScene())); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: '#ifdef FRONT_BAKED\nvarying float vFront;\n#endif', CUSTOM_VERTEX_MAIN_END: '#ifdef FRONT_BAKED\nvFront=color.a;\n#endif' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '#ifdef FRONT_BAKED\nvarying float vFront;\nuniform sampler2D tGrime;\n#endif',
      // Weather on whatever stands in the open: rain streaks, blotches, dust near the ground and a tone of its own for every few metres.
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef FRONT_BAKED
{ vec3 gp=vPositionW; float across=dot(gp.xz,abs(normalW.x)>abs(normalW.z)?vec2(0.0,1.0):vec2(1.0,0.0)); float wall=1.0-smoothstep(0.35,0.75,abs(normalW.y)); float open=step(0.0,vFront);
float run=texture2D(tGrime,vec2(across*0.055,gp.y*0.0055+0.3)).b*0.62+texture2D(tGrime,vec2(across*0.017+0.4,gp.y*0.011)).r*0.38; float blot=texture2D(tGrime,vec2(across,gp.y)*0.013+gp.xz*0.002).b; float fine=texture2D(tGrime,vec2(across,gp.y)*0.11).b; float lot=texture2D(tGrime,gp.xz*0.0021).r;
float dirt=smoothstep(0.5,0.78,run*0.72+blot*0.38)*wall; float low=(1.0-smoothstep(0.02,0.7+blot,gp.y))*wall*(0.45+0.55*fine); float bare=smoothstep(0.66,0.72,blot*0.75+fine*0.25)*wall;
vec3 tone=mix(vec3(0.84,0.87,0.92),vec3(1.16,1.05,0.9),lot)*(0.82+0.36*blot); vec3 worn=surfaceAlbedo*tone; worn=mix(worn,worn*vec3(1.32,1.24,1.12),bare); worn*=1.0-dirt*vec3(0.42,0.46,0.52); worn=mix(worn,vec3(0.3,0.24,0.175)*(0.6+0.6*fine),low*0.42); surfaceAlbedo=mix(surfaceAlbedo,worn,open); }
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `{
#ifdef FRONT_BAKED
float fl=vFront;
#else
float fl=uFront.x;
#endif
float fs=max(fl,0.0); float fb=max(-fl,0.0); float fd=smoothstep(0.0,0.04,fl); finalDiffuse*=fd; finalSpecularScaled*=fd;
#ifdef REFLECTION
finalIrradiance*=fs*vec3(1.22,1.0,0.76); finalRadianceScaled*=fs*fs*vec3(1.1,1.0,0.88);
#endif
finalEmissive+=surfaceAlbedo.rgb*vec3(1.0,0.74,0.46)*fb*1.35+vec3(1.0,0.74,0.46)*fb*0.004;
}`,
    };
  }
}
/** Call once, before any material is made. Takes the place of the mountain shade. */
export function installFrontLight() { RegisterMaterialPlugin('RidgeShade', (m) => (m.getClassName() === 'PBRMaterial' ? new FrontLight(m) : null)); }

export interface Skins { roadC: BaseTexture; roadN: BaseTexture; mudC: BaseTexture; mudN: BaseTexture; rubC: BaseTexture; rubN: BaseTexture }
/** Streets: tarmac, bare earth and rubble mixed by two weights in the texture coordinates. */
export class GroundSkin extends MaterialPluginBase {
  constructor(m: PBRMaterial, private t: Skins) { super(m, 'GroundSkin', 205, { FRONT_GROUND: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'GroundSkin'; }
  override prepareDefinesBeforeAttributes(d: MaterialDefines) { d._needUVs = true; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).FRONT_GROUND = true; }
  override isReadyForSubMesh() { return Object.values(this.t).every((t: BaseTexture) => t.isReady()); }
  override getSamplers(s: string[]) { s.push('tRoadC', 'tRoadN', 'tMudC', 'tMudN', 'tRubC', 'tRubN'); }
  override bindForSubMesh(u: UniformBuffer) { const t = this.t; u.setTexture('tRoadC', t.roadC); u.setTexture('tRoadN', t.roadN); u.setTexture('tMudC', t.mudC); u.setTexture('tMudN', t.mudN); u.setTexture('tRubC', t.rubC); u.setTexture('tRubN', t.rubN); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'varying vec2 vMix;', CUSTOM_VERTEX_MAIN_END: '#ifdef UV1\nvMix=uv;\n#endif' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec2 vMix;\nuniform sampler2D tRoadC;\nuniform sampler2D tRoadN;\nuniform sampler2D tMudC;\nuniform sampler2D tMudN;\nuniform sampler2D tRubC;\nuniform sampler2D tRubN;\nvec3 fLin(vec3 c){ return pow(c,vec3(2.2)); }',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `{ vec2 p=vPositionW.xz; vec2 a=p*0.27+0.35*vec2(sin(p.y*0.21),sin(p.x*0.17)); vec2 b=vec2(p.x*0.83-p.y*0.55,p.x*0.55+p.y*0.83)*0.29; vec2 c=vec2(p.y*0.8+p.x*0.6,p.x*0.8-p.y*0.6)*0.34;
vec3 r=fLin(texture2D(tRoadC,a).rgb); vec3 m=fLin(texture2D(tMudC,b).rgb); vec3 u=fLin(texture2D(tRubC,c).rgb); float big=texture2D(tMudC,p*0.031).g*0.6+texture2D(tMudC,p.yx*0.011).g*0.6;
float hm=dot(m,vec3(0.6)); float hu=dot(u,vec3(0.6)); float wm=smoothstep(0.32,0.68,vMix.x+(hm-0.3)*0.5+(big-0.5)*0.5); float wu=smoothstep(0.36,0.62,vMix.y+(hu-0.25)*0.55);
r=mix(vec3(0.16,0.145,0.125),r,0.62); vec3 col=mix(r*vec3(1.08,1.0,0.9),m*1.15,wm); col=mix(col,u,wu); float dust=smoothstep(0.3,0.75,big)*(1.0-wu*0.7); col=mix(col,vec3(0.36,0.31,0.25)*(0.7+hm),dust*0.6); surfaceAlbedo=col*vColor.rgb;
vec2 n=mix(texture2D(tRoadN,a).xy,texture2D(tMudN,b).xy,wm); n=mix(n,texture2D(tRubN,c).xy,wu)*2.0-1.0; normalW=normalize(normalW+vec3(n.x,0.0,n.y)*0.95); }`,
    };
  }
}
/** Dug walls: one surface looked up from three sides, so nothing stretches. */
export class DugSkin extends MaterialPluginBase {
  constructor(m: PBRMaterial, private c: BaseTexture, private n: BaseTexture) { super(m, 'DugSkin', 206, { FRONT_DUG: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'DugSkin'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).FRONT_DUG = true; }
  override isReadyForSubMesh() { return this.c.isReady() && this.n.isReady(); }
  override getSamplers(s: string[]) { s.push('tDugC', 'tDugN'); }
  override bindForSubMesh(u: UniformBuffer) { u.setTexture('tDugC', this.c); u.setTexture('tDugN', this.n); }
  override getCustomCode(type: string): Record<string, string> | null {
    return type === 'fragment' ? {
      CUSTOM_FRAGMENT_DEFINITIONS: 'uniform sampler2D tDugC;\nuniform sampler2D tDugN;',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `{ vec3 p=vPositionW*0.42; vec3 w=pow(abs(normalW),vec3(5.0)); w/=w.x+w.y+w.z; vec3 col=texture2D(tDugC,p.zy).rgb*w.x+texture2D(tDugC,p.xz).rgb*w.y+texture2D(tDugC,p.xy).rgb*w.z; vec3 dc=pow(col,vec3(2.2)); surfaceAlbedo=mix(vec3(dot(dc,vec3(0.34,0.5,0.16))),dc,0.5)*vec3(1.75,1.62,1.42)*vColor.rgb;
vec2 a=texture2D(tDugN,p.zy).xy*2.0-1.0; vec2 b=texture2D(tDugN,p.xz).xy*2.0-1.0; vec2 c=texture2D(tDugN,p.xy).xy*2.0-1.0; normalW=normalize(normalW+(vec3(0.0,a.y,a.x)*w.x+vec3(b.x,0.0,b.y)*w.y+vec3(c.x,c.y,0.0)*w.z)*1.3); }`,
    } : null;
  }
}
