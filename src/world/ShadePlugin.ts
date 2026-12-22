import { MaterialPluginBase, RegisterMaterialPlugin, ShaderLanguage, type Material, type PBRMaterial, type RawTexture, type UniformBuffer } from '../engine/babylon';

/** Area covered by the baked ridge-shadow map: x0, z0, width, depth, cells per side. */
export const SHADE = { x: -760, z: -420, w: 1520, d: 1700, n: 192 };
/** Set by the terrain, read by every other lit material, so props sit in the same mountain shade as the ground. */
export const ridgeShade: { map: RawTexture | null } = { map: null };

class ShadePlugin extends MaterialPluginBase {
  constructor(m: Material) { super(m as PBRMaterial, 'RidgeShade', 190); this._enable(true); }
  override isCompatible(l: ShaderLanguage) { return l === ShaderLanguage.GLSL; }
  override getClassName() { return 'ShadePlugin'; }
  override getSamplers(s: string[]) { s.push('tRidge'); }
  override bindForSubMesh(u: UniformBuffer) { if (ridgeShade.map) u.setTexture('tRidge', ridgeShade.map); }
  override isReadyForSubMesh() { return !!ridgeShade.map?.isReady(); }
  override getCustomCode(type: string): Record<string, string> | null {
    return type === 'fragment' ? {
      CUSTOM_FRAGMENT_DEFINITIONS: 'uniform sampler2D tRidge;',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `{ float rs=texture2D(tRidge,(vPositionW.xz-vec2(${SHADE.x.toFixed(1)},${SHADE.z.toFixed(1)}))/vec2(${SHADE.w.toFixed(1)},${SHADE.d.toFixed(1)})).r; finalDiffuse*=rs; finalSpecularScaled*=rs; }`,
    } : null;
  }
}
/** Call once, before any material is made. */
export function installRidgeShade() { RegisterMaterialPlugin('RidgeShade', (m) => (m.getClassName() === 'PBRMaterial' && m.name !== 'terrain' ? new ShadePlugin(m) : null)); }
