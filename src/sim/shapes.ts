/** Target face geometry and scoring. All targets are flat, non-living shapes. */
export type Shape =
  | { kind: 'circle'; r: number }
  | { kind: 'rect'; w: number; h: number }
  | { kind: 'poly'; r: number; sides: number; turn: number };

export function insideShape(s: Shape, x: number, y: number): boolean {
  switch (s.kind) {
    case 'circle': return x * x + y * y <= s.r * s.r;
    case 'rect': return Math.abs(x) <= s.w / 2 && Math.abs(y) <= s.h / 2;
    case 'poly': {
      const inner = s.r * Math.cos(Math.PI / s.sides), step = (Math.PI * 2) / s.sides;
      for (let i = 0; i < s.sides; i++) {
        const a = s.turn + (i + 0.5) * step;
        if (x * Math.cos(a) + y * Math.sin(a) > inner) return false;
      }
      return true;
    }
  }
}

/** Ten-ring scoring. Returns 0 outside the last ring, 10 in the centre. */
export function ringScore(radius: number, outer: number): number {
  if (radius > outer) return 0;
  return Math.min(10, Math.floor((1 - radius / outer) * 10) + 1);
}
export const isInnerTen = (radius: number, outer: number) => radius <= outer * 0.05;
