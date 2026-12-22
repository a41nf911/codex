import type { ShotTuning } from '../sim/projectile';

export type SoundProfile = 'crack' | 'air' | 'gas';
export interface Finish { id: string; stock: 'walnut' | 'polymer'; stockColor: string; metal: string; accent: string }
export interface EquipmentSpec {
  id: 'jabal' | 'falaj' | 'nasim';
  /** Fictional tuning; see sim/projectile.ts. */
  shot: ShotTuning; homeDistance: number; spread: number;
  capacity: number; cycle: number; reload: number;
  zoom: [number, number]; kick: number; sway: number; sound: SoundProfile;
  /** Showroom bars, 0..100, fictional. */
  stats: { reach: number; steadiness: number; handling: number; quietness: number };
  finishes: Finish[];
}
export const EQUIPMENT: EquipmentSpec[] = [
  {
    id: 'jabal', shot: { speed: 430, slowdown: 0.22, pull: 6.2, drift: 0.34 }, homeDistance: 100, spread: 0.00012, capacity: 10, cycle: 1.05, reload: 2.3,
    zoom: [4, 24], kick: 1, sway: 0.85, sound: 'crack', stats: { reach: 95, steadiness: 84, handling: 58, quietness: 30 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#8d7a5f', metal: '#26282a', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#3d4347', metal: '#1d1f21', accent: '#101112' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#2b2d30', accent: '#141516' },
    ],
  },
  {
    id: 'falaj', shot: { speed: 285, slowdown: 0.34, pull: 5.4, drift: 0.52 }, homeDistance: 50, spread: 0.00022, capacity: 12, cycle: 0.8, reload: 2.0,
    zoom: [3, 18], kick: 0.28, sway: 1, sound: 'air', stats: { reach: 62, steadiness: 76, handling: 72, quietness: 86 },
    finishes: [
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#232528', accent: '#9a7b4a' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#202224', accent: '#151617' },
      { id: 'pearl', stock: 'polymer', stockColor: '#b9b4a8', metal: '#75797d', accent: '#23605a' },
    ],
  },
  {
    id: 'nasim', shot: { speed: 205, slowdown: 0.42, pull: 5.0, drift: 0.66 }, homeDistance: 25, spread: 0.0004, capacity: 16, cycle: 0.42, reload: 1.7,
    zoom: [2, 10], kick: 0.18, sway: 1.15, sound: 'gas', stats: { reach: 40, steadiness: 62, handling: 92, quietness: 74 },
    finishes: [
      { id: 'slate', stock: 'polymer', stockColor: '#33383c', metal: '#1f2123', accent: '#c4502c' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#98866a', metal: '#2a2c2e', accent: '#161718' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#2a2c2e', accent: '#9a7b4a' },
    ],
  },
];
