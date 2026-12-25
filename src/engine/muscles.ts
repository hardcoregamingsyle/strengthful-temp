/**
 * Per-muscle strength and stamina, on the same 0..100 scale as exercise levels.
 * All constants here are heuristics, not measured physiology.
 */
import { EX } from '../data/exercises';
import { MUSCLES, PATTERNS } from '../types';
import type { ActivityKind, Assessment, BrainState, Exercise, Muscle, MuscleScore, Profile, SetLog } from '../types';
import { abilityFrom, abilityNow, baseOf, clamp, DAY, dayKey, K, PATTERN_MUSCLES } from './ability';
import { painDetail, permitted, touches } from './spots';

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
    // the neck score comes only from the neck check: it decides which neck moves are safe
    if (!(share > 0) || m === 'neck') continue;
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
    // a walk found later never turns the muscle's clock back
    out[m] = { ...c, stamina: c.stamina < cap ? Math.min(cap, c.stamina + step * w) : c.stamina, t: Math.max(c.t, now) };
  }
  return out;
}

/** Sign-up already tests push-up, squat, plank, pull-up and dead hang, so none of those repeat. */
const TESTABLE = [
  'bridge', 'calf-raise', 'prone-pulldown', 'side-plank', 'wall-angel', 'dip-chair', 'row-table', 'row-backpack',
  'lunge', 'wall-sit', 'leg-raise', 'superman', 'bird-dog', 'crunch', 'hinge', 'climbers', 'burpee-step', 'march',
];

/** Everyone is new at the muscle check, so nothing harder than this is asked for flat out. */
const FIRST_CAP = 30;

/** The "getting to know you" moves for this person: camera-checkable, safe for their sore spots and gear. */
export function assessmentTests(profile: Profile, now = Date.now()): Exercise[] {
  const pain = painDetail(profile, now);
  const neck = profile.neckClear !== false && !pain.avoid.has('neck') && !pain.recovering.has('neck');
  // these ask for all they have, so nothing on a spot that had a sharp pain or an injury lately
  const pool = TESTABLE.map((id) => EX[id]).filter((e) => e.camera && !e.noisy && e.level <= FIRST_CAP
    && e.equipment.every((q) => profile.equipment.includes(q)) && permitted(e, pain, profile.equipment) && !touches(e, pain.recovering));
  const seen: Partial<Record<Muscle, number>> = {};
  const signup = ['pushup', 'squat', 'plank', ...(profile.equipment.includes('bar') ? ['hang'] : [])];
  for (const id of signup) for (const [m, v] of Object.entries(EX[id].muscles) as [Muscle, number][]) seen[m] = Math.max(seen[m] ?? 0, v * 0.7);
  // Each pick is the move that tells us most about muscles nothing has tested yet.
  const gain = (e: Exercise): number => (Object.entries(e.muscles) as [Muscle, number][])
    .reduce((s, [m, v]) => s + Math.max(0, v - (seen[m] ?? 0)) * (m === 'heart' ? 1.5 : 1), 0);
  const picked: Exercise[] = [];
  while (picked.length < (neck ? 8 : 9) && pool.length) {
    const best = pool.reduce((a, b) => (gain(b) > gain(a) ? b : a));
    if (picked.length >= 6 && gain(best) < 0.3) break;
    picked.push(pool.splice(pool.indexOf(best), 1)[0]);
    for (const [m, v] of Object.entries(best.muscles) as [Muscle, number][]) seen[m] = Math.max(seen[m] ?? 0, v);
  }
  // the neck check before the puffing ones, which go last
  const calm = picked.filter((e) => e.role !== 'cardio'), puffing = picked.filter((e) => e.role === 'cardio');
  return [...calm, ...(neck ? [EX['neck-test']] : []), ...puffing];
}

/* ------------------------------------------------------------------- neck */

export interface NeckTest { sec: number; t: number; checked: boolean }
/** What the shared BrainState has no field for. It is saved inside the brain with the rest. */
export interface NeckMemory {
  /** the last two neck checks, newest last */
  tests: NeckTest[];
  /** when each neck step was first done */
  first: Record<string, number>;
  /** recent days with neck work */
  days: string[];
}
export type NeckBrain = BrainState & { neck?: NeckMemory };

/** Seconds held in the head-lift check against the neck score. One scale for everyone; our own design, not a clinical one. */
const NECK_TABLE: [number, number][] = [[0, 0], [5, 10], [10, 20], [20, 35], [35, 50], [60, 70], [90, 88], [120, 100]];
export function neckScore(sec: number): number {
  if (!finite(sec) || sec <= 0) return 0;
  const i = NECK_TABLE.findIndex(([s]) => sec <= s);
  if (i < 0) return 100;
  const [s0, v0] = NECK_TABLE[i - 1], [s1, v1] = NECK_TABLE[i];
  return Math.round((v0 + ((sec - s0) / (s1 - s0)) * (v1 - v0)) * 10) / 10;
}

export function neckMemory(brain: BrainState): NeckMemory {
  const n = (brain as NeckBrain).neck;
  return {
    tests: Array.isArray(n?.tests) ? n.tests.filter((x) => x && finite(x.sec) && finite(x.t)).slice(-2) : [],
    first: { ...n?.first },
    days: Array.isArray(n?.days) ? n.days.filter((x) => typeof x === 'string') : [],
  };
}
export const neckMeasured = (brain: BrainState): boolean => neckMemory(brain).tests.length > 0;

/** A check the camera could not follow opens nothing past the reclined hold. */
const UNSEEN_TOP = 34;
const NECK_UNLOCKS = [60, 35, 20];
/** A second number this soon is a correction of the first, not a new check. */
const SAME_SITTING = 12 * 3600000;

/** A head-lift check: the first places the person, after that the average of the last two. */
export function recordNeckTest(brain: BrainState, seconds: number, now: number, checked: boolean): BrainState {
  if (!finite(seconds) || seconds < 1 || !finite(now)) return brain;
  const mem = neckMemory(brain), last = mem.tests[mem.tests.length - 1];
  const older = last && now >= last.t && now - last.t < SAME_SITTING ? mem.tests.slice(0, -1) : mem.tests;
  const prev = older[older.length - 1];
  const tests = [...older, { sec: Math.min(120, seconds), t: now, checked }].slice(-2);
  let score = neckScore(tests.reduce((a, x) => a + x.sec, 0) / tests.length);
  // one weak day does not take a step away: that needs two checks in a row
  const was = prev ? neckScore(prev.sec) : 0;
  const held = NECK_UNLOCKS.find((u) => was >= u && score < u);
  if (held !== undefined) score = held;
  if (tests.some((x) => !x.checked)) score = Math.min(score, Math.max(UNSEEN_TOP, ...tests.filter((x) => x.checked).map((x) => neckScore(x.sec))));
  const muscles = { ...saved(brain), neck: { strength: score, stamina: score, sd: 5, t: now } };
  return { ...brain, muscles, neck: { ...mem, tests } } as NeckBrain;
}

/** A neck set in a lesson: remembered, and it keeps the neck fresh. Only the check moves the strength score. */
export function recordNeckSet(brain: BrainState, log: SetLog): BrainState {
  if (!(log.done > 0) || !finite(log.t)) return brain;
  const mem = neckMemory(brain), day = dayKey(log.t);
  if (!finite(mem.first[log.exerciseId])) mem.first[log.exerciseId] = log.t;
  if (!mem.days.includes(day)) mem.days = [...mem.days, day].sort().slice(-10);
  const muscles = saved(brain), n = muscles.neck;
  const clean = log.source === 'camera' && log.done >= log.target && (log.form ?? 0) >= 70;
  muscles.neck = { ...n, stamina: clean ? Math.min(Math.max(n.stamina, n.strength + 10), n.stamina + 1) : n.stamina, t: log.t };
  return { ...brain, muscles, neck: mem } as NeckBrain;
}

/**
 * Fold one assessment result (reps to failure, or seconds held) into the scores.
 * Pass checked = false for a number the person typed: like any unchecked work it can only raise a little.
 */
export function applyTest(brain: BrainState, exerciseId: string, value: number, now: number, checked = true): BrainState {
  const e = EX[exerciseId];
  // a neck result goes to the neck muscle alone, never to the posture ability
  if (e?.role === 'neck') return e.id === 'neck-test' ? recordNeckTest(brain, value, now, checked) : brain;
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
