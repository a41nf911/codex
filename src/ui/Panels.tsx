import { useState } from 'react';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { log } from '../core/log';
import { game } from '../core/state';
import { EQUIPMENT, RACK } from '../equipment/catalog';
import { PLACES, type PlaceId } from '../sim/terrain';
import { MODES } from '../modes/modes';
import { sessions } from '../data/analytics';
import { hourText, num, type Key } from '../i18n/strings';
import { TIME_PRESETS, WEATHER_PRESETS, type Season, type WeatherPreset } from '../sim/weather';
import { Button, Choice, Icon, setS, Sheet, Slider, Toggle, useGame, useT } from './kit';
import { StatsPanel } from './Stats';
import { SettingsPanel } from './SettingsPanel';
import { challengeIds } from './Hud';

export const Stars = ({ n }: { n: number }) => { const t = useT(); return <span className="stars" role="img" aria-label={`${n} ${t('stars_of')}`}>{[0, 1, 2].map((i) => <Icon key={i} n="star" fill={i < n} />)}</span>; };
export function Panels({ onEditLayout }: { onEditLayout: () => void }) {
  const p = useStore(game, (g) => g.panel), close = () => game.set({ panel: null }); if (p === 'settings') return <SettingsPanel onClose={close} onEditLayout={onEditLayout} />; if (p === 'stats') return <StatsPanel onClose={close} />; if (p === 'challenges') return <Challenges onClose={close} />; if (p === 'practice') return <Practice onClose={close} />; if (p === 'sandbox') return <Sandbox onClose={close} />; if (p === 'environment') return <Environment onClose={close} />; if (p === 'profile') return <Profile onClose={close} />; if (p === 'gear') return <Gear onClose={close} />; if (p === 'about') return <About onClose={close} />; return null;
}
type P = { onClose: () => void };
function Gear({ onClose }: P) {
  const t = useT(), g = useGame(), now = useStore(game, (s) => s.equipment); return <Sheet title={t('change_gear')} onClose={onClose}><ul className="cards gear">{RACK.map((i) => [EQUIPMENT[i]!, i] as const).map(([e, i]) => <li key={e.id}><button type="button" aria-pressed={i === now} onClick={() => { if (i !== now) g?.equip(i, 0); onClose(); }}><b>{t(e.id)}</b>{(e.laser || e.auto || e.launcher || e.kick > 1.5) && <em className={e.laser ? 'laser' : undefined}>{t(e.laser ? 'laser_tag' : e.auto ? 'auto_tag' : 'heavy_tag')}</em>}<p>{t(`${e.id}_d`)}</p></button></li>)}</ul></Sheet>;
}
function Challenges({ onClose }: P) {
  const t = useT(), g = useGame(); return <Sheet title={t('challenges')} onClose={onClose}><ul className="cards">{challengeIds.map((id) => { const best = g?.bestScores[id] ?? 0, stars = MODES[id].stars!.filter((s) => best >= s).length; return <li key={id}><button type="button" onClick={() => g?.play(id)}><b>{t(`m_${id}`)}</b><Stars n={stars} /><p>{t(`d_${id}`)}</p><small>{t('best')} <span dir="ltr">{num(best)}</span> · <span dir="ltr">{MODES[id].stars!.join(' / ')}</span></small></button></li>; })}</ul><Endless /></Sheet>;
}
/** Endless ammunition for the range, wherever it is offered. */
const Endless = () => { const t = useT(), on = useStore(settings, (s) => s.endless); return <Toggle label={t('endless')} note={t('endless_d')} value={on} onChange={(endless) => setS({ endless })} />; };
/** Practice starts after one choice, which is remembered. */
function Practice({ onClose }: P) {
  const t = useT(), g = useGame(), now = useStore(settings, (s) => s.aimHelp), go = (aimHelp: boolean) => { settings.set({ aimHelp }); g?.play('free'); };
  return <Sheet title={t('practice')} onClose={onClose}><ul className="cards">{([[true, 'pr_help'], [false, 'pr_plain']] as const).map(([v, k]) => <li key={k}><button type="button" aria-pressed={v === now} onClick={() => go(v)}><b>{t(k)}</b><p>{t(`${k}_d`)}</p></button></li>)}</ul><Endless /><p className="fine">{t('pr_fine')}</p></Sheet>;
}
function Environment({ onClose }: P) {
  const t = useT(), g = useGame(), now = useStore(settings, (s) => s.place), [busy, setBusy] = useState<PlaceId | null>(null);
  // One painted frame first, so the choice is seen before the land is rebuilt.
  const go = (p: PlaceId) => { if (busy) return; setBusy(p); setTimeout(() => { g?.setPlace(p); setBusy(null); onClose(); }, 60); };
  return <Sheet title={t('environment')} onClose={onClose}><ul className="cards">{PLACES.map((p) => <li key={p}><button type="button" aria-pressed={p === now} onClick={() => go(p)}><b>{t(p === 'mountain' ? 'place' : `e_${p}`)}</b><em>{busy === p ? t('env_load') : p === now ? t('env_now') : ''}</em><p>{t(p === 'mountain' ? 'e_mountain' : `e_${p}_d`)}</p></button></li>)}</ul></Sheet>;
}
function Sandbox({ onClose }: P) {
  const t = useT(), g = useGame(), [, tick] = useState(0), [preset, setPreset] = useState<WeatherPreset | ''>(''); const inPlay = useStore(game, (s) => s.screen) !== 'menu', time = useStore(game, (s) => s.time); if (!g) return null; const w = g.weather, T = w.target, re = () => tick((n) => n + 1); const set = (v: Parameters<typeof g.setWeatherValue>[0]) => { g.setWeatherValue(v); setPreset(''); re(); };
  return <Sheet title={t('sandbox')} onClose={onClose}><Choice label={t('weather')} value={preset} options={(Object.keys(WEATHER_PRESETS) as WeatherPreset[]).map((k) => [k, t(`w_${k}`)])} onChange={(k) => { if (k) g.setWeather(k); setPreset(k); }} />
    <Choice label={t('daytime')} value={(Object.entries(TIME_PRESETS).find(([, h]) => Math.abs(h - time) < 0.05)?.[0] ?? '') as keyof typeof TIME_PRESETS} options={(Object.keys(TIME_PRESETS) as (keyof typeof TIME_PRESETS)[]).map((k) => [k, t(`t_${k}`)])} onChange={(k) => g.timePreset(k)} /><Slider label={t('time')} value={time} min={0} max={23.99} text={hourText(time)} onChange={(v) => g.setTime(v)} /><Slider label={t('dayrate')} value={w.timeRate} min={0} max={0.5} text={w.timeRate ? `${num(w.timeRate * 60)}×` : t('off')} onChange={(v) => { w.timeRate = v; re(); }} />
    <Slider label={t('windspeed')} value={T.wind} min={0} max={14} step={0.1} text={`${num(T.wind, 1)} ${t('units_ms')}`} onChange={(wind) => set({ wind })} /><Slider label={t('winddir')} value={((T.windDir * 180) / Math.PI + 360) % 360} min={0} max={359} step={1} text={`${num(((T.windDir * 180) / Math.PI + 360) % 360)}°`} onChange={(d) => set({ windDir: (d * Math.PI) / 180 })} /><Slider label={t('gusts')} value={T.gust} min={0} max={8} step={0.1} text={`${num(T.gust, 1)} ${t('units_ms')}`} onChange={(gust) => set({ gust })} />
    {([['cloud', 'clouds'], ['rain', 'rain'], ['fog', 'fog'], ['dust', 'dust']] as const).map(([k, l]) => <Slider key={k} label={t(l)} value={T[k]} min={0} max={1} text={`${num(T[k] * 100)}%`} onChange={(v) => set({ [k]: v })} />)}
    <Slider label={t('temp')} value={T.temp} min={0} max={48} step={1} text={`${num(T.temp)}°`} onChange={(temp) => set({ temp })} /><Slider label={t('humidity')} value={T.humidity} min={5} max={100} step={1} text={`${num(T.humidity)}%`} onChange={(humidity) => set({ humidity })} /><Slider label={t('pressure')} value={T.pressure} min={960} max={1040} step={1} text={`${num(T.pressure)} ${t('units_hpa')}`} onChange={(pressure) => set({ pressure })} />
    <Choice label={t('season')} value={w.season} options={(['spring', 'summer', 'autumn', 'winter'] as Season[]).map((k) => [k, t(k as Key)])} onChange={(k) => { w.season = k; re(); }} />
    {inPlay ? <><h3>{t('targets')}</h3><Slider label={t('mover')} value={g.targets.speed} min={0.3} max={3} step={0.1} text={`${num(g.targets.speed, 1)}×`} onChange={(v) => { g.targets.speed = v; re(); }} /><Toggle label={t('clays')} value={g.targets.clayRate > 0} onChange={(v) => { g.targets.clayRate = v ? 0.25 : 0; re(); }} /><Button onClick={() => { g.freshRound(); game.set({ panel: null }); }}>{t('reset_targets')}</Button></> : <Button kind="primary" onClick={() => g.play('sandbox')}>{t('enter_sandbox')}</Button>}<p className="fine">{t('fictional')}</p></Sheet>;
}
const NAME = 'prx.name'; const readName = () => { try { return localStorage.getItem(NAME) ?? ''; } catch { return ''; } };
function Profile({ onClose }: P) {
  const t = useT(), [n, setN] = useState(readName), [sure, setSure] = useState(false), lang = useStore(settings, (s) => s.lang); const save = (v: string) => { setN(v); try { localStorage.setItem(NAME, v); } catch { /* storage may be blocked */ } };
  return <Sheet title={t('profile')} onClose={onClose}><label className="text">{t('name')}<input value={n} maxLength={24} dir="auto" autoComplete="off" onChange={(e) => save(e.target.value)} /></label><Choice label={t('language')} value={lang} options={[['en', 'English'], ['ar', 'العربية']]} onChange={(v) => setS({ lang: v })} /><Button onClick={() => game.set({ panel: 'stats' })}>{t('statistics')}</Button><p>{t('profile_d')}</p><Button kind="danger" onClick={() => { if (!sure) { setSure(true); return; } save(''); void sessions.clear(); try { localStorage.removeItem('prx.best.v1'); } catch { /* storage may be blocked */ } setSure(false); }}>{sure ? t('confirm_clear') : t('delete_all')}</Button></Sheet>;
}
const About = ({ onClose }: P) => { const t = useT(); return <Sheet title={t('about')} onClose={onClose}><p>{t('about_1')}</p><p>{t('about_2')}</p><p>{t('about_3')}</p><p>{t('local_only')}</p><p className="fine" dir="ltr">0.1.0 · {__BUILD__} · {game.get().backend}{log.history().filter((l) => l.level === 'warn' || l.level === 'error').slice(-6).map((l, i) => <span key={i}><br />{Math.round(l.t / 1000)}s {l.msg.slice(0, 160)}</span>)}</p></Sheet>; };
