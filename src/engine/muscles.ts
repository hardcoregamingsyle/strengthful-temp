/**
 * Per-muscle strength and stamina, on the same 0..100 scale as exercise levels.
 * All constants here are heuristics, not measured physiology.
 */
import { EX } from '../data/exercises';
import { MUSCLES, PATTERNS } from '../types';
import type { ActivityKind, Assessment, BrainState, Exercise, Muscle, MuscleScore, Profile, SetLog } from '../types';
import { abilityFrom, abilityNow, baseOf, clamp, DAY, K, PATTERN_MUSCLES } from './ability';

type Scores = Record<Muscle, MuscleScore>;

export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Only the camera really proves work. A move the camera cannot check gets half trust. */
export const trustOf = (e: Exercise, source: SetLog['source']): number => (!e.camera ? 0.5 : source === 'camera' ? 1 : 0.3);

/**
 * Two limits on unchecked work, because a per-set limit alone lets weeks of claims climb to the top.
 * A claim of more than double the move's base counts as double. And where the camera was there but not used,
 * a score grows by at most `trust` points for each day since it last moved (about what honest training gives).
 */
export const claimed = (trust: number, reps: number, base: number): number => (trust < 1 ? Math.min(reps, base * 2) : reps);
export const claimRoom = (trust: number, days: number): number => (trust < 0.5 ? trust * Math.min(7, Math.max(0, days)) : Infinity);

const idleDays = (t: number, now: number): number => (t > 0 && finite(now) ? Math.max(0, (now - t) / DAY) : 0);

/** Read from the movement abilities until the muscle has a score of its own. */
function guess(brain: BrainState, m: Muscle): MuscleScore {
  let s = 0, w = 0, t = 0;
  for (const p of PATTERNS) {
    const k = m === 'calves' && p === 'legs' ? 0.7 : PATTERN_MUSCLES[p][m] ?? 0;
    const a = brain.ability?.[p];
    if (!k || !a || !finite(a.mean)) continue;
    s += k * a.mean;
    w += k;
    if (finite(a.t)) t = Math.max(t, a.t);
  }
  const v = w ? clamp(s / w, 0, 100) : 10;
  return { strength: v, stamina: v, sd: 16, t };
}

/** As saved (no detraining), with gaps and junk filled in. */
function saved(brain: BrainState): Scores {
  return Object.fromEntries(MUSCLES.map((m) => {
    const x = brain.muscles?.[m];
    if (!x || !finite(x.strength) || !finite(x.stamina)) return [m, guess(brain, m)];
    return [m, {
      strength: clamp(x.strength, 0, 100), stamina: clamp(x.stamina, 0, 100),
      sd: finite(x.sd) ? clamp(x.sd, 3, 30) : 16, t: finite(x.t) ? x.t : 0,
    }];
  })) as Scores;
}

/** Every muscle's current scores, derived from the movement abilities when not yet measured. */
export function muscleScores(brain: BrainState, now: number): Scores {
  const out = saved(brain);
  for (const m of MUSCLES) {
    // same gentle detraining as the movement abilities
    const f = 1 - Math.min(0.25, Math.max(0, idleDays(out[m].t, now) - 14) * 0.004);
    out[m] = { ...out[m], strength: out[m].strength * f, stamina: out[m].stamina * f };
  }
  return out;
}

export interface Evidence {
  /** reps (or seconds) this work suggests the person has in them */
  reps: number;
  /** how noisy that number is, ability points */
  sd: number;
  trust: number;
  /** they stopped because they had to, so it may also lower a score */
  failed: boolean;
  /** it only shows "at least this much" */
  floor: boolean;
  /** biggest change one piece of work may make */
  cap: number;
  /** training work (not a one-off test): unchecked gains are also limited over time */
  paced?: boolean;
}

/** Tell every muscle in a move about it: the main muscle hears it loudly, a helper barely. */
export function muscleEvidence(brain: BrainState, e: Exercise, ev: Evidence, now: number): Scores {
  const out = saved(brain);
  if (!finite(ev.reps) || !finite(now)) return out;
  const cur = muscleScores(brain, now);
  const ratio = claimed(ev.trust, clamp(ev.reps, 0.5, baseOf(e) * 8), baseOf(e)) / baseOf(e);
  // Strength shows in how hard the variation is; past double the base, more reps say nothing new about it.
  // Stamina shows in how long it lasts.
  const strength = clamp(e.level + K * Math.log(Math.min(ratio, 2)), 0, 100);
  const stamina = clamp(e.level + 24 * Math.log(ratio), 0, 100);
  const top = Math.max(...Object.values(e.muscles));
  for (const [m, share] of Object.entries(e.muscles) as [Muscle, number][]) {
    if (!(share > 0)) continue;
    const c = cur[m], rel = share / top, weight = rel * rel * (0.5 + 0.5 * top);
    const v = c.sd * c.sd + idleDays(c.t, now) * 0.8 + 1;
    const gain = v / (v + ev.sd * ev.sd);
    const toward = (prior: number, y: number, atLeast: boolean): number => {
      let d = y - prior;
      // only a main muscle, truly tested, can go down
      if (d < 0 && (rel < 0.7 || atLeast || (!ev.failed && e.level < prior - 8))) return prior;
      if (d > 0 && ev.trust < 1) d = Math.min(d, 6);
      const step = clamp(gain * d, -ev.cap, ev.cap) * weight * (d > 0 ? ev.trust : 1);
      return clamp(prior + (ev.paced ? Math.min(step, claimRoom(ev.trust, idleDays(c.t, now))) : step), 0, 100);
    };
    out[m] = {
      strength: toward(c.strength, strength, ev.floor || ratio >= 2 || e.role === 'cardio'),
      stamina: toward(c.stamina, stamina, ev.floor || ratio >= 3),
      sd: Math.max(3, Math.sqrt(v * (1 - gain * weight * ev.trust))),
      t: now,
    };
  }
  return out;
}

/** Sign-up answers, muscle by muscle. */
export function initMuscles(brain: BrainState, a: Assessment, now: number): Scores {
  const tests: [string, number | null][] = [
    [a.pushupKind === 'wall' ? 'pushup-wall' : a.pushupKind === 'knee' ? 'pushup-knee' : 'pushup', a.pushups],
    ['squat', a.squats], ['plank', a.plankSec], ['pullup', a.pullups || null], ['hang', a.hangSec],
  ];
  let muscles = saved(brain);
  for (const [id, n] of tests) {
    if (finite(n)) muscles = muscleEvidence({ ...brain, muscles }, EX[id], { reps: n, sd: 6, trust: 1, failed: true, floor: false, cap: 20 }, now);
  }
  return muscles;
}

/** How much each way of getting around asks of each muscle. */
const LEGWORK: Record<ActivityKind, Partial<Record<Muscle, number>>> = {
  walk: { heart: 1, calves: 0.5, quads: 0.3, hamstrings: 0.2, glutes: 0.2 },
  hike: { heart: 1, calves: 0.7, quads: 0.7, hamstrings: 0.4, glutes: 0.7 },
  cycle: { heart: 1, calves: 0.4, quads: 0.9, hamstrings: 0.3, glutes: 0.5 },
  jog: { heart: 1, calves: 0.8, quads: 0.6, hamstrings: 0.5, glutes: 0.4 },
  run: { heart: 1, calves: 0.8, quads: 0.6, hamstrings: 0.6, glutes: 0.5 },
};

/** Moving builds stamina in the heart and legs, up to what that kind of moving can give. Strength is untouched. */
export function muscleMove(brain: BrainState, kind: ActivityKind, step: number, cap: number, now: number): Scores {
  const out = saved(brain), cur = muscleScores(brain, now);
  for (const [m, w] of Object.entries(LEGWORK[kind]) as [Muscle, number][]) {
    const c = cur[m];
    out[m] = { ...c, stamina: c.stamina < cap ? Math.min(cap, c.stamina + step * w) : c.stamina, t: now };
  }
  return out;
}

/** Sign-up already tests push-up, squat, plank, pull-up and dead hang, so none of those repeat. */
const TESTABLE = [
  'bridge', 'calf-raise', 'prone-pulldown', 'side-plank', 'wall-angel', 'dip-chair', 'row-table', 'row-backpack',
  'lunge', 'wall-sit', 'leg-raise', 'superman', 'bird-dog', 'crunch', 'hinge', 'climbers', 'burpee-step', 'march',
];

/** The "getting to know you" moves for this person: camera-checkable, safe for their sore spots and gear. */
export function assessmentTests(profile: Profile): Exercise[] {
  const gentle = !(profile.age >= 16 && profile.age <= 60);
  const pool = TESTABLE.map((id) => EX[id]).filter((e) => e.camera && !e.noisy && e.level <= (gentle ? 30 : 38)
    && e.equipment.every((q) => profile.equipment.includes(q))
    && !(e.avoidIf ?? []).some((s) => profile.sore.includes(s)));
  const seen: Partial<Record<Muscle, number>> = {};
  const signup = ['pushup', 'squat', 'plank', ...(profile.equipment.includes('bar') ? ['hang'] : [])];
  for (const id of signup) for (const [m, v] of Object.entries(EX[id].muscles) as [Muscle, number][]) seen[m] = Math.max(seen[m] ?? 0, v * 0.7);
  // Each pick is the move that tells us most about muscles nothing has tested yet.
  const gain = (e: Exercise): number => (Object.entries(e.muscles) as [Muscle, number][])
    .reduce((s, [m, v]) => s + Math.max(0, v - (seen[m] ?? 0)) * (m === 'heart' ? 1.5 : 1), 0);
  const picked: Exercise[] = [];
  while (picked.length < 9 && pool.length) {
    const best = pool.reduce((a, b) => (gain(b) > gain(a) ? b : a));
    if (picked.length >= 6 && gain(best) < 0.3) break;
    picked.push(pool.splice(pool.indexOf(best), 1)[0]);
    for (const [m, v] of Object.entries(best.muscles) as [Muscle, number][]) seen[m] = Math.max(seen[m] ?? 0, v);
  }
  // the puffing ones go last
  return picked.sort((a, b) => Number(a.role === 'cardio') - Number(b.role === 'cardio'));
}

/**
 * Fold one assessment result (reps to failure, or seconds held) into the scores.
 * Pass checked = false for a number the person typed: like any unchecked work it can only raise a little.
 */
export function applyTest(brain: BrainState, exerciseId: string, value: number, now: number, checked = true): BrainState {
  const e = EX[exerciseId];
  // 0 is what a camera that could not see them counts, so like at sign-up it means "not tested"
  if (!e || e.role === 'mobility' || !finite(value) || value < 1 || !finite(now)) return brain;
  const reps = Math.min(value, baseOf(e) * 8);
  const trust = trustOf(e, checked ? 'camera' : 'tap'), cardio = e.role === 'cardio';
  const muscles = muscleEvidence(brain, e, { reps, sd: 4, trust, failed: true, floor: cardio && e.level < 15, cap: 30 }, now);
  const counted = claimed(trust, reps, baseOf(e));

  // The movement score learns from it too. It only goes down for a movement nothing has tested yet.
  const cur = brain.ability[e.pattern], prior = abilityNow(brain, e.pattern, now);
  let d = abilityFrom(e, counted) - prior;
  if (d < 0 && (cur.sd <= 12 || cardio || e.level < prior - 8)) d = 0;
  if (!d) return { ...brain, muscles };
  if (d > 0 && trust < 1) d = Math.min(d, 6);
  const v = cur.sd * cur.sd + 1, gain = v / (v + 100), weight = d > 0 ? trust : 1;
  return {
    ...brain,
    muscles,
    ability: { ...brain.ability, [e.pattern]: { mean: clamp(prior + clamp(gain * d, -8, 8) * weight, 0, 100), sd: Math.max(2, Math.sqrt((1 - gain * weight) * v)), t: now } },
  };
}
