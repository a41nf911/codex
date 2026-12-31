import { Store } from '../core/store';
import type { ExitState, Level, Order } from './War';

export type MissionId = 'exit' | 'roofs' | 'convoy' | 'district' | 'free' | 'waves' | 'train' | 'snipe';
/** Where the hidden sniper lies: a roof, a window, or a heap of rubble. */
export type HideId = 'roof' | 'window' | 'rubble';
/** Every weapon of the mode, by its place in the loadout, in the order offered: rifles and automatics, then what opens walls, then light. */
export const KIT = [1, 0, 5, 7, 2, 13, 14, 19, 20, 3, 9, 16, 15, 18, 17, 8, 10, 4, 6, 12, 11];
export const STORY: MissionId[] = ['exit', 'roofs', 'convoy', 'district'];
/** What the menus of this mode show while the game itself waits. */
export type Stage = 'notice' | 'menu' | 'brief' | 'setup';
export interface FreeSetup { men: number; cars: number; drones: number; helis: number; team: number; arms: number[] }
export interface FrontResult { won: boolean; mission: MissionId; kills: number; cars: number; seconds: number; shots: number; hits: number; wave: number; best: boolean; stars: number }
export interface FrontState {
  stage: Stage; mission: MissionId; level: Level; free: FreeSetup; map: boolean; done: Partial<Record<MissionId, number>>; bestWave: number; hide: HideId; /** Rounds are played unseen. */ stealth: boolean; /** Weapons taken into the hide. */ kit: number[]; /** Farthest kill from a hide, in metres. */ bestShot: number; /** The last kill from the hide. */ shot: { id: number; m: number; head: boolean; best: boolean } | null;
  hp: number; under: boolean; ducked: boolean; /** The run button is on. */ dash: boolean; detect: number; spotted: boolean; prompt: null | 'up' | 'down' | 'blocked' | 'supply'; arm: number; arms: number[]; /** Rounds left beside those loaded; below zero they never end. */ reserve: number;
  step: string; count: number; total: number; clock: number; wave: number; left: number; order: Order; team: number; radio: { id: number; who: string; key: string } | null; exits: Record<string, ExitState>; result: FrontResult | null; dark: boolean; /** Nobody left to fight. */ quiet: boolean; /** Exit chosen on the map, to be guided to. */ route: string | null; /** Running to a chosen place by themselves: an exit, a room or a spot. */ trip: string | null; mark: { id: number; kind: 'hit' | 'down' | 'hull' } | null; hurt: number;
}
const KEY = 'prx.front.v1';
const saved = (() => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { done?: Record<string, number>; best?: number; shot?: number; seen?: boolean; stealth?: boolean }; return { done: Object.fromEntries(Object.entries(o.done ?? {}).filter(([, v]) => typeof v === 'number')) as FrontState['done'], best: typeof o.best === 'number' ? o.best : 0, shot: typeof o.shot === 'number' ? o.shot : 0, seen: !!o.seen, stealth: o.stealth === true }; } catch { return { done: {}, best: 0, shot: 0, seen: false, stealth: false }; } })();
export const front = new Store<FrontState>({
  stage: saved.seen ? 'menu' : 'notice', mission: 'exit', level: 1, free: { men: 20, cars: 1, drones: 1, helis: 2, team: 2, arms: [...KIT] }, map: false, done: saved.done, bestWave: saved.best, hide: 'roof', stealth: saved.stealth, kit: [...KIT], bestShot: saved.shot, shot: null,
  hp: 100, under: true, ducked: false, dash: false, detect: 0, spotted: false, prompt: null, arm: 0, arms: [...KIT], reserve: 0, step: '', count: 0, total: 0, clock: 0, wave: 0, left: 0, order: 'cover', team: 0, radio: null, exits: {}, result: null, dark: false, quiet: false, route: null, trip: null, mark: null, hurt: 0,
});
export function keep() { const f = front.get(); try { localStorage.setItem(KEY, JSON.stringify({ done: f.done, best: f.bestWave, shot: f.bestShot, seen: f.stage !== 'notice', stealth: f.stealth })); } catch { /* storage may be blocked */ } }
