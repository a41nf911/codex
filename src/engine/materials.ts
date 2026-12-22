import { Color3, PBRMaterial, Scene, Texture } from './babylon';
import { textureUrl } from '../core/device';

/** Shared physically based materials. Cached per scene. */
export class MaterialLibrary {
  private cache = new Map<string, PBRMaterial>();
  constructor(private scene: Scene) {}

  private make(name: string, build: (m: PBRMaterial) => void): PBRMaterial {
    let m = this.cache.get(name);
    if (!m) { m = new PBRMaterial(name, this.scene); m.metallic = 0; m.roughness = 0.8; build(m); this.cache.set(name, m); }
    return m;
  }
  private tex(file: string, scale: number): Texture {
    const t = new Texture(textureUrl(file), this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.uScale = t.vScale = scale; t.anisotropicFilteringLevel = 8; return t;
  }
  scanned(set: 'walnut' | 'planks' | 'concrete' | 'plaster' | 'fabric', scale: number, tint = '#ffffff', key = ''): PBRMaterial {
    return this.make(`${set}${scale}${tint}${key}`, (m) => {
      m.albedoTexture = this.tex(`${set}_c`, scale); m.bumpTexture = this.tex(`${set}_n`, scale);
      m.metallicTexture = this.tex(`${set}_orm`, scale);
      m.useAmbientOcclusionFromMetallicTextureRed = true; m.useRoughnessFromMetallicTextureGreen = true; m.useRoughnessFromMetallicTextureAlpha = false; m.useMetallnessFromMetallicTextureBlue = false;
      m.metallic = 0; m.roughness = 1; m.albedoColor = Color3.FromHexString(tint).toLinearSpace();
    });
  }
  metal(name: string, color: string, roughness: number, metallic = 1): PBRMaterial {
    return this.make(`metal:${name}`, (m) => { m.albedoColor = Color3.FromHexString(color).toLinearSpace(); m.metallic = metallic; m.roughness = roughness; });
  }
  polymer(name: string, color: string, roughness = 0.62): PBRMaterial {
    return this.make(`poly:${name}`, (m) => { m.albedoColor = Color3.FromHexString(color).toLinearSpace(); m.metallic = 0; m.roughness = roughness; });
  }
  /** Oiled walnut with a thin clear finish. */
  stockWood(): PBRMaterial {
    const m = this.scanned('walnut', 1, '#ffffff', 'stock');
    m.clearCoat.isEnabled = true; m.clearCoat.intensity = 0.45; m.clearCoat.roughness = 0.28; m.roughness = 0.8; return m;
  }
  setWetness(w: number) {
    for (const [k, m] of this.cache) if (k.startsWith('concrete') || k.startsWith('planks')) { m.roughness = 1 - 0.6 * w; const f = 1 - 0.35 * w; m.environmentIntensity = 1; m.directIntensity = f; }
  }
  get(name: string) { return this.cache.get(name); }
}
