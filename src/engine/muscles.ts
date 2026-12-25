/** Per-muscle strength and stamina. STUB: the signatures are the contract. */
import type { BrainState, Exercise, Muscle, MuscleScore, Profile } from '../types';
import { MUSCLES } from '../types';

/** Every muscle's current scores, derived from the movement abilities when not yet measured. */
export function muscleScores(_brain: BrainState, now: number): Record<Muscle, MuscleScore> {
  return Object.fromEntries(MUSCLES.map((m) => [m, { strength: 0, stamina: 0, sd: 20, t: now }])) as Record<Muscle, MuscleScore>;
}

/** The "getting to know you" moves for this person: camera-checkable, safe for their sore spots and gear. */
export function assessmentTests(_profile: Profile): Exercise[] {
  return [];
}

/** Fold one assessment result (reps to failure, or seconds held) into the scores. */
export function applyTest(brain: BrainState, _exerciseId: string, _value: number, _now: number): BrainState {
  return brain;
}
