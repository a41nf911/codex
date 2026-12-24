import { game } from '../core/state';
import { settings, type KeyAction } from '../core/settings';
import { clamp } from '../core/math';
import { pads } from '../core/device';

export type Action = 'fire' | 'reload' | 'stance' | 'inspect' | 'meter' | 'range' | 'chrono' | 'pause' | 'photo' | 'hud' | 'light' | 'zoomIn' | 'zoomOut' | 'interact' | 'swap';

/** Merges keyboard, mouse, touch, gamepad and motion into one set of intents. */
export class InputManager {
  move = { x: 0, y: 0 }; lift = 0;
  look = { x: 0, y: 0 };
  aim = false; breath = false;
  /** True while any trigger is held. */
  get fire() { return this.held.size > 0; } private held = new Set<string>();
  onAction: ((a: Action) => void) | null = null; /** Every key pressed during play, for modes with keys of their own. */ onKey: ((code: string) => void) | null = null;
  private keys = new Set<string>(); private touchMove = { x: 0, y: 0 }; private touchAim = false; private touchBreath = false; private mouseAim = false; private toggled = false;
  private padPrev: boolean[] = []; private gyro: { a: number; b: number } | null = null; private dragging = false;
  private off: (() => void)[] = [];
  /** Set by the game: whether pointer movement should steer the view. */
  captureWanted = () => false;
  /** Desktop drag, used for turning devices and the showroom. */
  onDrag: ((dx: number, dy: number) => void) | null = null;
  onTap: ((x: number, y: number) => void) | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, k: K | 'pointerlockchange', f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.repeat) return;
      this.device('keyboard'); this.keys.add(e.code); if (game.get().screen !== 'play') return;
      const k = settings.get().keys, m: [KeyAction, Action][] = [['reload', 'reload'], ['stance', 'stance'], ['inspect', 'inspect'], ['meter', 'meter'], ['range', 'range'], ['chrono', 'chrono'], ['zoomIn', 'zoomIn'], ['zoomOut', 'zoomOut'], ['photo', 'photo'], ['hud', 'hud'], ['light', 'light'], ['swap', 'swap']];
      for (const [key, a] of m) if (k[key] === e.code) this.onAction?.(a);
      if (e.code === 'Escape') this.onAction?.('pause'); if (e.code === 'Space') { e.preventDefault(); this.held.add('key'); this.onAction?.('fire'); }
      if (e.code === 'KeyF') this.onAction?.('interact'); if (e.code === 'Tab' && this.onKey) e.preventDefault(); this.onKey?.(e.code);
    });
    on(window, 'keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space') this.held.delete('key'); }); on(window, 'blur', () => this.clear());
    on(canvas, 'mousedown', (e) => {
      if (this.touching) return; this.device('keyboard'); const cap = this.captureWanted();
      if (cap && document.pointerLockElement !== canvas) { this.lock(); if (this.lockWorks) return; }
      if (e.button === 0) { if (cap) { this.held.add('mouse'); this.onAction?.('fire'); } this.dragging = true; this.downAt = { x: e.clientX, y: e.clientY }; }
      if (e.button === 2 && cap) { if (settings.get().toggleAim) this.toggled = !this.toggled; else this.mouseAim = true; }
    });
    on(window, 'mouseup', (e) => { if (e.button === 0) { this.held.delete('mouse'); if (this.dragging && this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 6 && !this.touching) this.onTap?.(e.clientX, e.clientY); this.dragging = false; } if (e.button === 2) this.mouseAim = false; });
    on(window, 'mousemove', (e) => {
      if (this.touching) return; const locked = document.pointerLockElement === canvas;
      if (this.captureWanted() && (locked || (!this.lockWorks && e.target === canvas))) { const s = settings.get().mouseSens * 0.0021; this.look.x += clamp(e.movementX, -250, 250) * s; this.look.y += clamp(e.movementY, -250, 250) * s; } else if (this.dragging) this.onDrag?.(e.movementX, e.movementY);
    });
    on(canvas, 'wheel', (e) => { e.preventDefault(); this.onAction?.(e.deltaY < 0 ? 'zoomIn' : 'zoomOut'); }, { passive: false });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(document, 'pointerlockchange', () => { if (document.pointerLockElement !== canvas && game.get().screen === 'play' && !game.get().device && this.wasLocked) this.onAction?.('pause'); this.wasLocked = document.pointerLockElement === canvas; });
    // Block browser scrolling and page zoom on the game surface only.
    on(canvas, 'touchstart', (e) => e.preventDefault(), { passive: false }); on(canvas, 'touchmove', (e) => e.preventDefault(), { passive: false });
    window.addEventListener('gamepadconnected', (e) => { game.set({ pad: /playstation|dualshock|dualsense|054c/i.test(e.gamepad.id) ? 'ps' : 'xbox' }); });
  }
  private wasLocked = false; private lockWorks = true; private downAt: { x: number; y: number } | null = null; touching = false;
  private lock() { const c = this.canvas; if (!c.requestPointerLock) { this.lockWorks = false; return; } try { const p = c.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { this.lockWorks = false; }); } catch { this.lockWorks = false; } }
  release() { if (document.pointerLockElement) { this.wasLocked = false; document.exitPointerLock(); } this.clear(); }
  clear() { this.keys.clear(); this.mouseAim = this.toggled = this.touchAim = this.touchBreath = false; this.held.clear(); this.touchMove = { x: 0, y: 0 }; }
  private device(d: 'keyboard' | 'touch' | 'gamepad') { if (game.get().input !== d) game.set({ input: d }); }

  // Called by the on-screen controls.
  touchStick(x: number, y: number) { this.device('touch'); this.touchMove = { x, y }; }
  touchLook(dx: number, dy: number) { this.device('touch'); const s = settings.get().touchSens * 0.0042; this.look.x += dx * s; this.look.y += dy * s; }
  touchAct(a: Action) { this.device('touch'); this.onAction?.(a); }
  toggleAim() { this.device('touch'); this.touchAim = !this.touchAim; }
  setTouchAim(v: boolean) { this.touchAim = v; this.toggled = v && this.toggled; }
  touchFire(v: boolean) { if (v) { this.held.add('touch'); this.touchAct('fire'); } else this.held.delete('touch'); }
  touchHold(v: boolean) { this.touchBreath = v; }
  haptic(ms: number | number[]) { if (!settings.get().haptics) return; if (game.get().input === 'touch') navigator.vibrate?.(ms); else if (game.get().input === 'gamepad') { const p = pads()[0]; void (p as unknown as { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } })?.vibrationActuator?.playEffect('dual-rumble', { duration: 90, strongMagnitude: 0.5, weakMagnitude: 0.7 }).catch(() => {}); } }

  async enableGyro(on: boolean): Promise<boolean> {
    window.removeEventListener('deviceorientation', this.orient); this.gyro = null; if (!on) return true;
    const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined; if (!D) return false;
    try { if (D.requestPermission && (await D.requestPermission()) !== 'granted') return false; } catch { return false; }
    window.addEventListener('deviceorientation', this.orient); return true;
  }
  private orient = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null || e.alpha === null) return; const land = (screen.orientation?.angle ?? 0) % 180 !== 0;
    const a = e.alpha, b = land ? e.gamma : e.beta;
    if (this.gyro && this.captureWanted()) { let da = a - this.gyro.a; if (da > 180) da -= 360; if (da < -180) da += 360; const db = b - this.gyro.b; if (Math.abs(da) < 15 && Math.abs(db) < 15) { this.look.x -= da * 0.0175; this.look.y -= db * 0.0175 * (land && (screen.orientation?.angle ?? 0) === 90 ? -1 : 1); } } this.gyro = { a, b };
  };

  /** Once per frame, before the game reads the intents. */
  poll(dt: number) {
    const k = settings.get().keys, d = (a: KeyAction) => (this.keys.has(k[a]) ? 1 : 0); let x = d('right') - d('left'), y = d('forward') - d('back'); let aim = this.mouseAim || this.toggled || this.touchAim, breath = !!d('breath') || this.touchBreath;
    x += this.touchMove.x; y += this.touchMove.y;
    const pad = pads()[0];
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86), lx = dz(pad.axes[0] ?? 0), ly = dz(pad.axes[1] ?? 0), rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0), b = pad.buttons.map((q) => q.pressed || q.value > 0.5);
      if (lx || ly || rx || ry || b.some(Boolean)) this.device('gamepad');
      x += lx; y -= ly; const s = settings.get().padSens * 2.4 * dt; this.look.x += rx * Math.abs(rx) * s; this.look.y += ry * Math.abs(ry) * s; aim ||= !!b[6]; breath ||= !!b[4];
      const m: [number, Action][] = [[7, 'fire'], [2, 'reload'], [1, 'stance'], [3, 'inspect'], [0, 'interact'], [14, 'meter'], [12, 'range'], [15, 'chrono'], [5, 'zoomIn'], [13, 'zoomOut'], [9, 'pause'], [8, 'hud'], [11, 'swap']]; if (b[7]) this.held.add('pad'); else this.held.delete('pad');
      for (const [i, a] of m) if (b[i] && !this.padPrev[i]) this.onAction?.(a); this.padPrev = b;
    } else this.held.delete('pad');
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.move = { x, y }; this.aim = aim; this.breath = breath;
  }
  takeLook() { const l = this.look; this.look = { x: 0, y: 0 }; if (settings.get().invertY) l.y = -l.y; return l; }
  dispose() { for (const f of this.off) f(); }
}
