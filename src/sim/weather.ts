import { Noise2 } from '../core/rng';
import { clamp, damp, lerp, smoothstep, TAU } from '../core/math';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export interface WeatherTargets {
  wind: number; gust: number; windDir: number; temp: number; humidity: number; pressure: number;
  cloud: number; rain: number; fog: number; dust: number;
}
export interface WeatherState extends WeatherTargets {
  /** Wind right now, including gusts, m/s. */
  windNow: number;
  /** Direction the wind blows toward, radians, 0 = down range. */
  dirNow: number;
  windX: number; windZ: number;
  visibility: number; wetness: number;
  /** Hours, 0..24. */
  time: number;
}
export type WeatherPreset = 'clear' | 'cloudy' | 'windy' | 'foggy' | 'rainy' | 'dusty';

export const WEATHER_PRESETS: Record<WeatherPreset, WeatherTargets> = {
  clear:  { wind: 1.8, gust: 1.2, windDir: 1.2, temp: 29, humidity: 32, pressure: 1012, cloud: 0.22, rain: 0, fog: 0, dust: 0.05 },
  cloudy: { wind: 3.2, gust: 2.0, windDir: 1.9, temp: 24, humidity: 52, pressure: 1007, cloud: 0.78, rain: 0, fog: 0.06, dust: 0.02 },
  windy:  { wind: 7.5, gust: 5.0, windDir: 1.6, temp: 26, humidity: 36, pressure: 1004, cloud: 0.45, rain: 0, fog: 0, dust: 0.22 },
  foggy:  { wind: 0.9, gust: 0.4, windDir: 0.6, temp: 16, humidity: 95, pressure: 1014, cloud: 0.62, rain: 0, fog: 0.8, dust: 0 },
  rainy:  { wind: 4.5, gust: 3.0, windDir: 2.4, temp: 19, humidity: 88, pressure: 998, cloud: 0.96, rain: 0.8, fog: 0.22, dust: 0 },
  dusty:  { wind: 8.5, gust: 4.5, windDir: 1.3, temp: 34, humidity: 18, pressure: 1001, cloud: 0.3, rain: 0, fog: 0, dust: 0.85 },
};
export const TIME_PRESETS = { sunrise: 6.35, midday: 12.2, sunset: 17.55, night: 22.5 } as const;
const SEASON_TEMP: Record<Season, number> = { spring: 0, summer: 8, autumn: 1, winter: -7 };

export interface EnvSample { t: number; wind: number; temp: number; humidity: number; pressure: number }
export interface EnvStat { min: number; max: number; sum: number; n: number }
export type StatKey = 'wind' | 'temp' | 'humidity' | 'pressure';

/** Central weather simulation. Everything that shows or feels weather reads this. */
export class WeatherSim {
  readonly state: WeatherState;
  target: WeatherTargets;
  season: Season = 'autumn';
  /** Game hours per real second. */
  timeRate = 0;
  history: EnvSample[] = [];
  stats!: Record<StatKey, EnvStat>;
  private noise: Noise2;
  private t = 0;
  private nextSample = 0;

  constructor(seed = 11, preset: WeatherPreset = 'clear', time: number = 16.2) {
    this.noise = new Noise2(seed);
    this.target = { ...WEATHER_PRESETS[preset] };
    this.state = { ...this.target, windNow: this.target.wind, dirNow: this.target.windDir, windX: 0, windZ: 0, visibility: 30, wetness: this.target.rain, time };
    this.resetStats();
    this.update(0);
  }
  reseed(seed: number) { this.noise = new Noise2(seed); this.t = 0; this.nextSample = 0; this.resetStats(); }
  setPreset(p: WeatherPreset, instant = false) { this.setTargets({ ...WEATHER_PRESETS[p] }, instant); }
  setTargets(t: Partial<WeatherTargets>, instant = false) {
    Object.assign(this.target, t);
    if (instant) { Object.assign(this.state, this.target); this.state.wetness = this.target.rain > 0.1 ? 1 : 0; this.update(0); }
  }
  resetStats() {
    const s = (): EnvStat => ({ min: Infinity, max: -Infinity, sum: 0, n: 0 });
    this.stats = { wind: s(), temp: s(), humidity: s(), pressure: s() };
    this.history = [];
  }
  update(dt: number) {
    const s = this.state, g = this.target;
    this.t += dt;
    const night = 1 - smoothstep(5, 9, s.time) * (1 - smoothstep(17, 21, s.time));
    const goalTemp = g.temp + SEASON_TEMP[this.season] - night * 7;
    if (dt > 0) {
      for (const k of ['wind', 'gust', 'windDir', 'cloud', 'fog', 'dust', 'pressure', 'rain'] as const) s[k] = damp(s[k], g[k], 0.22, dt);
      s.humidity = damp(s.humidity, clamp(g.humidity + night * 10, 5, 100), 0.2, dt);
      s.temp = damp(s.temp, goalTemp, 0.2, dt);
      s.wetness = clamp(s.wetness + (s.rain > 0.08 ? s.rain * 0.09 : -0.012) * dt, 0, 1);
      s.time = (s.time + this.timeRate * dt + 24) % 24;
    }
    const slow = this.noise.fbm(this.t * 0.05, 0.5, 2), fast = this.noise.fbm(this.t * 0.42, 7.5, 3);
    const gust = smoothstep(0.02, 0.55, this.noise.at(this.t * 0.13, 21.5)) * s.gust;
    s.windNow = Math.max(0, s.wind * (1 + 0.45 * slow + 0.18 * fast) + gust);
    s.dirNow = s.windDir + 0.55 * this.noise.fbm(this.t * 0.035, 40.5, 2) + 0.12 * fast;
    s.windX = Math.sin(s.dirNow) * s.windNow;
    s.windZ = Math.cos(s.dirNow) * s.windNow;
    s.visibility = 30 * Math.exp(-(s.fog * 5.2 + s.dust * 3.6 + s.rain * 1.7));
    if (this.t >= this.nextSample) {
      this.nextSample = this.t + 1;
      const e: EnvSample = { t: this.t, wind: s.windNow, temp: s.temp, humidity: s.humidity, pressure: s.pressure };
      this.history.push(e);
      if (this.history.length > 180) this.history.shift();
      for (const k of ['wind', 'temp', 'humidity', 'pressure'] as const) {
        const st = this.stats[k], v = e[k];
        st.min = Math.min(st.min, v); st.max = Math.max(st.max, v); st.sum += v; st.n++;
      }
    }
  }
  /** Wind along the lane varies with distance, so flags disagree a little. */
  windAt = (z: number): { x: number; z: number } => {
    const k = 1 + 0.35 * this.noise.at(z * 0.011 + 3, this.t * 0.07), a = this.state.dirNow + 0.3 * this.noise.at(z * 0.009, this.t * 0.05 + 60);
    return { x: Math.sin(a) * this.state.windNow * k, z: Math.cos(a) * this.state.windNow * k };
  };
}

export interface SunState { x: number; y: number; z: number; elevation: number }
/** Stylised sun path: rises behind the left ridge, sets to the right of the lane. */
export function sunDirection(time: number): SunState {
  const a = ((time - 6) / 12) * Math.PI, lat = 0.42;
  const y0 = Math.sin(a), x0 = -Math.cos(a);
  const y = y0 * Math.cos(lat), z = -y0 * Math.sin(lat) + 0.1 * Math.cos(a);
  const l = Math.hypot(x0, y, z);
  return { x: x0 / l, y: y / l, z: z / l, elevation: Math.asin(y / l) };
}
export const compassDegrees = (rad: number) => ((rad / TAU) * 360 + 720) % 360;
export const mixTargets = (a: WeatherTargets, b: WeatherTargets, t: number): WeatherTargets =>
  Object.fromEntries((Object.keys(a) as (keyof WeatherTargets)[]).map((k) => [k, lerp(a[k], b[k], t)])) as unknown as WeatherTargets;
