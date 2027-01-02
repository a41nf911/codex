import type { Camera, Scene, Vector3 } from '../engine/babylon';
import { log } from '../core/log';
import { textureUrl } from '../core/device';

/** The parts of the Effekseer runtime used here. Its world has z the other way round. */
interface Handle { readonly exists: boolean; stop(): void; setScale(x: number, y: number, z: number): void; setRotation(x: number, y: number, z: number): void; setAllColor(r: number, g: number, b: number, a: number): void; setSpeed(v: number): void }
interface Context { init(gl: WebGL2RenderingContext, o: object): void; update(frames: number): void; draw(): void; setProjectionMatrix(m: ArrayLike<number>): void; setCameraMatrix(m: ArrayLike<number>): void; loadEffect(data: ArrayBuffer, scale: number, ok: () => void, no: (why: string, path: string) => void): object; setResourceLoader(f: (path: string, ok: (image: HTMLImageElement) => void, no?: (why: string, path: string) => void) => void): void; play(e: object, x: number, y: number, z: number): Handle | null; setRestorationOfStatesFlag(on: boolean): void; stopAll(): void }
interface Runtime { initRuntime(wasm: string, ok: () => void, no: () => void): void; createContext(): Context | null; releaseContext(c: Context): void }
/** What of the engine has to be told that someone else drew with its graphics context. */
interface Shared { _gl: WebGL2RenderingContext; wipeCaches(all?: boolean): void; unbindInstanceAttributes(): void; unbindAllAttributes(): void }

const home = 'assets/effekseer/';
let runtime: Promise<Runtime> | null = null;
function load(): Promise<Runtime> {
  return (runtime ??= new Promise<Runtime>((ok, no) => {
    const s = document.createElement('script'); s.src = `${home}effekseer.min.js`; s.onerror = () => no(new Error('effekseer script'));
    s.onload = () => { const r = (window as unknown as { effekseer?: Runtime }).effekseer; if (!r) no(new Error('effekseer missing')); else r.initRuntime(`${home}effekseer.wasm`, () => ok(r), () => no(new Error('effekseer wasm'))); };
    document.head.append(s);
  }).catch((e: unknown) => { runtime = null; throw e; }));
}
/** The runtime opens a sound device of its own, which a phone should not be asked for: our sounds are made elsewhere. */
function silent(f: () => void) { const w = window as unknown as Record<string, unknown>, names = ['AudioContext', 'webkitAudioContext'], was = names.map((n) => w[n]); for (const n of names) w[n] = undefined; try { f(); } finally { names.forEach((n, i) => (w[n] = was[i])); } }

/** One explosion played by Effekseer, drawn into the same picture as the rest of the scene. WebGL 2 only. */
export class Boom {
  private live: Handle[] = []; private view = new Float32Array(16); private lens = new Float32Array(16); private cameras: Camera[] = []; /** How many may burn at once. */ most = 3;
  private constructor(private scene: Scene, private rt: Runtime, private ctx: Context, private smoke: object, private fire: object) {
    scene.onAfterRenderingGroupObservable.add((g) => { if (g.renderingGroupId === 0 && this.live.length && g.camera && this.cameras.includes(g.camera)) this.draw(); }); scene.onDisposeObservable.add(() => { this.live = []; this.rt.releaseContext(this.ctx); });
  }
  static async make(scene: Scene, cameras: Camera[], squares = 1400): Promise<Boom | null> {
    try {
      const e = scene.getEngine() as unknown as Shared, [rt, data] = await Promise.all([load(), fetch(`${home}blast.json`).then((r) => r.json() as Promise<{ smoke: string; fire: string }>)]); if (scene.isDisposed || !e._gl) return null;
      const ctx = rt.createContext(); if (!ctx) return null; silent(() => ctx.init(e._gl, { instanceMaxCount: squares, squareMaxCount: squares })); ctx.setRestorationOfStatesFlag(false); ctx.setResourceLoader((path, ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no?.('picture', path); i.src = textureUrl(path.replace(/^.*\/|\.\w+$/g, '')); });
      const open = (s: string) => new Promise<object>((ok, no) => { const q = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer, f = ctx.loadEffect(q, 1, () => ok(f), (why, path) => no(new Error(`${why} ${path}`))); });
      const smoke = await open(data.smoke), fire = await open(data.fire); e.wipeCaches(true); const b = new Boom(scene, rt, ctx, smoke, fire); b.cameras = cameras; log.info('effekseer ready'); return b;
    } catch (e) { log.warn('effekseer not used', e); return null; }
  }
  /** The size is a radius in metres. False when too many are burning already. */
  play(at: Vector3, size: number, light: number): boolean {
    this.live = this.live.filter((h) => h.exists); if (this.live.length >= this.most * 2) return false; const l = 0.25 + 0.75 * light, turn = Math.random() * 6.28, slow = Math.min(1.15, Math.max(0.72, 1.25 - size * 0.07));
    for (const e of [this.smoke, this.fire]) { const h = this.ctx.play(e, at.x, at.y, -at.z); if (!h) continue; h.setScale(size, size, size); h.setRotation(0, turn * 0.15, 0); h.setSpeed(slow); if (e === this.smoke) h.setAllColor(Math.round(255 * l), Math.round(255 * l), Math.round(255 * l), 255); this.live.push(h); }
    return true;
  }
  clear() { this.ctx.stopAll(); this.live = []; }
  update(dt: number) { if (!this.live.length || dt <= 0) return; this.ctx.update(dt * 60); this.live = this.live.filter((h) => h.exists); }
  private draw() {
    const e = this.scene.getEngine() as unknown as Shared, v = this.scene.getViewMatrix().m, p = this.scene.getProjectionMatrix().m;
    // The same picture with z turned round on both sides of the view.
    for (let i = 0; i < 16; i++) { const r = i >> 2, c = i & 3; this.view[i] = v[i]! * (r === 2 ? -1 : 1) * (c === 2 ? -1 : 1); this.lens[i] = p[i]! * (r === 2 ? -1 : 1); }
    e.unbindInstanceAttributes(); this.ctx.setProjectionMatrix(this.lens); this.ctx.setCameraMatrix(this.view); this.ctx.draw(); e._gl.bindVertexArray(null); e.wipeCaches(true); e.unbindAllAttributes();
  }
}
