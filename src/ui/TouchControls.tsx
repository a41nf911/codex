import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { settings, type ButtonLayout, type ControlId } from '../core/settings';
import { game } from '../core/state';
import { EQUIPMENT, RACK } from '../equipment/catalog';
import { Icon, setS, useGame, useT } from './kit';
import { Button } from './kit';
import { clamp } from '../core/math';
import { useStick } from './Stick';

/** One layout step in pixels. Steps stop shrinking on narrow screens and growing on tall ones, so buttons stay apart and within thumb reach. */
const unit = () => ({ x: Math.max(window.innerWidth / 100, 6.4), y: Math.min(window.innerHeight / 100, 4.8) });
/** Default thumb positions, in steps from the action-hand edge and the bottom. */
const BASE: Record<Exclude<ControlId, 'stick'>, ButtonLayout> = {
  fire: { x: 12, y: 24, size: 78 }, aim: { x: 26, y: 13, size: 60 }, breath: { x: 25, y: 38, size: 50 }, reload: { x: 6, y: 52, size: 46 }, stance: { x: 15.5, y: 56, size: 46 }, zoom: { x: 6, y: 72, size: 44 }, device: { x: 16, y: 74, size: 44 }, arm: { x: 25, y: 62, size: 48 }, pause: { x: 5, y: 90, size: 42 },
};
const ICON: Record<keyof typeof BASE, string> = { fire: 'aim', aim: 'eye', breath: 'breath', reload: 'reload', stance: 'stance', zoom: 'plus', device: 'device', arm: 'swap', pause: 'pause' };

export function TouchControls({ edit = false, onDone }: { edit?: boolean; onDone?: () => void }) {
  const g = useGame(), t = useT(), s = useStore(settings, (x) => x), aiming = useStore(game, (x) => x.aiming), device = useStore(game, (x) => x.device); const stick = useStick({ id: 'stick', input: g?.input, edit, off: !!device, aiming }); const [menu, setMenu] = useState(false), [rack, setRack] = useState(false), held = useStore(game, (x) => x.equipment);
  const area = useRef<HTMLDivElement>(null), looks = useRef(new Map<number, { x: number; y: number; moved: number; side: boolean }>()), pinch = useRef(0);
  useEffect(() => { if (g) g.input.touching = true; return () => { if (g) { g.input.touching = false; g.input.touchStick(0, 0); g.input.setTouchAim(false); g.input.touchHold(false); } }; }, [g]);
  const pos = (id: keyof typeof BASE): ButtonLayout => s.layout[id] ?? BASE[id]; const flip = s.leftHanded;
  const down = (e: React.PointerEvent) => {
    if (edit) return; (e.target as HTMLElement).setPointerCapture(e.pointerId); setRack(false);
    if (!stick.begin(e)) looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0, side: !device && stick.side(e) });
  };
  const move = (e: React.PointerEvent) => {
    if (edit || stick.move(e)) return;
    const p = looks.current.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.moved += Math.hypot(dx, dy);
    const all = [...looks.current.values()].filter((q) => !q.side); if (!p.side && all.length >= 2) { const d = Math.hypot(all[0]!.x - all[1]!.x, all[0]!.y - all[1]!.y); if (pinch.current) g?.pinch(d / pinch.current); pinch.current = d; return; }
    if (device && (g?.rangeView ?? 0) < 0.5) g?.drag(dx, dy); else g?.input.touchLook(dx, dy);
  };
  const up = (e: React.PointerEvent) => { stick.end(e); const p = looks.current.get(e.pointerId); if (p && p.moved < 8 && device) g?.tools.tap(e.clientX, e.clientY); looks.current.delete(e.pointerId); pinch.current = 0; };
  const btn = (id: keyof typeof BASE, label: string, on: { down?: () => void; up?: () => void }, active = false, say = false) => {
    const p = pos(id), size = p.size * s.buttonSize; const drag = (e: React.PointerEvent) => { if (!edit || !(e.buttons & 1)) return; const w = window.innerWidth, h = window.innerHeight, u = unit(), x = (flip ? e.clientX : w - e.clientX) / u.x, uy = id === 'pause' ? h / 100 : u.y; setS({ layout: { ...settings.get().layout, [id]: { ...p, x: clamp(x, 3, 97 * (w / 100 / u.x)), y: clamp((h - e.clientY) / uy, 5, 95 * (h / 100 / uy)) } } }); };
    return <button key={id} type="button" aria-label={label} aria-pressed={active} className={`tb ${id}${edit ? ' edit' : ''}`} style={{ [flip ? 'left' : 'right']: `calc(${p.x} * max(1vw, 6.4px) - ${size / 2}px + var(--sa-${flip ? 'l' : 'r'}))`, bottom: `calc(${p.y} * ${id === 'pause' ? '1vh' : 'min(1vh, 4.8px)'} - ${size / 2}px)`, width: size, height: size, opacity: edit ? 1 : s.buttonOpacity }}
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); if (!edit) { on.down?.(); } }} onPointerMove={drag} onPointerUp={(e) => { e.stopPropagation(); if (!edit) on.up?.(); }} onPointerCancel={() => on.up?.()} onLostPointerCapture={() => on.up?.()} onContextMenu={(e) => e.preventDefault()}><Icon n={ICON[id]} />{(edit || say) && <small>{label}</small>}</button>;
  };
  return <div className="touch" ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
    {stick.view}
    {!device && <>{btn('fire', t('fire'), { down: () => g?.input.touchFire(true), up: () => g?.input.touchFire(false) })}{btn('aim', t('aim'), { down: () => g?.input.toggleAim() }, aiming)}{(aiming || edit) && btn('breath', t('breath'), { down: () => g?.input.touchHold(true), up: () => g?.input.touchHold(false) })}{btn('reload', t('reload'), { down: () => g?.input.touchAct('reload') })}{btn('stance', t('stance'), { down: () => g?.input.touchAct('stance') })}{btn('zoom', t('zoom'), { down: () => g && g.setZoom(g.zoomFraction > 0.95 ? 0 : g.zoomFraction + 0.25) })}{btn('device', t('devices'), { down: () => { setRack(false); setMenu(!menu); } }, menu)}{btn('arm', t('weapons'), { down: () => { setMenu(false); setRack(!rack); } }, rack, true)}</>}
    {btn('pause', t('pause'), { down: () => g?.input.touchAct('pause') })}
    {menu && !device && !edit && <div className={`devmenu ${flip ? 'l' : ''}`} onPointerDown={(e) => e.stopPropagation()}>{(['meter', 'range', 'chrono'] as const).map((d) => <button type="button" key={d} onClick={() => { setMenu(false); g?.openDevice(d); }}>{t(d)}</button>)}<button type="button" onClick={() => { setMenu(false); g?.input.touchAct('inspect'); }}>{t('inspect')}</button><button type="button" onClick={() => { setMenu(false); g?.input.touchAct('photo'); }}>{t('photo')}</button></div>}
    {rack && !device && !edit && <div className={`devmenu guns ${flip ? 'l' : ''}`} onPointerDown={(e) => e.stopPropagation()}>{RACK.map((i) => <button type="button" key={i} aria-pressed={i === held} onClick={() => { setRack(false); if (i !== held) g?.equip(i, 0); }}>{t(EQUIPMENT[i]!.id)}</button>)}</div>}
    {edit && <div className="editbar"><p>{t('edit_hint')}</p><Button onClick={() => setS({ layout: {} })}>{t('reset_layout')}</Button><Button kind="primary" onClick={() => onDone?.()}>{t('done')}</Button></div>}
  </div>;
}
