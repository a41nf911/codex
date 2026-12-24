import { installTaps } from './ui/tap';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import './ui/style.css';
import { App } from './ui/App';
import { game } from './core/state';
import { log } from './core/log';
import { settings } from './core/settings';
import { mobile } from './core/device';
import type { PresetName } from './graphics/quality';
import { startPwa } from './pwa/client';
import type { Game } from './engine/Game';
import type { FrontGame } from './front/FrontGame';
installTaps();

const q = new URLSearchParams(location.search), test = q.has('test'); type Running = Game | FrontGame; let current: Running | null = null;
const root = createRoot(document.getElementById('root')!); const getGame = () => current as Game | null; const draw = () => root.render(<App getGame={getGame} />);
let busy = false; if (q.has('front')) game.set({ world: 'front' });
if (matchMedia('(pointer: coarse)').matches) game.set({ input: 'touch' });
draw();
const makeCanvas = () => { document.querySelector('canvas.world')?.remove(); const c = document.createElement('canvas'); c.className = 'world'; c.setAttribute('aria-hidden', 'true'); document.body.prepend(c); return c; };

async function boot(mode: 'auto' | 'webgl'): Promise<void> {
  const front = game.get().world === 'front', load = front ? import('./front/FrontGame').then((m) => m.FrontGame) : import('./engine/Game').then((m) => m.Game), [{ createEngine }, Made] = await Promise.all([import('./engine/EngineManager'), load]);
  const c = makeCanvas(), handle = await createEngine(c, mode), g = new Made(handle, c); g.autoLoop = !test; current = g; g.onFail = (why) => void recover(why); if (test) Object.assign(window, { g, store: game, settings }); await g.ready; draw(); if (test) Object.assign(window, { ok: (window as { ok?: number }).ok ? 2 : 1 });
}
/** Only one of the two games is alive at a time, so a phone never holds both in memory. */
let world = game.get().world;
game.subscribe(() => { const w = game.get().world; if (w === world || busy) return; world = w; busy = true; void change().finally(() => { busy = false; }); });
async function change() {
  const old = current; game.set({ screen: 'loading', panel: null, device: null, load: 0, loadStep: 'engine', input: game.get().input }); current = null; draw(); await new Promise((r) => setTimeout(r, 60)); try { old?.dispose(); } catch (e) { log.warn('clean-up incomplete', e); }
  try { await boot(settings.get().backend === 'webgl' || q.has('gl') ? 'webgl' : 'auto'); } catch (e) { log.warn('first renderer failed, retrying with WebGL 2', e); try { (current as Running | null)?.dispose(); } catch { /* half built */ } current = null; try { await boot('webgl'); } catch (e2) { log.error('changing over failed', e2); game.set({ screen: 'error', error: 'other' }); } }
}
/* A phone that runs short of memory takes the graphics away, or ends the page. Both are answered with a fresh, lighter start. */
const MARK = 'prx.run', lighter: Record<string, PresetName> = { ultra: 'high', high: 'medium', medium: 'low', low: 'low' };
const mark = (v: string | null) => { try { if (v === null) sessionStorage.removeItem(MARK); else sessionStorage.setItem(MARK, v); } catch { /* storage may be blocked */ } };
let restarts = 0;
async function recover(why: string): Promise<void> {
  if (busy) return; busy = true; log.warn('restarting the picture:', why); const old = current, s = game.get(), mode = s.mode, playing = ['play', 'pause', 'photo', 'replay'].includes(s.screen), from = old?.quality.name ?? 'low';
  try {
    if (++restarts > 4) throw new Error(`stopped after ${restarts} restarts: ${why}`);
    if (why !== 'context' || !document.hidden) settings.set({ quality: lighter[from] ?? 'low' });
    game.set({ screen: 'loading', panel: null, device: null, load: 0 }); try { old?.dispose(); } catch (e) { log.warn('clean-up incomplete', e); } current = null; draw();
    if (document.hidden) await new Promise<void>((ok) => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); ok(); } }; document.addEventListener('visibilitychange', f); });
    await new Promise((r) => setTimeout(r, 400)); await boot('webgl'); const now = current as Running | null; if (playing && now) { if (now instanceof Object && 'walker' in now) now.play(); else (now as Game).play(mode); now.setScreen('pause'); }
  } catch (e) { log.error('restart failed', e); game.set({ screen: 'error', error: 'other' }); } finally { busy = false; }
}
if (mobile && !test) {
  // Still set from last time without a goodbye: the page was ended while drawing, so begin one step lighter.
  let last: string | null = null; try { last = sessionStorage.getItem(MARK); } catch { /* storage may be blocked */ }
  if (last) { log.warn('last run ended early on', last); settings.set({ quality: lighter[last] ?? 'low' }); }
  setInterval(() => { if (current && !document.hidden) mark(current.quality.name); }, 2000); document.addEventListener('visibilitychange', () => { if (document.hidden) mark(null); }); window.addEventListener('pagehide', () => mark(null));
}
const want = q.has('gl') ? 'webgl' : settings.get().backend;
boot(want).catch((e: unknown) => {
  // A canvas that has held a WebGPU context cannot give a WebGL one, so the retry uses a new canvas.
  if (want === 'auto' && !String(e).includes('no-webgl2')) { log.warn('first renderer failed, retrying with WebGL 2', e); current?.dispose(); current = null; return boot('webgl'); } throw e;
}).catch((e: unknown) => { log.error('start-up failed', e); game.set({ screen: 'error', error: String(e).includes('no-webgl2') ? 'no-webgl2' : 'other' }); if (test) Object.assign(window, { fail: String(e instanceof Error ? e.stack : e) }); });
void startPwa();
