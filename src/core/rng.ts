/** Small deterministic random source (mulberry32). Same seed, same sequence. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
  /** Approximately normal, mean 0, deviation 1. */
  gauss(): number { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732; }
}

/** 2D gradient noise in roughly [-1, 1], with a fixed permutation per seed. */
export class Noise2 {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    const r = new Rng(seed), a = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = r.int(i + 1); const t = a[i]!; a[i] = a[j]!; a[j] = t; }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255]!;
  }
  at(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const X = xi & 255, Y = yi & 255, p = this.p;
    const g = (h: number, a: number, b: number) => {
      switch (h & 7) {
        case 0: return a + b; case 1: return a - b; case 2: return -a + b; case 3: return -a - b;
        case 4: return a * 1.414; case 5: return -a * 1.414; case 6: return b * 1.414; default: return -b * 1.414;
      }
    };
    const aa = p[p[X]! + Y]!, ab = p[p[X]! + Y + 1]!, ba = p[p[X + 1]! + Y]!, bb = p[p[X + 1]! + Y + 1]!;
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(l(g(aa, xf, yf), g(ba, xf - 1, yf), u), l(g(ab, xf, yf - 1), g(bb, xf - 1, yf - 1), u), v);
  }
  fbm(x: number, y: number, oct: number, gain = 0.5): number {
    let a = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += a * this.at(x, y); n += a; a *= gain; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; }
    return s / n;
  }
  /** Ridged noise in [0, 1]; sharp crests. */
  ridged(x: number, y: number, oct: number): number {
    let a = 1, s = 0, n = 0, prev = 1;
    for (let i = 0; i < oct; i++) {
      let v = 1 - Math.abs(this.at(x, y)); v *= v;
      s += a * v * prev; n += a; prev = Math.min(1, v * 1.6); a *= 0.5; x = x * 2.07 + 31.4; y = y * 2.07 + 11.9;
    }
    return s / n;
  }
}
