/** State updates: onboarding, set logs, movement logs, scores. */
import { EX, ladder } from '../data/exercises';
import { MUSCLES, PATTERNS } from '../types';
import type {
  AbilityEstimate, Assessment, BrainState, Equipment, Exercise, MoveLog, Muscle, Pattern, Profile, SessionLog, SetLog,
} from '../types';
import {
  abilityFrom, abilityNow, baseOf, clamp, clockWasWrong, DAY, dayKey, fatigueNow, halfLifeH, HOUR, K, penalty, repsAt, weightedFatigue,
} from './ability';
import { claimed, claimRoom, finite, initMuscles, muscleEvidence, muscleMove, muscleScores, recordNeckSet, recordNeckTest, trustOf } from './muscles';
import { freshNet, learn, netOffset } from './net';

export function initBrain(_profile: Profile, a: Assessment, now: number): BrainState {
  const prior = 6 + (finite(a.experience) ? a.experience : 0) * 7;
  const est = (mean: number, tested: boolean): AbilityEstimate => ({ mean: clamp(mean, 0, 100), sd: tested ? 8 : 14, t: now });
  const from = (id: string, n: number | null): number | null => (finite(n) ? abilityFrom(EX[id], clamp(n, 0, baseOf(EX[id]) * 8)) : null);
  const push = from(a.pushupKind === 'wall' ? 'pushup-wall' : a.pushupKind === 'knee' ? 'pushup-knee' : 'pushup', a.pushups);
  const legs = from('squat', a.squats);
  const core = from('plank', a.plankSec);
  const held = from('hang', a.hangSec);
  const hang = held === null ? null : Math.min(40, held);
  const pulls = from('pullup', a.pullups || null);
  const pull = pulls !== null || hang !== null ? Math.max(pulls ?? 0, hang ?? 0) : null;
  const brain: BrainState = {
    ability: {
      push: est(push ?? prior, push !== null),
      pull: est(pull ?? prior, pull !== null),
      legs: est(legs ?? prior + 6, legs !== null),
      core: est(core ?? prior + 2, core !== null),
      posture: est(prior + 4, false),
      engine: est(8 + 11 * Math.log1p(clamp(finite(a.jogMin) ? a.jogMin : 0, 0, 600) / 2), true),
    },
    fatigue: Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>,
    fatigueT: now,
    net: freshNet(),
    replay: [],
    history: [],
    form: {},
  };
  return { ...brain, muscles: initMuscles(brain, a, now) };
}

/** Predicted reps (or seconds) to failure right now. */
export function predictMax(brain: BrainState, exerciseId: string, now: number, features?: number[]): number {
  const e = EX[exerciseId];
  if (!e) return 0;
  // neck moves are sized by the measured neck, not by how good the posture work is
  const A = (e.role === 'neck' ? muscleScores(brain, now).neck.strength : abilityNow(brain, e.pattern, now) + netOffset(brain.net, features))
    - penalty(weightedFatigue(fatigueNow(brain, now), e.muscles));
  return clamp(repsAt(e, A), 0, baseOf(e) * 8);
}

/** Turn a logged set into "reps at failure" and how much to trust it. Heuristic. */
export function observe(log: SetLog): { reps: number; sd: number; lowerBound: boolean } {
  const done = log.form !== null && log.form < 60 && log.cleanReps !== null ? log.cleanReps : log.done;
  const easyish = log.unit === 'sec' ? done * 1.3 : done + Math.max(3, done * 0.3);
  if (log.effort === 3) return { reps: done + 0.5, sd: 5, lowerBound: false };
  if (log.effort === 2) return { reps: easyish, sd: 7, lowerBound: false };
  if (log.effort === 1) return { reps: done + Math.max(6, done * 0.5), sd: 10, lowerBound: true };
  if (log.done < log.target) return { reps: done + 0.5, sd: 7, lowerBound: false };
  return { reps: easyish, sd: 10, lowerBound: false };
}

const TRANSFER: Partial<Record<Pattern, Pattern>> = { push: 'core', core: 'push', pull: 'posture', posture: 'pull' };

function addFatigue(brain: BrainState, now: number, add: Partial<Record<Muscle, number>>): Pick<BrainState, 'fatigue' | 'fatigueT'> {
  const f = fatigueNow(brain, now);
  for (const [m, v] of Object.entries(add) as [Muscle, number][]) f[m] = clamp(f[m] + v, 0, 100);
  return { fatigue: f, fatigueT: clockWasWrong(brain, now) ? now : Math.max(now, brain.fatigueT) };
}

/** Saved or imported numbers can be junk: an unusable set is dropped, wild values are capped. */
function cleanLog(log: SetLog, e: Exercise): SetLog | null {
  if (!finite(log.done) || !finite(log.t)) return null;
  const cap = baseOf(e) * 8, done = clamp(log.done, 0, cap);
  return {
    ...log, done,
    target: finite(log.target) ? clamp(log.target, 0, cap) : done,
    form: finite(log.form) ? clamp(log.form, 0, 100) : null,
    cleanReps: finite(log.cleanReps) ? clamp(log.cleanReps, 0, done) : null,
    effort: log.effort === 1 || log.effort === 2 || log.effort === 3 ? log.effort : null,
    predictedMax: finite(log.predictedMax) ? log.predictedMax : 0,
    features: Array.isArray(log.features) && log.features.every(finite) ? log.features : [],
  };
}

/** What the camera saw this time. `sets` counts the camera sets in a row that had this same fix. */
function remember(brain: BrainState, id: string, log: SetLog, form: number): BrainState['form'] {
  const fix = typeof log.fix === 'string' && log.fix.trim() ? log.fix.trim().slice(0, 60) : null;
  const prev = brain.form?.[id];
  const sets = prev && prev.fix === fix && finite(prev.sets) ? Math.min(99, prev.sets + 1) : 1;
  return { ...brain.form, [id]: { form, fix, t: log.t, sets } };
}

export function applySet(brain: BrainState, raw: SetLog): BrainState {
  const e: Exercise | undefined = EX[raw.exerciseId];
  const log = e && cleanLog(raw, e);
  if (!e || !log) return brain;
  const max = Math.max(1, predictMax(brain, e.id, log.t, log.features));
  const intensity = clamp(log.done / max, 0.2, 1.1);
  const size = e.role === 'mobility' ? 1.2 : 9;
  const add: Partial<Record<Muscle, number>> = {};
  for (const [m, v] of Object.entries(e.muscles) as [Muscle, number][]) add[m] = v * intensity * size * (log.done > 0 ? 1 : 0);
  const next: BrainState = { ...brain, ...addFatigue(brain, log.t, add) };
  if (e.camera && log.source === 'camera' && log.form !== null && log.done > 0) next.form = remember(brain, e.id, log, log.form);
  if (e.role === 'neck') return e.id === 'neck-test' ? recordNeckTest(next, log.done, log.t, log.source === 'camera') : recordNeckSet(next, log);
  // Easy warm-ups, cool-downs and mobility say little about strength.
  if (e.role === 'mobility' || ((log.block === 'warmup' || log.block === 'cooldown') && log.effort !== 3)) return next;

  const obs = observe(log);
  const trust = trustOf(e, log.source);
  const failed = log.effort === 3 || log.done < log.target;
  // Doing all that was asked only shows "at least this much": the plan asks for less than the max on purpose.
  // Only struggling, stopping short or rough form on camera may lower a score.
  const floor = obs.lowerBound || (!failed && !(log.form !== null && log.form < 60));
  const p = e.pattern;
  const cur = brain.ability[p];
  const prior = abilityNow(brain, p, log.t);
  const pen = penalty(weightedFatigue(fatigueNow(brain, log.t), e.muscles));
  next.muscles = muscleEvidence(brain, e, { reps: obs.reps * Math.exp(pen / K), sd: obs.sd, trust, failed, floor, cap: 10, paced: true }, log.t);

  const y = abilityFrom(e, claimed(trust, obs.reps, baseOf(e)));
  let z = y + pen - netOffset(brain.net, log.features);
  if ((floor || (!failed && e.level < prior - 8)) && z <= prior) return next;
  // An unchecked claim counts only as a little better than what is already known.
  if (trust < 1) z = Math.min(z, prior + 6);

  const days = Math.max(0, (log.t - cur.t) / DAY);
  const v = cur.sd * cur.sd + days * 0.8 + 1;
  const gain = v / (v + obs.sd * obs.sd);
  const full = clamp(gain * (z - prior), -10, 10);
  const weight = full > 0 ? trust : 1;
  const delta = Math.min(full * weight, claimRoom(trust, days));
  const ability = { ...brain.ability };
  ability[p] = { mean: clamp(prior + delta, 0, 100), sd: Math.max(2, Math.sqrt((1 - gain * weight) * v)), t: log.t };
  const o = TRANSFER[p];
  if (o) ability[o] = { ...ability[o], mean: clamp(ability[o].mean + Math.max(0, delta) * 0.15, 0, 100) };
  next.ability = ability;

  if (trust === 1 && log.features.length === brain.net.sizes[0]) {
    // The net learns only what is left after the Kalman update, so it cannot hide a real ability change.
    const row = { x: [...log.features], y: clamp((y - (prior + delta - pen)) / 10, -1, 1) };
    Object.assign(next, learn(brain.net, brain.replay, row));
  }
  return next;
}

/** `now` is when the app heard of it, which can be days after it happened. */
export function applyMove(brain: BrainState, move: MoveLog, now = move.endedAt): BrainState {
  const min = Math.min(600, move.activeSec / 60);
  const rate = { walk: 0.4, hike: 0.9, cycle: 1, jog: 1.2, run: 1.5 }[move.kind];
  if (!(min > 0) || !rate || !finite(move.endedAt)) return brain;
  const load = Math.min(45, min * rate);
  const add = { heart: load, calves: load * 0.5, quads: load * (move.kind === 'cycle' ? 0.7 : 0.4) };
  // Found after later work was logged: only what is still left of it counts, and that work's tiredness stays.
  const late = move.endedAt < brain.fatigueT && !clockWasWrong(brain, now);
  if (late) for (const m of ['heart', 'calves', 'quads'] as const) add[m] *= Math.pow(0.5, (brain.fatigueT - move.endedAt) / HOUR / halfLifeH(m));
  const next: BrainState = { ...brain, ...addFatigue(brain, late ? brain.fatigueT : move.endedAt, add) };
  const cap = { walk: 30, hike: 45, cycle: 60, jog: 62, run: 70 }[move.kind];
  const cur = abilityNow(brain, 'engine', move.endedAt);
  if (min >= 5) {
    const step = Math.min(1.5, (rate * min) / 30);
    const mean = cur < cap ? Math.min(cap, cur + step) : cur;
    const seen = brain.ability.engine.t;
    next.ability = { ...brain.ability, engine: { ...brain.ability.engine, mean, t: finite(seen) ? Math.max(seen, move.endedAt) : move.endedAt } };
    next.muscles = muscleMove(brain, move.kind, step, cap, move.endedAt);
  }
  return next;
}

export function snapshot(brain: BrainState, now: number): BrainState {
  const ability = Object.fromEntries(PATTERNS.map((p) => [p, Math.round(abilityNow(brain, p, now) * 10) / 10])) as Record<Pattern, number>;
  const last = brain.history[brain.history.length - 1];
  if (last && dayKey(last.t) === dayKey(now)) return brain;
  return { ...brain, history: [...brain.history, { t: now, ability }].slice(-730) };
}

export function strengthScore(brain: BrainState, now: number): number {
  const w: Record<Pattern, number> = { push: 0.2, pull: 0.2, legs: 0.2, core: 0.18, posture: 0.12, engine: 0.1 };
  return Math.round(PATTERNS.reduce((s, p) => s + w[p] * abilityNow(brain, p, now), 0) * 10) / 10;
}

/** An exercise counts as unlocked at about 5 reps to failure, 6.6 ability points under its level. */
const unlockAt = (e: Exercise): number => e.level - K * Math.log(8 / 5);

/** have/need are ability points; pct is 0..100 of the way from the previous rung. */
export function nextUnlock(
  brain: BrainState, pattern: Pattern, equipment: Equipment[], now: number,
): { exercise: Exercise; have: number; need: number; pct: number; etaDays: number | null } | null {
  const rungs = ladder(pattern).filter((e) => e.equipment.every((q) => equipment.includes(q)));
  const have = abilityNow(brain, pattern, now);
  const i = rungs.findIndex((e) => unlockAt(e) > have);
  if (i < 0) return null;
  const need = unlockAt(rungs[i]);
  const from = i > 0 ? Math.max(0, unlockAt(rungs[i - 1])) : 0;
  const pct = Math.round(clamp(((have - from) / Math.max(1, need - from)) * 100, 0, 99));
  // ETA is a straight-line guess from the last four weeks.
  const h = brain.history.filter((x) => now - x.t <= 28 * DAY);
  let etaDays: number | null = null;
  if (h.length >= 2) {
    const days = (h[h.length - 1].t - h[0].t) / DAY;
    const slope = days >= 3 ? (h[h.length - 1].ability[pattern] - h[0].ability[pattern]) / days : 0;
    if (slope > 0.02) etaDays = Math.min(365, Math.max(1, Math.ceil((need - have) / slope)));
  }
  return { exercise: rungs[i], have: Math.round(have * 10) / 10, need: Math.round(need * 10) / 10, pct, etaDays };
}

export function isHardSet(s: SetLog): boolean {
  const e = EX[s.exerciseId];
  if (!e || e.role === 'mobility' || e.role === 'neck' || s.block === 'warmup' || s.done <= 0) return false;
  return (s.effort !== null && s.effort >= 2) || s.done >= 0.6 * s.predictedMax;
}

export function weeklySets(sessions: SessionLog[], now: number): Record<Pattern, number> {
  const out = Object.fromEntries(PATTERNS.map((p) => [p, 0])) as Record<Pattern, number>;
  for (const s of sessions) for (const set of s.sets) {
    if (set.t <= now && now - set.t < 7 * DAY && isHardSet(set)) out[EX[set.exerciseId].pattern]++;
  }
  return out;
}

export const DAILY_CAP_MIN = 45;

/** Only strength sessions count toward the cap; walks and rides do not. */
export function dayLoad(sessions: SessionLog[], moves: MoveLog[], now: number): { minutes: number; sets: number; capReached: boolean; message: string | null } {
  const today = dayKey(now);
  let sec = 0, sets = 0;
  for (const s of sessions) if (dayKey(s.startedAt) === today) {
    sec += Math.max(0, s.endedAt - s.startedAt) / 1000;
    sets += s.sets.length;
  }
  const moved = moves.filter((m) => dayKey(m.startedAt) === today).reduce((a, m) => a + m.activeSec, 0) / 60;
  const minutes = Math.round(sec / 60);
  const capReached = minutes >= DAILY_CAP_MIN;
  const message = capReached
    ? `You have put in ${minutes} minutes of strength work today. Muscles grow while you rest, so gentle mobility is the smart training now.`
    : moved >= 90 ? 'Lots of moving today. Rest counts too, so keep it comfortable.' : null;
  return { minutes, sets, capReached, message };
}

