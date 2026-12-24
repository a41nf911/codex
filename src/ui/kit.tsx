import { createContext, useContext, useId, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { settings, type Settings } from '../core/settings';
import { t, type Key } from '../i18n/strings';
import type { Game } from '../engine/Game';

export const GameContext = createContext<Game | null>(null);
export const useGame = () => useContext(GameContext);
export function useT() { const lang = useStore(settings, (s) => s.lang); return (k: Key) => t(k, lang); }
export const click = (g: Game | null) => { g?.audio.unlock(); g?.audio.uiClick(); };

export function Button({ children, onClick, kind = 'plain', disabled, pressed, label }: { children: ReactNode; onClick: () => void; kind?: 'plain' | 'primary' | 'quiet' | 'danger'; disabled?: boolean; pressed?: boolean; label?: string }) {
  const g = useGame(); return <button type="button" className={`btn ${kind}`} disabled={disabled} aria-pressed={pressed} aria-label={label} onClick={() => { click(g); onClick(); }}>{children}</button>;
}
export function Slider({ label, value, min, max, step = 0.01, onChange, text }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; text?: string }) {
  const id = useId(); return <div className="field"><label htmlFor={id}>{label}</label><output htmlFor={id} dir="ltr">{text ?? value}</output><input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}
export function Toggle({ label, value, onChange, note }: { label: string; value: boolean; onChange: (v: boolean) => void; note?: string }) {
  const g = useGame(); return <button type="button" role="switch" aria-checked={value} className="toggle" onClick={() => { click(g); onChange(!value); }}><span>{label}{note && <small>{note}</small>}</span><i aria-hidden /></button>;
}
export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const g = useGame(); return <div className="choice" role="group" aria-label={label}><span className="lbl">{label}</span><div>{options.map(([v, n]) => <button type="button" key={String(v)} aria-pressed={v === value} onClick={() => { click(g); onChange(v); }}>{n}</button>)}</div></div>;
}
export const setS = (p: Partial<Settings>) => settings.set(p);
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const tr = useT(); return <section className={`sheet${wide ? ' wide' : ''}`} role="dialog" aria-label={title}><header><h2>{title}</h2><Button kind="quiet" onClick={onClose} label={tr('close')}><Icon n="x" /></Button></header><div className="body">{children}</div></section>;
}
const P: Record<string, string> = {
  run: 'M14.500 5.800a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400zM5 11l3.500-3.500 4.500.5 2 4 3.500 1M13 8l-2.500 5.500 4 3-1 5M10.500 13.500L9 17.500H4.500',
  flag: 'M6 21V4h11l-2.500 4L17 12H6', ladder: 'M8 3v18M16 3v18M8 7.500h8M8 12h8M8 16.500h8', map: 'M9 5L3.500 7v12L9 17l6 2 5.500-2V5L15 7 9 5zM9 5v12M15 7v12', heart: 'M12 20S4 14.500 4 9a4.300 4.300 0 0 1 8-2 4.300 4.300 0 0 1 8 2c0 5.500-8 11-8 11z',
  swap: 'M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4', x: 'M6 6l12 12M18 6L6 18', pause: 'M8 5v14M16 5v14', reload: 'M19 12a7 7 0 1 1-2.2-5.1M19 4v4.5h-4.5', aim: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 12h.01M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', breath: 'M4 9h10a2.5 2.5 0 1 0-2.5-2.5M4 13h13.5a2.5 2.5 0 1 1-2.5 2.5M4 17h6',
  stance: 'M12 6.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM12 7v7M12 14l-3 7M12 14l3 7M8 10h8', device: 'M7 3h10v18H7zM9.5 6h5v5h-5zM10 15h.01M14 15h.01M12 15h.01', camera: 'M4 8h3l1.6-2.5h6.8L17 8h3v11H4zM12 10a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', next: 'M9 5l7 7-7 7', prev: 'M15 5l-7 7 7 7', arrow: 'M12 20V5M6 11l6-6 6 6', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.500 9.700l5.900-.8z',
};
export const Icon = ({ n, fill }: { n: string; fill?: boolean }) => <svg viewBox="0 0 24 24" width="24" height="24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[n]} /></svg>;
