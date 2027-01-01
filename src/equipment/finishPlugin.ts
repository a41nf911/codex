import { SKIN_SIDE } from '../world/plates';
import type { Fill } from './shade';
import { MaterialPluginBase, ShaderLanguage, type BaseTexture, type MaterialDefines, type PBRMaterial, type UniformBuffer } from '../engine/babylon';

/** grain: fine relief. scratch: hairline marks. wear: bright rubbed edges. mottle: broad uneven tone. */
export interface FinishLook { grain: number; scratch: number; wear: number; mottle: number }

/** Handled surfaces for held equipment: fine grain, hairline scratches and rubbed edges, from one small shared noise map. */
export class FinishPlugin extends MaterialPluginBase {
  constructor(m: PBRMaterial, private noise: BaseTexture, private skin: BaseTexture, private look: FinishLook, /** Lets the surface know its own creases and corners. */ private fill: Fill | null = null) { super(m, 'Finish', 208, { HANDLED: false, FILLED: false }); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'FinishPlugin'; }
  override prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>).HANDLED = true; (d as unknown as Record<string, boolean>).FILLED = !!this.fill; }
  override isReadyForSubMesh() { return this.noise.isReady() && this.skin.isReady() && (!this.fill || this.fill.tex.isReady()); }
  override getSamplers(s: string[]) { s.push('tFinish', 'tGrain', 'tFill'); }
  override getUniforms() { return { ubo: [{ name: 'uFinish', size: 4, type: 'vec4' }, { name: 'uFillLo', size: 4, type: 'vec4' }, { name: 'uFillSpan', size: 4, type: 'vec4' }], fragment: '#ifdef HANDLED\nuniform vec4 uFinish;\nuniform vec4 uFillLo;\nuniform vec4 uFillSpan;\n#endif' }; }
  override bindForSubMesh(u: UniformBuffer) { const k = this.look; u.updateFloat4('uFinish', k.grain, k.scratch, k.wear, k.mottle); u.setTexture('tFinish', this.noise); u.setTexture('tGrain', this.skin); const f = this.fill; if (f) { u.updateFloat4('uFillLo', f.lo[0], f.lo[1], f.lo[2], 0); u.updateFloat4('uFillSpan', 1 / f.span[0], 1 / f.span[1], 1 / f.span[2], 0); u.setTexture('tFill', f.tex); } }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'varying vec3 vPart;\nvarying vec3 vPartN;', CUSTOM_VERTEX_MAIN_END: 'vPart=positionUpdated;\nvPartN=normalUpdated;' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec3 vPart;\nvarying vec3 vPartN;\nuniform sampler2D tFinish;\nuniform sampler2D tGrain;\nfloat gWorn=0.0;\nfloat gOpen=1.0;\nfloat gDust=0.0;\n#ifdef FILLED\nuniform highp sampler3D tFill;\nvec2 fillAt(vec3 p){ return textureLod(tFill,(p-uFillLo.xyz)*uFillSpan.xyz,0.0).rg; }\n#endif',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
{ vec3 pn=abs(normalize(vPartN)); vec2 uv=vPart.zy; if(pn.y>pn.x&&pn.y>pn.z){ uv=vPart.zx; } if(pn.z>pn.x&&pn.z>=pn.y){ uv=vPart.xy; }
  vec3 dpx=dFdx(vPositionW); vec3 dpy=dFdy(vPositionW); float foot=max(length(dpx),length(dpy));
  vec4 fine=textureLod(tFinish,uv*11.0,clamp(log2(foot*2816.0),0.0,8.0)); vec4 mid=textureLod(tFinish,uv*2.3+0.31,clamp(log2(foot*589.0),0.0,8.0)); vec4 wide=textureLod(tFinish,uv*0.55+0.17,0.0);
  float close=1.0-smoothstep(0.0009,0.0035,foot);
  // Relief from the slope of the grain, seen only from near.
  float gl=clamp(log2(foot*${(9 * SKIN_SIDE).toFixed(1)}),0.0,8.0); float g0=textureLod(tGrain,uv*9.0,gl).b; float gx=textureLod(tGrain,uv*9.0+vec2(0.003,0.0),gl).b; float gy=textureLod(tGrain,uv*9.0+vec2(0.0,0.003),gl).b;
  vec3 bumpN=dpx*(gx-g0)+dpy*(gy-g0); normalW=normalize(normalW+(length(bumpN)>0.0?normalize(bumpN):vec3(0.0))*length(vec2(gx-g0,gy-g0))*uFinish.x*0.55*close);
  // Tight curves are edges; that is where hands and slings rub a finish away.
  float curve=length(fwidth(normalize(vNormalW)))/max(foot,0.00001); float edge=smoothstep(90.0,420.0,curve)*smoothstep(0.30,0.62,mid.b*0.6+wide.r*0.4);
  float line=max(mid.a,fine.a*0.5)*smoothstep(0.4,0.7,wide.b); 
#ifdef FILLED
  vec3 fn=normalize(vPartN); float hug=fillAt(vPart+fn*0.0015).r; float shut=max(fillAt(vPart+fn*0.011).g-0.17,0.0)*1.25+max(fillAt(vPart+fn*0.026).g-0.02,0.0)*0.8;
  gOpen=clamp(1.0-shut*1.5,0.22,1.0); float corner=1.0-smoothstep(0.27,0.43,hug); edge=max(edge*(1.0-smoothstep(0.42,0.56,hug)),corner*corner*smoothstep(0.42,0.66,mid.b*0.55+fine.r*0.2+wide.r*0.3)*0.85);
  // Fine dust stays in the creases and lies on what faces up.
  gDust=clamp((smoothstep(0.08,0.4,shut)*0.55+smoothstep(0.35,0.95,fn.y)*0.3)*smoothstep(0.25,0.75,wide.b*0.6+mid.r*0.5),0.0,1.0)*0.42;
#endif
  gWorn=clamp(edge*uFinish.z+line*uFinish.y*close,0.0,1.0);
  float tone=1.0+(wide.r*0.55+mid.b*0.45-0.5)*uFinish.w+(fine.b-0.5)*uFinish.w*0.5*close; surfaceAlbedo=mix(surfaceAlbedo*tone,vec3(0.42,0.41,0.39)*0.55+surfaceAlbedo*0.6,gWorn);
#ifdef FILLED
  surfaceAlbedo=mix(surfaceAlbedo,vec3(0.3,0.245,0.175),gDust)*mix(0.55,1.0,gOpen);
#endif
}`,
      CUSTOM_FRAGMENT_UPDATE_MICROSURFACES: 'microSurface=clamp(microSurface+(texture2D(tFinish,vPart.zy*2.3+0.31).b-0.5)*0.22*uFinish.w*2.0+gWorn*0.16-gDust*0.5,0.02,0.98);',
      // Hidden places see neither the sky nor its mirror image.
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: '#if defined(FILLED) && defined(REFLECTION)\nfinalIrradiance*=gOpen; finalRadianceScaled*=gOpen*gOpen;\n#endif',
    };
  }
}
