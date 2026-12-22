export type PresetName = 'ultra' | 'high' | 'medium' | 'low';
export interface QualitySettings {
  name: PresetName;
  /** Upper limit for device pixels per CSS pixel. */
  maxPixelRatio: number;
  shadowSize: 0 | 1024 | 2048; cascades: number; shadowDistance: number;
  terrainDetail: number; vegetation: number; grass: number; highModels: boolean;
  scopeSize: number; scopeEvery: number;
  post: boolean; bloom: boolean; ssao: boolean; msaa: number; sharpen: boolean;
  triplanar: boolean; cloudSteps: number; particles: number; mirage: boolean;
}
export const PRESETS: Record<PresetName, QualitySettings> = {
  ultra:  { name: 'ultra',  maxPixelRatio: 2,    shadowSize: 2048, cascades: 4, shadowDistance: 260, terrainDetail: 1,    vegetation: 1,    grass: 1,    highModels: true,  scopeSize: 1536, scopeEvery: 1, post: true,  bloom: true,  ssao: true,  msaa: 4, sharpen: true,  triplanar: true,  cloudSteps: 3, particles: 1,    mirage: true },
  high:   { name: 'high',   maxPixelRatio: 1.5,  shadowSize: 2048, cascades: 3, shadowDistance: 160, terrainDetail: 0.85, vegetation: 0.8,  grass: 0.65, highModels: true,  scopeSize: 1024, scopeEvery: 1, post: true,  bloom: true,  ssao: false, msaa: 4, sharpen: true,  triplanar: true,  cloudSteps: 2, particles: 0.7,  mirage: true },
  medium: { name: 'medium', maxPixelRatio: 1.5, shadowSize: 1024, cascades: 2, shadowDistance: 90,  terrainDetail: 0.65, vegetation: 0.5,  grass: 0.35, highModels: false, scopeSize: 768,  scopeEvery: 1, post: true,  bloom: false, ssao: false, msaa: 1, sharpen: false, triplanar: true,  cloudSteps: 1, particles: 0.4,  mirage: true },
  low:    { name: 'low',    maxPixelRatio: 1,    shadowSize: 0,    cascades: 2, shadowDistance: 0,   terrainDetail: 0.45, vegetation: 0.25, grass: 0.12, highModels: false, scopeSize: 512,  scopeEvery: 2, post: true,  bloom: false, ssao: false, msaa: 1, sharpen: false, triplanar: false, cloudSteps: 0, particles: 0.2,  mirage: false },
};
export const PRESET_ORDER: PresetName[] = ['low', 'medium', 'high', 'ultra'];

export interface DeviceInfo { mobile: boolean; cores: number; memory: number; gpu: string; webgpu: boolean }
/** First guess before any frame has been measured. Observed frame time corrects it later. */
export function guessPreset(d: DeviceInfo): PresetName {
  const g = d.gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'low';
  if (d.mobile) {
    // Safari hides the exact chip, so iPhones and iPads start in the middle; High stays one tap away.
    if (/apple/.test(g)) return 'medium';
    if (/adreno \(tm\) (7[3-9]|8)\d|mali-g7[1-9]\d|immortalis|xclipse/.test(g)) return 'medium';
    return d.cores >= 8 && d.memory >= 6 ? 'medium' : 'low';
  }
  if (/rtx|radeon rx [67-9]\d{3}|apple m[2-9]|arc a7/.test(g)) return 'ultra';
  if (/intel.*(hd|uhd)/.test(g)) return 'medium';
  return d.cores >= 8 ? 'high' : 'medium';
}
