import { ColorCurves, DefaultRenderingPipeline, Effect, FreeCamera, ImageProcessingConfiguration, PostProcess, Scene, SSAO2RenderingPipeline, Texture, Vector4 } from '../engine/babylon';
import type { QualitySettings } from './quality';

Effect.ShadersStore['aimBlurFragmentShader'] = /* glsl */ `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec4 uRing; // radius (of height), feather, strength, aspect
void main(void){ vec2 d=(vUV-0.5)*vec2(uRing.w,1.0); float k=smoothstep(uRing.x,uRing.x+uRing.y,length(d))*uRing.z; vec3 sharp=texture2D(textureSampler,vUV).rgb;
vec3 c=vec3(0.0); float n=0.0; for(int i=0;i<16;i++){ float a=float(i)*2.39996; float r=sqrt((float(i)+0.5)/16.0)*0.016*k; vec2 o=vec2(cos(a)*r/uRing.w,sin(a)*r); vec3 s=texture2D(textureSampler,vUV+o).rgb; c+=s; n+=1.0; } gl_FragColor=vec4(mix(sharp,c/n,step(0.01,k))*(1.0-0.38*k),1.0); }`;

// Smooths stair-steps along edges and firms up fine texture, in one pass over the finished picture.
Effect.ShadersStore['finishFragmentShader'] = /* glsl */ `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec4 uPix; // texel size, sharpness, unused
float lm(vec3 c){ return dot(c,vec3(0.299,0.587,0.114)); }
void main(void){ vec2 t=uPix.xy; vec4 m4=texture2D(textureSampler,vUV); vec3 m=m4.rgb;
vec3 a=texture2D(textureSampler,vUV+vec2(-t.x,-t.y)*0.75).rgb; vec3 b=texture2D(textureSampler,vUV+vec2(t.x,-t.y)*0.75).rgb;
vec3 c=texture2D(textureSampler,vUV+vec2(-t.x,t.y)*0.75).rgb; vec3 d=texture2D(textureSampler,vUV+vec2(t.x,t.y)*0.75).rgb;
float lA=lm(a); float lB=lm(b); float lC=lm(c); float lD=lm(d); float lM=lm(m);
float lo=min(lM,min(min(lA,lB),min(lC,lD))); float hi=max(lM,max(max(lA,lB),max(lC,lD))); float span=hi-lo;
vec2 dir=vec2((lC+lD)-(lA+lB),(lA+lC)-(lB+lD)); float k=1.0/(min(abs(dir.x),abs(dir.y))+max((lA+lB+lC+lD)*0.03125,0.0078)); dir=clamp(dir*k,vec2(-6.0),vec2(6.0))*t;
vec3 p=0.5*(texture2D(textureSampler,vUV-dir*0.1667).rgb+texture2D(textureSampler,vUV+dir*0.1667).rgb);
vec3 q=p*0.5+0.25*(texture2D(textureSampler,vUV-dir*0.5).rgb+texture2D(textureSampler,vUV+dir*0.5).rgb); float lQ=lm(q);
vec3 smoothC=(lQ<lo||lQ>hi)?p:q; float edge=smoothstep(0.10,0.24,span/max(hi,0.12));
vec3 sharp=clamp(m+(m-(a+b+c+d)*0.25)*uPix.z,min(m,min(min(a,b),min(c,d)))*0.94,max(m,max(max(a,b),max(c,d)))*1.04);
gl_FragColor=vec4(mix(sharp,smoothC,edge*0.85),m4.a); }`;

/** Tone mapping, bloom, ambient occlusion, depth of field and the soft surround while aiming. */
export class PostManager {
  pipeline: DefaultRenderingPipeline; private ssao: SSAO2RenderingPipeline | null = null; private aim: PostProcess; private finish: PostProcess; private crisp = 0.5; private pix = new Vector4(0, 0, 0, 0); private aimOn = false; private ring = new Vector4(0.33, 0.05, 0, 1);
  private bias = 1; private q: QualitySettings;
  constructor(private scene: Scene, private camera: FreeCamera, q: QualitySettings) {
    this.q = q; const p = (this.pipeline = new DefaultRenderingPipeline('main', true, scene, [camera])); const ip = p.imageProcessing;
    ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; ip.contrast = 1.14; const cc = new ColorCurves(); cc.globalSaturation = 10; cc.shadowsHue = 28; cc.shadowsDensity = 14; cc.highlightsHue = 34; cc.highlightsDensity = 16; ip.colorCurves = cc; ip.colorCurvesEnabled = true; ip.vignetteEnabled = true; ip.vignetteWeight = 1.3; ip.vignetteStretch = 0.3; ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY; ip.vignetteColor.set(0, 0, 0, 0);
    this.finish = new PostProcess('finish', 'finish', ['uPix'], null, 1, camera, Texture.BILINEAR_SAMPLINGMODE, scene.getEngine()); this.finish.onApply = (e) => { this.pix.set(1 / Math.max(1, this.finish.width), 1 / Math.max(1, this.finish.height), this.crisp, 0); e.setVector4('uPix', this.pix); };
    this.aim = new PostProcess('aimBlur', 'aimBlur', ['uRing'], null, 1, null, Texture.BILINEAR_SAMPLINGMODE, scene.getEngine()); this.aim.onApply = (e) => { this.ring.w = this.aim.width / Math.max(1, this.aim.height); e.setVector4('uRing', this.ring); };
    this.applyQuality(q);
  }
  applyQuality(q: QualitySettings) {
    this.q = q; const p = this.pipeline; p.samples = q.msaa; p.fxaaEnabled = false; p.bloomEnabled = q.bloom; p.bloomThreshold = 1.1; p.bloomWeight = 0.22; p.bloomKernel = q.sharpen ? 72 : 36; p.bloomScale = q.sharpen ? 0.5 : 0.25; this.crisp = q.sharpen ? 0.45 : 0.55;
    this.ssao?.dispose(); this.ssao = null;
    if (q.ssao && SSAO2RenderingPipeline.IsSupported) { const s = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: 0.5, blurRatio: 1 }, [this.camera]); s.radius = 1.4; s.totalStrength = 1.05; s.samples = 12; s.maxZ = 140; s.minZAspect = 0.4; s.expensiveBlur = true; this.ssao = s; }
  }
  /** Photo mode exposure adjustment in stops. */
  setBias(ev: number) { this.bias = Math.pow(2, ev); }
  setDepthOfField(on: boolean, distance: number, fStop: number) { const p = this.pipeline; p.depthOfFieldEnabled = on; if (on) { p.depthOfField.focusDistance = distance * 1000; p.depthOfField.fStop = fStop; p.depthOfField.focalLength = 85; p.depthOfField.lensSize = 50; } }
  update(exposure: number, aim: number, radius: number, night: number) {
    // Sharpening would ring dark halos around stars.
    this.crisp = (this.q.sharpen ? 0.45 : 0.55) * (1 - 0.8 * night);
    this.pipeline.imageProcessing.exposure = exposure * this.bias; const want = aim > 0.05 && this.q.name !== 'low';
    if (want !== this.aimOn) { this.aimOn = want; if (want) this.camera.attachPostProcess(this.aim); else this.camera.detachPostProcess(this.aim); } this.ring.x = radius; this.ring.z = aim;
  }
}
