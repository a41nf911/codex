import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { game } from '../core/state';
import { settings } from '../core/settings';
import { clock, hourText, num, type Key } from '../i18n/strings';
import { Button, Icon, useGame, useT } from './kit';
import { EQUIPMENT } from '../equipment/catalog';
import { TouchControls } from './TouchControls';

const keyName = (c: string) => c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ControlLeft', 'Ctrl').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('ArrowLeft', '←').replace('ArrowRight', '→');

function Hints() {
  const t = useT(), i = useStore(game, (g) => g.input), pad = useStore(game, (g) => g.pad), aiming = useStore(game, (g) => g.aiming), device = useStore(game, (g) => g.device), k = useStore(settings, (s) => s.keys); if (i === 'touch') return null; const ps = pad === 'ps';
  const rows: [string, Key][] = i === 'gamepad'
    ? device ? [[ps ? '✕' : 'A', 'dev_mode'], [ps ? 'L2' : 'LT', 'look_through'], [ps ? 'R2' : 'RT', 'measure']] : [[ps ? 'R2' : 'RT', 'fire'], [ps ? 'L2' : 'LT', 'aim'], ...(aiming ? [[ps ? 'L1' : 'LB', 'breath'], [ps ? 'R1' : 'RB', 'zoom']] as [string, Key][] : [[ps ? '□' : 'X', 'reload'], [ps ? '○' : 'B', 'stance'], ['✛', 'devices']] as [string, Key][])]
    : device ? [['F', 'dev_mode'], [keyName(k[device === 'chrono' ? 'chrono' : device]), 'close'], ...(device === 'range' ? [['RMB', 'look_through'], ['LMB', 'measure']] as [string, Key][] : [])] : aiming ? [['LMB', 'fire'], [keyName(k.breath), 'breath'], [`${keyName(k.zoomOut)} ${keyName(k.zoomIn)}`, 'zoom']] : [[`${keyName(k.forward)}${keyName(k.left)}${keyName(k.back)}${keyName(k.right)}`, 'move'], ['RMB', 'aim'], [keyName(k.reload), 'reload'], [keyName(k.stance), 'stance'], [keyName(k.swap), 'change_gear'], [`${keyName(k.meter)} ${keyName(k.range)} ${keyName(k.chrono)}`, 'devices'], ['Esc', 'pause']];
  return <ul className="hints">{rows.map(([a, b]) => <li key={b}><kbd dir="ltr">{a}</kbd>{t(b)}</li>)}</ul>;
}
/** Points that rise from the spot that was hit. */
function Pops() { const l = useStore(game, (g) => g.pops); return <div className="pops" dir="ltr" aria-hidden>{l.map((p) => <b key={p.id} style={{ left: `${p.x}%`, top: `${p.y}%` }} onAnimationEnd={() => game.set({ pops: game.get().pops.filter((q) => q.id !== p.id) })}>+{p.pts}{p.n > 2 && <small>×{p.n}</small>}</b>)}</div>; }
/** Aim helper: a ring where the crosshair belongs, and a thread back to the target. Moved directly, because it follows every frame. */
function Guide() {
  const g = useGame(), t = useT(), ring = useRef<HTMLDivElement>(null), line = useRef<SVGLineElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!g) return; g.onGuide = (p) => { const b = box.current; if (!b) return; b.hidden = !p; if (!p) return; b.classList.toggle('on', p.on); ring.current!.style.left = `${p.x}%`; ring.current!.style.top = `${p.y}%`; const l = line.current!; l.setAttribute('x1', `${p.x}%`); l.setAttribute('y1', `${p.y}%`); l.setAttribute('x2', `${p.tx}%`); l.setAttribute('y2', `${p.ty}%`); }; return () => { g.onGuide = null; }; }, [g]);
  return <div className="guide" ref={box} hidden dir="ltr" aria-hidden><svg><line ref={line} /></svg><div ref={ring}><b dir="auto">{t('aim_now')}</b></div></div>;
}
/** Marks over what is left to hit, and arrows round the centre to what is out of view; moved directly for the same reason. */
function Spots() {
  const g = useGame(), over = useRef<HTMLDivElement>(null), way = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!g) return; g.onSpots = (l) => { const a = over.current?.children, b = way.current?.children; if (!a || !b) return; let n = 0, m = 0; for (const p of l) { const e = (p.turn === null ? a[n++] : b[m++]) as HTMLElement | undefined; if (!e) continue; e.hidden = false; if (p.turn === null) { e.style.left = `${p.x}%`; e.style.top = `${p.y}%`; } else e.style.rotate = `${p.turn}rad`; } for (; n < a.length; n++) (a[n] as HTMLElement).hidden = true; for (; m < b.length; m++) (b[m] as HTMLElement).hidden = true; }; return () => { g.onSpots = null; }; }, [g]);
  return <><div className="spots" ref={over} dir="ltr" aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} hidden />)}</div><div className="ways" ref={way} dir="ltr" aria-hidden>{[0, 1, 2].map((i) => <i key={i} hidden />)}</div></>;
}
/** Name of the equipment in hand; opens the rack. */
function Rack() { const g = useGame(), t = useT(), i = useStore(game, (s) => s.equipment); return <button type="button" className="rack" onClick={() => g?.act('swap')} aria-label={`${t('change_gear')}: ${t(EQUIPMENT[i]!.id)}`}>{t(EQUIPMENT[i]!.id)}<Icon n="swap" /></button>; }
function Last() {
  const t = useT(), l = useStore(game, (g) => g.lastHit), [show, set] = useState(false);
  useEffect(() => { if (!l) return; set(true); const h = setTimeout(() => set(false), 1500); return () => clearTimeout(h); }, [l]);
  if (!l || !show || l.text === 'range') return null;
  return <div className={`last ${l.text}`} key={l.id} role="status"><b dir="ltr">{l.text === 'miss' ? '' : l.value}</b><span>{t(`hit_${l.text}` as Key)}</span></div>;
}
function DeviceBar() {
  const g = useGame(), t = useT(), d = useStore(game, (x) => x.device), [up, setUp] = useState(false); useEffect(() => { setUp(false); g?.input.setTouchAim(false); }, [d, g]); if (!d) return null;
  return <div className="devbar">{up ? <><Button kind="primary" onClick={() => g?.act('fire')}>{t('measure')}</Button><Button onClick={() => g?.act('zoomIn')} label={t('k_zoomIn')}><Icon n="plus" /></Button><Button onClick={() => g?.act('zoomOut')} label={t('k_zoomOut')}><Icon n="minus" /></Button><Button onClick={() => { setUp(false); g?.input.setTouchAim(false); }}>{t('lower')}</Button></> : <><Button onClick={() => g?.tools.press('mode')}>{t('dev_mode')}</Button><Button onClick={() => g?.tools.press('reset')}>{t('dev_reset')}</Button><Button onClick={() => g?.tools.press('light')}>{t('dev_light')}</Button>{d === 'range' && <Button kind="primary" onClick={() => { setUp(true); g?.input.setTouchAim(true); }}>{t('look_through')}</Button>}<Button onClick={() => g?.openDevice(d)}>{t('close')}</Button></>}</div>;
}
/** View through the rangefinder: round field, marks and the last reading. */
function RangeView() {
  const g = useGame(), [v, set] = useState({ a: 0, p: 6 }), l = useStore(game, (x) => x.lastHit); useEffect(() => { const h = setInterval(() => g && set({ a: g.rangeView, p: g.rangePower }), 60); return () => clearInterval(h); }, [g]);
  if (v.a < 0.45) return null; return <div className="rangeview" style={{ opacity: Math.min(1, (v.a - 0.45) * 3) }}><svg viewBox="-100 -100 200 200" aria-hidden><g fill="none" stroke="#ff6a4d" strokeWidth=".7"><path d="M-9-5v-4h4M9-5v-4h-4M-9 5v4h4M9 5v4h-4" /><circle r="1" /></g></svg><b dir="ltr">{l?.text === 'range' ? num(l.value, 1) : '---.-'} m</b><i dir="ltr">{v.p}×</i></div>;
}
export function Hud() {
  const t = useT(), g = useGame(), s = useStore(settings, (x) => x), h = useStore(game, (x) => x); const touch = h.input === 'touch', open = h.mode === 'free' || h.mode === 'sandbox'; const [note, setNote] = useState(false); useEffect(() => { if (!h.notice) return; setNote(true); const x = setTimeout(() => { setNote(false); game.set({ notice: '' }); }, 3500); return () => clearTimeout(x); }, [h.notice]);
  return <div className={`hud${h.cine ? ' cine' : ''}`}>
    <RangeView />
    {touch && <TouchControls />}
    {s.hud && <>
      <div className="hud-tl"><strong className="score" dir="ltr">{num(h.score)}</strong><span>{t(`m_${h.mode}` as Key)}</span><dl><dt>{t('hits')}</dt><dd dir="ltr">{h.hits}/{h.shots}</dd>{h.shotsLeft > 0 && <><dt>{t('left')}</dt><dd>{h.shotsLeft}</dd></>}{h.left > 0 && <><dt>{t('standing')}</dt><dd>{h.left}</dd></>}{h.streak > 2 && <><dt>{t('streak')}</dt><dd>{h.streak}</dd></>}</dl>{!h.device && h.hits > 0 && open && h.left > 0 && <button type="button" className="fresh" onClick={() => g?.freshRound()}>{t('new_round')}</button>}</div>
      {h.timeLeft > 0 && <div className={`timer${h.timeLeft < 10 ? ' low' : ''}`} dir="ltr">{clock(Math.ceil(h.timeLeft))}{h.shots === 0 && <small dir="auto">{t('clock_wait')}</small>}</div>}
      {s.envHud && !h.device && <div className="hud-tr" dir="ltr"><span className="windrose" style={{ transform: `rotate(${h.windDir}rad)` }}><Icon n="arrow" /></span><b>{num(h.wind, 1)}</b><small>{t('units_ms')}</small><span className="sub">{h.temp}° · {hourText(h.time)}</span></div>}
      <div className={`hud-br${touch ? ' t' : ''}`} dir="ltr">{h.reloading ? <span dir="auto">{t('reloading')}</span> : <><b>{h.ammo}</b>{s.endless && <span>∞</span>}{(EQUIPMENT[h.equipment]!.auto || EQUIPMENT[h.equipment]!.laser?.charge) && <i className={`heat${h.hot ? ' hot' : ''}`} style={{ '--v': h.heat } as React.CSSProperties} role="img" aria-label={t(h.hot ? 'too_hot' : 'heat')} />}{h.hot && <span dir="auto">{t('too_hot')}</span>}<span className="pips" aria-hidden hidden={EQUIPMENT[h.equipment]!.capacity > 20}>{Array.from({ length: Math.min(h.ammo, 20) }, (_, i) => <i key={i} />)}</span></>}</div>
      {h.aiming && <div className="aimbar" dir="ltr"><span>{num(h.zoom, 1)}×</span><i style={{ '--v': h.breath } as React.CSSProperties} /></div>}
      {h.aiming && !h.device && s.aimRange && <div className={`sight${h.sightOn ? ' on' : ''}`} dir="ltr" role="img" aria-label={`${t('sight_range')} ${h.sight || '-'}`} style={{ '--l': `${h.lens * 100}vh`, '--s': s.leftHanded ? 0.4 : -0.4 } as React.CSSProperties}>{h.sight ? num(h.sight) : '---'}<small>m</small></div>}
      {!h.device && !h.aiming && <div className="dot" aria-hidden />}
      {!h.device && <Rack />}{open && s.aimHelp && <Guide />}<Spots /><Pops />
      <Last />{s.hints && <Hints />}
    </>}
    {note && h.notice.startsWith('weather:') && <div className="notice" role="status">{t('notice_weather')}: {t(`w_${h.notice.slice(8)}` as Key)}</div>}
    {note && (h.notice === 'cleared' || h.notice === 'fresh') && <div className="notice" role="status">{t(h.notice === 'fresh' ? 'round_fresh' : 'cleared')}</div>}
    {open && h.hits > 0 && h.left === 0 && !h.device && !h.cine && <div className="notice again" role="status">{t('cleared')}<Button kind="primary" onClick={() => g?.freshRound()}>{t('new_round')}</Button></div>}
    <DeviceBar />
  </div>;
}

export const challengeIds = ['precision', 'moving', 'environment', 'timed', 'hunt', 'castle', 'gallery', 'storm', 'siege'] as const;
