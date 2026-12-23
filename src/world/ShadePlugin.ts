import { MaterialPluginBase, RegisterMaterialPlugin, ShaderLanguage, type BaseTexture, type Material, type PBRMaterial, type RawTexture, type UniformBuffer } from '../engine/babylon';

/** Area covered by the baked ridge-shadow map: x0, z0, width, depth, cells per side. */
export const SHADE = { x: -760, z: -420, w: 1520, d: 1700, n: 192 };
/** Set by the terrain, read by every other lit material, so props sit in the same mountain shade as the ground. */
export const ridgeShade: { map: RawTexture | null } = { map: null };
/** Drifting cloud shadows: offset in metres, strength and cover. The noise map is set by the terrain. */
export const cloudShade: { map: BaseTexture | null; x: number; z: number; k: number; cover: number } = { map: null, x: 0, z: 0, k: 0, cover: 0.3 };
/** Share of direct sun that reaches a spot under the drifting clouds. Expects a sampler and `uDrift`. */
export const CLOUD_GLSL = (tex: string) => `float cloudSun(vec2 p){ vec2 q=(p+uDrift.xy)*0.0000335; float c=texture2D(${tex},q).r*0.62+texture2D(${tex},q*2.7+0.37).b*0.38; return 1.0-uDrift.z*smoothstep(uDrift.w,uDrift.w+0.13,c); }`;
/** Drifts the shadows with the wind. */
export function driftClouds(dt: number, w: { cloud: number; windX: number; windZ: number; fog: number }, sun: number) {
  const s = cloudShade; s.x -= (w.windX * 2.2 + 1.5) * dt; s.z -= (w.windZ * 2.2 + 0.6) * dt; const open = Math.min(1, Math.max(0, (w.cloud - 0.08) / 0.14)) * (1 - Math.min(1, Math.max(0, (w.cloud - 0.6) / 0.25))); s.k = 0.62 * open * sun * (1 - w.fog); s.cover = 0.66 - w.cloud * 0.34;
}

class ShadePlugin extends MaterialPluginBase {
  constructor(m: Material) { super(m as PBRMaterial, 'RidgeShade', 190); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'ShadePlugin'; }
  override getSamplers(s: string[]) { s.push('tRidge', 'tDrift'); }
  override getUniforms() { return { ubo: [{ name: 'uDrift', size: 4, type: 'vec4' }], fragment: 'uniform vec4 uDrift;' }; }
  override bindForSubMesh(u: UniformBuffer) { const c = cloudShade; u.updateFloat4('uDrift', c.x, c.z, c.k, c.cover); if (ridgeShade.map) u.setTexture('tRidge', ridgeShade.map); if (c.map) u.setTexture('tDrift', c.map); }
  override isReadyForSubMesh() { return !!ridgeShade.map?.isReady() && !!cloudShade.map?.isReady(); }
  override getCustomCode(type: string): Record<string, string> | null {
    return type === 'fragment' ? {
      CUSTOM_FRAGMENT_DEFINITIONS: `uniform sampler2D tRidge;\nuniform sampler2D tDrift;\n${CLOUD_GLSL('tDrift')}`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `{ float rs=texture2D(tRidge,(vPositionW.xz-vec2(${SHADE.x.toFixed(1)},${SHADE.z.toFixed(1)}))/vec2(${SHADE.w.toFixed(1)},${SHADE.d.toFixed(1)})).r*cloudSun(vPositionW.xz); finalDiffuse*=rs; finalSpecularScaled*=rs; }`,
    } : null;
  }
}
/** Call once, before any material is made. */
export function installRidgeShade() { RegisterMaterialPlugin('RidgeShade', (m) => (m.getClassName() === 'PBRMaterial' && m.name !== 'terrain' ? new ShadePlugin(m) : null)); }
