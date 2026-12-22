import { Engine, Logger, MeshoptCompression, type AbstractEngine } from './babylon';
import type { DeviceInfo } from '../graphics/quality';
import { log } from '../core/log';
import { mobile } from '../core/device';

const base = new URL('.', document.baseURI).href;
export const vendor = (p: string) => new URL(`vendor/${p}`, base).href;

export interface EngineHandle { engine: AbstractEngine; backend: 'WebGPU' | 'WebGL 2'; device: DeviceInfo }

/** Creates the best available renderer: WebGPU first, WebGL 2 otherwise. */
export async function createEngine(canvas: HTMLCanvasElement, prefer: 'auto' | 'webgl'): Promise<EngineHandle> {
  Logger.LogLevels = Logger.ErrorLogLevel | Logger.WarningLogLevel;
  MeshoptCompression.Configuration = { decoder: { url: vendor('meshopt_decoder.js') } };
  const info = (gpu: string, webgpu: boolean): DeviceInfo => ({ mobile, cores: navigator.hardwareConcurrency || 4, memory: (navigator as { deviceMemory?: number }).deviceMemory ?? 4, gpu, webgpu });
  // Phones start on WebGL 2 until the WebGPU path has been confirmed on real handsets.
  if (prefer === 'auto' && !mobile && 'gpu' in navigator) {
    try {
      const { WebGPUEngine } = await import('@babylonjs/core/Engines/webgpuEngine');
      if (await WebGPUEngine.IsSupportedAsync) {
        const e = new WebGPUEngine(canvas, { antialias: false, stencil: false, powerPreference: 'high-performance', audioEngine: false });
        await e.initAsync({ jsPath: vendor('glslang/glslang.js'), wasmPath: vendor('glslang/glslang.wasm') }, { jsPath: vendor('twgsl/twgsl.js'), wasmPath: vendor('twgsl/twgsl.wasm') });
        const i = e.getInfo(); return { engine: e, backend: 'WebGPU', device: info(`${i.vendor} ${i.renderer}`, true) };
      }
    } catch (e) { log.warn('WebGPU unavailable, using WebGL 2', e); }
  }
  // A canvas that has handed out a WebGPU context cannot switch, so the caller retries on a fresh one.
  if (!canvas.getContext('webgl2', { antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })) throw new Error('no-webgl2');
  // A lost context is handled by starting the game again (see main.tsx), so the engine need not keep spare copies of everything.
  const e = new Engine(canvas, false, { antialias: false, stencil: false, alpha: false, powerPreference: 'high-performance', audioEngine: false, preserveDrawingBuffer: false, doNotHandleContextLost: true });
  return { engine: e, backend: 'WebGL 2', device: info(e.getGlInfo().renderer, false) };
}
