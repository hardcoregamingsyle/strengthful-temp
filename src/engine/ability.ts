/** Ability, fatigue and detraining maths. All constants here are heuristics, not measured physiology. */
import { EX } from '../data/exercises';
import { MUSCLES, PATTERNS } from '../types';
import type { BrainState, Exercise, Muscle, Pattern } from '../types';

export const K = 14;
export const DAY = 86400000;
export const HOUR = 3600000;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const baseOf = (e: Exercise): number => e.base ?? (e.mode === 'hold' ? 20 : 8);
export const repsAt = (e: Exercise, ability: number): number => baseOf(e) * Math.exp((ability - e.level) / K);
export const abilityFrom = (e: Exercise, repsAtFailure: number): number =>
  e.level + K * Math.log(Math.max(0.5, repsAtFailure) / baseOf(e));

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SLOW: Muscle[] = ['chest', 'upperBack', 'lats', 'lowerBack', 'glutes', 'quads', 'hamstrings'];
export const halfLifeH = (m: Muscle): number => (m === 'heart' ? 12 : SLOW.includes(m) ? 30 : 18);

export const PATTERN_MUSCLES: Record<Pattern, Partial<Record<Muscle, number>>> = {
  push: { chest: 1, triceps: 0.7, shoulders: 0.6 },
  pull: { lats: 1, upperBack: 0.8, biceps: 0.7, forearms: 0.4 },
  legs: { quads: 1, glutes: 0.9, hamstrings: 0.6 },
  core: { abs: 1, obliques: 0.6 },
  posture: { upperBack: 0.8, lowerBack: 0.6, neck: 0.3 },
  engine: { heart: 1, calves: 0.3, quads: 0.3 },
};

/** Mean ability, slowly detraining after 14 idle days, never below 75 percent of the estimate. */
export function abilityNow(brain: BrainState, pattern: Pattern, now: number): number {
  const a = brain.ability[pattern];
  const idle = Math.max(0, (now - a.t) / DAY - 14);
  return a.mean * (1 - Math.min(0.25, idle * 0.004));
}

/** Fatigue stamped more than a day ahead means the phone's date was wrong then: it must not stick forever. */
export const clockWasWrong = (brain: BrainState, now: number): boolean => brain.fatigueT - now > DAY;

export function fatigueNow(brain: BrainState, now: number): Record<Muscle, number> {
  const h = clockWasWrong(brain, now) ? Infinity : Math.max(0, (now - brain.fatigueT) / HOUR);
  const out = {} as Record<Muscle, number>;
  for (const m of MUSCLES) out[m] = clamp((brain.fatigue[m] || 0) * Math.pow(0.5, h / halfLifeH(m)), 0, 100);
  return out;
}

export function weightedFatigue(f: Record<Muscle, number>, muscles: Partial<Record<Muscle, number>>): number {
  let s = 0, w = 0;
  for (const [m, v] of Object.entries(muscles) as [Muscle, number][]) { s += f[m] * v; w += v; }
  return w ? s / w : 0;
}

/** Fatigue costs up to 12 ability points. */
export const penalty = (wf: number): number => 12 * Math.min(1, wf / 80);

export function readiness(brain: BrainState, now: number): Record<Pattern, number> {
  const f = fatigueNow(brain, now);
  const out = {} as Record<Pattern, number>;
  for (const p of PATTERNS) out[p] = Math.round(clamp(100 - weightedFatigue(f, PATTERN_MUSCLES[p]) * 1.25, 0, 100));
  return out;
}

export const exerciseById = (id: string): Exercise | undefined => EX[id];
