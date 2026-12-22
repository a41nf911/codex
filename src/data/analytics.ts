import type { ModeId } from '../modes/modes';
import { log } from '../core/log';

export interface ShotRecord { hit: boolean; kind: string; points: number; ring: number; x: number; y: number; dist: number; wind: number; speed: number; /** Set when it differs from the session's first choice. */ gear?: string }
export interface SessionRecord {
  id: string; start: number; seconds: number; mode: ModeId; equipment: string; score: number; stars: number; completed: boolean;
  shots: ShotRecord[]; env: { wind: number; temp: number; humidity: number; pressure: number; time: number };
}
export interface Summary { sessions: number; shots: number; hits: number; accuracy: number; seconds: number; bestScore: number; challenges: number }

const DB = 'prx', STORE = 'sessions';
function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
/** Session history kept in this browser only. */
export class SessionStore {
  private memory: SessionRecord[] = [];
  private async tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    try { return await new Promise<T>((ok, no) => { const r = f(db.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { db.close(); }
  }
  async save(s: SessionRecord) {
    this.memory = [...this.memory.filter((x) => x.id !== s.id), s];
    try { await this.tx('readwrite', (o) => o.put(s)); } catch (e) { log.warn('session kept in memory only', e); }
  }
  async all(): Promise<SessionRecord[]> {
    let list = this.memory;
    try { list = await this.tx<SessionRecord[]>('readonly', (o) => o.getAll()); } catch { /* storage may be blocked */ }
    return [...list].sort((a, b) => a.start - b.start);
  }
  async clear() { this.memory = []; try { await this.tx('readwrite', (o) => o.clear()); } catch { /* storage may be blocked */ } }
}
export const sessions = new SessionStore();

export interface Filter { days: number; mode: ModeId | 'all'; equipment: string }
export function applyFilter(list: SessionRecord[], f: Filter, now = Date.now()): SessionRecord[] {
  return list.filter((s) => (!f.days || now - s.start <= f.days * 864e5) && (f.mode === 'all' || s.mode === f.mode) && (f.equipment === 'all' || s.equipment === f.equipment || s.shots.some((x) => x.gear === f.equipment)));
}
export function summarize(list: SessionRecord[]): Summary {
  const shots = list.reduce((n, s) => n + s.shots.length, 0), hits = list.reduce((n, s) => n + s.shots.filter((x) => x.hit).length, 0);
  return { sessions: list.length, shots, hits, accuracy: shots ? hits / shots : 0, seconds: list.reduce((n, s) => n + s.seconds, 0), bestScore: list.reduce((n, s) => Math.max(n, s.score), 0), challenges: list.filter((s) => s.completed && s.stars > 0).length };
}
export function toCsv(list: SessionRecord[]): string {
  const rows = ['session,start,mode,equipment,shot,hit,target,points,distance_m,offset_x_m,offset_y_m,wind_ms,launch_speed_game_ms'];
  for (const s of list) s.shots.forEach((x, i) => rows.push([s.id, new Date(s.start).toISOString(), s.mode, x.gear ?? s.equipment, i + 1, x.hit ? 1 : 0, x.kind, x.points, x.dist.toFixed(1), x.x.toFixed(4), x.y.toFixed(4), x.wind.toFixed(1), x.speed.toFixed(1)].join()));
  return rows.join('\n') + '\n';
}
export interface Stats { n: number; mean: number; min: number; max: number; sd: number; spread: number }
export function stats(v: number[]): Stats {
  if (!v.length) return { n: 0, mean: 0, min: 0, max: 0, sd: 0, spread: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / v.length, min = Math.min(...v), max = Math.max(...v);
  return { n: v.length, mean, min, max, spread: max - min, sd: v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1)) : 0 };
}
