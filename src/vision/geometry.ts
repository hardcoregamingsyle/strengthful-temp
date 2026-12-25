import type { Landmark } from '../types';

export interface P { x: number; y: number }

export const LM = {
  nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32,
} as const;

export interface Side { ear: P; sh: P; el: P; wr: P; hip: P; kn: P; an: P; heel: P; toe: P }
export const SIDE_IDX: Record<'l' | 'r', Record<keyof Side, number>> = {
  l: { ear: 7, sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27, heel: 29, toe: 31 },
  r: { ear: 8, sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28, heel: 30, toe: 32 },
};

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Angle at b in degrees, 0..180. */
export function angle(a: P, b: P, c: P): number {
  const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y;
  const n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (n < 1e-9) return 180;
  return (Math.acos(clamp((ux * vx + uy * vy) / n, -1, 1)) * 180) / Math.PI;
}
/** Degrees between the segment a-b and vertical, 0..90. */
export const fromVertical = (a: P, b: P) => (Math.atan2(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 180) / Math.PI;
export const fromHorizontal = (a: P, b: P) => 90 - fromVertical(a, b);

/** How far m sits below (positive) the straight line a-b, in the same units. */
export function belowLine(a: P, m: P, b: P): number {
  const dx = b.x - a.x;
  const k = Math.abs(dx) < 1e-6 ? 0.5 : clamp((m.x - a.x) / dx, 0, 1);
  return m.y - (a.y + (b.y - a.y) * k);
}

/** Aspect-corrected points (units of frame height). */
export const toPoints = (lm: Landmark[], aspect: number): P[] => lm.map((l) => ({ x: l.x * aspect, y: l.y }));
