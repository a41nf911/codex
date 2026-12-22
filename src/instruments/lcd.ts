export type Ctx = CanvasRenderingContext2D;
const SEG: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', E: 'afged', r: 'eg', o: 'cdeg', L: 'fed', n: 'ceg', ' ': '' };
/** Seven-segment digits, slanted like a real instrument. Returns the width drawn. */
export function seg7(c: Ctx, text: string, x: number, y: number, h: number, ink: string, ghost: string | null = null, align: 'left' | 'right' | 'center' = 'left'): number {
  const w = h * 0.52, gap = h * 0.17, t = h * 0.105, chars = [...text]; const width = chars.reduce((s, ch) => s + (ch === '.' || ch === ':' ? t * 1.8 : w + gap), 0) - gap;
  c.save(); c.translate(x - (align === 'right' ? width : align === 'center' ? width / 2 : 0), y); c.transform(1, 0, -0.09, 1, h * 0.09, 0);
  const H = (px: number, py: number) => { c.beginPath(); c.moveTo(px + t * 0.6, py); c.lineTo(px + t * 1.1, py - t / 2); c.lineTo(px + w - t * 1.1, py - t / 2); c.lineTo(px + w - t * 0.6, py); c.lineTo(px + w - t * 1.1, py + t / 2); c.lineTo(px + t * 1.1, py + t / 2); c.fill(); };
  const V = (px: number, py: number) => { const l = h / 2; c.beginPath(); c.moveTo(px, py + t * 0.6); c.lineTo(px + t / 2, py + t * 1.1); c.lineTo(px + t / 2, py + l - t * 1.1); c.lineTo(px, py + l - t * 0.6); c.lineTo(px - t / 2, py + l - t * 1.1); c.lineTo(px - t / 2, py + t * 1.1); c.fill(); };
  let px = 0;
  for (const ch of chars) {
    if (ch === '.') { c.fillStyle = ink; c.fillRect(px, h - t, t, t); px += t * 1.8; continue; }
    if (ch === ':') { c.fillStyle = ink; c.fillRect(px, h * 0.3, t, t); c.fillRect(px, h * 0.65, t, t); px += t * 1.8; continue; }
    for (const [pass, col] of [['abcdefg', ghost], [SEG[ch] ?? '', ink]] as const) { if (!col) continue; c.fillStyle = col; for (const s of pass) { if (s === 'a') H(px, 0); if (s === 'g') H(px, h / 2); if (s === 'd') H(px, h); if (s === 'f') V(px, 0); if (s === 'b') V(px + w, 0); if (s === 'e') V(px, h / 2); if (s === 'c') V(px + w, h / 2); } }
    px += w + gap;
  }
  c.restore(); return width;
}
export const INK = '#16201c';
export function lcdBase(c: Ctx, w: number, h: number, on: boolean) { c.fillStyle = on ? '#a9b7a3' : '#8c9789'; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.1)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
export function label(c: Ctx, t: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left', ink = INK) { c.fillStyle = ink; c.font = `600 ${size}px "IBM Plex Sans Arabic", sans-serif`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(t, x, y); }
export function battery(c: Ctx, x: number, y: number, level: number) { c.strokeStyle = INK; c.lineWidth = 3; c.strokeRect(x, y, 44, 20); c.fillStyle = INK; c.fillRect(x + 44, y + 6, 5, 8); c.fillRect(x + 4, y + 4, 36 * level, 12); }
export function graph(c: Ctx, v: number[], x: number, y: number, w: number, h: number, digits = 0) {
  c.strokeStyle = 'rgba(22,32,28,.35)'; c.lineWidth = 2; for (let i = 0; i <= 3; i++) { c.beginPath(); c.moveTo(x, y + (h * i) / 3); c.lineTo(x + w, y + (h * i) / 3); c.stroke(); }
  if (v.length < 2) return; let lo = Math.min(...v), hi = Math.max(...v); const pad = Math.max((hi - lo) * 0.12, 0.05); lo -= pad; hi += pad;
  c.strokeStyle = INK; c.lineWidth = 5; c.lineJoin = 'round'; c.beginPath(); v.forEach((a, i) => { const px = x + (w * i) / (v.length - 1), py = y + h - ((a - lo) / (hi - lo)) * h; if (i) c.lineTo(px, py); else c.moveTo(px, py); }); c.stroke();
  label(c, hi.toFixed(digits), x + w + 8, y + 18, 22); label(c, lo.toFixed(digits), x + w + 8, y + h, 22);
}
