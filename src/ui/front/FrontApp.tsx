import { useEffect, useState } from 'react';
import { settings } from '../../core/settings';
import { game } from '../../core/state';
import { useStore } from '../../core/store';
import { LOADOUT } from '../../front/Arsenal';
import { front, KIT, STORY, type HideId, type MissionId } from '../../front/state';
import type { Level } from '../../front/War';
import { useWords } from '../../front/words';
import { EQUIPMENT } from '../../equipment/catalog';
import { clock, num, type Key } from '../../i18n/strings';
import { Button, Choice, click, setS, Sheet, Slider, Toggle, useT } from '../kit';
import { Stars } from '../Panels';
import { SettingsPanel } from '../SettingsPanel';
import { FrontHud } from './FrontHud';
import { FrontTouch } from './FrontTouch';
import { useFront } from './use';
import './front.css';

const GOALS: Record<MissionId, string[]> = { exit: ['emerge', 'clear_square', 'withdraw'], roofs: ['emerge', 'climb_roof', 'roof_snipers', 'withdraw'], convoy: ['emerge', 'stop_convoy', 'withdraw'], district: ['emerge', 'clear_gate', 'take_post', 'hold_post', 'last_tank'], free: ['free_all'], train: ['train_all'], snipe: ['snipe_all'], waves: ['waves_s'] };
const leave = () => game.set({ world: 'range' });

function Notice() {
  const g = useFront(), w = useWords(), t = useT(), s = useStore(settings, (x) => x);
  return <main className="menu pause fnotice"><header><h1>{w('notice_h')}</h1><p>{w('notice_1')}</p><p>{w('notice_2')}</p></header><div className="opts"><Toggle label={t('blood')} value={s.blood} onChange={(blood) => setS({ blood })} /><Slider label={t('v_voice')} value={s.volVoice} min={0} max={1} text={`${num(s.volVoice * 100)}%`} onChange={(volVoice) => setS({ volVoice })} /><small>{w('notice_change')}</small><div className="row"><Button kind="primary" onClick={() => g?.accept()}>{w('notice_ok')}</Button><Button onClick={leave}>{w('range')}</Button></div></div></main>;
}
function FrontMenu() {
  const g = useFront(), w = useWords(), t = useT(), done = useStore(front, (f) => f.done), wave = useStore(front, (f) => f.bestWave), far = useStore(front, (f) => f.bestShot), lang = useStore(settings, (s) => s.lang), next = STORY.find((m) => !done[m]) ?? 'district', open = (m: MissionId) => () => { click(g as never); g?.brief(m); };
  return <main className="menu fmenu"><header><h1>{t('front')}</h1><p>{w('place')}</p></header><nav>{STORY.map((m, i) => <button type="button" key={m} className={m === next ? 'lead' : ''} onClick={open(m)}><span className="n" dir="ltr">{i + 1}</span>{w(m)}{done[m] ? <Stars n={done[m]} /> : null}</button>)}<button type="button" onClick={open('snipe')}>{w('snipe')}{far > 0 && <small>{w('farthest')} <span dir="ltr">{far}</span> {t('units_m')}</small>}</button><button type="button" onClick={open('train')}>{w('train')}</button><button type="button" onClick={open('free')}>{w('free')}</button><button type="button" onClick={open('waves')}>{w('waves')}{wave > 0 && <small>{w('best_wave')} <span dir="ltr">{wave}</span></small>}</button><button type="button" onClick={() => { click(g as never); game.set({ panel: 'settings' }); }}>{t('settings')}</button><button type="button" onClick={leave}>{w('range')}</button></nav><button type="button" className="lang" lang={lang === 'ar' ? 'en' : 'ar'} onClick={() => settings.set({ lang: lang === 'ar' ? 'en' : 'ar' })}>{lang === 'ar' ? 'English' : 'العربية'}</button></main>;
}
function Difficulty() { const w = useWords(), level = useStore(front, (f) => f.level); return <Choice<Level> label={w('level')} value={level} options={[[0, w('l0')], [1, w('l1')], [2, w('l2')]]} onChange={(v) => front.set({ level: v })} />; }
function Stealth() { const g = useFront(), w = useWords(), on = useStore(front, (f) => f.stealth), m = useStore(front, (f) => f.mission); return <Toggle label={w('stealth')} note={w(m === 'waves' ? 'stealth_w' : 'stealth_n')} value={on} onChange={(v) => g?.stealth(v)} />; }
function Brief() {
  const g = useFront(), w = useWords(), m = useStore(front, (f) => f.mission);
  return <Sheet title={w(m)} onClose={() => front.set({ stage: 'menu' })}><p>{w(`${m}_d`)}</p><div><h3>{w('goals')}</h3><ol className="goals">{GOALS[m].map((k) => <li key={k}>{w(k)}</li>)}</ol></div><Stealth /><Difficulty /><div className="row go"><Button kind="primary" onClick={() => g?.play(m)}>{w('start')}</Button></div></Sheet>;
}
function Setup() {
  const g = useFront(), w = useWords(), t = useT(), m = useStore(front, (x) => x.mission), hide = useStore(front, (x) => x.hide), alone = m === 'snipe', kit = useStore(front, (x) => x.kit), f = useStore(front, (x) => x.free), set = (p: Partial<typeof f>) => front.set({ free: { ...f, ...p } }), sl = (k: 'men' | 'cars' | 'drones' | 'helis' | 'team', label: string, min: number, max: number) => <Slider label={w(label)} value={f[k]} min={min} max={max} step={1} onChange={(v) => set({ [k]: v })} />;
  return <Sheet title={w(m)} onClose={() => front.set({ stage: 'menu' })}><p>{w(`${m}_d`)}</p>{alone && <Choice<HideId> label={w('hide')} value={hide} options={[['roof', w('h_roof')], ['window', w('h_window')], ['rubble', w('h_rubble')]]} onChange={(v) => front.set({ hide: v })} />}{!alone && <Stealth />}{sl('men', 'men', 4, 60)}{sl('cars', 'cars', 0, 4)}{sl('drones', 'drones', 0, 3)}{sl('helis', 'helis', 0, 5)}{!alone && sl('team', 'mates', 0, 4)}{!alone && <Difficulty />}
    <div className="choice" role="group" aria-label={w('arms')}><span className="lbl">{w('arms')}</span><div>{KIT.map((i) => { const a = LOADOUT[i]!, mine = alone ? kit : f.arms, on = mine.includes(i); return <button type="button" key={a.key} aria-pressed={on} onClick={() => { click(g as never); const arms = KIT.filter((x) => (x === i ? !on : mine.includes(x))); if (!arms.length) return; if (alone) front.set({ kit: arms }); else set({ arms }); }}>{a.name ? w(a.name) : t(EQUIPMENT[a.index]!.id)}</button>; })}</div></div><div className="row go"><Button kind="primary" onClick={() => g?.play(m)}>{w('start')}</Button></div></Sheet>;
}
function FrontPause() {
  const g = useFront(), w = useWords(), t = useT(), m = useStore(front, (f) => f.mission), step = useStore(front, (f) => f.step), veil = useStore(front, (f) => f.stealth), b = (label: string, f: () => void) => <button type="button" onClick={() => { click(g as never); f(); }}>{label}</button>;
  return <main className="menu pause"><header><h1>{t('paused')}</h1><p>{w(m)}{step && step !== 'waves' && step !== 'train_all' && step !== 'snipe_all' ? `: ${w(step)}` : ''}</p></header><nav><button type="button" className="lead" onClick={() => g?.setScreen('play')}>{t('resume')}</button>{m !== 'snipe' && b(`${w('stealth')}: ${w(veil ? 'on' : 'off')}`, () => g?.stealth(!veil))}{b(t('restart'), () => g?.play(m))}{b(t('settings'), () => game.set({ panel: 'settings' }))}{b(w('quit'), () => g?.quit())}</nav></main>;
}
function FrontResults() {
  const g = useFront(), w = useWords(), t = useT(), r = useStore(front, (f) => f.result); if (!r) return null; const i = STORY.indexOf(r.mission), next = r.won ? STORY[i + 1] : undefined, wave = r.mission === 'waves';
  const tiles: [string, string][] = [[w('kills'), num(r.kills)], [w('cars_n'), num(r.cars)], [t('accuracy'), `${num(r.shots ? (Math.min(r.hits, r.shots) / r.shots) * 100 : 0)}%`], [t('time' as Key), clock(r.seconds)]];
  return <main className="menu results fres"><header><p>{w(r.mission)}</p><h1>{wave ? <>{w('wave_n')} <span dir="ltr">{r.wave}</span></> : w(r.won ? 'won' : 'lost')}</h1>{r.won && r.mission !== 'free' && <Stars n={r.stars} />}{!r.won && !wave && <p>{w('lost_d')}</p>}{r.best && (r.won || wave) && r.mission !== 'free' && <p className="best">{w('new_best')}</p>}</header><dl className="tiles">{tiles.map(([k, v]) => <div key={k}><dt>{k}</dt><dd dir="ltr">{v}</dd></div>)}</dl><div className="row">{next && <Button kind="primary" onClick={() => { g?.toMenu('menu'); g?.brief(next); }}>{w('next')}</Button>}<Button kind={next ? 'plain' : 'primary'} onClick={() => g?.play(r.mission)}>{w('again')}</Button><Button onClick={() => g?.quit()}>{w('missions')}</Button></div></main>;
}
export default function FrontApp() {
  const g = useFront(), screen = useStore(game, (x) => x.screen), panel = useStore(game, (x) => x.panel), stage = useStore(front, (f) => f.stage), [edit, setEdit] = useState(false);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code !== 'Escape' || e.defaultPrevented) return; const s = game.get(); if (s.panel) game.set({ panel: null }); else if (s.screen === 'play' && front.get().map) g?.toggleMap(); else if (s.screen === 'pause') g?.setScreen('play'); else if (s.screen === 'menu' && (front.get().stage === 'brief' || front.get().stage === 'setup')) front.set({ stage: 'menu' }); else return; e.stopImmediatePropagation(); }; window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true); }, [g]);
  if (edit) return <FrontTouch edit onDone={() => setEdit(false)} />; if (panel) return <SettingsPanel onClose={() => game.set({ panel: null })} onEditLayout={() => setEdit(true)} />;
  return <>{screen === 'menu' && (stage === 'notice' ? <Notice /> : stage === 'brief' ? <Brief /> : stage === 'setup' ? <Setup /> : <FrontMenu />)}{screen === 'play' && <FrontHud />}{screen === 'pause' && <FrontPause />}{screen === 'results' && <FrontResults />}</>;
}
