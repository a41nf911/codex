import { bore, DEEP, EXITS, land, LEGS, ROOMS, type Town } from './plan';
import type { Vec3 } from '../core/math';

/** Lamps along the tunnels: small bulbs on a cable under the roof. */
export const LAMPS: (Vec3 & { yaw: number })[] = (() => {
  const out: (Vec3 & { yaw: number })[] = []; const put = (x: number, z: number, y: number, yaw: number) => { if (!out.some((l) => Math.hypot(l.x - x, l.z - z, l.y - y) < 4.5)) out.push({ x, y, z, yaw }); };
  for (const r of ROOMS) for (const s of [-0.5, 0.5]) put(r.x + s * r.w, r.z, DEEP + r.h - 0.22, 0);
  for (const l of LEGS) { const dx = l.b.x - l.a.x, dz = l.b.z - l.a.z, L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 6.6)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = l.a.x + dx * t, z = l.a.z + dz * t, y = l.a.y + (l.b.y - l.a.y) * t; if (y > -1.6) continue; const b = bore(x, z, y); if (b.d > -0.5) continue; put(x, z, b.floor + b.h - 0.24, Math.atan2(dx, dz)); } }
  return out;
})();
/** Lamp light at a spot, facing n (or from all sides). */
export function lamp(x: number, y: number, z: number, nx = 0, ny = 0, nz = 0): number {
  let k = 0; for (const l of LAMPS) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = dx * dx + dy * dy + dz * dz; if (d > 100) continue; const e = Math.sqrt(d) || 1, c = nx || ny || nz ? Math.max(0, (dx * nx + dy * ny + dz * nz) / e) * 0.85 + 0.15 : 0.6; k += (c * (1 - d / 100) ** 2) / (0.35 + d * 0.42); } return Math.min(1, k * 1.15);
}
const DIRS: [number, number, number][] = Array.from({ length: 11 }, (_, i) => { const u = (i + 0.5) / 11, r = Math.sqrt(u), a = i * 2.39996; return [r * Math.cos(a), Math.sqrt(1 - u), r * Math.sin(a)]; });
const SHAFTS = EXITS.filter((e) => e.kind === 'ladder');
/** Open sky seen from a spot on a surface: 1 on an empty plain, near 0 deep inside a house. */
export function sky(town: Town, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
  const ax = Math.abs(ny) > 0.9 ? 1 : 0, ay = ax ? 0 : 1, tx = ay * nz, ty = -ax * nz, tz = ax * ny - ay * nx, tl = Math.hypot(tx, ty, tz) || 1, ux = tx / tl, uy = ty / tl, uz = tz / tl, vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; let s = 0; const ox = x + nx * 0.06, oy = y + ny * 0.06, oz = z + nz * 0.06;
  for (const [a, b, c] of DIRS) { const dx = ux * a + nx * b + vx * c, dy = uy * a + ny * b + vy * c, dz = uz * a + nz * b + vz * c, down = dy < -0.04, L = down ? Math.min(20, Math.max(0.1, (oy - land(ox, oz)) / -dy)) : 26; s += town.blocked(ox, oy, oz, dx, dy, dz, L) ? 0.07 : down ? 0.4 : dy < 0.12 ? 0.75 : 1; } return s / DIRS.length;
}
/** The one number that things in motion are lit by. */
export function probe(town: Town, x: number, y: number, z: number): number {
  if (y < land(x, z) - 0.35) { const cut = bore(x, z, y - 0.8); let open = 0; if (cut.floor > DEEP + 0.4) open = Math.max(0, 1 - (land(x, z) - y) / 3.6) * 0.85; for (const e of SHAFTS) { const d = Math.hypot(e.x - x, e.z - z); if (d < 2.4) open = Math.max(open, 0.3 * (1 - d / 2.4) * Math.max(0, 1 + (y - 0.2) / 6)); } return open > 0.03 ? open - lamp(x, y, z) * 0.5 * (1 - open) : -lamp(x, y, z); }
  let s = 0; for (const [dx, dy, dz] of [[0, 1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7], [0.95, 0.3, 0], [-0.95, 0.3, 0], [0, 0.3, 0.95], [0, 0.3, -0.95]] as const) s += town.blocked(x, y, z, dx, dy, dz, 26) ? 0.07 : 1; return 0.1 + (s / 9) * 0.8;
}
