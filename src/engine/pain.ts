/** Which spots are left alone and which are trained gently. STUB: the signatures are the contract. */
import type { BrainState, PainNote, PlanRequest, Profile, SessionPlan, SoreSpot } from '../types';

export interface PainState { avoid: SoreSpot[]; gentle: SoreSpot[] }

export function painState(profile: Profile, _now: number): PainState {
  return { avoid: profile.sore, gentle: [] };
}

/** Rework the rest of a running session after "it hurts" at step `index`. */
export function applyPain(_brain: BrainState, _profile: Profile, plan: SessionPlan, _index: number, _note: PainNote, _req: PlanRequest): SessionPlan {
  return plan;
}
