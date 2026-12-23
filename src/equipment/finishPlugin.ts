import { MaterialPluginBase, ShaderLanguage, type BaseTexture, type MaterialDefines, type PBRMaterial, type UniformBuffer } from '../engine/babylon';

/** grain: fine relief. scratch: hairline marks. wear: bright rubbed edges. mottle: broad uneven tone. */
export interface FinishLook { grain: number; scratch: number; wear: number; mottle: number }

/** Handled surfaces for held equipment: fine grain, hairline scratches and rubbed edges, from one small shared noise map. */
export class FinishPlugin extends MaterialPluginBase {
  constructor(m: PBRMaterial, private noise: BaseTexture, private look: FinishLook) { super(m, 'Finish', 208, { HANDLED: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'FinishPlugin'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).HANDLED = true; }
  override isReadyForSubMesh() { return this.noise.isReady(); }
  override getSamplers(s: string[]) { s.push('tFinish'); }
  override getUniforms() { return { ubo: [{ name: 'uFinish', size: 4, type: 'vec4' }], fragment: '#ifdef HANDLED\nuniform vec4 uFinish;\n#endif' }; }
  override bindForSubMesh(u: UniformBuffer) { const k = this.look; u.updateFloat4('uFinish', k.grain, k.scratch, k.wear, k.mottle); u.setTexture('tFinish', this.noise); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'varying vec3 vPart;\nvarying vec3 vPartN;', CUSTOM_VERTEX_MAIN_END: 'vPart=positionUpdated;\nvPartN=normalUpdated;' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec3 vPart;\nvarying vec3 vPartN;\nuniform sampler2D tFinish;\nfloat gWorn=0.0;',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
{ vec3 pn=abs(normalize(vPartN)); vec2 uv=vPart.zy; if(pn.y>pn.x&&pn.y>pn.z){ uv=vPart.zx; } if(pn.z>pn.x&&pn.z>=pn.y){ uv=vPart.xy; }
  vec3 dpx=dFdx(vPositionW); vec3 dpy=dFdy(vPositionW); float foot=max(length(dpx),length(dpy));
  vec4 fine=textureLod(tFinish,uv*11.0,clamp(log2(foot*2816.0),0.0,8.0)); vec4 mid=textureLod(tFinish,uv*2.3+0.31,clamp(log2(foot*589.0),0.0,8.0)); vec4 wide=textureLod(tFinish,uv*0.55+0.17,0.0);
  float close=1.0-smoothstep(0.0009,0.0035,foot);
  // Relief from the slope of the grain, seen only from near.
  vec4 fx=textureLod(tFinish,uv*11.0+vec2(0.004,0.0),clamp(log2(foot*2816.0),0.0,8.0)); vec4 fy=textureLod(tFinish,uv*11.0+vec2(0.0,0.004),clamp(log2(foot*2816.0),0.0,8.0));
  vec3 bumpN=dpx*(fx.b-fine.b)+dpy*(fy.b-fine.b); normalW=normalize(normalW+(length(bumpN)>0.0?normalize(bumpN):vec3(0.0))*length(vec2(fx.b-fine.b,fy.b-fine.b))*uFinish.x*close);
  // Tight curves are edges; that is where hands and slings rub a finish away.
  float curve=length(fwidth(normalize(vNormalW)))/max(foot,0.00001); float edge=smoothstep(90.0,420.0,curve)*smoothstep(0.30,0.62,mid.b*0.6+wide.r*0.4);
  float line=max(mid.a,fine.a*0.5)*smoothstep(0.4,0.7,wide.b); gWorn=clamp(edge*uFinish.z+line*uFinish.y*close,0.0,1.0);
  float tone=1.0+(wide.r*0.55+mid.b*0.45-0.5)*uFinish.w+(fine.b-0.5)*uFinish.w*0.5*close; surfaceAlbedo=mix(surfaceAlbedo*tone,vec3(0.42,0.41,0.39)*0.55+surfaceAlbedo*0.6,gWorn); }`,
      CUSTOM_FRAGMENT_UPDATE_MICROSURFACES: 'microSurface=clamp(microSurface+(texture2D(tFinish,vPart.zy*2.3+0.31).b-0.5)*0.22*uFinish.w*2.0+gWorn*0.16,0.02,0.98);',
    };
  }
}
