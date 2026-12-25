/** What to do with the rest of a lesson after "it hurts". What each kind of pain takes away is in spots.ts. */
import { EX } from '../data/exercises';
import type { BrainState, PainNote, PlanRequest, Profile, SessionLog, SessionPlan, SessionStep } from '../types';
import { planSeconds, swapStep } from './planner';
import { loads, nerveSpots, painDetail, tooMuch } from './spots';

export { painState, type PainState } from './spots';

const SLOWER = 'Go slower and stay pain free';

/** Fewer reps and a longer rest. Never more than was asked. */
function lighter(s: SessionStep, share: number, rest: number): SessionStep {
  const target = Math.min(s.target, Math.max(s.unit === 'sec' ? 5 : 1, Math.round(s.target * share)));
  return { ...s, target, restSec: Math.min(180, s.restSec + rest), tip: SLOWER, reason: 'Easing off for that spot' };
}

/** Rework the rest of a running session after "it hurts" at step `index`. `profile` already holds the note. */
export function applyPain(
  brain: BrainState, profile: Profile, plan: SessionPlan, index: number, note: PainNote, req: PlanRequest, sessions: SessionLog[] = [],
): SessionPlan {
  const cur = plan.steps[index];
  if (!cur || !EX[cur.exerciseId]) return plan;
  const done = plan.steps.slice(0, index), rest = plan.steps.slice(index);
  const make = (steps: SessionStep[]): SessionPlan => ({ ...plan, steps, estSeconds: planSeconds(steps) });
  const on = (s: SessionStep): boolean => loads(EX[s.exerciseId]).includes(note.spot);

  // popped, twisted or knocked: the lesson is over
  if (note.kind === 'injury') return make(done);
  // a burn is ordinary: nothing is taken out
  if (note.kind === 'burn') return make([...done, ...rest.map((s) => (on(s) ? lighter(s, 0.75, 30) : s))]);
  if (note.kind === 'sharp' || note.kind === 'nerve') {
    const out = new Set([...painDetail(profile, note.t).avoid, note.spot, ...(note.kind === 'nerve' ? nerveSpots(note.spot) : [])]);
    // no "one more try": the move that did it goes, listed for that spot or not
    return make([...done, ...rest.filter((s) => s.exerciseId !== cur.exerciseId && !loads(EX[s.exerciseId]).some((x) => out.has(x)))]);
  }
  // stiff, or the same old ache: still trained, gently
  if (note.level >= 3) {
    const d = painDetail(profile, note.t);
    const left = rest.filter((s) => s.exerciseId !== cur.exerciseId && !tooMuch(EX[s.exerciseId], note.spot, d, req.equipment));
    return make([...done, ...left.map((s) => (on(s) ? lighter(s, 0.75, 15) : s))]);
  }
  if (note.level === 1) return make([...done, ...rest.map((s) => (on(s) ? lighter(s, 0.85, 10) : s))]);
  // medium: an easier version where there is one, otherwise clearly fewer
  let next = plan;
  for (const id of new Set(rest.filter(on).map((s) => s.exerciseId))) {
    const i = next.steps.findIndex((s, k) => k >= index && s.exerciseId === id);
    if (i < 0) continue;
    const swapped = swapStep(brain, profile, next, i, 'hard', req, sessions);
    const changed = swapped.steps[i].exerciseId !== id;
    next = make(swapped.steps.map((s, k) => {
      if (k < index) return s;
      if (s.exerciseId === id) return lighter(s, 0.6, 15);
      return changed && next.steps[k].exerciseId === id ? { ...s, tip: SLOWER } : s;
    }));
  }
  return next;
}
