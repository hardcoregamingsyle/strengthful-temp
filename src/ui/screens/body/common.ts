import type { Equipment, Muscle, Pattern } from '../../../types';
import { PATTERNS } from '../../../types';
import { PATTERN_MUSCLES } from '../../../engine/ability';

export const GEAR: Record<Equipment, string> = {
  bar: 'a pull-up bar', chair: 'a chair', wall: 'a wall', table: 'a sturdy table', band: 'a band', dumbbell: 'a dumbbell', backpack: 'a backpack',
};

/** How able a muscle is: the abilities of the patterns that train it, weighted by how much. 0..100 */
export function muscleAbility(m: Muscle, ab: Record<Pattern, number>): number {
  let sum = 0, w = 0;
  for (const p of PATTERNS) { const k = PATTERN_MUSCLES[p][m] ?? 0; sum += k * ab[p]; w += k; }
  return w ? sum / w : 0;
}

/** Same weights as engine.strengthScore, for past snapshots. */
export const scoreOf = (a: Record<Pattern, number>) =>
  0.2 * a.push + 0.2 * a.pull + 0.2 * a.legs + 0.18 * a.core + 0.12 * a.posture + 0.1 * a.engine;

export const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
