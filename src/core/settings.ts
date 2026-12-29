import { Store } from './store';
import type { PresetName } from '../graphics/quality';

export type Lang = 'en' | 'ar';
export type ControlId = 'fire' | 'aim' | 'breath' | 'reload' | 'stance' | 'device' | 'pause' | 'zoom' | 'arm' | 'stick';
/** Buttons of Tunnel Front, placed on their own. */
export type FrontControl = `front-${'fire' | 'aim' | 'breath' | 'reload' | 'stance' | 'zoom' | 'arm' | 'order' | 'use' | 'map' | 'run' | 'pause' | 'stick'}`;
export interface ButtonLayout { x: number; y: number; size: number }
import type { PlaceId } from '../sim/terrain';
export interface Settings {
  lang: Lang;
  quality: PresetName | 'auto'; fpsLimit: 0 | 30 | 60 | 120; batterySaver: boolean; dynamicResolution: boolean; perfMonitor: boolean;
  backend: 'auto' | 'webgl';
  volMaster: number; volEquipment: number; volEnvironment: number; volUi: number; volMusic: number; /** Shouts and cries of the soldiers. */ volVoice: number; quiet: boolean; softImpacts: boolean;
  mouseSens: number; aimSens: number; touchSens: number; padSens: number; invertY: boolean; gyro: boolean; haptics: boolean; toggleAim: boolean;
  leftHanded: boolean; buttonSize: number; buttonOpacity: number; /** The movement stick: away while aiming, never drawn until touched (and away while aiming), or always there. */ stick: 'aim' | 'hidden' | 'always'; layout: Partial<Record<ControlId | FrontControl, ButtonLayout>>;
  hud: boolean; envHud: boolean; hints: boolean; fontScale: number; contrast: boolean; reducedMotion: boolean; colorVision: 'none' | 'deutan' | 'protan' | 'tritan';
  sway: number; fov: number; reticle: number; reticleLight: number; reticleColor: string; trace: boolean; bulletCam: boolean; aimRange: boolean; fineAim: boolean; aimHelp: boolean; /** Blood and loose parts. */ blood: boolean; /** Marks over far animals. */ spotter: boolean; /** Marks over opponents in Tunnel Front. */ foeMarks: boolean; /** Marks over what is left to hit on the range, with arrows to what is out of view. */ aimMarks: boolean; /** Range: reloads take no time to speak of, and nothing overheats. */ endless: boolean; place: PlaceId;
  keys: Record<KeyAction, string>;
}
export type KeyAction = 'forward' | 'back' | 'left' | 'right' | 'breath' | 'reload' | 'stance' | 'inspect' | 'meter' | 'range' | 'chrono' | 'zoomIn' | 'zoomOut' | 'photo' | 'hud' | 'light' | 'swap';
export const DEFAULT_KEYS: Record<KeyAction, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', breath: 'ShiftLeft', reload: 'KeyR', stance: 'KeyC', inspect: 'KeyI',
  meter: 'Digit1', range: 'Digit2', chrono: 'Digit3', zoomIn: 'KeyE', zoomOut: 'KeyQ', photo: 'KeyP', hud: 'KeyH', light: 'KeyL', swap: 'KeyG',
};
export const DEFAULTS: Settings = {
  lang: 'en', quality: 'auto', fpsLimit: 0, batterySaver: false, dynamicResolution: true, perfMonitor: false, backend: 'auto',
  volMaster: 0.8, volEquipment: 0.8, volEnvironment: 0.8, volUi: 0.5, volMusic: 0.35, volVoice: 0.7, quiet: false, softImpacts: false,
  mouseSens: 1, aimSens: 1, touchSens: 1, padSens: 1, invertY: false, gyro: false, haptics: true, toggleAim: false,
  leftHanded: false, buttonSize: 1, buttonOpacity: 0.75, stick: 'aim', layout: {},
  hud: true, envHud: true, hints: true, fontScale: 1, contrast: false, reducedMotion: false, colorVision: 'none',
  sway: 1, fov: 68, reticle: 0, reticleLight: 0.5, reticleColor: '#ff4a36', trace: true, bulletCam: true, aimRange: true, fineAim: true, aimHelp: false, blood: true, spotter: true, foeMarks: true, aimMarks: true, endless: false, place: 'mountain', keys: { ...DEFAULT_KEYS },
};
const KEY = 'prx.settings.v1';

/** Keeps only known keys whose stored type matches, so damaged data cannot break start-up. */
export function sanitizeSettings(raw: unknown): Settings {
  const out: Settings = { ...DEFAULTS, keys: { ...DEFAULT_KEYS }, layout: {} };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = r[k], d = DEFAULTS[k];
    if (typeof v !== typeof d && !(k === 'quality')) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    if (k === 'keys' || k === 'layout') { if (v && typeof v === 'object') Object.assign(out[k], v); continue; }
    (out as unknown as Record<string, unknown>)[k] = v;
  }
  if (out.lang !== 'ar') out.lang = 'en';
  if (!['auto', 'low', 'medium', 'high', 'ultra'].includes(out.quality)) out.quality = 'auto';
  if (!['aim', 'hidden', 'always'].includes(out.stick)) out.stick = 'aim';
  if (!/^#[0-9a-f]{6}$/i.test(out.reticleColor)) out.reticleColor = DEFAULTS.reticleColor;
  return out;
}
function load(): Settings {
  let raw: unknown = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* storage may be blocked */ }
  const s = sanitizeSettings(raw);
  if (!raw && typeof navigator !== 'undefined') {
    if (navigator.language?.startsWith('ar')) s.lang = 'ar';
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) s.reducedMotion = true;
  }
  return s;
}
export const settings = new Store<Settings>(load());
settings.subscribe(() => { try { localStorage.setItem(KEY, JSON.stringify(settings.get())); } catch { /* storage may be blocked */ } });
