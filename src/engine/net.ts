/**
 * Tiny neural net (12 -> 12 tanh -> 1) predicting what the Kalman + fatigue model misses, in ability points / 10.
 * It is PRETRAINED ON SIMULATED PEOPLE (scripts/train-net.ts) and then personalised on the user's own sets.
 * Its output is bounded, so it can only nudge the estimate.
 */
import type { NetState, ReplayRow } from '../types';
import { clamp } from './ability';
import pretrained from './net-weights.json';

export const FEATURE_NAMES = [
  'sinHour', 'cosHour', 'logDaysSince', 'sessionsToday', 'minutes', 'energy',
  'fatigue', 'setsToday', 'setIndex', 'gap', 'isHold', 'bias',
] as const;

export interface FeatureInput {
  now: number; daysSince: number; sessionsToday: number; minutes: number; energy: number;
  /** 0..100 */ fatigue: number; setsToday: number; setIndex: number;
  /** ability minus exercise level */ gap: number; isHold: boolean;
}

export function defaultFeatures(i: Partial<FeatureInput> = {}): number[] {
  const now = i.now ?? 0;
  const d = new Date(now);
  const h = ((d.getHours() + d.getMinutes() / 60) / 24) * 2 * Math.PI;
  return [
    Math.sin(h), Math.cos(h),
    Math.log1p(clamp(i.daysSince ?? 2, 0, 60)) / 3,
    (i.sessionsToday ?? 0) / 3,
    (i.minutes ?? 15) / 60,
    ((i.energy ?? 3) - 3) / 2,
    (i.fatigue ?? 0) / 100,
    (i.setsToday ?? 0) / 20,
    (i.setIndex ?? 0) / 5,
    clamp((i.gap ?? 0) / 30, -1, 1),
    i.isHold ? 1 : 0,
    1,
  ];
}

export const SIZES = [12, 12, 1];

export function randomNet(seed = 7): NetState {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; };
  const [n, h] = SIZES;
  return {
    sizes: [...SIZES],
    w: [Array.from({ length: n * h }, () => r() * 0.3), Array.from({ length: h }, () => r() * 0.2)],
    b: [Array.from({ length: h }, () => r() * 0.1), [0]],
    seen: 0,
    err: 0,
  };
}

export function freshNet(): NetState {
  const p = pretrained as { w: number[][]; b: number[][] };
  return { sizes: [...SIZES], w: p.w.map((a) => [...a]), b: p.b.map((a) => [...a]), seen: 0, err: 0 };
}

export function forward(net: NetState, x: number[]): { y: number; h: number[] } {
  const [n, m] = net.sizes;
  const h: number[] = new Array(m);
  let y = net.b[1][0];
  for (let j = 0; j < m; j++) {
    let s = net.b[0][j];
    for (let i = 0; i < n; i++) s += net.w[0][j * n + i] * x[i];
    h[j] = Math.tanh(s);
    y += net.w[1][j] * h[j];
  }
  return { y, h };
}

/** Offset in ability points, bounded to +-8. Zero if the features do not fit the net. */
export function netOffset(net: NetState, x: number[] | undefined): number {
  if (!x || x.length !== net.sizes[0]) return 0;
  const y = forward(net, x).y * 10;
  return Number.isFinite(y) ? clamp(y, -8, 8) : 0;
}

/** One SGD step with L2 and gradient clipping. Mutates `net`. */
export function sgd(net: NetState, row: ReplayRow, lr: number, l2 = 1e-4): void {
  const [n, m] = net.sizes;
  const { y, h } = forward(net, row.x);
  const g = clamp(y - row.y, -1, 1);
  for (let j = 0; j < m; j++) {
    const gh = g * net.w[1][j] * (1 - h[j] * h[j]);
    net.w[1][j] -= lr * (g * h[j] + l2 * net.w[1][j]);
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      net.w[0][k] -= lr * (gh * row.x[i] + l2 * net.w[0][k]);
    }
    net.b[0][j] -= lr * gh;
  }
  net.b[1][0] -= lr * g;
}

export const REPLAY = 64;

/** Immutable online update: the new set plus a few remembered ones. */
export function learn(net: NetState, replay: ReplayRow[], row: ReplayRow): { net: NetState; replay: ReplayRow[] } {
  const next: NetState = { ...net, w: net.w.map((a) => [...a]), b: net.b.map((a) => [...a]) };
  const miss = Math.abs(netOffset(net, row.x) - row.y * 10);
  next.err = net.seen === 0 ? miss : net.err * 0.9 + miss * 0.1;
  next.seen = net.seen + 1;
  const buf = [...replay, row].slice(-REPLAY);
  sgd(next, row, 0.03);
  for (let i = 0; i < Math.min(12, buf.length); i++) sgd(next, buf[(net.seen * 7 + i * 11) % buf.length], 0.02);
  return { net: next, replay: buf };
}

