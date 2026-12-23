import type { Shape } from '../sim/shapes';

export type TargetKind = 'paper' | 'steel' | 'geo' | 'plate' | 'electronic' | 'mover' | 'clay' | 'block' | 'pot' | 'bottle' | 'barrel' | 'far' | 'thief' | 'beast';
export type Surface = TargetKind | 'ground' | 'rock';
export interface TargetSpec { id: string; kind: TargetKind; shape: Shape; x: number; z: number; /** Centre height above ground. */ h: number; points: number }
const circle = (r: number): Shape => ({ kind: 'circle', r });

/** Every target on the mountain range. All are inert boards, plates, discs or blocks. */
export const TARGETS: TargetSpec[] = [
  { id: 'p25a', kind: 'paper', shape: circle(0.16), x: -7.0, z: 25, h: 1.35, points: 10 },
  { id: 'p25b', kind: 'paper', shape: circle(0.16), x: -5.6, z: 25, h: 1.35, points: 10 },
  { id: 'p25c', kind: 'paper', shape: circle(0.16), x: -4.2, z: 25, h: 1.35, points: 10 },
  { id: 'p50a', kind: 'paper', shape: circle(0.26), x: 3.4, z: 50, h: 1.4, points: 10 },
  { id: 'p50b', kind: 'paper', shape: circle(0.26), x: 5.4, z: 50, h: 1.4, points: 10 },
  ...[0, 1, 2, 3, 4].map((i): TargetSpec => ({ id: `r${i}`, kind: 'plate', shape: circle(0.1), x: 7.6 + i * 0.42, z: 36, h: 1.28, points: 6 })),
  { id: 'g75a', kind: 'geo', shape: { kind: 'rect', w: 0.42, h: 0.42 }, x: -13.2, z: 75, h: 1.5, points: 8 },
  { id: 'g75b', kind: 'geo', shape: { kind: 'poly', r: 0.32, sides: 3, turn: Math.PI / 2 }, x: -11.2, z: 75, h: 1.45, points: 10 },
  { id: 'g75c', kind: 'geo', shape: { kind: 'poly', r: 0.25, sides: 6, turn: 0 }, x: -9.2, z: 75, h: 1.5, points: 10 },
  { id: 'e100', kind: 'electronic', shape: circle(0.4), x: -1.2, z: 100, h: 1.55, points: 10 },
  { id: 's100a', kind: 'steel', shape: circle(0.28), x: 4.4, z: 100, h: 1.25, points: 8 },
  { id: 's100b', kind: 'steel', shape: circle(0.21), x: 6.4, z: 100, h: 1.25, points: 11 },
  { id: 's100c', kind: 'steel', shape: circle(0.14), x: 8.2, z: 100, h: 1.25, points: 15 },
  { id: 'm120', kind: 'mover', shape: circle(0.3), x: -7, z: 122, h: 1.5, points: 16 },
  { id: 'm122', kind: 'mover', shape: circle(0.24), x: -4.2, z: 122, h: 1.5, points: 20 },
  { id: 'm124', kind: 'mover', shape: circle(0.36), x: 1.4, z: 122, h: 1.5, points: 13 },
  { id: 's150a', kind: 'steel', shape: circle(0.32), x: -10, z: 150, h: 1.3, points: 13 },
  { id: 's150b', kind: 'steel', shape: circle(0.22), x: -7.4, z: 150, h: 1.3, points: 18 },
  { id: 's200a', kind: 'steel', shape: circle(0.36), x: 5.2, z: 200, h: 1.4, points: 20 },
  { id: 's200b', kind: 'steel', shape: circle(0.26), x: 8.2, z: 200, h: 1.4, points: 26 },
  { id: 's300a', kind: 'steel', shape: circle(0.48), x: -4.5, z: 300, h: 1.6, points: 32 },
  { id: 's300b', kind: 'steel', shape: circle(0.34), x: 0.5, z: 300, h: 1.6, points: 42 },
];
export const MOVER = { minX: -9, maxX: 8, gap: 2.9 } as const;
export const TRAP = { x: -15, z: 40 } as const;
