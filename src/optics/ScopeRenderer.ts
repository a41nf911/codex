import { Color3, Constants, Effect, FreeCamera, Matrix, Quaternion, RenderTargetTexture, Scene, ShaderMaterial, Texture, Vector2, Vector3, Vector4, type AbstractMesh } from '../engine/babylon';
import { SCOPE } from '../equipment/models';
import { damp } from '../core/math';
import type { QualitySettings } from '../graphics/quality';

/* Lens uniforms. uEye: eye offset xy, relief error, power 0..1. uOpt: half angle in ticks, pixels per tick, reticle style, illumination. uFx: focus blur, mirage strength, time, sharpening step. */
/** Reticle marks are spaced in game units called ticks: 1 tick = 1 m at 1000 m of game distance. */
export const TICK = 0.001;

Effect.ShadersStore['scopeLensVertexShader'] = /* glsl */ `precision highp float; attribute vec3 position; uniform mat4 worldViewProjection; varying vec2 vP;
void main(void){ vP=position.xy/${(SCOPE.ocularR + 0.0002).toFixed(5)}; gl_Position=worldViewProjection*vec4(position,1.0); }`;
Effect.ShadersStore['scopeLensFragmentShader'] = /* glsl */ `precision highp float;
varying vec2 vP;
uniform sampler2D sceneTex;
uniform vec4 uEye;
uniform vec4 uOpt;
uniform vec4 uFx;
uniform vec3 uGlow;
uniform vec3 uTint;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y); }
float ln(float d,float w,float px){ return 1.0-smoothstep(w-px*0.6,w+px*0.6,abs(d)); }
float seg(vec2 p,vec2 a,vec2 b,float w,float px){ vec2 q=p-a,d=b-a; float t=clamp(dot(q,d)/dot(d,d),0.0,1.0); return ln(length(q-d*t),w,px); }
// x: dark line coverage, y: part that can be lit
vec2 reticle(vec2 m,float px,float style){
  float w=max(0.022,px*0.55); float dark=0.0,lit=0.0; vec2 a=abs(m);
  if(style<0.5){ // Wadi: open centre cross, ticks every unit
    lit=ln(length(m),max(0.05,px*0.9),px);
    float cross=max(ln(m.y,w,px)*step(0.35,a.x),ln(m.x,w,px)*step(0.35,a.y)); dark=cross;
    float e=abs(fract(m.x+0.5)-0.5); float big=step(abs(fract(m.x/5.0+0.5)-0.5)*5.0,0.3);
    dark=max(dark,ln(e,w,px)*step(a.y,mix(0.22,0.42,big))*step(0.5,a.x)*step(a.x,20.4));
    e=abs(fract(m.y+0.5)-0.5); big=step(abs(fract(m.y/5.0+0.5)-0.5)*5.0,0.3);
    dark=max(dark,ln(e,w,px)*step(a.x,mix(0.22,0.42,big))*step(0.5,a.y)*step(m.y,6.4)*step(-20.4,m.y));
    float post=0.28; dark=max(dark,ln(m.y,post,px)*step(21.0,a.x)); dark=max(dark,ln(m.x,post,px)*step(m.y,-21.0)); lit=max(lit,cross*step(a.x+a.y,1.0));
  } else if(style<1.5){ // Shuwa: tree of dots below the centre
    lit=max(ln(m.y,w,px)*step(a.x,1.6)*step(0.2,a.x),ln(m.x,w,px)*step(a.y,1.6)*step(0.2,a.y)); lit=max(lit,ln(length(m),max(0.04,px*0.8),px));
    dark=max(ln(m.x,w,px)*step(m.y,-1.6)*step(-14.2,m.y),ln(m.y,w,px)*step(1.6,a.x)*step(a.x,10.2));
    float row=floor(-m.y+0.5); if(row>=2.0&&row<=14.0){ vec2 c=vec2(fract(m.x+0.5)-0.5,m.y+row); float ok=step(a.x,row*0.45+1.5); dark=max(dark,ln(length(c),max(0.075,px*0.9),px)*ok); if(mod(row,2.0)<0.5) dark=max(dark,ln(c.y,w,px)*step(a.x,0.35)); }
    float col=abs(fract(m.x+0.5)-0.5); dark=max(dark,ln(col,w,px)*step(a.y,0.2)*step(1.6,a.x)*step(a.x,10.2));
  } else if(style<2.5){ // Qamar: broken ring and dot
    float r=length(m); lit=ln(length(m),max(0.12,px),px); float gap=step(0.5,min(a.x,a.y)); lit=max(lit,ln(r-3.2,max(0.09,px*0.7),px)*gap);
    dark=max(ln(m.y,w*1.4,px)*step(3.6,a.x),ln(m.x,w*1.4,px)*step(3.6,a.y)*step(m.y,0.0));
    float e=abs(fract(m.y*0.5+0.5)-0.5)*2.0; dark=max(dark,ln(e,w,px)*step(a.x,0.45)*step(m.y,-3.6)*step(-16.3,m.y));
  } else { // Nakhla: classic taper
    dark=max(ln(m.y,w,px),ln(m.x,w,px)); float tx=smoothstep(4.0,5.0,a.x),ty=smoothstep(4.0,5.0,a.y); dark=max(dark,ln(m.y,0.26*tx,px)*step(4.0,a.x)); dark=max(dark,ln(m.x,0.26*ty,px)*step(4.0,a.y)*step(m.y,0.0)); lit=ln(length(m),max(0.06,px),px);
  }
  return vec2(dark,lit);
}
void main(void){
  float r=length(vP); vec2 eye=uEye.xy; vec3 coat=vec3(0.010,0.008,0.016)+vec3(0.05,0.035,0.075)*pow(clamp(1.0-length(vP-vec2(-0.45,0.5)),0.0,1.0),2.0)*uTint;
  if(uEye.w<0.01){ gl_FragColor=vec4(coat*0.6,1.0); } else {
  // Barrel distortion grows toward the rim; colour splits slightly with it.
  float k=0.035*r*r+0.03*r*r*r*r; vec2 uv=vP*(1.0-0.065+k); vec2 m=uv*uOpt.x;
  if(uFx.y>0.0){ float t=uFx.z; vec2 q=uv*vec2(9.0,15.0); vec2 sh=vec2(ns(q+vec2(t*1.3,-t*2.6))-0.5,ns(q*1.2+vec2(7.0+t*0.9,-t*3.1))-0.5); uv+=sh*uFx.y; }
  vec3 c; float ca=0.0035*r*r;
  if(uFx.x>0.0006){ c=vec3(0.0); float n=0.0; for(int i=0;i<14;i++){ float a=float(i)*2.39996; float d=sqrt((float(i)+0.5)/14.0); c+=texture2D(sceneTex,(uv+vec2(cos(a),sin(a))*d*uFx.x)*0.5+0.5).rgb; n+=1.0; } c/=n; }
  else c=vec3(texture2D(sceneTex,uv*(1.0+ca)*0.5+0.5).r,texture2D(sceneTex,uv*0.5+0.5).g,texture2D(sceneTex,uv*(1.0-ca)*0.5+0.5).b);
  // Coated glass: firm up fine detail and add a little depth of colour.
  if(uFx.x<=0.0006){ float o=uFx.w; vec3 n4=(texture2D(sceneTex,(uv+vec2(o,o))*0.5+0.5).rgb+texture2D(sceneTex,(uv+vec2(-o,o))*0.5+0.5).rgb+texture2D(sceneTex,(uv+vec2(o,-o))*0.5+0.5).rgb+texture2D(sceneTex,(uv-vec2(o,o))*0.5+0.5).rgb)*0.25; vec3 d=c-n4; float cap=dot(n4,vec3(0.333))*0.3+0.002; c=max(c+clamp(d*0.4,vec3(-cap),vec3(cap)),vec3(0.0)); }
  c=max(mix(vec3(dot(c,vec3(0.299,0.587,0.114))),c,1.12),vec3(0.0));
  // Sight picture: tube wall shadow follows the eye, exit pupil closes when relief is wrong.
  float wall=1.0-smoothstep(0.9,1.0,length(vP+eye*0.35)); float pupil=1.0-smoothstep(0.86-uEye.z*0.8,1.03-uEye.z*0.55,length(vP-eye));
  float vig=wall*pupil*mix(1.0,0.80,smoothstep(0.5,1.0,r));
  vec2 rt=reticle(m,1.0/uOpt.y,uOpt.z);
  c*=0.96*vig; float lit=max(rt.y,rt.x*0.0)*uOpt.w;
  c*=1.0-max(rt.x,rt.y)*0.97; c+=uGlow*lit*1.6*pupil; c+=uGlow*exp(-dot(m,m)*0.5)*uOpt.w*0.012;
  c+=coat*0.35*smoothstep(0.5,1.0,r);
  gl_FragColor=vec4(mix(coat,c,uEye.w),1.0); }
}`;

/** Magnified view drawn by its own camera into a texture shown on the eyepiece glass. */
export class ScopeRenderer {
  readonly camera: FreeCamera;
  readonly material: ShaderMaterial;
  target!: RenderTargetTexture;
  zoom = 8; private zoomNow = 8;
  private eye = new Vector2(); private relief = 0; private t = 0;
  focus = 100; private focusNow = 100;
  style = 0; light = 0.5; glow = Color3.FromHexString('#ff4a36').toLinearSpace();
  static readonly HALF = Math.atan(SCOPE.ocularR / SCOPE.relief);

  constructor(private scene: Scene, q: QualitySettings) {
    this.camera = new FreeCamera('scope', Vector3.Zero(), scene, false);
    this.camera.minZ = 0.9; this.camera.maxZ = 4200; this.camera.layerMask = 0x0fffffff; this.camera.rotationQuaternion = new Quaternion();
    this.material = new ShaderMaterial('scopeLens', scene, { vertex: 'scopeLens', fragment: 'scopeLens' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'uEye', 'uOpt', 'uFx', 'uGlow', 'uTint'], samplers: ['sceneTex'] });
    this.material.backFaceCulling = false;
    this.applyQuality(q);
  }
  applyQuality(q: QualitySettings) {
    this.target?.dispose();
    const i = this.scene.customRenderTargets.indexOf(this.target); if (i >= 0) this.scene.customRenderTargets.splice(i, 1);
    const t = new RenderTargetTexture('scopeView', q.scopeSize, this.scene, { generateMipMaps: false, type: Constants.TEXTURETYPE_HALF_FLOAT, samplingMode: Texture.BILINEAR_SAMPLINGMODE });
    t.samples = Math.min(q.msaa, 4); t.activeCamera = this.camera; t.renderList = null; t.refreshRate = q.scopeEvery; t.ignoreCameraViewport = true;
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.target = t; this.material.setTexture('sceneTex', t); this.active = false; this.mirage = q.mirage;
  }
  private mirage = true; private projection = new Matrix();
  private active = false;
  attach(lens: AbstractMesh) { lens.material = this.material; }
  get magnification() { return this.zoomNow; }
  /** Tangent of the half angle seen through the glass. */
  get halfTan() { return Math.tan(ScopeRenderer.HALF) / this.zoomNow; }

  /** power: 0 lowered, 1 at the eye. swing: how fast the view is turning. */
  update(dt: number, power: number, pos: Vector3, rot: Quaternion, swing: Vector2, kick: number, heat: number, subject: number, lensPixels: number, reduced: boolean) {
    this.t += dt; this.zoomNow = damp(this.zoomNow, this.zoom, 9, dt);
    const on = power > 0.02;
    if (on !== this.active) { this.active = on; const l = this.scene.customRenderTargets, i = l.indexOf(this.target); if (on && i < 0) l.push(this.target); if (!on && i >= 0) l.splice(i, 1); }
    const gx = reduced ? 0 : -swing.x * 0.1, gy = reduced ? 0 : swing.y * 0.1 + kick * 0.35;
    this.eye.x = damp(this.eye.x, Math.max(-0.5, Math.min(0.5, gx)), 7, dt); this.eye.y = damp(this.eye.y, Math.max(-0.5, Math.min(0.5, gy)), 7, dt);
    this.relief = damp(this.relief, (1 - power) * 0.9 + kick * 0.25, 12, dt);
    this.focusNow = damp(this.focusNow, this.focus, 6, dt);
    this.camera.position.copyFrom(pos); this.camera.rotationQuaternion!.copyFrom(rot); this.camera.fov = 2 * Math.atan(this.halfTan);
    // The target is square; without this the camera would take the screen's aspect ratio.
    Matrix.PerspectiveFovLHToRef(this.camera.fov, 1, this.camera.minZ, this.camera.maxZ, this.projection, true, this.scene.getEngine().isNDCHalfZRange, 0, this.scene.getEngine().useReverseDepthBuffer); this.camera.freezeProjectionMatrix(this.projection);
    const half = this.halfTan / TICK, m = this.material;
    const blur = Math.min(0.03, Math.abs(1 / Math.max(this.focusNow, 5) - 1 / Math.max(subject, 5)) * this.zoomNow * 0.05);
    m.setVector4('uEye', new Vector4(this.eye.x, this.eye.y, this.relief, power)); m.setVector4('uOpt', new Vector4(half, lensPixels / 2 / half, this.style, this.light));
    m.setVector4('uFx', new Vector4(blur, this.mirage && !reduced ? heat * 0.0003 * this.zoomNow : 0, this.t % 1000, 1.5 / this.target.getSize().width)); m.setColor3('uGlow', this.glow); m.setColor3('uTint', new Color3(1, 1, 1));
  }
}
