import { lazy, Suspense, useEffect, useState } from 'react';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { game } from '../core/state';
import type { Game } from '../engine/Game';
import { applyUpdate } from '../pwa/client';
import { t } from '../i18n/strings';
import { GameContext } from './kit';
import { Hud } from './Hud';
import { Panels } from './Panels';
import { TouchControls } from './TouchControls';
import { Failure, Loading, Menu, Monitor, Pause, Photo, Replay, Results, Showroom, UpdateBar, usePadMenus } from './Screens';

const FrontApp = lazy(() => import('./front/FrontApp'));
export function App({ getGame }: { getGame: () => Game | null }) {
  const front = useStore(game, (g) => g.world === 'front'), screen = useStore(game, (g) => g.screen), panel = useStore(game, (g) => g.panel), update = useStore(game, (g) => g.updateReady), s = useStore(settings, (x) => x), [edit, setEdit] = useState(false); usePadMenus();
  useEffect(() => { const r = document.documentElement; r.lang = s.lang; r.dir = s.lang === 'ar' ? 'rtl' : 'ltr'; r.style.fontSize = `${s.fontScale * 100}%`; r.dataset.contrast = String(s.contrast); r.dataset.motion = s.reducedMotion ? 'less' : 'full'; r.dataset.cvd = s.colorVision; document.title = t('title', s.lang); }, [s]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code !== 'Escape' || e.defaultPrevented || game.get().world === 'front') return; const g = game.get(); if (g.panel) game.set({ panel: null }); else if (g.screen === 'pause') getGame()?.setScreen('play'); else if (g.screen === 'photo') getGame()?.setScreen('pause'); else if (g.screen === 'replay') getGame()?.setScreen(g.result ? 'results' : 'pause'); else if (g.screen === 'showroom') getGame()?.setScreen('menu'); else return; e.stopImmediatePropagation(); };
    const p = (e: PointerEvent) => { const d = e.pointerType === 'touch' ? 'touch' : 'keyboard'; if (e.pointerType !== 'pen' && game.get().input !== d) game.set({ input: d }); }; window.addEventListener('keydown', f, true); window.addEventListener('pointerdown', p, true); return () => { window.removeEventListener('keydown', f, true); window.removeEventListener('pointerdown', p, true); }; }, [getGame]);
  return <GameContext.Provider value={getGame()}><div className={`ui s-${screen}${panel ? ' has-panel' : ''}`}>
    {screen === 'loading' && <Loading />}{screen === 'error' && <Failure />}{front && screen !== 'loading' && screen !== 'error' && <Suspense fallback={null}><FrontApp /></Suspense>}{!edit && !front && <>{screen === 'menu' && !panel && <Menu />}{screen === 'pause' && !panel && <Pause />}{screen === 'results' && <Results />}{screen === 'showroom' && <Showroom />}{screen === 'replay' && <Replay />}{screen === 'photo' && <Photo />}{screen === 'play' && <Hud />}<Panels onEditLayout={() => setEdit(true)} /></>}
    {edit && <TouchControls edit onDone={() => setEdit(false)} />}{s.perfMonitor && screen !== 'loading' && <Monitor />}{update && screen === 'menu' && !panel && <UpdateBar onUpdate={applyUpdate} />}
  </div></GameContext.Provider>;
}
