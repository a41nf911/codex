import type { ShotTuning } from '../sim/projectile';

export type SoundProfile = 'crack' | 'air' | 'gas' | 'heavy' | 'mounted' | 'rapid' | 'hush' | 'scatter' | 'sidearm' | 'thump' | 'lob' | 'rocket' | 'mortar' | 'beam' | 'pulse' | 'nova' | 'prism' | 'flame';
export interface Finish { id: string; stock: 'walnut' | 'polymer'; stockColor: string; metal: string; accent: string }
export interface EquipmentSpec {
  id: 'jabal' | 'falaj' | 'nasim' | 'hajar' | 'raad' | 'barq' | 'shihab' | 'nathr' | 'khanjar' | 'burkan' | 'sahm' | 'nayzak' | 'zilzal' | 'shuaa' | 'wamid' | 'saiqa' | 'tayf' | 'lahab' | 'haddad' | 'wabil' | 'tinnin' | 'barad' | 'isar';
  /** Shares the looks and the moving parts of this one. */
  base?: EquipmentSpec['id'];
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
  launcher?: { radius: number; size: number; shape?: 'rocket' | 'shell'; /** Goes up steeply and drops on the mark from above. */ high?: boolean; /** Mouth of the tube, when it is not on the sight's axis. */ mouth?: [number, number, number]; /** Leaves the ground burning: how far round, for how many seconds. */ fire?: [number, number]; /** Brings down a whole part of the fort. */ raze?: boolean; /** Throws this many smaller charges about, each with its own burst radius. */ swarm?: { n: number; radius: number }; /** Bursts in the air this far above and ahead of the mark and covers the ground below with splinters. The circle grows with the distance like that of a cluster shell: its size there at none, and what each step adds. */ air?: { rise: number; ahead: number; wide: [number, number] }; /** Drags a turning wind behind it that throws down whatever stands this near its path, and leaves a whirlwind where it lands. */ gale?: number };
  /**
   * Fictional energy beam: reaches whatever is under the crosshair at once, however far, and bursts there.
   * Burst radius, beam colours, beam width, seconds of build-up before it fires, and the angle between neighbouring beams.
   */
  laser?: { radius: number; tints: [number, number, number][]; width: number; charge?: number; fan?: number };
  /** Throws a stream of fire while the trigger is held. What it touches goes on burning: how far round, for how many seconds. */
  flame?: { fire: [number, number] };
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
const FIRST: EquipmentSpec[] = [
  {
    id: 'jabal', shot: { speed: 430, slowdown: 0.22, pull: 6.2, drift: 0.34 }, homeDistance: 100, spread: 0.00012, capacity: 10, cycle: 0.525, reload: 1.15,
    zoom: [4, 24], kick: 1, sway: 0.85, sound: 'crack', bolt: true, pace: 1, push: 1, flash: 0.5, stats: { rate: 26, reach: 95, steadiness: 84, handling: 58, quietness: 30 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#75695a', metal: '#26282a', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#3d4347', metal: '#1d1f21', accent: '#101112' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#2b2d30', accent: '#141516' },
    ],
  },
  {
    id: 'falaj', shot: { speed: 285, slowdown: 0.34, pull: 5.4, drift: 0.52 }, homeDistance: 50, spread: 0.00022, capacity: 12, cycle: 0.4, reload: 1,
    zoom: [3, 18], kick: 0.28, sway: 1, sound: 'air', pace: 1, push: 0.66, flash: 0, stats: { rate: 33, reach: 62, steadiness: 76, handling: 72, quietness: 86 },
    finishes: [
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#232528', accent: '#9a7b4a' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#202224', accent: '#151617' },
      { id: 'pearl', stock: 'polymer', stockColor: '#b9b4a8', metal: '#75797d', accent: '#23605a' },
    ],
  },
  {
    id: 'nasim', shot: { speed: 205, slowdown: 0.42, pull: 5.0, drift: 0.66 }, homeDistance: 25, spread: 0.0004, capacity: 16, cycle: 0.42, reload: 0.85,
    zoom: [2, 10], kick: 0.18, sway: 1.15, sound: 'gas', pace: 1, push: 0.48, flash: 0, stats: { rate: 34, reach: 40, steadiness: 62, handling: 92, quietness: 74 },
    finishes: [
      { id: 'slate', stock: 'polymer', stockColor: '#33383c', metal: '#1f2123', accent: '#c4502c' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#7e7264', metal: '#2a2c2e', accent: '#161718' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#2a2c2e', accent: '#9a7b4a' },
    ],
  },
  {
    id: 'hajar', shot: { speed: 520, slowdown: 0.15, pull: 5.8, drift: 0.2 }, homeDistance: 150, spread: 0.0001, capacity: 5, cycle: 0.75, reload: 1.55,
    zoom: [5, 30], kick: 2.3, sway: 1.05, sound: 'heavy', bolt: true, pace: 0.7, push: 2.4, flash: 1, stats: { rate: 16, reach: 100, steadiness: 80, handling: 26, quietness: 8 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#111213' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'raad', shot: { speed: 440, slowdown: 0.24, pull: 6, drift: 0.3 }, homeDistance: 100, spread: 0.0011, capacity: 100, cycle: 0.115, reload: 2.1,
    zoom: [2, 10], kick: 0.5, sway: 0.22, sound: 'mounted', compact: true, auto: { heat: 0.0125 }, mounted: true, pace: 0.32, push: 1.3, flash: 0.9, stats: { rate: 82, reach: 82, steadiness: 90, handling: 12, quietness: 12 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#6d6455', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#141516' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'barq', shot: { speed: 390, slowdown: 0.3, pull: 6, drift: 0.38 }, homeDistance: 75, spread: 0.0007, capacity: 30, cycle: 0.09, reload: 1.05,
    zoom: [1.5, 8], kick: 0.42, sway: 1, sound: 'rapid', compact: true, auto: { heat: 0.014 }, pace: 0.95, push: 0.75, flash: 0.7, stats: { rate: 90, reach: 70, steadiness: 58, handling: 74, quietness: 26 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#7e7264', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#b8442a' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'shihab', shot: { speed: 270, slowdown: 0.42, pull: 5.4, drift: 0.52 }, homeDistance: 40, spread: 0.0012, capacity: 40, cycle: 0.066, reload: 0.85,
    zoom: [1.5, 6], kick: 0.24, sway: 1.1, sound: 'hush', compact: true, auto: { heat: 0.011 }, pace: 1.1, push: 0.45, flash: 0.25, stats: { rate: 100, reach: 44, steadiness: 50, handling: 96, quietness: 62 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#8a7c68', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#1f5f59' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'nathr', shot: { speed: 240, slowdown: 0.7, pull: 5.6, drift: 0.5 }, homeDistance: 25, spread: 0.0006, capacity: 6, cycle: 0.36, reload: 1.4,
    zoom: [1.2, 4], kick: 1.35, sway: 0.95, sound: 'scatter', compact: true, bolt: true, pellets: { n: 11, cone: 0.0115 }, pace: 0.95, push: 0.5, flash: 0.9, stats: { rate: 42, reach: 24, steadiness: 60, handling: 72, quietness: 14 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#75695a', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#b8442a' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'khanjar', shot: { speed: 230, slowdown: 0.4, pull: 5.2, drift: 0.55 }, homeDistance: 25, spread: 0.0009, capacity: 15, cycle: 0.17, reload: 0.575,
    zoom: [1.2, 4], kick: 0.55, sway: 1.35, sound: 'sidearm', compact: true, pace: 1.2, push: 0.5, flash: 0.5, stats: { rate: 46, reach: 30, steadiness: 40, handling: 100, quietness: 34 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#6d6455', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#9a7b4a' },
      { id: 'heritage', stock: 'walnut', stockColor: '#ffffff', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'burkan', shot: { speed: 175, slowdown: 0.03, pull: 5, drift: 0.1 }, homeDistance: 120, spread: 0.0009, capacity: 1, cycle: 0.3, reload: 1.35,
    zoom: [1.5, 12], kick: 1.7, sway: 1.1, sound: 'thump', compact: true, pace: 0.62, push: 3, flash: 1, launcher: { radius: 7.5, size: 1.5 }, stats: { rate: 10, reach: 100, steadiness: 56, handling: 24, quietness: 6 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#5f6350', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#c4502c' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'sahm', shot: { speed: 235, slowdown: 0.01, pull: 1.4, drift: 0.08 }, homeDistance: 200, spread: 0.0006, capacity: 1, cycle: 0.35, reload: 1.6,
    zoom: [2, 20], kick: 1.2, sway: 1, sound: 'rocket', compact: true, pace: 0.62, push: 3, flash: 1.3, launcher: { radius: 10.5, size: 2, shape: 'rocket' }, stats: { rate: 10, reach: 100, steadiness: 60, handling: 26, quietness: 3 },
    finishes: [
      { id: 'heritage', stock: 'walnut', stockColor: '#b98a5c', metal: '#3a4038', accent: '#5b6244' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#c4502c' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#292b2c', accent: '#6d6455' },
    ],
  },
  {
    id: 'nayzak', shot: { speed: 240, slowdown: 0, pull: 78, drift: 0.05 }, homeDistance: 300, spread: 0.0018, capacity: 1, cycle: 0.4, reload: 1.45,
    zoom: [2, 16], kick: 1.8, sway: 0.25, sound: 'mortar', compact: true, mounted: true, pace: 0.35, push: 3, flash: 1.2, launcher: { radius: 13, size: 2.6, shape: 'shell', high: true, mouth: [-0.12, 0.012, 0.62] }, stats: { rate: 10, reach: 94, steadiness: 92, handling: 10, quietness: 5 },
    finishes: [
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#2b2f2c', accent: '#1b1d1c' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#3a3832', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#c99a22' },
    ],
  },
  {
    id: 'zilzal', shot: { speed: 96, slowdown: 0.04, pull: 5, drift: 0.12 }, homeDistance: 60, spread: 0.0016, capacity: 6, cycle: 0.52, reload: 1.7,
    zoom: [1.2, 6], kick: 0.95, sway: 1.05, sound: 'lob', compact: true, pace: 0.8, push: 2, flash: 0.6, launcher: { radius: 4.6, size: 1 }, stats: { rate: 40, reach: 74, steadiness: 58, handling: 48, quietness: 18 },
    finishes: [
      { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#292b2c', accent: '#17181a' },
      { id: 'slate', stock: 'polymer', stockColor: '#363b3f', metal: '#1e2022', accent: '#c99a22' },
      { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
    ],
  },
  {
    id: 'shuaa', shot: { speed: 900, slowdown: 0, pull: 0, drift: 0 }, homeDistance: 300, spread: 0.00002, capacity: 8, cycle: 0.475, reload: 1.1,
    zoom: [4, 32], kick: 0.45, sway: 0.8, sound: 'beam', pace: 0.95, push: 2.2, flash: 0, laser: { radius: 7.5, tints: [[0.15, 0.85, 1]], width: 0.05 }, stats: { rate: 36, reach: 100, steadiness: 88, handling: 60, quietness: 48 },
    finishes: [
      { id: 'pearl', stock: 'polymer', stockColor: '#c9c6bd', metal: '#3a3f44', accent: '#5b6167' },
      { id: 'slate', stock: 'polymer', stockColor: '#2f3438', metal: '#1c1f21', accent: '#6a7075' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#9a876b', metal: '#2a2c2e', accent: '#4a4640' },
    ],
  },
  {
    id: 'wamid', shot: { speed: 900, slowdown: 0, pull: 0, drift: 0 }, homeDistance: 150, spread: 0.0006, capacity: 40, cycle: 0.13, reload: 0.95,
    zoom: [1.5, 10], kick: 0.24, sway: 0.95, sound: 'pulse', compact: true, auto: { heat: 0.02 }, pace: 1.05, push: 1.2, flash: 0, laser: { radius: 3, tints: [[0.35, 1, 0.3]], width: 0.032 }, stats: { rate: 84, reach: 96, steadiness: 66, handling: 84, quietness: 44 },
    finishes: [
      { id: 'slate', stock: 'polymer', stockColor: '#2f3438', metal: '#1c1f21', accent: '#6a7075' },
      { id: 'pearl', stock: 'polymer', stockColor: '#c9c6bd', metal: '#3a3f44', accent: '#5b6167' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#9a876b', metal: '#2a2c2e', accent: '#4a4640' },
    ],
  },
  {
    id: 'saiqa', shot: { speed: 900, slowdown: 0, pull: 0, drift: 0 }, homeDistance: 300, spread: 0.0001, capacity: 3, cycle: 0.65, reload: 1.6,
    zoom: [2, 18], kick: 2.2, sway: 1, sound: 'nova', compact: true, pace: 0.62, push: 3, flash: 0, laser: { radius: 18, tints: [[0.72, 0.28, 1]], width: 0.16, charge: 0.9 }, stats: { rate: 10, reach: 100, steadiness: 58, handling: 24, quietness: 4 },
    finishes: [
      { id: 'slate', stock: 'polymer', stockColor: '#2f3438', metal: '#1c1f21', accent: '#6a7075' },
      { id: 'pearl', stock: 'polymer', stockColor: '#c9c6bd', metal: '#3a3f44', accent: '#5b6167' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#9a876b', metal: '#2a2c2e', accent: '#4a4640' },
    ],
  },
  {
    id: 'tayf', shot: { speed: 900, slowdown: 0, pull: 0, drift: 0 }, homeDistance: 100, spread: 0.0002, capacity: 6, cycle: 0.425, reload: 1.25,
    zoom: [1.2, 6], kick: 0.9, sway: 0.95, sound: 'prism', compact: true, pellets: { n: 5, cone: 0 }, pace: 0.95, push: 1.8, flash: 0, laser: { radius: 5, tints: [[1, 0.2, 0.2], [1, 0.75, 0.15], [0.3, 1, 0.35], [0.2, 0.6, 1], [0.85, 0.3, 1]], width: 0.045, fan: 0.03 }, stats: { rate: 42, reach: 90, steadiness: 64, handling: 66, quietness: 30 },
    finishes: [
      { id: 'pearl', stock: 'polymer', stockColor: '#c9c6bd', metal: '#3a3f44', accent: '#5b6167' },
      { id: 'slate', stock: 'polymer', stockColor: '#2f3438', metal: '#1c1f21', accent: '#6a7075' },
      { id: 'sandstone', stock: 'polymer', stockColor: '#9a876b', metal: '#2a2c2e', accent: '#4a4640' },
    ],
  },
];
const like = (base: EquipmentSpec['id'], finish: number, own: Partial<EquipmentSpec> & Pick<EquipmentSpec, 'id'>): EquipmentSpec => { const b = FIRST.find((e) => e.id === base)!; return { ...b, base, ...own, finishes: own.finishes ?? [...b.finishes.slice(finish), ...b.finishes.slice(0, finish)] }; };
/** The later ones came with Tunnel Front. They borrow the looks of two launchers, each in its own finish. */
export const EQUIPMENT: EquipmentSpec[] = [
  ...FIRST,
  like('burkan', 1, { id: 'lahab', shot: { speed: 210, slowdown: 0.02, pull: 4.4, drift: 0.1 }, homeDistance: 150, reload: 1.45, launcher: { radius: 7, size: 1.5, fire: [4.6, 16] }, stats: { rate: 10, reach: 100, steadiness: 56, handling: 24, quietness: 8 } }),
  like('sahm', 1, { id: 'haddad', reload: 1.9, kick: 1.8, launcher: { radius: 9, size: 2.3, shape: 'rocket', raze: true }, stats: { rate: 8, reach: 100, steadiness: 52, handling: 18, quietness: 0 } }),
  like('sahm', 2, { id: 'wabil', reload: 1.8, kick: 1.5, launcher: { radius: 8, size: 2.1, shape: 'rocket', swarm: { n: 18, radius: 5.2 } }, stats: { rate: 8, reach: 100, steadiness: 54, handling: 20, quietness: 2 } }),
  like('burkan', 2, { id: 'tinnin', shot: { speed: 260, slowdown: 0.03, pull: 3, drift: 0.05 }, homeDistance: 150, spread: 0.0016, capacity: 140, cycle: 0.07, reload: 1.6, kick: 0.12, sound: 'flame', auto: { heat: 0.0045 }, launcher: undefined, flame: { fire: [1.3, 8] }, push: 0.7, flash: 0.6, stats: { rate: 100, reach: 90, steadiness: 78, handling: 30, quietness: 14 } }),
  // A cluster shell reaches at most 14.8 m, more with the distance, and 5.2 m round each charge. Its circle times the root of two is twice the area, and a little is added for falling ground.
  like('zilzal', 2, { id: 'barad', shot: { speed: 420, slowdown: 0.01, pull: 3, drift: 0.05 }, homeDistance: 200, spread: 0.0006, capacity: 12, cycle: 0.3, reload: 0.8, zoom: [1.5, 18], kick: 0.8, sound: 'thump', auto: { heat: 0 }, pace: 0.75, push: 2.4, flash: 0.9, launcher: { radius: 30, size: 1.2, shape: 'shell', air: { rise: 13, ahead: 5, wide: [8.5, 21.5] } }, stats: { rate: 72, reach: 100, steadiness: 66, handling: 40, quietness: 4 } }),
  // Half as far again as the rocket launcher and more: three times its area. The rounds fly more than twice as fast.
  like('zilzal', 1, { id: 'isar', shot: { speed: 620, slowdown: 0.01, pull: 1.4, drift: 0.04 }, homeDistance: 200, spread: 0.0005, capacity: 4, cycle: 0.45, reload: 0.9, zoom: [1.5, 18], kick: 1.6, sound: 'rocket', pace: 0.72, push: 3, flash: 1.3, launcher: { radius: 18.5, size: 2.2, shape: 'rocket', gale: 3.6 }, stats: { rate: 46, reach: 100, steadiness: 58, handling: 32, quietness: 0 }, finishes: [
    { id: 'slate', stock: 'polymer', stockColor: '#30383c', metal: '#1c2022', accent: '#24474d' }, { id: 'sandstone', stock: 'polymer', stockColor: '#7a6d5a', metal: '#292b2c', accent: '#17181a' }, { id: 'sage', stock: 'polymer', stockColor: '#4d5a4b', metal: '#222426', accent: '#141516' },
  ] }),
];
/** Order in the lists: the newest, then energy equipment and launchers, then the rest. */
export const RACK = EQUIPMENT.map((_, i) => i).sort((a, b) => { const k = (i: number) => { const e = EQUIPMENT[i]!; return e.base ? 0 : e.laser ? 1 : e.launcher ? 2 : 3; }; return k(a) - k(b) || a - b; });
/** Whose model and motion a piece of equipment uses. */
export const looks = (s: EquipmentSpec): EquipmentSpec['id'] => s.base ?? s.id;
