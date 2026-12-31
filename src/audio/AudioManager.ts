import type { Vec3 } from '../core/math';
import { mobile } from '../core/device';
import { clamp, damp } from '../core/math';
import type { Settings } from '../core/settings';
import type { WeatherState } from '../sim/weather';
import type { SoundProfile } from '../equipment/catalog';
import type { Surface } from '../targets/layout';

type Bus = 'equipment' | 'environment' | 'ui' | 'music' | 'voice';

/** All sound is synthesised at run time: no recordings, no downloads. */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private bus!: Record<Bus, GainNode>; private valley!: ConvolverNode; private send!: GainNode; private comfort!: BiquadFilterNode;
  private white!: AudioBuffer; private pink!: AudioBuffer;
  private wind!: { g: GainNode; f: BiquadFilterNode; g2: GainNode; f2: BiquadFilterNode }; private rain!: GainNode; private night!: GainNode;
  private s: Settings | null = null; private nextBird = 4; private stepPhase = 0; private musicOn = false; private under = 0;

  /** Browsers only allow sound after a tap or key press. */
  unlock() {
    if (this.ctx) { this.revive(); return; }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!C) return;
    const c = (this.ctx = new C({ latencyHint: 'interactive' }));
    const limiter = c.createDynamicsCompressor(); limiter.threshold.value = -8; limiter.ratio.value = 12; limiter.attack.value = 0.002; limiter.release.value = 0.18;
    this.comfort = c.createBiquadFilter(); this.comfort.type = 'highshelf'; this.comfort.frequency.value = 3200;
    this.probe = c.createAnalyser(); this.probe.fftSize = 256; this.master = c.createGain(); this.master.connect(this.comfort).connect(limiter); limiter.connect(this.probe); limiter.connect(c.destination);
    const g = () => { const n = c.createGain(); n.connect(this.master); return n; }; this.bus = { equipment: g(), environment: g(), ui: g(), music: g(), voice: g() };
    this.veil = c.createBiquadFilter(); this.veil.type = 'lowpass'; this.veil.frequency.value = 20000; this.veil.connect(this.bus.equipment); this.veilVoice = c.createBiquadFilter(); this.veilVoice.type = 'lowpass'; this.veilVoice.frequency.value = 20000; this.veilVoice.connect(this.bus.voice);
    this.white = this.noise(2, 0); this.pink = this.noise(6, 0.985);
    this.valley = c.createConvolver(); this.valley.buffer = this.inHall ? this.hallImpulse() : this.impulse(); this.send = c.createGain(); this.send.gain.value = 1; this.send.connect(this.valley).connect(this.bus.equipment);
    const loop = (b: AudioBuffer, type: BiquadFilterType, f: number, q: number) => { const n = c.createBufferSource(); n.buffer = b; n.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const v = c.createGain(); v.gain.value = 0; n.connect(fl).connect(v).connect(this.bus.environment); n.start(0, Math.random() * 1.5); return { g: v, f: fl }; };
    const a = loop(this.pink, 'lowpass', 340, 0.4), b = loop(this.white, 'bandpass', 900, 1.6); this.wind = { g: a.g, f: a.f, g2: b.g, f2: b.f };
    this.rain = loop(this.white, 'highpass', 2600, 0.2).g; this.night = loop(this.white, 'bandpass', 4700, 26).g;
    if (this.s) this.applySettings(this.s); this.live = 0; this.voices = 0; this.places.clear(); this.walls.forEach((w) => { delete w.in; }); for (const e of ['pointerdown', 'touchend', 'keydown'] as const) window.addEventListener(e, this.revive, true); void this.bake();
  }
  /** Phones stop the sound by themselves at times, after a call or a heavy moment. Every touch starts it again. */
  private revive = () => { const c = this.ctx; if (c && !this.held && c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => undefined); };
  private held = false; private probe!: AnalyserNode; private heard = new Float32Array(256); private look = 1;
  /** Looks after the sound device: lets go of what has finished, starts it again when it has stopped, and builds it anew if a filter has broken down for good. */
  private tend(dt: number) {
    const c = this.ctx!; for (const [n, q] of this.places) if (q.until < c.currentTime) { n.disconnect(); this.places.delete(n); if (n.panningModel === 'HRTF') this.fine--; }
    if ((this.look -= dt) > 0) return; this.look = 1; if (c.state !== 'running') { this.revive(); return; } this.probe.getFloatTimeDomainData(this.heard); if (this.heard.every((v) => Number.isFinite(v))) return; const d = this.depth; this.close(); this.unlock(); this.halls = null; this.depth = 0; if (this.ctx) this.bury(d);
  }
  /** Sounds playing or waiting to play. Past the limit new ones are left out, faint ones first, so that a phone never chokes on them. */
  private live = 0; private baking = false; private readonly most = mobile ? 84 : 240;
  private full(gain: number) { return !this.baking && this.live >= this.most * (gain < 0.12 ? 0.5 : gain < 0.35 ? 0.75 : 1); }
  private count(n: AudioScheduledSourceNode, last: AudioNode) { if (this.baking) return; const c = this.ctx; this.live++; n.onended = () => { last.disconnect(); if (c === this.ctx) this.live--; }; }
  /** Placed sounds, each until when it is needed. Only a few get the costly kind of placing. */
  private places = new Map<PannerNode, { until: number; soft: boolean }>(); private fine = 0;
  private keep(out: AudioNode, until: number) { const q = this.places.get(out as PannerNode); if (!q) return; q.until = q.soft ? until + 0.1 : Math.max(q.until, until + 0.1); q.soft = false; }
  /** The blast and its echo are mixed once beforehand, so that each explosion later is one sound and not forty. */
  private blasts: AudioBuffer[] = []; private reply: AudioBuffer | null = null; private booms: number[] = [];
  private async bake() {
    const live = this.ctx!, O = window.OfflineAudioContext; if (!O || this.reply) return; const make = (sec: number, draw: (o: AudioNode, t: number) => void) => { const c = new O(1, Math.ceil(live.sampleRate * sec), live.sampleRate); this.ctx = c as unknown as AudioContext; this.baking = true; try { draw(c.destination, 0.004); } finally { this.ctx = live; this.baking = false; } return c.startRendering(); };
    try { const all = [0, 1, 2].map(() => make(2.7, (o, t) => this.blast(o, t, 1, 1))), e = make(1.9, (o, t) => { this.burst(o, t, 0.45, 1, 'lowpass', 1900, 160, 0.6, 0.012); this.burst(o, t + 0.02, 1.53, 0.55, 'lowpass', 800, 90, 0.5, 0.09, this.pink); this.tone(o, t, 0.45, 0.6, 118, 44, 'sine', 0.012); }); this.blasts = await Promise.all(all); this.reply = await e; } catch { this.blasts = []; }
  }
  private play(b: AudioBuffer, out: AudioNode, when: number, gain: number, rate = 1) { if (this.full(gain)) return; const c = this.ctx!, n = c.createBufferSource(), g = c.createGain(); n.buffer = b; n.playbackRate.value = rate; g.gain.value = gain; n.connect(g).connect(out); n.start(when); this.count(n, g); this.keep(out, when + b.duration / rate); }
  private noise(sec: number, smooth: number) { const c = this.ctx!, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; v = smooth * v + (1 - smooth) * w; d[i] = smooth ? v * 7 : w; } const n = Math.floor(c.sampleRate * 0.05); for (let i = 0; i < n; i++) { const t = i / n; d[i] = d[i]! * t + d[d.length - n + i]! * (1 - t); } return b; }
  /** Valley response: sparse slaps from the slopes, then a long dark tail. */
  private inHall = false;
  /** Indoors the echo is short and dense. */
  setHall(v: boolean) { if (v === this.inHall) return; this.inHall = v; if (this.ctx) this.valley.buffer = v ? this.hallImpulse() : this.impulse(); }
  private hallImpulse() {
    const c = this.ctx!, sr = c.sampleRate, len = Math.floor(sr * 2.4), b = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / sr; lp += (Math.random() * 2 - 1 - lp) * (0.55 * Math.exp(-t * 1.6) + 0.06); d[i] = lp * 0.3 * Math.exp(-t * 2.9) * Math.min(1, t * 60); } }
    return b;
  }
  private impulse() {
    const c = this.ctx!, sr = c.sampleRate, len = Math.floor(sr * 4.2), b = c.createBuffer(2, len, sr);
    const slaps = [[0.19, 0.5], [0.27, 0.34], [0.46, 0.42], [0.71, 0.26], [1.02, 0.24], [1.55, 0.16], [2.2, 0.09]] as const;
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; let e = 0.05 * Math.exp(-t * 1.5) * Math.min(1, t * 8);
        for (const [at, amp] of slaps) { const dt = t - at * (1 + (ch ? 0.045 : -0.03) * Math.sin(at * 13)); if (dt > 0) e += amp * 0.34 * Math.exp(-dt * 15) * Math.min(1, dt * 90); }
        const k = Math.exp(-t * 0.9) * 0.5 + 0.03; lp += (Math.random() * 2 - 1 - lp) * k; d[i] = lp * e;
      }
    }
    return b;
  }
  applySettings(s: Settings) {
    this.s = s; if (!this.ctx) return; const t = this.ctx.currentTime, q = s.quiet ? 0.35 : 1;
    this.master.gain.setTargetAtTime(s.volMaster * q, t, 0.05); this.bus.equipment.gain.setTargetAtTime(s.volEquipment * (s.softImpacts ? 0.45 : 1), t, 0.05);
    this.bus.environment.gain.setTargetAtTime(s.volEnvironment, t, 0.05); this.bus.ui.gain.setTargetAtTime(s.volUi, t, 0.05); this.bus.music.gain.setTargetAtTime(s.volMusic, t, 0.4); this.bus.voice.gain.setTargetAtTime(s.volVoice, t, 0.05);
    this.comfort.gain.setTargetAtTime(s.softImpacts ? -9 : 0, t, 0.05);
  }
  /** Gives the sound device back: phones allow only a few at once. */
  close() { const c = this.ctx; this.ctx = null; this.places.clear(); this.fine = 0; for (const e of ['pointerdown', 'touchend', 'keydown'] as const) window.removeEventListener(e, this.revive, true); void c?.close().catch(() => undefined); }
  suspend(v: boolean) { this.held = v; if (!this.ctx) return; if (v) void this.ctx.suspend(); else void this.ctx.resume(); }
  listener(p: Vec3, f: Vec3) {
    const c = this.ctx; if (!c) return; const l = c.listener, t = c.currentTime;
    if (l.positionX) { l.positionX.setTargetAtTime(p.x, t, 0.02); l.positionY.setTargetAtTime(p.y, t, 0.02); l.positionZ.setTargetAtTime(-p.z, t, 0.02); l.forwardX.setTargetAtTime(f.x, t, 0.02); l.forwardY.setTargetAtTime(f.y, t, 0.02); l.forwardZ.setTargetAtTime(-f.z, t, 0.02); }
  }
  private at(p: Vec3, ref = 2, roll = 1): PannerNode { const n = this.ctx!.createPanner(); const fine = this.fine < (mobile ? 5 : 20); n.panningModel = fine ? 'HRTF' : 'equalpower'; if (fine) this.fine++; this.places.set(n, { until: this.ctx!.currentTime + 6, soft: true }); n.distanceModel = 'inverse'; n.refDistance = ref; n.rolloffFactor = roll; n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = -p.z; n.connect(this.veil); return n; }
  private veil!: BiquadFilterNode; private veilVoice!: BiquadFilterNode; private depth = 0;
  /** 0 in the open, 1 deep in a tunnel: the world above turns dull and the walls start to ring. */
  bury(k: number) {
    const c = this.ctx; if (!c) return; if (this.depth > 0.5 !== k > 0.5) { this.halls ??= { on: this.hallImpulse(), off: this.valley.buffer! }; this.valley.buffer = k > 0.5 ? this.halls.on : this.halls.off; } this.depth = k; const f = 20000 * Math.pow(0.021, k); this.veil.frequency.setTargetAtTime(f, c.currentTime, 0.06); this.veilVoice.frequency.setTargetAtTime(Math.min(20000, f * 1.3), c.currentTime, 0.06);
  }
  private halls: { on: AudioBuffer; off: AudioBuffer } | null = null;
  /** Someone else's weapon, somewhere in the streets. */
  far(kind: 'rapid' | 'crack' | 'mounted' | 'rocket' | 'scatter' | 'cannon', p: Vec3, from: Vec3) {
    if (!this.ctx) return; const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z), t = this.ctx.currentTime + d / 343, o = this.at(p, 9, 0.75), v = 0.92 + Math.random() * 0.16, near = clamp(1 - d / 70, 0.12, 1), big = { rapid: 0.75, crack: 1.15, mounted: 0.9, rocket: 1.2, scatter: 1.1, cannon: 1.9 }[kind];
    this.burst(o, t, 0.05, 0.8 * near * big, 'highpass', 1700 * v, 900); this.burst(o, t, 0.13 * big, 0.95 * big, 'lowpass', 2100 * v, 150); this.tone(o, t, 0.11 * big, 0.7 * big, 128 * v, 42); this.burst(o, t + 0.03, 0.5 * big, 0.2 * big, 'lowpass', 620, 90, 0.5, 0.02, this.pink); if (kind === 'rocket') this.burst(o, t + 0.05, 1.5, 0.5, 'bandpass', 1700, 300, 0.5, 0.06, this.pink);
  }
  /** A round passing the ear. */
  whiz(p: Vec3) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.at(p, 2, 1); this.burst(o, t, 0.05, 0.5, 'highpass', 3200, 2200); this.burst(o, t + 0.01, 0.16, 0.22, 'bandpass', 2600, 900, 4, 0.01); }
  /** Engine and tracks of a vehicle, one short grain at a time. */
  /** Blades beating the air, a third of a second at a time. */
  rotor(p: Vec3) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.at(p, 22, 0.8); for (let i = 0; i < 4; i++) this.burst(o, t + i * 0.075, 0.075, 0.95, 'lowpass', 210, 75, 0.9, 0.012, this.pink); this.tone(o, t, 0.34, 0.09, 340, 344, 'sawtooth', 0.08); }
  motor(p: Vec3, rev: number, heavy: boolean) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.at(p, heavy ? 10 : 7, 0.9), f = (heavy ? 38 : 56) * (0.8 + rev * 0.7); this.tone(o, t, 0.34, 0.34, f, f * 1.03, 'sawtooth', 0.09); this.burst(o, t, 0.34, 0.4 + rev * 0.2, 'lowpass', 240 + rev * 240, 200, 0.7, 0.1, this.pink); if (heavy && rev > 0.2) for (let i = 0; i < 3; i++) this.burst(o, t + i * 0.11, 0.05, 0.16, 'bandpass', 1500 + Math.random() * 900, 1100, 3); }
  private voices = 0;
  /**
   * Short cry of someone hit, made from a buzzing source and three vowel resonances. Pitch, length and vowel
   * change every time; `who` keeps one person sounding like themselves.
   */
  scream(kind: 'hurt' | 'die' | 'blown' | 'shout', p: Vec3, from: Vec3, who: number) {
    const c = this.ctx; if (!c || this.voices > 5) return; const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z); if (d > 95) return; const t = c.currentTime + d / 343, R = Math.random, o = c.createPanner(); o.panningModel = 'HRTF'; o.distanceModel = 'inverse'; o.refDistance = 5; o.rolloffFactor = 1.05; o.positionX.value = p.x; o.positionY.value = p.y; o.positionZ.value = -p.z; o.connect(this.veilVoice);
    const base = 118 + ((who * 37) % 52), dur = kind === 'hurt' ? 0.2 + R() * 0.24 : kind === 'shout' ? 0.22 + R() * 0.12 : kind === 'die' ? 0.45 + R() * 0.6 : 0.8 + R() * 0.65, high = kind === 'blown' ? 3.1 : kind === 'die' ? 2.3 : kind === 'hurt' ? 1.9 : 1.6, k = 0.9 + R() * 0.25, V = [[780, 1180, 2550], [620, 1040, 2400], [520, 920, 2350], [700, 1500, 2600]][Math.floor(R() * 4)]!;
    const src = c.createOscillator(), breath = c.createBufferSource(), mix = c.createGain(), air = c.createGain(), out = c.createGain(), wob = c.createOscillator(), wobG = c.createGain(), rough = c.createOscillator(), roughG = c.createGain(); src.type = 'sawtooth'; const f = src.frequency; f.setValueAtTime(base * 1.15, t); f.linearRampToValueAtTime(base * high * k, t + dur * 0.16); f.linearRampToValueAtTime(base * high * k * (0.86 + R() * 0.2), t + dur * 0.55); f.exponentialRampToValueAtTime(base * 0.82, t + dur); wob.frequency.value = 6 + R() * 5; wobG.gain.value = base * 0.09; wob.connect(wobG).connect(f); rough.type = 'triangle'; rough.frequency.value = 34 + R() * 30; roughG.gain.value = kind === 'shout' ? 0.12 : 0.42; mix.gain.value = 0.62; rough.connect(roughG).connect(mix.gain);
    breath.buffer = this.pink; breath.loop = true; air.gain.value = 0.5; src.connect(mix); breath.connect(air).connect(mix); V.forEach((h, i) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = [6, 8, 9][i]!; b.frequency.setValueAtTime(h * (0.94 + R() * 0.1), t); b.frequency.linearRampToValueAtTime(h * (kind === 'shout' ? 1.05 : 0.78), t + dur); const g = c.createGain(); g.gain.value = [2.1, 1.5, 0.8][i]!; mix.connect(b).connect(g).connect(out); });
    const L = kind === 'blown' ? 1.5 : kind === 'die' ? 1.15 : kind === 'shout' ? 0.75 : 0.95; out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(L, t + 0.025); out.gain.setValueAtTime(L * 0.9, t + dur * 0.55); out.gain.exponentialRampToValueAtTime(0.0001, t + dur); out.connect(o); for (const n of [src, wob, rough]) { n.start(t); n.stop(t + dur + 0.03); } breath.start(t, R() * 3); breath.stop(t + dur + 0.03); this.voices++; src.onended = () => { this.voices--; o.disconnect(); };
  }
  /** Short click and hiss of a radio before a message. */
  radio() { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.bus.ui; this.tone(o, t, 0.05, 0.05, 1500, 1450, 'square'); this.burst(o, t + 0.05, 0.3, 0.07, 'bandpass', 2100, 1700, 1.2, 0.03); }
  private burst(out: AudioNode, when: number, dur: number, gain: number, type: BiquadFilterType, f0: number, f1: number, q = 0.7, attack = 0.001, buf = this.white) {
    if (this.full(gain)) return; this.keep(out, when + dur); const c = this.ctx!, n = c.createBufferSource(); n.buffer = buf; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, when); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), when + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(gain, when + attack); g.gain.exponentialRampToValueAtTime(0.0001, when + dur); n.connect(f).connect(g).connect(out); n.start(when, Math.random() * (buf.duration - 0.6), dur + 0.05); this.count(n, g);
  }
  private tone(out: AudioNode, when: number, dur: number, gain: number, f0: number, f1 = f0, type: OscillatorType = 'sine', attack = 0.001) {
    if (this.full(gain)) return; this.keep(out, when + dur); const c = this.ctx!, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, when); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, when + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(gain, when + attack); g.gain.exponentialRampToValueAtTime(0.0001, when + dur); o.connect(g).connect(out); o.start(when); o.stop(when + dur + 0.02); this.count(o, g);
  }
  shot(p: SoundProfile) {
    if (!this.ctx) return; const t = this.ctx.currentTime + 0.002, o = this.bus.equipment, s = this.send;
    if (p === 'crack') { for (const [n, k] of [[o, 1], [s, 0.9]] as const) { this.burst(n, t, 0.05, 0.9 * k, 'highpass', 1800, 900); this.burst(n, t, 0.24, 0.85 * k, 'lowpass', 2600, 160); this.tone(n, t, 0.2, 0.8 * k, 130, 42); } this.burst(o, t + 0.01, 0.6, 0.12, 'lowpass', 700, 90, 0.5, 0.01, this.pink); }
    else if (p === 'air') { this.burst(o, t, 0.09, 0.5, 'bandpass', 2300, 700, 0.8); this.tone(o, t, 0.09, 0.42, 190, 80); this.burst(o, t + 0.012, 0.22, 0.14, 'highpass', 3000, 5200, 0.5, 0.01); this.burst(s, t, 0.09, 0.22, 'bandpass', 1500, 500); this.tone(o, t, 0.06, 0.06, 2300, 2280, 'triangle'); }
    else if (p === 'flame') { const v = 0.9 + Math.random() * 0.2; this.burst(o, t, 0.26, 0.34, 'lowpass', 900 * v, 420, 0.6, 0.06, this.pink); this.burst(o, t, 0.2, 0.13, 'bandpass', 2100 * v, 1200, 0.7, 0.05); this.burst(s, t, 0.22, 0.12, 'lowpass', 700, 200, 0.5, 0.05); }
    else if (p === 'heavy') { for (const [n, k] of [[o, 1], [s, 1.3]] as const) { this.burst(n, t, 0.07, 0.95 * k, 'highpass', 1300, 600); this.burst(n, t, 0.5, 1 * k, 'lowpass', 1900, 70); this.tone(n, t, 0.42, 1 * k, 92, 27); } this.tone(o, t, 0.12, 0.5, 210, 60, 'triangle'); this.burst(o, t + 0.02, 1.3, 0.26, 'lowpass', 460, 50, 0.5, 0.02, this.pink); }
    else if (p === 'mounted') { const v = 0.94 + Math.random() * 0.12; for (const [n, k] of [[o, 1], [s, 0.42]] as const) { this.burst(n, t, 0.045, 0.6 * k, 'highpass', 1500 * v, 800); this.burst(n, t, 0.17, 0.72 * k, 'lowpass', 2000 * v, 110); this.tone(n, t, 0.13, 0.66 * k, 112 * v, 40); } this.tone(o, t + 0.045, 0.03, 0.07, 1450 * v, 1100, 'triangle'); }
    else if (p === 'rapid') { const v = 0.94 + Math.random() * 0.12; for (const [n, k] of [[o, 1], [s, 0.36]] as const) { this.burst(n, t, 0.035, 0.56 * k, 'highpass', 2100 * v, 1100); this.burst(n, t, 0.12, 0.56 * k, 'lowpass', 2900 * v, 190); this.tone(n, t, 0.09, 0.44 * k, 158 * v, 58); } this.tone(o, t + 0.035, 0.02, 0.05, 2300 * v, 1900, 'triangle'); }
    else if (p === 'scatter') { for (const [n, k] of [[o, 1], [s, 1]] as const) { this.burst(n, t, 0.06, 0.8 * k, 'highpass', 1200, 600); this.burst(n, t, 0.32, 1 * k, 'lowpass', 1700, 110); this.tone(n, t, 0.24, 0.9 * k, 108, 36); } }
    else if (p === 'sidearm') { for (const [n, k] of [[o, 1], [s, 0.6]] as const) { this.burst(n, t, 0.04, 0.66 * k, 'highpass', 2300, 1200); this.burst(n, t, 0.14, 0.62 * k, 'lowpass', 3100, 230); this.tone(n, t, 0.09, 0.5 * k, 182, 66); } this.tone(o, t + 0.05, 0.03, 0.06, 2100, 1700, 'triangle'); }
    else if (p === 'thump' || p === 'lob') { const big = p === 'thump' ? 1 : 0.7; for (const [n, k] of [[o, 1], [s, 0.8]] as const) { this.tone(n, t, 0.3 * big, 0.95 * k * big, 118 / big, 34); this.burst(n, t, 0.2, 0.6 * k * big, 'lowpass', 1000, 120); } this.burst(o, t + 0.03, 0.9 * big, 0.3 * big, 'bandpass', 1400, 420, 0.6, 0.05, this.pink); }
    else if (p === 'rocket') { for (const [n, k] of [[o, 1], [s, 1.1]] as const) { this.burst(n, t, 0.09, 0.95 * k, 'highpass', 900, 420); this.tone(n, t, 0.36, 0.95 * k, 104, 30); this.burst(n, t + 0.03, 0.5, 0.75 * k, 'lowpass', 2400, 260); } this.burst(o, t + 0.1, 2.1, 0.42, 'bandpass', 1900, 260, 0.5, 0.09, this.pink); }
    else if (p === 'mortar') { this.tone(o, t, 0.05, 0.2, 900, 700, 'triangle'); for (const [n, k] of [[o, 1], [s, 1.2]] as const) { this.tone(n, t + 0.05, 0.44, 1 * k, 84, 30); this.tone(n, t + 0.05, 0.3, 0.4 * k, 210, 120, 'triangle'); this.burst(n, t + 0.05, 0.26, 0.7 * k, 'lowpass', 760, 90); } this.burst(o, t + 0.1, 0.9, 0.2, 'bandpass', 620, 240, 0.7, 0.05, this.pink); }
    else if (p === 'beam') { for (const [n, k] of [[o, 1], [s, 0.7]] as const) { this.tone(n, t, 0.42, 0.34 * k, 2300, 240, 'sawtooth', 0.002); this.tone(n, t, 0.5, 0.5 * k, 420, 62); this.burst(n, t, 0.16, 0.42 * k, 'bandpass', 5200, 1500, 1.4); } this.tone(o, t + 0.03, 0.5, 0.09, 1180, 1120, 'triangle', 0.02); }
    else if (p === 'pulse') { const v = 0.95 + Math.random() * 0.1; for (const [n, k] of [[o, 1], [s, 0.3]] as const) { this.tone(n, t, 0.11, 0.3 * k, 1750 * v, 260, 'sawtooth'); this.tone(n, t, 0.1, 0.36 * k, 300 * v, 80); this.burst(n, t, 0.05, 0.26 * k, 'bandpass', 4200, 2000, 1.2); } }
    else if (p === 'nova') { for (const [n, k] of [[o, 1], [s, 1.2]] as const) { this.tone(n, t, 0.9, 0.95 * k, 150, 26); this.tone(n, t, 0.6, 0.3 * k, 1500, 90, 'sawtooth', 0.003); this.burst(n, t, 0.55, 0.8 * k, 'lowpass', 3600, 90); } this.tone(o, t + 0.05, 1.4, 0.14, 330, 165, 'triangle', 0.04); }
    else if (p === 'prism') for (let i = 0; i < 5; i++) { const w = t + i * 0.045; for (const [n, k] of [[o, 1], [s, 0.5]] as const) { this.tone(n, w, 0.26, 0.2 * k, 1100 + i * 260, 180 + i * 40, 'sawtooth', 0.002); this.tone(n, w, 0.2, 0.3 * k, 260 + i * 30, 70); } }
    else if (p === 'hush') { const v = 0.94 + Math.random() * 0.12; this.burst(o, t, 0.06, 0.36, 'bandpass', 1300 * v, 420, 0.8); this.tone(o, t, 0.06, 0.3, 200 * v, 85); this.burst(o, t + 0.024, 0.02, 0.13, 'bandpass', 3300 * v, 2600, 3); this.burst(s, t, 0.06, 0.09, 'bandpass', 1100, 400); }
    else { this.burst(o, t, 0.07, 0.55, 'bandpass', 1500, 500, 0.9); this.tone(o, t, 0.07, 0.4, 230, 95, 'triangle'); this.burst(o, t + 0.008, 0.3, 0.12, 'bandpass', 5200, 3000, 1.2, 0.012); this.burst(s, t, 0.08, 0.25, 'bandpass', 1300, 400); }
  }
  /** Rising hum while charged equipment builds up. */
  charge(sec: number) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.bus.equipment; this.tone(o, t, sec, 0.2, 70, 620, 'sawtooth', sec * 0.7); this.tone(o, t, sec, 0.16, 210, 1900, 'triangle', sec * 0.8); this.burst(o, t, sec, 0.12, 'bandpass', 500, 5200, 2, sec * 0.8); }
  mechanism(kind: 'open' | 'close' | 'magOut' | 'magIn' | 'raise' | 'dry' | 'button' | 'zoom') {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.bus.equipment;
    const click = (d: number, g: number, f: number) => { this.burst(o, t + d, 0.035, g, 'bandpass', f, f * 0.7, 3); this.tone(o, t + d, 0.05, g * 0.35, f * 0.55, f * 0.5, 'triangle'); };
    switch (kind) {
      case 'open': click(0, 0.2, 2600); this.burst(o, t + 0.05, 0.13, 0.06, 'bandpass', 1700, 2600, 2, 0.04); click(0.17, 0.24, 1700); break;
      case 'close': this.burst(o, t, 0.12, 0.06, 'bandpass', 2500, 1700, 2, 0.04); click(0.12, 0.3, 1500); click(0.19, 0.16, 2900); break;
      case 'magOut': click(0, 0.18, 2100); this.burst(o, t + 0.05, 0.16, 0.05, 'bandpass', 900, 600, 1.5, 0.05); break;
      case 'magIn': this.burst(o, t, 0.1, 0.05, 'bandpass', 700, 1000, 1.5, 0.05); click(0.1, 0.36, 1200); break;
      case 'raise': this.burst(o, t, 0.26, 0.05, 'bandpass', 520, 900, 0.8, 0.09, this.pink); break;
      case 'dry': click(0, 0.16, 3100); break;
      case 'button': click(0, 0.09, 1900); break;
      case 'zoom': click(0, 0.035, 3400); break;
    }
  }
  /** Sound leaves the target when it is struck, so it arrives later from farther away. */
  impact(kind: Surface, p: Vec3, from: Vec3, size = 0.25) {
    if (!this.ctx) return; const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z), t = this.ctx.currentTime + d / 343, far = clamp(1 - d / 520, 0.35, 1);
    const o = this.at(p, 9, 0.9);
    if (kind === 'steel' || kind === 'geo' || kind === 'plate' || kind === 'mover') {
      const f = clamp(210 / size, 380, 2100) * (0.985 + Math.random() * 0.03);
      for (const [m, g, k] of [[1, 0.34, 1.5], [2.31, 0.24, 1.0], [3.87, 0.17, 0.62], [5.43, 0.12, 0.4], [7.9, 0.07, 0.2]] as const) this.tone(o, t, (kind === 'steel' ? 1.25 : 0.55) * k, g * far, f * m);
      this.burst(o, t, 0.03, 0.5 * far, 'highpass', 2500, 1800);
    } else if (kind === 'rock') { this.burst(o, t, 0.028, 0.75 * far, 'highpass', 2600, 1700); this.burst(o, t, 0.09, 0.5 * far, 'bandpass', 1900, 700, 1.1); for (let i = 0; i < 5; i++) this.burst(o, t + 0.09 + Math.random() * 0.4, 0.025, 0.12 * far, 'bandpass', 2400 + Math.random() * 2200, 1900, 4); } else if (kind === 'paper' || kind === 'electronic') { this.burst(o, t, 0.035, 0.42 * far, 'bandpass', kind === 'paper' ? 1500 : 900, 500, 1.2); this.tone(o, t, 0.05, 0.16 * far, 260, 150, 'triangle'); }
    else if (kind === 'clay') { for (let i = 0; i < 6; i++) this.burst(o, t + i * 0.012 * Math.random() * 3, 0.05, 0.3, 'bandpass', 2200 + Math.random() * 2600, 1700, 4); }
    else if (kind === 'block') { this.tone(o, t, 0.09, 0.4, 420, 240, 'triangle'); this.burst(o, t, 0.05, 0.3, 'bandpass', 900, 500, 2); }
    else { this.burst(o, t, 0.13, 0.4 * far, 'lowpass', 1300, 260, 0.6, 0.002); this.burst(o, t + 0.05, 0.3, 0.07 * far, 'bandpass', 2600, 1800, 0.8, 0.03); }
  }
  /** Falling whine that travels away from the rock along the deflected path. */
  ricochet(p: Vec3, dir: Vec3, from: Vec3) {
    if (!this.ctx) return; const c = this.ctx, d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z), t = c.currentTime + d / 343 + 0.012, dur = 0.55 + Math.random() * 0.5, far = clamp(1 - d / 520, 0.35, 1), n = this.at(p, 11, 0.8), f = 1900 + Math.random() * 1700, v = 42;
    n.positionX.setValueAtTime(p.x, t); n.positionX.linearRampToValueAtTime(p.x + dir.x * v * dur, t + dur); n.positionY.setValueAtTime(p.y, t); n.positionY.linearRampToValueAtTime(p.y + dir.y * v * dur, t + dur); n.positionZ.setValueAtTime(-p.z, t); n.positionZ.linearRampToValueAtTime(-(p.z + dir.z * v * dur), t + dur);
    this.keep(n, t + dur); if (this.full(0.2)) return;
    // A fast wobble makes it sound like something tumbling.
    const wob = c.createGain(); wob.gain.value = 0.65; const lfo = c.createOscillator(), depth = c.createGain(); lfo.frequency.setValueAtTime(48 + Math.random() * 22, t); lfo.frequency.exponentialRampToValueAtTime(17, t + dur); depth.gain.value = 0.35; lfo.connect(depth).connect(wob.gain); lfo.start(t); lfo.stop(t + dur + 0.05); wob.connect(n); const send = c.createGain(); send.gain.value = 0.3; wob.connect(send).connect(this.send);
    this.tone(wob, t, dur, 0.3 * far, f, f * 0.36, 'sine', 0.012); this.tone(wob, t, dur * 0.8, 0.1 * far, f * 1.98, f * 0.74, 'triangle', 0.012); this.burst(wob, t, dur * 0.7, 0.14 * far, 'bandpass', f * 1.2, f * 0.45, 9, 0.015);
  }
  private walls: { p: Vec3; k: number; /** Where sound for this slope goes in: one lasting place each. */ in?: BiquadFilterNode }[] = [];
  /** Slopes and walls that throw sound back, with how strongly each does. */
  setWalls(w: { p: Vec3; k: number }[]) { for (const o of this.walls) o.in?.disconnect(); this.walls = w; }
  private slope(w: AudioManager['walls'][number], dark: number) { if (!w.in) { const c = this.ctx!, n = c.createPanner(); n.panningModel = 'equalpower'; n.rolloffFactor = 0; n.positionX.value = w.p.x; n.positionY.value = w.p.y; n.positionZ.value = -w.p.z; n.connect(this.veil); w.in = c.createBiquadFilter(); w.in.type = 'lowpass'; w.in.frequency.value = 300 + 1700 * dark; w.in.Q.value = 0.5; w.in.connect(n); } return w.in; }
  /** Separate, placed echoes: each one arrives after the sound has travelled to that slope and on to the listener, darker the farther it went. */
  private echo(p: Vec3, from: Vec3, k: number, dur: number, most = 9) {
    const b = this.reply; if (!this.ctx || !b) return; const t = this.ctx.currentTime, away = (a: Vec3, c: Vec3) => Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z); let i = 0;
    for (const w of this.walls) { if (i >= most) return; const d = away(p, w.p) + away(w.p, from), g = (k * w.k) / (1 + d / 420), o = this.slope(w, Math.exp(-d / 900)), when = t + d / 343, rate = Math.min(1.7, 0.9 / dur) * (0.95 + Math.random() * 0.1); if (g < 0.02) continue; i++; this.play(b, o, when, g, rate);
      // The slope behind answers once more, softly.
      if (i < 3 && most > 4) this.play(b, o, when + (d / 343) * 0.8 + 0.2, g * 0.2, rate * 0.9); }
  }
  /** Deep boom with a rolling tail. Arrives late from far away, then again from every slope around. */
  boom(p: Vec3, from: Vec3, size: number) {
    if (!this.ctx) return; const now = this.ctx.currentTime; this.booms = this.booms.filter((q) => q > now - 0.8); const crowd = this.booms.length; if (crowd > 3 && now - this.booms[crowd - 1]! < 0.07) return; this.booms.push(now);
    // Many at once share the loudness of a few, or the limiter would push everything else into silence.
    const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z), t = now + d / 343, k = (clamp(size / 7, 0.4, 1.4) * clamp(1.15 - d / 1500, 0.3, 1)) / Math.sqrt(1 + crowd * 0.55), o = this.at(p, 24, 0.55), b = this.blasts[Math.floor(Math.random() * this.blasts.length)];
    if (b) { const rate = 0.88 + Math.random() * 0.24; this.play(b, o, t, k, rate); if (crowd < 5) this.play(b, this.send, t, 0.55 * k, rate); } else this.blast(o, t, k, clamp(1 - d / 500, 0.1, 1)); this.echo(p, from, 1.15 * k, 0.9, crowd < 1 ? 9 : crowd < 3 ? 4 : crowd < 6 ? 2 : 1);
  }
  /** The layers of one explosion. Small speakers cannot play the deep part, so the body of the blast sits higher as well. */
  private blast(o: AudioNode, t: number, k: number, near: number) {
    this.tone(o, t, 0.6, 1.3 * k, 74, 23); this.burst(o, t, 0.12, 0.9 * k * near, 'highpass', 900, 400); this.burst(o, t, 0.9, 1.4 * k, 'lowpass', 900, 60, 0.6, 0.004); this.burst(o, t + 0.08, 2.4, 0.5 * k, 'lowpass', 300, 45, 0.5, 0.06, this.pink); this.burst(o, t, 0.42, 1.1 * k, 'bandpass', 620, 170, 0.7, 0.002); this.tone(o, t, 0.3, 0.5 * k, 210, 70, 'triangle'); for (let i = 0; i < 7; i++) this.burst(o, t + 0.35 + Math.random() * 1.1, 0.05, 0.1 * k, 'bandpass', 900 + Math.random() * 1600, 700, 3);
  }
  /** Echo of a loud shot from the firing line. */
  answer(p: SoundProfile, from: Vec3) { const k = { crack: 0.3, heavy: 0.55, thump: 0.3, lob: 0.2, scatter: 0.36, nova: 0.4, beam: 0.18 }[p as string]; if (k) this.echo(from, from, k, 0.5); }
  /** Dry boards splitting, then prop coins on stone. */
  /** A body coming to the ground. */
  /** Fire feeding on something: a low flutter and a few snaps. */
  crackle(p: Vec3, from: Vec3, k: number) { if (!this.ctx || Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) > 70) return; const t = this.ctx.currentTime, o = this.at(p, 7, 0.9); this.burst(o, t, 0.24, 0.1 + 0.12 * k, 'lowpass', 520, 260, 0.5, 0.08, this.pink); if (Math.random() < 0.55) this.burst(o, t + Math.random() * 0.12, 0.015, 0.3, 'bandpass', 1800 + Math.random() * 2400, 1500, 2); }
  /** A great wind: a howl that swells and falls away over a low roar. */
  gale(p: Vec3, from: Vec3, sec: number) { if (!this.ctx) return; const t = this.ctx.currentTime + Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) / 343, o = this.at(p, 30, 0.8); this.burst(o, t, sec, 0.9, 'bandpass', 260, 620, 1.6, sec * 0.3, this.pink); this.burst(o, t, sec, 0.8, 'lowpass', 190, 70, 0.7, sec * 0.2, this.pink); this.burst(o, t + sec * 0.1, sec * 0.8, 0.35, 'bandpass', 700, 1250, 5, sec * 0.35); }
  /** Masonry coming down: a low roll under the clatter of blocks. */
  crumble(p: Vec3, from: Vec3, k: number) { if (!this.ctx) return; const t = this.ctx.currentTime + Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) / 343, o = this.at(p, 40, 0.9); this.burst(o, t, 0.7 + k * 0.6, 0.34 + 0.3 * k, 'lowpass', 420, 90, 0.6, 0.05, this.pink); for (let i = 0; i < 3; i++) { const s = t + 0.05 + Math.random() * 0.4; this.burst(o, s, 0.08 + Math.random() * 0.08, 0.3 * (0.5 + k), 'bandpass', 500 + Math.random() * 1300, 260, 1.1, 0.003); } }
  thud(p: Vec3, from: Vec3, heavy: boolean) { if (!this.ctx) return; const t = this.ctx.currentTime + Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) / 343, o = this.at(p, 26, 0.8), k = heavy ? 1 : 0.65; this.tone(o, t, 0.2, 0.7 * k, heavy ? 92 : 120, 40); this.burst(o, t, 0.16, 0.5 * k, 'lowpass', 700, 130, 0.6, 0.004); this.burst(o, t + 0.05, 0.4, 0.12 * k, 'bandpass', 1500, 700, 0.7, 0.05, this.pink); }
  /** Shell coming down: a whistle that falls in pitch until it lands. */
  whistle(p: Vec3, v: Vec3, from: Vec3) { if (!this.ctx) return; const T = 1.45, e = { x: p.x + v.x * T, y: p.y + v.y * T, z: p.z + v.z * T }, d = Math.hypot(e.x - from.x, e.y - from.y, e.z - from.z), o = this.at(e, 90, 0.7), t = this.ctx.currentTime + 0.01, far = clamp(1 - d / 1400, 0.35, 1); this.tone(o, t, T, 0.2 * far, 2300, 620, 'sine', T * 0.8); this.tone(o, t, T, 0.07 * far, 2360, 640, 'triangle', T * 0.8); this.burst(o, t, T, 0.12 * far, 'bandpass', 2400, 700, 5, T * 0.8, this.pink); }
  /** A gliding throat sound: pitch follows the given steps, `rough` adds a growl. */
  private throat(out: AudioNode, t: number, f: number[], dur: number, gain: number, type: OscillatorType, rough: number, formant: number) {
    this.keep(out, t + dur); const c = this.ctx!, o = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(), m = c.createGain(), l = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f[0]!, t); f.forEach((x, i) => { if (i) o.frequency.linearRampToValueAtTime(x, t + (dur * i) / (f.length - 1)); }); b.type = 'lowpass'; b.Q.value = 2.2; b.frequency.value = formant; m.gain.value = 1 - rough * 0.5; l.frequency.value = 24 + Math.random() * 9; a.gain.value = rough * 0.5; l.connect(a).connect(m.gain);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.22); g.gain.setValueAtTime(gain, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(b).connect(m).connect(g).connect(out); o.start(t); l.start(t); o.stop(t + dur + 0.03); l.stop(t + dur + 0.03);
  }
  private cryT = 0;
  /** Voices of the predators, made here from plain tones and noise. A hurt one yelps or roars once. */
  cry(kind: 'wolf' | 'hyena' | 'leopard' | 'lion', p: Vec3, from: Vec3, hurt: boolean) {
    if (!this.ctx) return; const now = this.ctx.currentTime; if (!hurt && now < this.cryT) return; this.cryT = now + 1.2; const t = now + Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) / 343, o = this.at(p, 70, 0.75), v = 0.92 + Math.random() * 0.16, big = kind === 'lion' ? 1 : 1.45;
    if (hurt && (kind === 'wolf' || kind === 'hyena')) { this.throat(o, t, [620 * v, 1050 * v, 480 * v], 0.24, 0.5, 'sawtooth', 0.2, 2200); this.throat(o, t + 0.2, [520 * v, 700 * v, 300 * v], 0.3, 0.3, 'sawtooth', 0.3, 1700); return; }
    if (hurt) { this.throat(o, t, [150 * big * v, 210 * big * v, 90 * big], 0.6, 0.75, 'sawtooth', 0.8, 1000); this.burst(o, t, 0.5, 0.3, 'bandpass', 900 * big, 380, 1.2, 0.05, this.pink); return; }
    if (kind === 'wolf') { this.throat(o, t, [250 * v, 430 * v, 470 * v, 455 * v, 440 * v, 330 * v], 2.7, 0.34, 'triangle', 0.05, 1300); this.throat(o, t + 0.02, [252 * v, 434 * v, 474 * v, 458 * v, 443 * v, 333 * v], 2.6, 0.1, 'sawtooth', 0.05, 900); }
    else if (kind === 'hyena') for (let i = 0; i < 3; i++) this.throat(o, t + i * 0.62, [260 * v, 330 * v, 820 * v, 760 * v], 0.52, 0.3, 'triangle', 0.15, 1700);
    else if (kind === 'leopard') for (let i = 0; i < 5; i++) { this.burst(o, t + i * 0.36, 0.2, 0.42, 'bandpass', 420, 260, 1.6, 0.06, this.pink); this.throat(o, t + i * 0.36, [105 * v, 84 * v], 0.2, 0.3, 'sawtooth', 0.9, 600); }
    else { this.throat(o, t, [95 * v, 150 * v, 135 * v, 70 * v], 1.8, 0.8, 'sawtooth', 0.75, 760); this.burst(o, t, 1.7, 0.26, 'bandpass', 640, 260, 0.9, 0.35, this.pink); for (let i = 0; i < 3; i++) this.throat(o, t + 2.1 + i * 0.62, [88 * v, 105 * v, 66 * v], 0.4, 0.45, 'sawtooth', 0.8, 560); }
  }
  smash(kind: 'pot' | 'bottle', p: Vec3) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.at(p, 7, 0.8); if (kind === 'bottle') { this.burst(o, t, 0.05, 0.6, 'highpass', 4200, 3000); for (let i = 0; i < 9; i++) this.tone(o, t + Math.random() * 0.28, 0.07 + Math.random() * 0.12, 0.13, 2600 + Math.random() * 4200); } else { this.burst(o, t, 0.07, 0.7, 'bandpass', 1300, 600, 1.2); this.tone(o, t, 0.1, 0.35, 330, 190, 'triangle'); for (let i = 0; i < 8; i++) this.burst(o, t + 0.03 + Math.random() * 0.4, 0.04, 0.24, 'bandpass', 1100 + Math.random() * 1900, 900, 5); } }
  /** A steel plate leaving its chains. */
  fling(p: Vec3) { if (!this.ctx) return; const t = this.ctx.currentTime + 0.02, o = this.at(p, 9, 0.8); for (let i = 0; i < 6; i++) this.tone(o, t + i * 0.055, 0.12, 0.1, 1900 + Math.random() * 1700, 1500); }
  tink(p: Vec3, stone: boolean) { if (!this.ctx || this.tinkT > this.ctx.currentTime) return; const t = this.ctx.currentTime; this.tinkT = t + 0.045; const o = this.at(p, 1.2, 1), f = 4200 + Math.random() * 1600; this.tone(o, t, stone ? 0.13 : 0.05, 0.12, f, f * 0.97); this.tone(o, t + 0.05, 0.07, 0.05, f * 1.21); } private tinkT = 0;
  rustle(p: Vec3) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.at(p, 8, 0.8); for (let i = 0; i < 5; i++) this.burst(o, t + i * 0.03, 0.09, 0.16, 'highpass', 2600 + Math.random() * 1500, 3400, 0.6, 0.02); }
  chime(good: number) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(this.bus.ui, t, 0.16, 0.07, 660 + good * 40); if (good >= 9) this.tone(this.bus.ui, t + 0.08, 0.22, 0.07, 990 + good * 20); }
  uiClick() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(this.bus.ui, t, 0.05, 0.05, 1250, 900, 'triangle'); }
  step(surface: 'gravel' | 'rock' | 'concrete') {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.bus.environment;
    if (surface === 'concrete') { this.tone(o, t, 0.06, 0.09, 150, 85); this.burst(o, t, 0.05, 0.07, 'bandpass', 1200, 600); return; }
    const n = surface === 'gravel' ? 9 : 5; for (let i = 0; i < n; i++) this.burst(o, t + Math.random() * 0.11, 0.022 + Math.random() * 0.03, 0.05 + Math.random() * 0.07, 'bandpass', (surface === 'gravel' ? 2100 : 3000) + Math.random() * 2600, 1500, 2.2); this.burst(o, t, 0.1, 0.08, 'lowpass', 420, 150);
  }
  private bird() {
    const c = this.ctx!, t = c.currentTime + 0.05, p = { x: (Math.random() - 0.5) * 90, y: 9 + Math.random() * 20, z: 15 + Math.random() * 90 }, n = c.createPanner(); n.panningModel = 'equalpower'; n.refDistance = 16; this.places.set(n, { until: t + 4, soft: true }); n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = -p.z; n.connect(this.bus.environment);
    const kind = Math.random(), base = 2500 + Math.random() * 1700;
    if (kind < 0.55) for (let i = 0; i < 3 + Math.random() * 5; i++) this.tone(n, t + i * 0.13, 0.08, 0.09, base * (1 + 0.16 * Math.sin(i * 2)), base * 1.25, 'sine', 0.014);
    else if (kind < 0.85) for (let i = 0; i < 2; i++) { this.tone(n, t + i * 0.42, 0.26, 0.08, base * 0.8, base * 0.6, 'sine', 0.05); }
    else for (let i = 0; i < 9; i++) this.tone(n, t + i * 0.062, 0.04, 0.07, base * 1.2, base * 1.05, 'sine', 0.008);
  }
  setMusic(on: boolean) { this.musicOn = on; }
  private nextPad = 0;
  update(dt: number, w: WeatherState, night: number, speed: number, surface: 'gravel' | 'rock' | 'concrete', sheltered: number, outdoors: boolean) {
    if (this.ctx) this.tend(dt); const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime;
    this.under = damp(this.under, sheltered, 3, dt); const wn = w.windNow, amp = outdoors ? 1 : 0.35, open = 1 - 0.35 * this.under;
    this.wind.g.gain.setTargetAtTime(clamp(0.05 + wn * 0.032, 0, 0.5) * amp * open, t, 0.25); this.wind.f.frequency.setTargetAtTime(210 + wn * 48, t, 0.3);
    this.wind.g2.gain.setTargetAtTime(clamp((wn - 2.5) * 0.0065, 0, 0.09) * amp, t, 0.2); this.wind.f2.frequency.setTargetAtTime(520 + wn * 66, t, 0.35);
    this.rain.gain.setTargetAtTime(w.rain * (0.1 + 0.09 * this.under) * amp, t, 0.4); this.night.gain.setTargetAtTime(night * 0.05 * (1 - w.rain) * amp * (0.6 + 0.4 * Math.sin(t * 9)), t, 0.03);
    this.nextBird -= dt; if (this.nextBird < 0) { this.nextBird = 2.5 + Math.random() * 9; if (night < 0.3 && w.rain < 0.2 && w.dust < 0.5 && outdoors) this.bird(); }
    if (speed > 0.3) { this.stepPhase += speed * dt; if (this.stepPhase > 0.78) { this.stepPhase = 0; this.step(surface); } }
    // Menu music: slow open fifths, very quiet.
    if (this.musicOn && t > this.nextPad) { this.nextPad = t + 7; const r = [146.8, 164.8, 130.8, 110][Math.floor(t / 7) % 4]!; for (const [m, g] of [[1, 0.09], [1.5, 0.06], [2, 0.045], [2.25, 0.022]] as const) { const o = c.createOscillator(), v = c.createGain(), f = c.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = r * m; o.detune.value = Math.random() * 8 - 4; f.type = 'lowpass'; f.frequency.value = 700; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 3); v.gain.linearRampToValueAtTime(0, t + 9.5); o.connect(f).connect(v).connect(this.bus.music); o.start(t); o.stop(t + 9.6); } }
  }
}
