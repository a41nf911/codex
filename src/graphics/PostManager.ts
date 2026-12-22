import { ColorCurves, DefaultRenderingPipeline, Effect, FreeCamera, ImageProcessingConfiguration, PostProcess, Scene, SSAO2RenderingPipeline, Texture, Vector4 } from '../engine/babylon';
import type { QualitySettings } from './quality';

Effect.ShadersStore['aimBlurFragmentShader'] = /* glsl */ `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec4 uRing; // radius (of height), feather, strength, aspect
void main(void){ vec2 d=(vUV-0.5)*vec2(uRing.w,1.0); float k=smoothstep(uRing.x,uRing.x+uRing.y,length(d))*uRing.z; vec3 sharp=texture2D(textureSampler,vUV).rgb;
vec3 c=vec3(0.0); float n=0.0; for(int i=0;i<16;i++){ float a=float(i)*2.39996; float r=sqrt((float(i)+0.5)/16.0)*0.016*k; vec2 o=vec2(cos(a)*r/uRing.w,sin(a)*r); vec3 s=texture2D(textureSampler,vUV+o).rgb; c+=s; n+=1.0; } gl_FragColor=vec4(mix(sharp,c/n,step(0.01,k))*(1.0-0.38*k),1.0); }`;

/** Tone mapping, bloom, ambient occlusion, depth of field and the soft surround while aiming. */
export class PostManager {
  pipeline: DefaultRenderingPipeline; private ssao: SSAO2RenderingPipeline | null = null; private aim: PostProcess; private aimOn = false; private ring = new Vector4(0.33, 0.05, 0, 1);
  private bias = 1; private q: QualitySettings;
  constructor(private scene: Scene, private camera: FreeCamera, q: QualitySettings) {
    this.q = q; const p = (this.pipeline = new DefaultRenderingPipeline('main', true, scene, [camera])); const ip = p.imageProcessing;
    ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; ip.contrast = 1.14; const cc = new ColorCurves(); cc.globalSaturation = 10; cc.shadowsHue = 28; cc.shadowsDensity = 14; cc.highlightsHue = 34; cc.highlightsDensity = 16; ip.colorCurves = cc; ip.colorCurvesEnabled = true; ip.vignetteEnabled = true; ip.vignetteWeight = 1.3; ip.vignetteStretch = 0.3; ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY; ip.vignetteColor.set(0, 0, 0, 0);
    this.aim = new PostProcess('aimBlur', 'aimBlur', ['uRing'], null, 1, null, Texture.BILINEAR_SAMPLINGMODE, scene.getEngine()); this.aim.onApply = (e) => { this.ring.w = this.aim.width / Math.max(1, this.aim.height); e.setVector4('uRing', this.ring); };
    this.applyQuality(q);
  }
  applyQuality(q: QualitySettings) {
    this.q = q; const p = this.pipeline; p.samples = q.msaa; p.fxaaEnabled = true; p.bloomEnabled = q.bloom; p.bloomThreshold = 1.1; p.bloomWeight = 0.22; p.bloomKernel = 72; p.bloomScale = 0.5; p.sharpenEnabled = q.sharpen; if (q.sharpen) { p.sharpen.edgeAmount = 0.16; p.sharpen.colorAmount = 1; }
    this.ssao?.dispose(); this.ssao = null;
    if (q.ssao && SSAO2RenderingPipeline.IsSupported) { const s = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: 0.5, blurRatio: 1 }, [this.camera]); s.radius = 1.4; s.totalStrength = 1.05; s.samples = 12; s.maxZ = 140; s.minZAspect = 0.4; s.expensiveBlur = true; this.ssao = s; }
  }
  /** Photo mode exposure adjustment in stops. */
  setBias(ev: number) { this.bias = Math.pow(2, ev); }
  setDepthOfField(on: boolean, distance: number, fStop: number) { const p = this.pipeline; p.depthOfFieldEnabled = on; if (on) { p.depthOfField.focusDistance = distance * 1000; p.depthOfField.fStop = fStop; p.depthOfField.focalLength = 85; p.depthOfField.lensSize = 50; } }
  update(exposure: number, aim: number, radius: number, night: number) {
    // Sharpening would ring dark halos around stars.
    if (this.q.sharpen) this.pipeline.sharpen.edgeAmount = 0.16 * (1 - night);
    this.pipeline.imageProcessing.exposure = exposure * this.bias; const want = aim > 0.05 && this.q.name !== 'low';
    if (want !== this.aimOn) { this.aimOn = want; if (want) this.camera.attachPostProcess(this.aim); else this.camera.detachPostProcess(this.aim); } this.ring.x = radius; this.ring.z = aim;
  }
}
