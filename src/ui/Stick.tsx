import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { clamp } from '../core/math';
import { settings, type ButtonLayout, type ControlId, type FrontControl } from '../core/settings';
import { useStore } from '../core/store';
import type { InputManager } from '../input/InputManager';
import { setS, useT } from './kit';

/** One layout step in pixels, as for the buttons. */
const unit = () => ({ x: Math.max(window.innerWidth / 100, 6.4), y: Math.min(window.innerHeight / 100, 4.8) });
/** Diameter at the normal button size, and how far beyond its rim a thumb still takes hold of a stick that was given its own place. */
const SIZE = 116, GRIP = 34;
interface Held { x: number; y: number; dx: number; dy: number }
export interface Stick { /** Takes the touch when it lands where the stick listens. */ begin: (e: PointerEvent) => boolean; move: (e: PointerEvent) => boolean; end: (e: PointerEvent) => void; /** Whether a touch began on the side of the moving hand. */ side: (e: PointerEvent) => boolean; /** Out of the way for now. */ away: boolean; view: ReactNode }

/**
 * The stick that walks the player, shared by the range and Tunnel Front. Left where it
 * is, it appears under any touch on its side of the screen. Once moved, it listens only
 * around its own place. While aiming it steps aside, so that the whole screen steers the
 * view, unless the player asked for it to stay.
 */
export function useStick({ id, input, edit, off, aiming }: { id: Extract<ControlId | FrontControl, 'stick' | 'front-stick'>; input: InputManager | undefined; edit: boolean; off: boolean; aiming: boolean }): Stick {
  const t = useT(), s = useStore(settings, (x) => x), [held, setHeld] = useState<Held | null>(null), now = useRef<(Held & { id: number }) | null>(null), flip = s.leftHanded, own = s.layout[id], size = SIZE * s.buttonSize, R = size * 0.45, away = !edit && aiming && s.stick !== 'always';
  const side = (e: PointerEvent) => (flip ? e.clientX > window.innerWidth * 0.6 : e.clientX < window.innerWidth * 0.4), rest = useRef<HTMLDivElement>(null);
  const near = (e: PointerEvent) => { const b = rest.current?.getBoundingClientRect(); return !!b && Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) < size / 2 + GRIP; };
  const begin = (e: PointerEvent) => { if (edit || off || away || now.current || !(own ? near(e) : side(e))) return false; now.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; setHeld(now.current); return true; };
  const move = (e: PointerEvent) => { const k = now.current; if (!k || k.id !== e.pointerId) return false; const dx = e.clientX - k.x, dy = e.clientY - k.y, f = Math.min(1, R / (Math.hypot(dx, dy) || 1)); now.current = { ...k, dx: dx * f, dy: dy * f }; input?.touchStick((dx * f) / R, (-dy * f) / R); setHeld(now.current); return true; };
  const end = (e: PointerEvent) => { if (now.current?.id !== e.pointerId) return; now.current = null; setHeld(null); input?.touchStick(0, 0); };
  const drag = (e: PointerEvent) => { if (!edit || !(e.buttons & 1)) return; const u = unit(), W = window.innerWidth, H = window.innerHeight; setS({ layout: { ...settings.get().layout, [id]: { x: clamp((flip ? W - e.clientX : e.clientX) / u.x, 7, 93 * (W / 100 / u.x)), y: clamp((H - e.clientY) / u.y, 12, 88 * (H / 100 / u.y)), size: SIZE } satisfies ButtonLayout } }); };
  const place = { width: size, height: size, margin: 0, ...(own ? { [flip ? 'right' : 'left']: `calc(${own.x} * max(1vw, 6.4px) - ${size / 2}px + var(--sa-${flip ? 'r' : 'l'}))`, bottom: `calc(${own.y} * min(1vh, 4.8px) - ${size / 2}px)` } : { [flip ? 'right' : 'left']: `calc(12% - ${size / 2}px + var(--sa-${flip ? 'r' : 'l'}))`, bottom: `calc(24% - ${size / 2}px + var(--sa-b))` }) };
  const view = held ? <div className={`stick${away ? ' faint' : ''}`} style={{ left: held.x, top: held.y, width: size, height: size, margin: -size / 2 }}><i style={{ transform: `translate(${held.dx}px,${held.dy}px)` }} /></div>
    : (edit || (!off && !away)) && <div ref={rest} className={`stick rest${edit ? ' edit' : s.stick === 'hidden' ? ' unseen' : ''}`} style={place} onPointerDown={edit ? (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); } : undefined} onPointerMove={edit ? drag : undefined}><i />{edit && <small>{t('move')}</small>}</div>;
  return { begin, move, end, side, away, view };
}
