import { useEffect, useRef } from 'react';
import { settings } from '../../core/settings';
import { game } from '../../core/state';
import { useStore } from '../../core/store';
import { LOADOUT } from '../../front/Arsenal';
import { front } from '../../front/state';
import { useWords } from '../../front/words';
import { EQUIPMENT } from '../../equipment/catalog';
import { num } from '../../i18n/strings';
import { Button, Icon, useT } from '../kit';
import { FrontTouch } from './FrontTouch';
import { TunnelMap } from './Map';
import { useFront } from './use';

/** Marks that follow the picture every frame, so they are moved directly. */
function Marks() {
  const g = useFront(), t = useT(), goal = useRef<HTMLDivElement>(null), far = useRef<HTMLElement>(null), mates = useRef<HTMLDivElement>(null), harm = useRef<HTMLDivElement>(null), foes = useRef<HTMLDivElement>(null), round = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!g) return; let n = 0;
    g.onPoints = (p, l, o) => { let a = 0, b = 0; const over = foes.current?.children, way = round.current?.children; if (over && way) { for (const f of o) { const e = (f.turn === null ? over[a++] : way[b++]) as HTMLElement | undefined; if (!e) continue; e.hidden = false; e.className = `${f.car ? 'car ' : ''}${f.clear ? 'clear' : ''}`; if (f.turn === null) { e.style.left = `${f.x}%`; e.style.top = `${f.y}%`; } else e.style.rotate = `${f.turn}rad`; } for (; a < over.length; a++) (over[a] as HTMLElement).hidden = true; for (; b < way.length; b++) (way[b] as HTMLElement).hidden = true; } const e = goal.current; if (e) { e.hidden = !p; if (p) { e.style.left = `${p.x}%`; e.style.top = `${p.y}%`; e.classList.toggle('off', p.off); far.current!.textContent = num(p.m); } } const c = mates.current?.children; if (c) for (let i = 0; i < c.length; i++) { const m = c[i] as HTMLElement, q = l[i]; m.hidden = !q; if (q) { m.style.left = `${q.x}%`; m.style.top = `${q.y}%`; } } };
    g.onHarm = (a, k) => { const e = harm.current?.children[n++ % 4] as HTMLElement | undefined; if (!e || a === null) return; e.style.rotate = `${a}rad`; e.getAnimations().forEach((x) => x.cancel()); e.animate([{ opacity: Math.min(1, 0.45 + k / 40) }, { opacity: 0 }], { duration: 1400, easing: 'ease-in' }); };
    return () => { g.onPoints = null; g.onHarm = null; }; }, [g]);
  return <div className="fmarks" dir="ltr" aria-hidden><div className="goal" ref={goal} hidden><i /><b><span ref={far} /> {t('units_m')}</b></div><div className="mates" ref={mates}>{[0, 1, 2, 3].map((i) => <i key={i} hidden />)}</div><div className="foes" ref={foes}>{Array.from({ length: 14 }, (_, i) => <i key={i} hidden />)}</div><div className="round" ref={round}>{[0, 1, 2, 3].map((i) => <i key={i} hidden />)}</div><div className="harm" ref={harm}>{[0, 1, 2, 3].map((i) => <i key={i} />)}</div></div>;
}
function HitMark() { const m = useStore(front, (f) => f.mark); return m && <svg key={m.id} className={`hitmark ${m.kind}`} viewBox="-20 -20 40 40" aria-hidden><path d="M-15-15l8 8M15-15l-8 8M-15 15l8-8M15 15l-8-8" /></svg>; }
/** How far the last one was, for a moment. */
function Shot() { const w = useWords(), t = useT(), s = useStore(front, (f) => f.shot); return s && <p className={`fshot${s.best ? ' best' : ''}`} key={s.id} role="status"><b><span dir="ltr">{num(s.m)}</span> {t('units_m')}</b>{(s.best || s.head) && <span>{w(s.best ? 'farthest' : 'headshot')}</span>}</p>; }
function Objective() {
  const w = useWords(), f = useStore(front, (x) => x), key = f.step === 'waves' ? 'waves_s' : f.step;
  return <div className="fobj"><strong>{f.step === 'waves' && f.wave > 0 ? <>{w('wave_n')} <span dir="ltr">{f.wave}</span></> : w(key)}</strong>{f.step === 'waves' ? <span>{f.wave === 0 || !f.total ? w('rest') : <><span dir="ltr">{f.total}</span> {w('men')}</>}</span> : f.total > 0 && <span dir="ltr">{f.count}/{f.total}</span>}
    {f.step === 'snipe_all' ? <small className="hid"><Icon n="eye" />{w('hidden')}</small> : <div className={`life${f.hp < 35 ? ' low' : ''}`} role="meter" aria-label={w('health')} aria-valuenow={f.hp} aria-valuemin={0} aria-valuemax={100}><Icon n="heart" fill /><i style={{ '--v': f.hp / 100 } as React.CSSProperties} /></div>}{f.step !== 'snipe_all' && (f.stealth || f.team > 0) && <small className={f.stealth ? 'hid' : ''}>{f.stealth && <><Icon n="eye" />{w('hidden')}{f.team > 0 && ' · '}</>}{f.team > 0 && <>{w('team')} <span dir="ltr">{f.team}</span> · {w(`o_${f.order}`)}</>}</small>}</div>;
}
function Detection() { const w = useWords(), d = useStore(front, (f) => f.detect), on = useStore(front, (f) => f.spotted); if (!on && d < 0.08) return null; return <div className={`detect${on ? ' on' : ''}`} role="status"><Icon n="eye" />{on ? <span>{w('spotted')}</span> : <i style={{ '--v': d } as React.CSSProperties} />}</div>; }
function Radio() { const w = useWords(), r = useStore(front, (f) => f.radio); if (!r) return null; return <p className="radio" key={r.id} role="status"><b>{w(r.who)}</b> {w(r.key)}</p>; }
function Keys() {
  const w = useWords(), t = useT(), i = useStore(game, (g) => g.input), ps = useStore(game, (g) => g.pad) === 'ps', still = useStore(front, (f) => f.mission === 'snipe'), arms = useStore(front, (f) => f.arms.length), team = useStore(front, (f) => f.team); if (i === 'touch') return null;
  const rows: [string, string][] = still ? (i === 'gamepad' ? [['✛ ↔', w('next_arm')], [ps ? '○' : 'B', w('crouch')], [ps ? '□' : 'X', t('reload')]] : [...(arms > 1 ? [[arms > 9 ? '1-9, 0' : `1-${arms}`, w('arms')] as [string, string]] : []), ['Shift', t('breath')], ['C', w('crouch')], ['R', t('reload')], ['Esc', t('pause')]]) : i === 'gamepad' ? [['✛ ↑', w('map')], ['✛ ↔', w('next_arm')], ...(team ? [['✛ ↓', w('orders')] as [string, string]] : []), [ps ? '○' : 'B', w('crouch')], [ps ? '□' : 'X', t('reload')]] : [['WASD', t('move')], ['Shift', w('run')], ['C', w('crouch')], ['R', t('reload')], [arms > 9 ? '1-9, 0' : `1-${arms}`, w('arms')], ['M', w('map')], ...(team ? [['T', w('orders')] as [string, string]] : []), ['Esc', t('pause')]];
  return <ul className="hints">{rows.map(([a, b]) => <li key={a}><kbd dir="ltr">{a}</kbd>{b}</li>)}</ul>;
}
export function FrontHud() {
  const g = useFront(), quiet = useStore(front, (f) => f.quiet), step = useStore(front, (f) => f.step), t = useT(), w = useWords(), s = useStore(settings, (x) => x), h = useStore(game, (x) => x), map = useStore(front, (f) => f.map), hp = useStore(front, (f) => f.hp), prompt = useStore(front, (f) => f.prompt), reserve = useStore(front, (f) => f.reserve), hurt = useStore(front, (f) => f.hurt), touch = h.input === 'touch', spec = EQUIPMENT[h.equipment]!, trip = useStore(front, (f) => f.trip), own = LOADOUT[useStore(front, (f) => f.arm)]?.name;
  return <div className="hud front"><div className="wound" style={{ opacity: Math.max(0, 1 - hp / 62) * 0.9 }} aria-hidden />{hurt > 0 && <div className="flash" key={hurt} aria-hidden />}
    {map ? <TunnelMap /> : touch && <FrontTouch />}
    {!map && s.hud && <><Marks /><Objective /><Detection /><HitMark /><Shot />{!h.aiming && <div className="dot" aria-hidden />}
      {h.aiming && <div className="aimbar" dir="ltr"><span>{num(h.zoom, 1)}×</span><i style={{ '--v': h.breath } as React.CSSProperties} /></div>}
      {h.aiming && s.aimRange && <div className={`sight${h.sightOn ? ' on' : ''}`} dir="ltr" role="img" aria-label={`${t('sight_range')} ${num(h.sight)}`} style={{ '--l': `${h.lens * 100}vh`, '--s': s.leftHanded ? 0.4 : -0.4 } as React.CSSProperties}>{h.sight ? num(h.sight) : '---'}<small>m</small></div>}
      <div className={`hud-br${touch ? ' t' : ''}`} dir="ltr"><small dir="auto">{own ? w(own) : t(spec.id)}</small><b>{h.reloading ? '…' : h.ammo}</b><span>/ {reserve < 0 ? '∞' : reserve}</span>{spec.auto && <i className={`heat${h.hot ? ' hot' : ''}`} style={{ '--v': h.heat } as React.CSSProperties} />}</div>
      {trip && <p className="trip" role="status"><b>{w('trip')} {w(trip)}</b><small>{w('trip_stop')}</small></p>}
      {prompt && !trip && (!touch || prompt === 'blocked') && <p className="prompt">{prompt !== 'blocked' && <kbd dir="ltr">{h.input === 'gamepad' ? (h.pad === 'ps' ? '✕' : 'A') : 'F'}</kbd>}{w(prompt)}</p>}
      {quiet && (step === 'train_all' || step === 'snipe_all') && <div className="notice again" role="status">{w('all_down')}<Button kind="primary" onClick={() => g?.more()}>{w('more_men')}</Button></div>}
      {s.hints && <Keys />}</>}
    {!map && <Radio />}</div>;
}
