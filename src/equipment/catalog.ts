import type { ShotTuning } from '../sim/projectile';

export type SoundProfile = 'crack' | 'air' | 'gas' | 'heavy' | 'mounted' | 'rapid' | 'hush' | 'scatter' | 'sidearm' | 'thump' | 'lob';
export interface Finish { id: string; stock: 'walnut' | 'polymer'; stockColor: string; metal: string; accent: string }
export interface EquipmentSpec {
  id: 'jabal' | 'falaj' | 'nasim' | 'hajar' | 'raad' | 'barq' | 'shihab' | 'nathr' | 'khanjar' | 'burkan' | 'zilzal';
  /** Fictional tuning; see sim/projectile.ts. */
  shot: ShotTuning; homeDistance: number; spread: number;
  capacity: number; cycle: number; reload: number;
  zoom: [number, number]; kick: number; sway: number; sound: SoundProfile;
  /** Worked by hand between shots. */
  bolt?: boolean;
  /** Keeps firing while the trigger is held. `heat` is the share of the heat limit added by each shot. */
  auto?: { heat: number };
  /** Several small projectiles from one shot, and how far they spread. */
  pellets?: { n: number; cone: number };
  /** Throws a round that bursts on landing: burst radius, and the size of the visible round. The sight sets the arc for whatever it points at. */
  launcher?: { radius: number; size: number };
  /** Carries the short open sight instead of the long scope. */
  compact?: boolean;
  /** Stands on a tripod. */
  mounted?: boolean;
  /** Walking speed, how hard targets are pushed, and the brightness of the muzzle light. All relative to 1. */
  pace: number; push: number; flash: number;
  /** Showroom bars, 0..100, fictional. */
  stats: { rate: number; reach: number; steadiness: number; handling: number; quietness: number };
  finishes: Finish[];
}
export const EQUIPMENT: EquipmentSpec[] = [
  {
    id: 'jabal', shot: { speed: 430, slowdown: 0.22, pull: 6.2, drift: 0.34 }, homeDistance: 100, spread: 0.00012, capacity: 10, cycle: 1.05, reload: 2.3,
    zoom: [4, 24], kick: 1, sway: 0.85, sound: 'crack', bolt: true, pace: 1, push: 1, flash: 0.5, stats: { rate: 14, reach: 95, steadiness: 84, handling: 58, quietness: 30 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#75695a', metal: '#26282a', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#3d4347', metal: '#1d1f21', accent: '#101112' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#2b2d30', accent: '#141516' },
    ],
  },
  {
    id: 'falaj', shot: { speed: 285, slowdown: 0.34, pull: 5.4, drift: 0.52 }, homeDistance: 50, spread: 0.00022, capacity: 12, cycle: 0.8, reload: 2.0,
    zoom: [3, 18], kick: 0.28, sway: 1, sound: 'air', pace: 1, push: 0.66, flash: 0, stats: { rate: 18, reach: 62, steadiness: 76, handling: 72, quietness: 86 },
    finishes: [
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#232528', accent: '#9a7b4a' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#202224', accent: '#151617' },
      { id: 'pearl', stock: 'polymer', stockColor: '#b9b4a8', metal: '#75797d', accent: '#23605a' },
    ],
  },
  {
    id: 'nasim', shot: { speed: 205, slowdown: 0.42, pull: 5.0, drift: 0.66 }, homeDistance: 25, spread: 0.0004, capacity: 16, cycle: 0.42, reload: 1.7,
    zoom: [2, 10], kick: 0.18, sway: 1.15, sound: 'gas', pace: 1, push: 0.48, flash: 0, stats: { rate: 34, reach: 40, steadiness: 62, handling: 92, quietness: 74 },
    finishes: [
      { id: 'slate', stock: 'polymer', stockColor: '#33383c', metal: '#1f2123', accent: '#c4502c' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#7e7264', metal: '#2a2c2e', accent: '#161718' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#2a2c2e', accent: '#9a7b4a' },
    ],
  },
  {
    id: 'hajar', shot: { speed: 520, slowdown: 0.15, pull: 5.8, drift: 0.2 }, homeDistance: 150, spread: 0.0001, capacity: 5, cycle: 1.5, reload: 3.1,
    zoom: [5, 30], kick: 2.3, sway: 1.05, sound: 'heavy', bolt: true, pace: 0.7, push: 2.4, flash: 1, stats: { rate: 8, reach: 100, steadiness: 80, handling: 26, quietness: 8 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#111213' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'raad', shot: { speed: 440, slowdown: 0.24, pull: 6, drift: 0.3 }, homeDistance: 100, spread: 0.0011, capacity: 100, cycle: 0.115, reload: 4.2,
    zoom: [2, 10], kick: 0.5, sway: 0.22, sound: 'mounted', compact: true, auto: { heat: 0.0125 }, mounted: true, pace: 0.32, push: 1.3, flash: 0.9, stats: { rate: 82, reach: 82, steadiness: 90, handling: 12, quietness: 12 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#6d6455', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#141516' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'barq', shot: { speed: 390, slowdown: 0.3, pull: 6, drift: 0.38 }, homeDistance: 75, spread: 0.0007, capacity: 30, cycle: 0.09, reload: 2.1,
    zoom: [1.5, 8], kick: 0.42, sway: 1, sound: 'rapid', compact: true, auto: { heat: 0.014 }, pace: 0.95, push: 0.75, flash: 0.7, stats: { rate: 90, reach: 70, steadiness: 58, handling: 74, quietness: 26 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#7e7264', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#b8442a' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'shihab', shot: { speed: 270, slowdown: 0.42, pull: 5.4, drift: 0.52 }, homeDistance: 40, spread: 0.0012, capacity: 40, cycle: 0.066, reload: 1.7,
    zoom: [1.5, 6], kick: 0.24, sway: 1.1, sound: 'hush', compact: true, auto: { heat: 0.011 }, pace: 1.1, push: 0.45, flash: 0.25, stats: { rate: 100, reach: 44, steadiness: 50, handling: 96, quietness: 62 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#8a7c68', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#1f5f59' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'nathr', shot: { speed: 240, slowdown: 0.7, pull: 5.6, drift: 0.5 }, homeDistance: 25, spread: 0.0006, capacity: 6, cycle: 0.72, reload: 2.8,
    zoom: [1.2, 4], kick: 1.35, sway: 0.95, sound: 'scatter', compact: true, bolt: true, pellets: { n: 11, cone: 0.0115 }, pace: 0.95, push: 0.5, flash: 0.9, stats: { rate: 24, reach: 24, steadiness: 60, handling: 72, quietness: 14 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#75695a', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#b8442a' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'khanjar', shot: { speed: 230, slowdown: 0.4, pull: 5.2, drift: 0.55 }, homeDistance: 25, spread: 0.0009, capacity: 15, cycle: 0.17, reload: 1.15,
    zoom: [1.2, 4], kick: 0.55, sway: 1.35, sound: 'sidearm', compact: true, pace: 1.2, push: 0.5, flash: 0.5, stats: { rate: 46, reach: 30, steadiness: 40, handling: 100, quietness: 34 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#6d6455', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#9a7b4a' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'burkan', shot: { speed: 175, slowdown: 0.03, pull: 5, drift: 0.1 }, homeDistance: 120, spread: 0.0009, capacity: 1, cycle: 0.6, reload: 2.7,
    zoom: [1.5, 12], kick: 1.7, sway: 1.1, sound: 'thump', compact: true, pace: 0.62, push: 3, flash: 1, launcher: { radius: 7.5, size: 1.5 }, stats: { rate: 5, reach: 100, steadiness: 56, handling: 24, quietness: 6 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#5f6350', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#c4502c' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'zilzal', shot: { speed: 96, slowdown: 0.04, pull: 5, drift: 0.12 }, homeDistance: 60, spread: 0.0016, capacity: 6, cycle: 0.52, reload: 3.4,
    zoom: [1.2, 6], kick: 0.95, sway: 1.05, sound: 'lob', compact: true, pace: 0.8, push: 2, flash: 0.6, launcher: { radius: 4.6, size: 1 }, stats: { rate: 40, reach: 74, steadiness: 58, handling: 48, quietness: 18 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#c99a22' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
];
