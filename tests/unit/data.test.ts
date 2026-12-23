import { describe, expect, it } from 'vitest';
import { applyFilter, stats, summarize, toCsv, type SessionRecord, type ShotRecord } from '../../src/data/analytics';
import { DEFAULTS, sanitizeSettings } from '../../src/core/settings';
import { MODES, ModeRun } from '../../src/modes/modes';
import { allKeys, clock, pair } from '../../src/i18n/strings';
import { guessPreset } from '../../src/graphics/quality';

const s = (hit: boolean): ShotRecord => ({ hit, kind: hit ? 'steel' : 'none', points: hit ? 8 : 0, ring: 0, x: 0, y: 0, dist: 100, wind: 2, speed: 430 });
const rec = (id: string, start: number, o: Partial<SessionRecord> = {}): SessionRecord => ({ id, start, seconds: 60, mode: 'timed', equipment: 'jabal', score: 40, stars: 1, completed: true, shots: [s(true), s(false)], env: { wind: 2, temp: 29, humidity: 30, pressure: 1010, time: 11 }, ...o });
describe('session analytics', () => {
  const now = 100 * 864e5, list = [rec('a', now - 40 * 864e5), rec('b', now - 2 * 864e5, { mode: 'free', equipment: 'nasim', score: 90 })];
  it('filters by date, mode and equipment', () => { expect(applyFilter(list, { days: 7, mode: 'all', equipment: 'all' }, now).map((x) => x.id)).toEqual(['b']); expect(applyFilter(list, { days: 0, mode: 'timed', equipment: 'jabal' }, now).map((x) => x.id)).toEqual(['a']); });
  it('summarises', () => expect(summarize(list)).toMatchObject({ sessions: 2, shots: 4, hits: 2, accuracy: 0.5, bestScore: 90, seconds: 120 }));
  it('exports one CSV row for each shot', () => { const rows = toCsv(list).trim().split('\n'); expect(rows).toHaveLength(5); expect(new Set(rows.map((r) => r.split(',').length)).size).toBe(1); });
  it('computes statistics', () => { expect(stats([1, 2, 3])).toMatchObject({ n: 3, mean: 2, min: 1, max: 3, sd: 1, spread: 2 }); expect(stats([]).n).toBe(0); });
});
describe('settings', () => {
  it('survives damaged data', () => { for (const bad of [null, 'x', 7, [], { quality: 'mega', lang: 5, fov: NaN, reticleColor: 'red', keys: 3 }]) { const r = sanitizeSettings(bad); expect(r.quality).toBe('auto'); expect(r.lang).toBe('en'); expect(r.fov).toBe(DEFAULTS.fov); expect(r.keys.forward).toBe('KeyW'); expect(r.reticleColor).toBe(DEFAULTS.reticleColor); } });
  it('keeps valid values', () => expect(sanitizeSettings({ lang: 'ar', quality: 'low', touchSens: 2 })).toMatchObject({ lang: 'ar', quality: 'low', touchSens: 2 }));
});
describe('modes', () => {
  it('ends on the last shot or when time runs out', () => { const p = new ModeRun(MODES.precision); for (let i = 0; i < MODES.precision.shots; i++) p.shot(); expect(p.done).toBe(false); p.settle(); expect(p.done).toBe(true); const t = new ModeRun(MODES.timed); t.tick(100); expect(t.done).toBe(false); t.shot(); t.tick(61); expect(t.done).toBe(true); });
  it('rewards streaks only in quick modes', () => { const t = new ModeRun(MODES.timed); t.shot(); expect(t.hit('steel', 8)).toBe(8); expect(t.hit('steel', 8)).toBe(9); t.miss(); expect(t.hit('steel', 8)).toBe(8); const p = new ModeRun(MODES.precision); p.hit('paper', 9); expect(p.hit('paper', 9)).toBe(9); expect(p.hit('steel', 9)).toBe(0); });
  it('ends early with a bonus once everything is down', () => { const p = new ModeRun(MODES.precision); p.shot(); p.hit('paper', 9); expect(p.clear()).toBe((MODES.precision.shots - 1) * 10); expect(p).toMatchObject({ done: true, cleared: true, score: 9 + (MODES.precision.shots - 1) * 10 }); expect(p.clear()).toBe(0); const t = new ModeRun(MODES.timed); t.shot(); t.tick(20); expect(t.clear()).toBe(200); });
  it('changes weather every five shots', () => { const r = new ModeRun(MODES.environment); const n = Array.from({ length: 25 }, () => r.shot()).filter(Boolean); expect(n).toHaveLength(4); });
});
describe('text', () => {
  it('has Arabic for every string', () => { const latin = new Set(['title']); for (const k of allKeys) { const [en, ar] = pair(k); expect(en.length, k).toBeGreaterThan(0); if (!latin.has(k)) expect(/[\u0600-\u06ff]/.test(ar), k).toBe(true); } });
  it('names everything that can be hit', () => { for (const k of ['paper', 'steel', 'geo', 'plate', 'electronic', 'mover', 'clay', 'block', 'pot', 'bottle', 'barrel', 'far', 'miss', 'inner', 'ring', 'flung', 'blast']) expect(allKeys as string[], k).toContain(`hit_${k}`); });
  it('formats clocks', () => expect(clock(65)).toBe('1:05'));
});
it('starts phones and software renderers on lighter graphics', () => { const d = { cores: 6, memory: 4, webgpu: false }; expect(guessPreset({ ...d, mobile: true, gpu: 'Apple GPU' })).toBe('medium'); expect(guessPreset({ ...d, mobile: false, gpu: 'SwiftShader' })).toBe('low'); });
