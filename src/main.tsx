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
import { startPwa } from './pwa/client';
import type { Game } from './engine/Game';

const q = new URLSearchParams(location.search), test = q.has('test'); let current: Game | null = null;
const root = createRoot(document.getElementById('root')!); const getGame = () => current; const draw = () => root.render(<App getGame={getGame} />);
if (matchMedia('(pointer: coarse)').matches) game.set({ input: 'touch' });
draw();
const makeCanvas = () => { document.querySelector('canvas.world')?.remove(); const c = document.createElement('canvas'); c.className = 'world'; c.setAttribute('aria-hidden', 'true'); document.body.prepend(c); return c; };

async function boot(mode: 'auto' | 'webgl'): Promise<void> {
  const [{ createEngine }, { Game }] = await Promise.all([import('./engine/EngineManager'), import('./engine/Game')]); const c = makeCanvas(); const handle = await createEngine(c, mode);
  const g = new Game(handle, c); g.autoLoop = !test; current = g; if (test) Object.assign(window, { g, store: game, settings }); await g.ready; draw(); if (test) Object.assign(window, { ok: 1 });
}
const want = q.has('gl') ? 'webgl' : settings.get().backend;
boot(want).catch((e: unknown) => {
  // A canvas that has held a WebGPU context cannot give a WebGL one, so the retry uses a new canvas.
  if (want === 'auto' && !String(e).includes('no-webgl2')) { log.warn('first renderer failed, retrying with WebGL 2', e); current?.dispose(); current = null; return boot('webgl'); } throw e;
}).catch((e: unknown) => { log.error('start-up failed', e); game.set({ screen: 'error', error: String(e).includes('no-webgl2') ? 'no-webgl2' : 'other' }); if (test) Object.assign(window, { fail: String(e instanceof Error ? e.stack : e) }); });
void startPwa();
