import { useEffect, useRef, useState } from 'react';
import { clamp } from '../../core/math';
import { settings, type ButtonLayout, type FrontControl } from '../../core/settings';
import { game } from '../../core/state';
import { useStore } from '../../core/store';
import { LOADOUT } from '../../front/Arsenal';
import { front } from '../../front/state';
import { useWords } from '../../front/words';
import type { Order } from '../../front/War';
import { Button, Icon, setS, useT } from '../kit';
import { EQUIPMENT } from '../../equipment/catalog';
import { useFront } from './use';

type Id = FrontControl extends `front-${infer T}` ? T : never;
/** Steps from the action-hand edge and from the bottom, as on the range. Pause and map sit along the top. */
const unit = () => ({ x: Math.max(window.innerWidth / 100, 6.4), y: Math.min(window.innerHeight / 100, 4.8) });
const TOP: Id[] = ['pause', 'map'];
const BASE: Record<Id, ButtonLayout> = { fire: { x: 12, y: 24, size: 78 }, aim: { x: 26, y: 13, size: 60 }, breath: { x: 25, y: 38, size: 50 }, reload: { x: 6, y: 52, size: 48 }, stance: { x: 15.5, y: 56, size: 48 }, zoom: { x: 6, y: 72, size: 44 }, arm: { x: 25, y: 62, size: 48 }, order: { x: 15.5, y: 78, size: 44 }, use: { x: 37, y: 31, size: 62 }, map: { x: 12, y: 90, size: 44 }, run: { x: 12, y: 62, size: 60 }, pause: { x: 5, y: 90, size: 42 } };
const ICON: Record<Id, string> = { fire: 'aim', aim: 'eye', breath: 'breath', reload: 'reload', stance: 'stance', zoom: 'plus', arm: 'swap', order: 'flag', use: 'ladder', map: 'map', run: 'run', pause: 'pause' };
const ORDERS: Order[] = ['attack', 'cover', 'wait', 'withdraw'];

export function FrontTouch({ edit = false, onDone }: { edit?: boolean; onDone?: () => void }) {
  const g = useFront(), t = useT(), w = useWords(), s = useStore(settings, (x) => x), aiming = useStore(game, (x) => x.aiming), ducked = useStore(front, (x) => x.ducked), dash = useStore(front, (x) => x.dash), prompt = useStore(front, (x) => x.prompt), order = useStore(front, (x) => x.order), team = useStore(front, (x) => x.team), still = useStore(front, (x) => x.mission === 'snipe') && !edit, arms = useStore(front, (x) => x.arms), arm = useStore(front, (x) => x.arm), many = arms.length > 1, list = still || arms.length > 3; const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null), [menu, setMenu] = useState(false), [rack, setRack] = useState(false);
  const looks = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef(0), moveId = useRef<number | null>(null), flip = s.leftHanded;
  useEffect(() => { if (g) g.input.touching = true; return () => { if (g) { g.input.touching = false; g.input.touchStick(0, 0); g.input.setTouchAim(false); g.input.touchHold(false); g.input.touchFire(false); } }; }, [g]);
  const down = (e: React.PointerEvent) => { if (edit) return; const W = window.innerWidth, left = flip ? e.clientX > W * 0.6 : e.clientX < W * 0.4; (e.target as HTMLElement).setPointerCapture(e.pointerId); setMenu(false); setRack(false); if (left && !still && moveId.current === null) { moveId.current = e.pointerId; setStick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); } else looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: React.PointerEvent) => {
    if (edit) return; if (e.pointerId === moveId.current) { setStick((k) => { if (!k) return k; let dx = e.clientX - k.x, dy = e.clientY - k.y; const l = Math.hypot(dx, dy), R = 52; if (l > R) { dx *= R / l; dy *= R / l; } g?.input.touchStick(dx / R, -dy / R); return { ...k, dx, dy }; }); return; }
    const p = looks.current.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const all = [...looks.current.values()]; if (all.length >= 2) { const d = Math.hypot(all[0]!.x - all[1]!.x, all[0]!.y - all[1]!.y); if (pinch.current) g?.pinch(d / pinch.current); pinch.current = d; return; } g?.input.touchLook(dx, dy);
  };
  const up = (e: React.PointerEvent) => { if (e.pointerId === moveId.current) { moveId.current = null; setStick(null); g?.input.touchStick(0, 0); } looks.current.delete(e.pointerId); pinch.current = 0; };
  const btn = (id: Id, label: string, on: { down?: () => void; up?: () => void }, active = false, say = false) => {
    const key: FrontControl = `front-${id}`, p = s.layout[key] ?? BASE[id], size = p.size * s.buttonSize, top = TOP.includes(id), left = flip !== (id === 'run');
    const drag = (e: React.PointerEvent) => { const u = unit(), W = window.innerWidth, H = window.innerHeight; if (!edit) { if (id === 'fire' && (e.buttons & 1)) g?.input.touchLook(e.movementX, e.movementY); return; } if (!(e.buttons & 1)) return; const uy = top ? H / 100 : u.y; setS({ layout: { ...settings.get().layout, [key]: { ...p, x: clamp((left ? e.clientX : W - e.clientX) / u.x, 3, 97 * (W / 100 / u.x)), y: clamp((H - e.clientY) / uy, 5, 95 * (H / 100 / uy)) } } }); };
    return <button key={id} type="button" aria-label={label} aria-pressed={active} className={`tb ${id}${edit ? ' edit' : ''}`} style={{ [left ? 'left' : 'right']: `calc(${p.x} * max(1vw, 6.4px) - ${size / 2}px + var(--sa-${left ? 'l' : 'r'}))`, bottom: `calc(${p.y} * ${top ? '1vh' : 'min(1vh, 4.8px)'} - ${size / 2}px)`, width: size, height: size, opacity: edit || say ? 1 : s.buttonOpacity }}
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); if (!edit) on.down?.(); }} onPointerMove={drag} onPointerUp={(e) => { e.stopPropagation(); if (!edit) on.up?.(); }} onPointerCancel={() => on.up?.()} onLostPointerCapture={() => on.up?.()} onContextMenu={(e) => e.preventDefault()}><Icon n={ICON[id]} />{(edit || say) && <small>{label}</small>}</button>;
  };
  const go = prompt === 'up' || prompt === 'down';
  return <div className="touch" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
    {stick ? <div className="stick" style={{ left: stick.x, top: stick.y }}><i style={{ transform: `translate(${stick.dx}px,${stick.dy}px)` }} /></div> : !still && <div className={`stick rest ${flip ? 'r' : ''}`}><i /></div>}
    {btn('fire', t('fire'), { down: () => g?.input.touchFire(true), up: () => g?.input.touchFire(false) })}{btn('aim', t('aim'), { down: () => g?.input.toggleAim() }, aiming)}{(aiming || edit) && btn('breath', t('breath'), { down: () => g?.input.touchHold(true), up: () => g?.input.touchHold(false) })}{(aiming || edit) && btn('zoom', t('zoom'), { down: () => g && g.setZoom(g.zoomFraction > 0.95 ? 0 : g.zoomFraction + 0.25) })}
    {btn('reload', t('reload'), { down: () => g?.input.touchAct('reload') })}{btn('stance', w('crouch'), { down: () => g?.input.touchAct('stance') }, ducked)}{(many || edit) && btn('arm', w(list ? 'arms' : 'next_arm'), { down: () => (list ? setRack(!rack) : g?.cycleArm(1)) }, rack, list && !edit)}{(team > 0 || edit) && btn('order', w('orders'), { down: () => setMenu(!menu) }, menu)}{(go || edit) && btn('use', edit ? w('tunnel') : w(prompt!), { down: () => g?.use() }, go, true)}
    {!still && btn('run', w('run'), { down: () => g?.toggleRun() }, dash, true)}
    {!still && btn('map', w('map'), { down: () => g?.toggleMap() })}{btn('pause', t('pause'), { down: () => g?.input.touchAct('pause') })}
    {menu && !edit && <div className={`devmenu ${flip ? 'l' : ''}`} onPointerDown={(e) => e.stopPropagation()}>{ORDERS.map((o) => <button type="button" key={o} aria-pressed={o === order} onClick={() => { setMenu(false); g?.order(o); }}>{w(`o_${o}`)}</button>)}</div>}
    {rack && list && !edit && <div className={`devmenu guns ${flip ? 'l' : ''}`} onPointerDown={(e) => e.stopPropagation()}>{arms.map((i) => <button type="button" key={i} aria-pressed={i === arm} onClick={() => { setRack(false); g?.arm(i); }}>{LOADOUT[i]!.name ? w(LOADOUT[i]!.name) : t(EQUIPMENT[LOADOUT[i]!.index]!.id)}</button>)}</div>}
    {edit && <div className="editbar"><p>{t('edit_hint')}</p><Button onClick={() => { const l = { ...settings.get().layout }; for (const k of Object.keys(BASE) as Id[]) delete l[`front-${k}`]; setS({ layout: l }); }}>{t('reset_layout')}</Button><Button kind="primary" onClick={() => onDone?.()}>{t('done')}</Button></div>}
  </div>;
}
