import { Texture, type ParticleSystem, type Scene } from '../engine/babylon';
import { mobile, textureUrl } from '../core/device';

/**
 * Moving pictures of fire, blasts, smoke and thrown-up earth. They were simulated
 * and path traced ahead of time (tools/bloodshot), 16 moments each, four across.
 */
export type PlateName = 'fire' | 'blast' | 'smoke' | 'earth' | 'cloud';
export const PLATE = { frames: 16, across: 4, side: mobile ? 128 : 256 };
const kept = new WeakMap<Scene, Map<string, Texture>>();
export function plate(name: PlateName, scene: Scene): Texture {
  let m = kept.get(scene); if (!m) kept.set(scene, (m = new Map())); let t = m.get(name);
  if (!t || !t.getInternalTexture()) { t = new Texture(textureUrl(`fx_${name}`), scene, name === 'cloud', name === 'cloud', Texture.BILINEAR_SAMPLINGMODE); t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; m.set(name, t); }
  return t;
}
/** Corner coordinates of one moment, for a plane from MeshBuilder. These sheets keep their first row at zero, as particles expect. */
export function plateUv(f: number, out: Float32Array): Float32Array { const e = 1 / PLATE.across, u = (f % PLATE.across) * e, v = Math.floor(f / PLATE.across) * e; out[0] = out[6] = u; out[2] = out[4] = u + e; out[1] = out[3] = v + e; out[5] = out[7] = v; return out; }
/** Every particle runs through the moments from `first` to `last` while it lives. */
export function playPlate(p: ParticleSystem, name: PlateName, first = 0, last = PLATE.frames - 1, scene = p.getScene()!) {
  p.particleTexture = plate(name, scene); p.isAnimationSheetEnabled = true; p.spriteCellWidth = p.spriteCellHeight = PLATE.side; p.startSpriteCellID = first; p.endSpriteCellID = last; p.spriteCellChangeSpeed = 1; p.spriteCellLoop = false;
}

const hides = new WeakMap<Scene, Texture>();
/** Repeating close-up relief, traced from real geometry by the same tool. Red: short fur. Green: woven thread. Blue: cast grain. */
export function skins(scene: Scene): Texture { let t = hides.get(scene); if (!t || !t.getInternalTexture()) { t = new Texture(textureUrl('skins'), scene, false, true, Texture.TRILINEAR_SAMPLINGMODE); t.gammaSpace = false; t.anisotropicFilteringLevel = mobile ? 2 : 8; hides.set(scene, t); } return t; }
/** Side of that picture in dots. */
export const SKIN_SIDE = mobile ? 512 : 1024;
/** Bends the normal by a height in metres, given the height here and one screen dot to the right and up. */
export const RELIEF_GLSL = 'vec3 relief(vec3 n,vec3 px,vec3 py,float h,float hx,float hy){ vec3 r1=cross(py,n); vec3 r2=cross(n,px); float det=dot(px,r1); vec3 g=sign(det)*((hx-h)*r1+(hy-h)*r2); return normalize(abs(det)*n-g); }';
