import { Store } from './store';
import type { ModeId, ModeResult } from '../modes/modes';

export type Screen = 'loading' | 'error' | 'menu' | 'play' | 'pause' | 'results' | 'showroom' | 'photo' | 'replay';
export type Panel = null | 'environment' | 'challenges' | 'stats' | 'settings' | 'profile' | 'about' | 'sandbox' | 'controls' | 'gear' | 'practice';
export type Device = null | 'meter' | 'range' | 'chrono';
export interface GameState {
  /** Which of the two games is running; setting it changes over. */ world: 'range' | 'front'; screen: Screen; panel: Panel; load: number; loadStep: string; error: string;
  mode: ModeId; result: ModeResult | null;
  score: number; shots: number; hits: number; timeLeft: number; shotsLeft: number; streak: number; left: number; /** Distance under the reticle while aiming (0 when there is nothing to measure), whether that is a target, and the lens radius as a share of the screen height. */ sight: number; sightOn: boolean; lens: number; stage: string;
  lastHit: { text: string; value: number; id: number } | null;
  aiming: boolean; zoom: number; breath: number; ammo: number; reloading: boolean; heat: number; hot: boolean; stance: 0 | 1 | 2;
  device: Device; equipment: number; finish: number; charge: number;
  wind: number; windDir: number; temp: number; humidity: number; pressure: number; time: number; visibility: number;
  input: 'keyboard' | 'touch' | 'gamepad'; pad: 'xbox' | 'ps';
  backend: string; perf: { fps: number; ms: number; w: number; h: number; draws: number; tris: number; mem: number; preset: string };
  replayIndex: number; replayCount: number; replayView: number; replaySlow: boolean;
  updateReady: boolean; notice: string; cine: boolean; pops: { id: number; pts: number; x: number; y: number; n: number }[];
}
export const game = new Store<GameState>({
  world: 'range', screen: 'loading', panel: null, load: 0, loadStep: 'engine', error: '', mode: 'free', result: null,
  score: 0, shots: 0, hits: 0, timeLeft: 0, shotsLeft: 0, streak: 0, left: 0, sight: 0, sightOn: false, lens: 0.35, stage: '', lastHit: null,
  aiming: false, zoom: 8, breath: 1, ammo: 0, reloading: false, heat: 0, hot: false, stance: 0, device: null, equipment: 0, finish: 0, charge: 1,
  wind: 0, windDir: 0, temp: 0, humidity: 0, pressure: 0, time: 12, visibility: 30, input: 'keyboard', pad: 'xbox',
  backend: '', perf: { fps: 0, ms: 0, w: 0, h: 0, draws: 0, tris: 0, mem: 0, preset: '' },
  replayIndex: 0, replayCount: 0, replayView: 0, replaySlow: true, updateReady: false, notice: '', cine: false, pops: [],
});
