import { createEngine } from './engine/EngineManager';
import { Game } from './engine/Game';
const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; document.body.append(c);
const q = new URLSearchParams(location.search);
createEngine(c, q.has('gl') ? 'webgl' : 'auto').then(async (h) => { const g = new Game(h, c); g.autoLoop = false; (window as any).g = g; await g.ready; (window as any).ok = 1; }).catch((e) => { console.error(e); (window as any).fail = String(e.stack); });
