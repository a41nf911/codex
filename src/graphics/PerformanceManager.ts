import type { AbstractEngine } from '../engine/babylon';
import { settings } from '../core/settings';
import { PRESET_ORDER, PRESETS, type PresetName, type QualitySettings } from './quality';
import { clamp } from '../core/math';
import { mobile } from '../core/device';

/** Watches frame time, scales render resolution, and lowers the preset if that is not enough. */
export class PerformanceManager {
  scale = 1; ms = 16; private slow = 0; private fast = 0; private hold = 3; private last = 0;
  constructor(private engine: AbstractEngine, private onDowngrade: (p: PresetName) => void) {}
  target() { const s = settings.get(); return s.fpsLimit || (s.batterySaver ? 30 : 60); }
  /** Returns false when this frame should be skipped to honour the frame limit. */
  gate(now: number): boolean { const s = settings.get(), lim = s.batterySaver ? 30 : s.fpsLimit; if (!lim) return true; if (now - this.last < 1000 / lim - 1.5) return false; this.last = now; return true; }
  applyScale(q: QualitySettings) { const cap = settings.get().batterySaver ? Math.min(q.maxPixelRatio, 1) : q.maxPixelRatio; const r = Math.min(window.devicePixelRatio || 1, cap) * this.scale; this.engine.setHardwareScalingLevel(1 / Math.max(0.35, r)); }
  frame(dtMs: number, q: QualitySettings) {
    this.ms += (clamp(dtMs, 1, 250) - this.ms) * 0.06; if (this.hold > 0) { this.hold -= dtMs / 1000; return; } if (!settings.get().dynamicResolution) return;
    const goal = 1000 / this.target(); if (this.ms > goal * 1.18) { this.slow += dtMs; this.fast = 0; } else if (this.ms < goal * 1.03) { this.fast += dtMs; this.slow = 0; } else this.slow = this.fast = 0;
    if (this.slow > 900) { this.slow = 0; this.hold = 0.6; if (this.scale > 0.62) { this.scale = Math.max(0.6, this.scale * (mobile ? 0.77 : 0.88)); this.applyScale(q); } else if (settings.get().quality === 'auto') { const i = PRESET_ORDER.indexOf(q.name); if (i > 0) { this.scale = 0.85; this.hold = 4; this.onDowngrade(PRESET_ORDER[i - 1]!); } } }
    // Raise again slowly so the picture does not pulse. Phones never do: each new canvas size costs memory in some browsers.
    if (!mobile && this.fast > 6000 && this.scale < 1) { this.fast = 0; this.scale = Math.min(1, this.scale * 1.08); this.applyScale(q); this.hold = 1; }
  }
  static preset(n: PresetName) { return PRESETS[n]; }
}
