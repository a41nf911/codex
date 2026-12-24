import { clamp, damp, lerp, smoothstep, type Vec3 } from '../core/math';
import { bore, DEEP, EXITS, land, type Exit, type Town } from './plan';

export interface Wish { /** Right and forward, -1..1. */ x: number; y: number; run: boolean; crouch: boolean; /** Weight of what is carried: 1 is nothing. */ pace: number }
export type Gait = 'walk' | 'vault' | 'climb';
export const RADIUS = 0.27;
const SPEED = { walk: 3.3, run: 6.2, crouch: 2.05 } as const;
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * The player's body on its feet: starts and stops with weight, climbs over
 * low walls, and goes up and down the shafts without the view ever being cut.
 * Knows nothing of the screen, so it can be walked through the whole town in a test.
 */
export class Walker {
  readonly pos: Vec3 = { x: 0, y: 0, z: 0 }; readonly vel: Vec3 = { x: 0, y: 0, z: 0 }; yaw = 0; gait: Gait = 'walk'; crouch = 0; ducked = false; running = false; grounded = true;
  /** Steps taken, for sway of the view and the sound of feet: a whole number is one step. */
  stride = 0; /** Sinks on landing and springs back. */ dip = 0; private dipV = 0; /** Sideways tilt into a turn or a sidestep. */ roll = 0; speed = 0;
  /** 0..1 through a climb or a vault, and the way it goes. */
  t = 0; exit: Exit | null = null; up = true; side = 1; private from: Vec3 = { x: 0, y: 0, z: 0 }; private to: Vec3 = { x: 0, y: 0, z: 0 }; vaultTop = 0; private press = 0; private span = 1; /** Turn of the view asked for by a climb. */ turn: number | null = null; tilt = 0;
  onStep: ((hard: number) => void) | null = null; onLand: ((v: number) => void) | null = null; onRung: (() => void) | null = null; onOut: ((e: Exit, up: boolean) => void) | null = null;
  constructor(private town: Town) {}
  place(x: number, z: number, y: number, yaw: number) { this.pos.x = x; this.pos.z = z; this.pos.y = this.town.floor(x, z, y); this.yaw = yaw; this.vel.x = this.vel.y = this.vel.z = 0; this.gait = 'walk'; this.crouch = 0; this.ducked = false; this.turn = null; this.t = this.dip = this.dipV = this.roll = this.speed = 0; this.exit = null; }
  get under() { return this.town.under(this.pos.x, this.pos.y, this.pos.z); }
  /** Height of the eyes above the feet. */
  get eye() { return lerp(1.64, 1.02, this.crouch) + this.dip; }
  /** The shaft within reach, from below or from above. */
  near(blocked: (id: string) => boolean = () => false): { exit: Exit; up: boolean } | null {
    if (this.gait !== 'walk') return null; const p = this.pos; for (const e of EXITS) { if (e.kind !== 'ladder' || blocked(e.id)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (p.y < -3 ? d < 1.7 : p.y < 1.2 && p.y > -0.5 && d < 1.9) return { exit: e, up: p.y < -3 }; } return null;
  }
  climb(e: Exit, up: boolean) {
    this.exit = e; this.up = up; this.gait = 'climb'; this.t = 0; this.from = { ...this.pos }; this.ducked = false; this.running = false; this.speed = 0;
    // Step off to whichever side has room.
    const c = Math.sin(e.yaw), d = Math.cos(e.yaw), out = (s: number) => ({ x: e.x + d * s * 1.15, y: 0, z: e.z - c * s * 1.15 }), room = (s: number) => { const q = out(s), y = this.town.floor(q.x, q.z, 0.3), p = { x: q.x, y, z: q.z }; this.town.push(p, RADIUS, 1.7); return Math.hypot(p.x - q.x, p.z - q.z) + Math.abs(y - 0.1); };
    if (up) { this.side = room(1) <= room(-1) + 0.01 ? 1 : -1; const q = out(this.side); q.y = this.town.floor(q.x, q.z, 0.3); this.to = q; } else { const rx = d * (this.pos.x - e.x) - c * (this.pos.z - e.z); this.side = rx >= 0 ? 1 : -1; this.to = { x: e.x - c * 0.25, y: DEEP, z: e.z - d * 0.25 }; }
    this.span = 4.3;
  }
  /** Feet along the shaft, from the tunnel floor (0) to the street (1). */
  private shaft(u: number, low: Vec3, high: Vec3): Vec3 {
    const e = this.exit!, c = Math.sin(e.yaw), d = Math.cos(e.yaw), hx = e.x - c * 0.06, hz = e.z - d * 0.06, a = smoothstep(0, 0.12, u), b = smoothstep(0.78, 1, u), y = lerp(low.y, 0.22, clamp((u - 0.05) / 0.76, 0, 1));
    return { x: lerp(lerp(low.x, hx, a), high.x, b), y: lerp(y, high.y, smoothstep(0.86, 1, u)) + 0.12 * Math.sin(Math.PI * b), z: lerp(lerp(low.z, hz, a), high.z, b) };
  }
  private ladder(dt: number, w: Wish) {
    const back = w.y < -0.4 ? -1 : 1, was = this.t; this.t = clamp(this.t + (dt / this.span) * back * (0.86 + 0.28 * Math.sin(this.t * 58) ** 2), 0, 1); const u = this.up ? this.t : 1 - this.t, p = this.shaft(u, this.up ? this.from : this.to, this.up ? this.to : this.from), e = this.exit!; this.vel.x = this.vel.z = 0; this.pos.x = p.x; this.pos.y = p.y; this.pos.z = p.z; this.stride = u * 15;
    if (Math.floor(this.t * 14) !== Math.floor(was * 14) && u < 0.84) this.onRung?.();
    // Faces the rungs, looks up at the light, then turns out into the room.
    const off = e.yaw + (this.side * Math.PI) / 2; this.turn = u < 0.72 ? e.yaw : e.yaw + wrap(off - e.yaw) * smoothstep(0.72, 0.98, u); this.tilt = this.up ? -0.62 * smoothstep(0.03, 0.2, u) * (1 - smoothstep(0.5, 0.8, u)) + 0.2 * smoothstep(0.7, 0.82, u) * (1 - smoothstep(0.86, 0.98, u)) : 0.5 * smoothstep(1, 0.86, u) * (1 - smoothstep(0.5, 0.15, u)); this.crouch = damp(this.crouch, u > 0.8 && u < 0.97 ? 0.5 : 0, 7, dt);
    if (this.t >= 1 || (this.t <= 0 && back < 0)) { const top = this.t >= 1 === this.up; this.gait = 'walk'; this.turn = null; this.tilt = 0; this.pos.y = this.town.floor(this.pos.x, this.pos.z, this.pos.y); if (this.t >= 1) this.onOut?.(e, top); this.exit = null; }
  }
  /** Something low enough to climb over, straight ahead. */
  private ledge(dx: number, dz: number): boolean {
    const p = this.pos, T = this.town; if (T.under(p.x, p.y, p.z)) return false; const ax = p.x + dx * 0.52, az = p.z + dz * 0.52; let top = -9; for (const s of T.near(ax, az, 0.12)) if (ax > s.x0 - 0.12 && ax < s.x1 + 0.12 && az > s.z0 - 0.12 && az < s.z1 + 0.12 && s.y0 < p.y + 1.5 && s.y1 > p.y + 0.45) top = Math.max(top, s.y1);
    const h = top - p.y; if (h < 0.46 || h > 1.3) return false;
    // Room to pass above it, and somewhere to come down.
    const clear = (x: number, z: number, y: number, tall: number) => { for (const s of T.near(x, z, 0.24)) if (s.y1 > y + 0.05 && s.y0 < y + tall && Math.hypot(x - clamp(x, s.x0, s.x1), z - clamp(z, s.z0, s.z1)) < 0.22) return false; return true; };
    if (!clear(ax, az, top, 1.05)) return false; for (const far of [1.15, 1.5, 0.75]) { const x = p.x + dx * far, z = p.z + dz * far, y = T.floor(x, z, top + 0.1); if (p.y - y > 2.6 || !clear(x, z, Math.max(y, top - 0.4), 1.1) || !clear(x, z, y + 0.45, 0.9)) continue; this.from = { ...p }; this.to = { x, y, z }; this.vaultTop = top; this.t = 0; this.span = 0.62 + h * 0.3; this.gait = 'vault'; return true; } return false;
  }
  private vault(dt: number) {
    this.t = Math.min(1, this.t + dt / this.span); const u = this.t, a = this.from, b = this.to, e = u * u * (3 - 2 * u), peak = this.vaultTop + 0.06, o = this.pos.y; this.pos.x = lerp(a.x, b.x, e); this.pos.z = lerp(a.z, b.z, e); const rise = smoothstep(0, 0.46, u), fall = smoothstep(0.55, 1, u); this.pos.y = lerp(lerp(a.y, peak, rise), b.y, fall); this.crouch = damp(this.crouch, Math.sin(Math.PI * u) * 0.95, 14, dt); this.roll = damp(this.roll, 0.13 * Math.sin(Math.PI * u), 9, dt);
    if (u >= 1) { this.gait = 'walk'; this.vel.y = 0; this.land(Math.min(4, ((o - this.pos.y) / Math.max(dt, 1e-3)) * 0.7 + 1)); const k = 2.2 / (Math.hypot(b.x - a.x, b.z - a.z) || 1); this.vel.x = (b.x - a.x) * k; this.vel.z = (b.z - a.z) * k; }
  }
  private land(v: number) { this.dipV -= v * 0.55; this.onLand?.(v); }

  step(dt: number, w: Wish) {
    this.dipV += (-this.dip * 210 - this.dipV * 19) * dt; this.dip = clamp(this.dip + this.dipV * dt, -0.42, 0.06);
    if (this.gait === 'climb') { this.ladder(dt, w); return; } if (this.gait === 'vault') { this.vault(dt); return; }
    const p = this.pos, T = this.town, l = Math.hypot(w.x, w.y), s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = (w.x * c + w.y * s) / (l || 1), dz = (-w.x * s + w.y * c) / (l || 1), low = T.headroom(p.x, p.z, p.y) < 1.72, deep = T.under(p.x, p.y, p.z);
    this.ducked = w.crouch; const duck = w.crouch || low; this.running = w.run && !duck && w.y > 0.35 && l > 0.5; this.crouch = damp(this.crouch, duck ? 1 : 0, 8.5, dt);
    const top = (this.running ? SPEED.run : lerp(SPEED.walk, SPEED.crouch, this.crouch)) * w.pace * (deep ? 0.93 : 1) * (w.y < -0.3 ? 0.78 : 1), k = l > 0.05 ? (this.running ? 5.2 : 8.5) : 10; this.vel.x = damp(this.vel.x, dx * top * Math.min(1, l), k, dt); this.vel.z = damp(this.vel.z, dz * top * Math.min(1, l), k, dt);
    const ox = p.x, oz = p.z, n = Math.max(1, Math.ceil((Math.hypot(this.vel.x, this.vel.z) * dt) / 0.12)), tall = lerp(1.7, 1.15, this.crouch); for (let i = 0; i < n; i++) { p.x += (this.vel.x * dt) / n; p.z += (this.vel.z * dt) / n; T.push(p, RADIUS, tall); }
    const mx = (p.x - ox) / Math.max(dt, 1e-4), mz = (p.z - oz) / Math.max(dt, 1e-4), got = Math.hypot(mx, mz); this.speed = got; const want = top * Math.min(1, l);
    // Held against something low: over it.
    if (l > 0.6 && (mx * dx + mz * dz) < want * 0.45) { this.press += dt * (this.running ? 2.4 : 1); if (this.press > 0.16 && this.ledge(dx, dz)) { this.press = 0; return; } } else this.press = 0;
    // Walls take the speed that was spent on them; in the open nothing is lost.
    const meant = Math.hypot(this.vel.x, this.vel.z); if (got < meant * 0.98) { const q = clamp(got / meant, 0, 1), r = lerp(1, q, 0.35); this.vel.x *= r; this.vel.z *= r; }
    // Feet follow steps and slopes smoothly; a real drop is a fall.
    const f = T.floor(p.x, p.z, p.y); if (f >= p.y - 0.36 && this.vel.y <= 0.01) { p.y = damp(p.y, f, f > p.y ? 13 : 16, dt); if (Math.abs(p.y - f) < 0.002) p.y = f; if (!this.grounded) { this.grounded = true; this.land(-this.vel.y); } this.vel.y = 0; } else { this.grounded = false; this.vel.y -= 13 * dt; p.y += this.vel.y * dt; if (p.y <= f) { p.y = f; this.grounded = true; this.land(-this.vel.y); this.vel.y = 0; } }
    if (this.grounded && got > 0.25) { const was = Math.floor(this.stride); this.stride += (got * dt) / (this.running ? 1.9 : lerp(1.25, 0.9, this.crouch)); if (Math.floor(this.stride) !== was) this.onStep?.(this.running ? 1 : this.crouch > 0.5 ? 0.25 : 0.55); }
    this.roll = damp(this.roll, -w.x * 0.018 * Math.min(1, got / 2), 5, dt);
  }
  /** How enclosed the place is, 0 in the open .. 1 in the tunnels. */
  get buried() { return this.gait === 'climb' ? smoothstep(-0.6, -2.8, this.pos.y) : this.under ? smoothstep(-0.4, -2.6, this.pos.y) : 0; }
}
/** Feet on the ground at a spot, wherever it is. */
export const ground = (x: number, z: number, y = 0.3) => (y < -1 ? bore(x, z, y).floor : land(x, z));
