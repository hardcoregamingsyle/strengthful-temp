/**
 * Which neck moves a person may do, and when. Only the measured neck score picks them.
 * Never to failure, a new step starts at half the sets, at most 3 days a week with a day between.
 */
import { EX, EXERCISES } from '../data/exercises';
import type { BrainState, Exercise, Profile } from '../types';
import { DAY, dayKey } from './ability';
import { muscleScores, neckMeasured, neckMemory } from './muscles';
import { painDetail, permitted } from './spots';

/** The steps, gentlest first. The head-lift check is not one of them: it is never part of a lesson. */
export const NECK_STEPS: Exercise[] = EXERCISES.filter((e) => e.role === 'neck' && e.id !== 'neck-test').sort((a, b) => (a.minNeck ?? 0) - (b.minNeck ?? 0));

/** Steps open today. Before the check, or before the neck questions, only the hand press (and the chin tuck). */
export function neckChoices(brain: BrainState, profile: Profile, now: number): Exercise[] {
  const pain = painDetail(profile, now);
  if (profile.neckClear === false || pain.avoid.has('neck')) return [];
  const open = profile.neckClear === true && neckMeasured(brain);
  const score = muscleScores(brain, now).neck.strength;
  const steps = NECK_STEPS.filter((e) => (!e.minNeck || (open && score >= e.minNeck)) && permitted(e, pain, profile.equipment));
  // after a sharp pain or a knock it comes back at the easiest step, even when that one is out for another reason
  if (pain.recovering.has('neck')) return steps.filter((e) => !e.minNeck);
  // a stiff or aching neck is still trained, one step easier than what its strength has opened
  return pain.aching.has('neck') && steps.length > 1 ? steps.slice(0, -1) : steps;
}

/** The day key `n` days before `now`. */
const before = (now: number, n: number): string => {
  const d = new Date(now);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12).getTime());
};

/** May today carry neck work: none yet today or yesterday, and fewer than `perWeek` of the last 6 days. */
export function neckDayOk(brain: BrainState, now: number, perWeek = 3): boolean {
  const { days } = neckMemory(brain);
  if (days.includes(before(now, 0)) || days.includes(before(now, 1))) return false;
  return [1, 2, 3, 4, 5, 6].filter((n) => days.includes(before(now, n))).length < Math.min(3, perWeek);
}

/** A new step is done at half the sets for its first week. */
export function neckFirstWeek(brain: BrainState, exerciseId: string, now: number): boolean {
  const first = neckMemory(brain).first[exerciseId];
  return !(first !== undefined && now - first >= 7 * DAY);
}

/** Time to check again: every four weeks. */
export function neckRetestDue(brain: BrainState, now: number): boolean {
  const { tests } = neckMemory(brain);
  return tests.length > 0 && now - tests[tests.length - 1].t >= 28 * DAY;
}

/** Chin tucks: 5 until the neck check says more is fine. */
export function chinReps(brain: BrainState, now: number): number {
  const score = neckMeasured(brain) ? muscleScores(brain, now).neck.strength : 0;
  return Math.min(EX['chin-tuck'].base ?? 10, score >= 35 ? 10 : score >= 20 ? 8 : 5);
}
