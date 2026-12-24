import type { WeatherPreset } from '../sim/weather';
import type { EquipmentSpec } from '../equipment/catalog';
import type { TargetKind } from '../targets/layout';

export type ModeId = 'free' | 'precision' | 'moving' | 'environment' | 'timed' | 'sandbox' | 'storm' | 'siege' | 'gallery' | 'castle' | 'hunt';
export interface ModeDef {
  id: ModeId; shots: number; seconds: number; kinds: TargetKind[] | null; clayRate: number; moverSpeed: number;
  /** Score needed for one, two and three stars. */
  stars: [number, number, number] | null;
  time: number | null; weather: WeatherPreset | null;
  /** Weather changes after this many shots. */
  shift: number; seed: number;
  /** Equipment handed out for this challenge. */
  gear?: EquipmentSpec['id'];
}
export const MODES: Record<ModeId, ModeDef> = {
  free:        { id: 'free', shots: 0, seconds: 0, kinds: null, clayRate: 0, moverSpeed: 1, stars: null, time: null, weather: null, shift: 0, seed: 0 },
  sandbox:     { id: 'sandbox', shots: 0, seconds: 0, kinds: null, clayRate: 0, moverSpeed: 1, stars: null, time: null, weather: null, shift: 0, seed: 0 },
  precision:   { id: 'precision', shots: 12, seconds: 0, kinds: ['paper', 'electronic'], clayRate: 0, moverSpeed: 0, stars: [40, 75, 105], time: 9.2, weather: 'clear', shift: 0, seed: 101 },
  moving:      { id: 'moving', shots: 0, seconds: 90, kinds: ['mover', 'clay'], clayRate: 0.42, moverSpeed: 1.25, stars: [90, 180, 280], time: 15.4, weather: 'clear', shift: 0, seed: 202 },
  environment: { id: 'environment', shots: 25, seconds: 0, kinds: ['steel', 'electronic', 'geo'], clayRate: 0, moverSpeed: 0, stars: [110, 190, 280], time: 16.6, weather: 'windy', shift: 5, seed: 303 },
  timed:       { id: 'timed', shots: 0, seconds: 60, kinds: ['steel', 'plate', 'geo'], clayRate: 0, moverSpeed: 0, stars: [110, 210, 320], time: 11, weather: 'clear', shift: 0, seed: 404 },
  storm:       { id: 'storm', shots: 0, seconds: 45, kinds: null, clayRate: 0.5, moverSpeed: 1.2, stars: [200, 400, 650], time: 16.4, weather: 'clear', shift: 0, seed: 505, gear: 'barq' },
  siege:       { id: 'siege', shots: 10, seconds: 0, kinds: ['barrel', 'far'], clayRate: 0, moverSpeed: 0, stars: [150, 320, 520], time: 9.6, weather: 'clear', shift: 0, seed: 606, gear: 'burkan' },
  gallery:     { id: 'gallery', shots: 0, seconds: 40, kinds: ['pot', 'bottle', 'plate', 'paper'], clayRate: 0, moverSpeed: 0, stars: [90, 170, 260], time: 10, weather: 'clear', shift: 0, seed: 707, gear: 'khanjar' },
  castle:      { id: 'castle', shots: 0, seconds: 75, kinds: ['thief'], clayRate: 0, moverSpeed: 0, stars: [110, 230, 380], time: 15.6, weather: 'clear', shift: 0, seed: 808 },
  hunt:        { id: 'hunt', shots: 0, seconds: 90, kinds: ['beast'], clayRate: 0, moverSpeed: 0, stars: [120, 230, 340], time: 16.2, weather: 'clear', shift: 0, seed: 919, gear: 'hajar' },
};
const SHIFTS: WeatherPreset[] = ['windy', 'cloudy', 'dusty', 'rainy', 'foggy'];

export interface ModeResult { mode: ModeId; score: number; shots: number; hits: number; seconds: number; stars: number; best: boolean; bestScore: number; cleared: boolean; /** Played with endless ammunition: not kept as a best. */ eased?: boolean }
export interface ModeEvent { type: 'weather'; preset: WeatherPreset }

/** Score, clock and finish rules for one run. No rendering, no timers of its own. */
export class ModeRun {
  score = 0; shots = 0; hits = 0; streak = 0; elapsed = 0; done = false; cleared = false; started: boolean; private last = new Map<string, number>();
  constructor(readonly def: ModeDef) { this.started = def.seconds === 0; }
  get timeLeft() { return this.def.seconds ? Math.max(0, this.def.seconds - this.elapsed) : 0; }
  get shotsLeft() { return this.def.shots ? this.def.shots - this.shots : 0; }
  tick(dt: number) { if (this.done || !this.started) return; this.elapsed += dt; if (this.def.seconds && this.elapsed >= this.def.seconds) this.done = true; }
  shot(): ModeEvent | null {
    this.started = true; if (this.done) return null; this.shots++;
    if (this.def.shift && this.shots % this.def.shift === 0 && this.shots < this.def.shots) return { type: 'weather', preset: SHIFTS[(this.shots / this.def.shift) % SHIFTS.length]! };
    return null;
  }
  counts(kind: TargetKind) { return !this.def.kinds || this.def.kinds.includes(kind); }
  /** Returns the points awarded. A run of hits adds a small bonus outside precision scoring. */
  hit(kind: TargetKind, points: number, id = '', auto = false): number {
    if (this.done || !this.counts(kind)) return 0;
    this.hits++;
    // Automatic equipment earns full points on one target once a second; the rest of the burst earns one each.
    if (auto) { if (this.elapsed - (this.last.get(id) ?? -9) < 1) { this.score++; return 1; } this.last.set(id, this.elapsed); }
    this.streak++;
    const bonus = ['timed', 'moving', 'storm', 'gallery', 'castle', 'hunt'].includes(this.def.id) ? Math.min(5, this.streak - 1) : 0;
    this.score += points + bonus; return points + bonus;
  }
  /** Nothing is left to hit: the round ends early and unused shots or seconds turn into points. Returns the bonus. */
  clear(): number {
    if (this.done) return 0; const bonus = this.def.shots ? this.shotsLeft * 10 : Math.ceil(this.timeLeft) * 5; this.score += bonus; this.cleared = this.done = true; return bonus;
  }
  miss() { this.streak = 0; }
  /** Called when no projectile is in flight, so the last shot still counts. */
  settle() { if (this.def.shots && this.shots >= this.def.shots) this.done = true; }
  stars() { return this.def.stars ? this.def.stars.filter((s) => this.score >= s).length : 0; }
}
