import {
  CascadedShadowGenerator, Color3, DirectionalLight, Effect, HDRFiltering, Mesh, MeshBuilder, RawTexture, ReflectionProbe, Scene,
  ShaderMaterial, SphericalHarmonics, SphericalPolynomial, Vector3, Vector4, type AbstractMesh,
} from '../engine/babylon';
import { clamp, lerp, smoothstep } from '../core/math';
import { sunDirection, type WeatherState } from '../sim/weather';
import { SKY_GLSL, skyRadiance, type SkyParams } from './skyModel';
import { currentLand } from '../sim/terrain';
import type { QualitySettings } from '../graphics/quality';
import { plate } from './plates';
import { log } from '../core/log';

Effect.ShadersStore['skyDomeVertexShader'] = /* glsl */ `precision highp float; attribute vec3 position; uniform mat4 viewProjection; uniform mat4 world; varying vec3 vDir;
void main(void){ vDir=position; vec4 p=viewProjection*world*vec4(position,1.0); gl_Position=p; }`;
Effect.ShadersStore['skyDomeFragmentShader'] = /* glsl */ `precision highp float; varying vec3 vDir; ${SKY_GLSL}
void main(void){ vec3 d=normalize(vDir); vec3 c=d.y<-0.02?mix(veil(skyBase(vec3(d.x,0.02,d.z)),0.0),uGround,smoothstep(0.02,0.2,-d.y)):fullSky(d);
gl_FragColor=vec4(c,1.0); }`;

/** Sun, moon, sky dome, image-based ambient light, fog colour and sun shadows. */
export class LightingManager {
  readonly sun: DirectionalLight;
  readonly sunDir = new Vector3(0, 1, 0);
  /** Direct sun strength 0..1 after clouds; used by materials and optics. */
  sunStrength = 1;
  night = 0;
  moonlit = false;
  /** How much sun reaches the ground near the viewer, 0..1; the exposure adapts to it like an eye. */
  localShade = 1;
  /** Scene exposure chosen for the current light level. */
  exposure = 1;
  private jump = true;
  readonly fog = new Color3();
  /** Sunlit air between the viewer and the far slopes. */
  readonly air = { strength: 0, color: new Color3() };
  shadows: CascadedShadowGenerator | null = null;
  private dome: Mesh;
  private skyMat: ShaderMaterial;
  private filter: HDRFiltering;
  private lastKey = '';
  private filtering = false;
  private params: SkyParams = { sun: { x: 0, y: 1, z: 0 }, turbidity: 3, cloud: 0, dust: 0, fog: 0, night: 0, moon: { x: 0, y: 1, z: 0 } };
  private casters: AbstractMesh[] = [];
  private clock = 0;

  constructor(private scene: Scene, private q: QualitySettings) {
    this.sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    this.sun.autoUpdateExtends = false;
    this.sun.shadowMinZ = -200; this.sun.shadowMaxZ = 500;

    this.dome = MeshBuilder.CreateSphere('sky', { diameter: 2, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
    this.dome.isPickable = false; this.dome.infiniteDistance = true; this.dome.applyFog = false; this.dome.alwaysSelectAsActiveMesh = true;
    this.dome.scaling.setAll(3200);
    this.skyMat = new ShaderMaterial('sky', scene, { vertex: 'skyDome', fragment: 'skyDome' }, {
      attributes: ['position'], uniforms: ['world', 'viewProjection', 'uSun', 'uMoon', 'uSky', 'uNight', 'uGround', 'uSunColor', 'uCloudSteps'], samplers: ['tBank'],
    });
    // The sky must never wait for a picture, so it starts with an empty one.
    this.skyMat.setTexture('tBank', RawTexture.CreateRGBATexture(new Uint8Array(4), 1, 1, scene, false, false)); const bank = plate('cloud', scene), up = () => { this.skyMat.setTexture('tBank', bank); this.lastKey = ''; }; if (bank.isReady()) up(); else bank.onLoadObservable.addOnce(up);
    this.skyMat.backFaceCulling = false; this.skyMat.disableDepthWrite = true;
    this.dome.material = this.skyMat; this.dome.renderingGroupId = 0;

    this.filter = new HDRFiltering(scene.getEngine(), { hdrScale: 1, quality: 64 });
    scene.fogMode = Scene.FOGMODE_EXP2;
  }

  applyQuality(q: QualitySettings) { this.q = q; this.buildShadows(); this.skyMat.setFloat('uCloudSteps', q.cloudSteps); }

  addCaster(...m: AbstractMesh[]) { for (const x of m) { this.casters.push(x); this.shadows?.addShadowCaster(x, false); } }

  removeCaster(m: AbstractMesh) { const i = this.casters.indexOf(m); if (i >= 0) this.casters.splice(i, 1); this.shadows?.removeShadowCaster(m, false); }

  private buildShadows() {
    this.shadows?.dispose(); this.shadows = null;
    if (!this.q.shadowSize || !CascadedShadowGenerator.IsSupported) return;
    const s = new CascadedShadowGenerator(this.q.shadowSize, this.sun);
    s.numCascades = this.q.cascades; s.lambda = 0.86; s.cascadeBlendPercentage = 0.08; s.stabilizeCascades = true;
    s.shadowMaxZ = this.q.shadowDistance; s.depthClamp = true; s.bias = 0.012; s.normalBias = 0.02;
    s.usePercentageCloserFiltering = true; s.filteringQuality = this.q.shadowSize >= 2048 ? 0 : 1;
    s.transparencyShadow = false; s.darkness = 0;
    for (const m of this.casters) if (!m.isDisposed()) s.addShadowCaster(m, false);
    this.shadows = s;
  }

  update(w: WeatherState, dt: number) {
    this.clock += dt;
    const sun = sunDirection(w.time), up = sun.elevation;
    this.night = 1 - smoothstep(-0.16, 0.02, up);
    const moon = sunDirection((w.time + 11.2) % 24);
    const day = smoothstep(-0.03, 0.16, up);
    const useMoon = up < -0.05; this.moonlit = useMoon;
    const l = useMoon ? moon : sun;
    this.sunDir.set(l.x, Math.max(l.y, 0.045), l.z).normalize();
    this.sun.direction.copyFrom(this.sunDir).scaleInPlace(-1);

    const veil = Math.max(smoothstep(0.35, 0.95, w.cloud) * 0.93, w.fog * 0.95, w.dust * 0.75);
    this.sunStrength = (useMoon ? 0.045 * this.night * smoothstep(0, 0.2, moon.elevation) : day) * (1 - veil);
    // Sunlight reddens as its path through the air gets longer.
    const air = 1 / (Math.max(l.y, 0) + 0.06), warm = useMoon ? 0 : 1;
    const r = Math.exp(-0.012 * air * warm), g = Math.exp(-0.05 * air * warm), b = Math.exp(-0.135 * air * warm);
    this.sun.diffuse.set(useMoon ? 0.62 : r, useMoon ? 0.76 : g, useMoon ? 1 : b);
    this.sun.specular.copyFrom(this.sun.diffuse);
    this.sun.intensity = 7.6 * this.sunStrength * 1;

    const p = this.params;
    p.sun = sun; p.moon = moon; p.turbidity = 2.6 + w.humidity * 0.02 + w.dust * 6; p.cloud = w.cloud; p.dust = w.dust; p.fog = w.fog; p.night = this.night;
    const m = this.skyMat, sc = this.sun.diffuse, sk = useMoon ? 0.03 : day;
    m.setVector3('uSun', new Vector3(sun.x, sun.y, sun.z)); m.setVector3('uMoon', new Vector3(moon.x, moon.y, moon.z));
    m.setVector4('uSky', new Vector4(p.turbidity, w.cloud, w.dust, w.fog));
    m.setVector4('uNight', new Vector4(this.night, this.clock, w.windX, w.windZ));
    m.setColor3('uSunColor', new Color3(sc.r * sk, sc.g * sk, sc.b * sk));

    // Fog takes the colour of the sky just above the horizon, looking down range.
    const c: [number, number, number] = [0, 0, 0], s: [number, number, number] = [0, 0, 0];
    for (const a of [-0.7, 0, 0.7]) { skyRadiance({ x: Math.sin(a), y: 0.05, z: Math.cos(a) }, p, c); s[0] += c[0] / 3; s[1] += c[1] / 3; s[2] += c[2] / 3; }
    const g22 = (v: number) => Math.pow(Math.max(v, 0), 1 / 2.2);
    this.fog.set(g22(s[0] * 0.92), g22(s[1] * 0.94), g22(s[2]));
    this.scene.fogColor.copyFrom(this.fog);
    const lit = this.sunStrength * (useMoon ? 0.3 : 0.42); this.air.strength = (currentLand() === 6 ? 0.2 : 0.62) * (1 - w.fog) * (1 - w.dust * 0.6); this.air.color.set(s[0] * 0.8 + this.sun.diffuse.r * lit, s[1] * 0.82 + this.sun.diffuse.g * lit * 0.9, s[2] * 0.86 + this.sun.diffuse.b * lit * 0.78);
    this.scene.fogDensity = lerp(0.00036, 0.0125, Math.pow(clamp(w.fog, 0, 1), 1.6)) + w.dust * w.dust * 0.0052 + w.rain * 0.0016 + w.humidity * 0.0000012;

    const lum = this.sunStrength * (useMoon ? 0.9 : 0.3 + 0.6 * this.localShade) + clamp((s[0] + s[1] + s[2]) / 3, 0, 1) * 0.55 + 0.006;
    const goal = clamp(1.36 / Math.pow(lum, 0.62), 0.95, 13);
    if (dt <= 0) this.jump = true;

    const key = [up.toFixed(2), w.cloud.toFixed(1), w.fog.toFixed(1), w.dust.toFixed(1), this.night.toFixed(1)].join();
    if (key !== this.lastKey && !this.filtering) { this.lastKey = key; this.refreshAmbient(); }
    // A jump to another place waits for the sky light to be redrawn; otherwise night eyes would see daylight as a white flash.
    if (!this.jump) this.exposure = lerp(this.exposure, goal, 1 - Math.exp(-dt * 1.4)); else if (!this.filtering) { this.exposure = goal; this.jump = false; }
  }

  private refreshAmbient() {
    const sh = new SphericalHarmonics(), c: [number, number, number] = [0, 0, 0], n = 600, p = this.params;
    // Average sky first, so the ground can bounce it back.
    let sky = [0, 0, 0];
    for (let i = 0; i < 64; i++) { const y = (i + 0.5) / 64, r = Math.sqrt(1 - y * y), a = i * 2.39996; skyRadiance({ x: r * Math.cos(a), y, z: r * Math.sin(a) }, p, c); sky = sky.map((v, k) => v + (c[k]! * y) / 32); }
    const k = Math.max(this.sunDir.y, 0) * this.sun.intensity / Math.PI;
    const ground = [0.44, 0.35, 0.255].map((a, i) => a * (sky[i]! + k * [this.sun.diffuse.r, this.sun.diffuse.g, this.sun.diffuse.b][i]!));
    this.skyMat.setColor3('uGround', new Color3(ground[0], ground[1], ground[2]));
    const dir = new Vector3(), col = new Color3();
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      dir.set(r * Math.cos(a), y, r * Math.sin(a));
      if (y > 0) skyRadiance(dir, p, c); else { c[0] = ground[0]!; c[1] = ground[1]!; c[2] = ground[2]!; }
      col.set(c[0], c[1], c[2]);
      sh.addLight(dir, col, (4 * Math.PI) / n);
    }
    sh.convertIncidentRadianceToIrradiance(); sh.convertIrradianceToLambertianRadiance();
    void this.renderProbe(SphericalPolynomial.FromHarmonics(sh));
  }

  /** Draws the sky into a fresh cube, blurs it per roughness level, then swaps it in. */
  private async renderProbe(poly: SphericalPolynomial) {
    this.filtering = true;
    const probe = new ReflectionProbe('ibl', 128, this.scene, true, true, true);
    probe.renderList!.push(this.dome); probe.position.setAll(0); probe.refreshRate = 0;
    try {
      await this.skyMat.forceCompilationAsync(this.dome);
      probe.cubeTexture.render(true);
      await this.filter.prefilter(probe.cubeTexture);
      probe.cubeTexture.sphericalPolynomial = poly;
      const old = this.current; this.current = probe;
      this.scene.environmentTexture = probe.cubeTexture; this.scene.environmentIntensity = 1.3; old?.dispose();
    } catch (e) { log.warn('ambient light update skipped', e); probe.dispose(); }
    this.filtering = false;
  }
  private current: ReflectionProbe | null = null;
  get ambientReady() { return !!this.scene.environmentTexture; }
}
