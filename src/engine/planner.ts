/** Session planner. Scoring weights are hand-picked heuristics. */
import { EX, EXERCISES, PATTERN_LABEL } from '../data/exercises';
import { PATTERNS } from '../types';
import type {
  BrainState, Equipment, Exercise, MoveLog, Pattern, PlanRequest, Profile, SessionLog, SessionPlan, SessionStep, SetLog, Block,
} from '../types';
import { abilityNow, baseOf, clamp, DAY, dayKey, fatigueNow, readiness, weightedFatigue } from './ability';
import { dayLoad, observe, predictMax, weeklySets } from './brain';
import { defaultFeatures } from './net';

const CHANGE = 8;
const workSec = (e: Exercise, target: number): number => target * e.secPerRep * (e.unilateral ? 2 : 1);
export const stepSec = (s: SessionStep): number => workSec(EX[s.exerciseId], s.target) + s.restSec + CHANGE;
export const planSeconds = (steps: SessionStep[]): number => Math.round(steps.reduce((a, s) => a + stepSec(s), 0));

const careful = (p: Profile): boolean => p.age < 16 || p.age > 60;

function allowed(e: Exercise, profile: Profile, req: PlanRequest): boolean {
  return e.equipment.every((q) => req.equipment.includes(q))
    && !(e.avoidIf ?? []).some((s) => profile.sore.includes(s))
    && !(req.quiet && e.noisy);
}

interface Ctx {
  brain: BrainState; profile: Profile; req: PlanRequest; seed: number;
  daysSince: number; sessionsToday: number; setsToday: number;
}

function featuresFor(c: Ctx, e: Exercise, setIndex: number): number[] {
  return defaultFeatures({
    now: c.req.now, daysSince: c.daysSince, sessionsToday: c.sessionsToday, minutes: c.req.minutes, energy: c.req.energy,
    fatigue: weightedFatigue(fatigueNow(c.brain, c.req.now), e.muscles), setsToday: c.setsToday, setIndex,
    gap: abilityNow(c.brain, e.pattern, c.req.now) - e.level, isHold: e.mode === 'hold',
  });
}

const maxFor = (c: Ctx, e: Exercise, setIndex = 0): number =>
  predictMax(c.brain, e.id, c.req.now, featuresFor(c, e, setIndex)) * (1 - 0.04 * Math.min(setIndex, 5));

/** Under 16 and over 60: nothing more than 6 levels above ability, and room for 3 reps in reserve. */
function safe(c: Ctx, e: Exercise): boolean {
  if (!careful(c.profile)) return true;
  return e.level <= abilityNow(c.brain, e.pattern, c.req.now) + 6 && maxFor(c, e, 3) >= (e.mode === 'hold' ? 12 : 4);
}

function targetFor(c: Ctx, e: Exercise, max: number): number {
  const hold = e.mode === 'hold';
  const ease = c.req.energy <= 2 ? 0.9 : 1;
  let t = Math.round(max * (hold ? 0.7 : 0.75) * ease);
  t = Math.min(t, hold ? 60 : 20);
  if (careful(c.profile)) t = Math.min(t, Math.floor(max - (hold ? 6 : 3)));
  else t = Math.min(t, Math.max(1, Math.floor(max)));
  return Math.max(hold ? 5 : 1, t);
}

function mkStep(c: Ctx, e: Exercise, block: Block, target: number, setIndex: number, restSec: number, reason: string): SessionStep {
  const f = featuresFor(c, e, setIndex);
  const pm = Math.round(maxFor(c, e, setIndex) * 10) / 10;
  return {
    id: '', exerciseId: e.id, block, target, unit: e.mode === 'hold' ? 'sec' : 'reps',
    setIndex, setCount: 1, restSec, predictedMax: pm, features: f, reason,
  };
}

/** Easy moves used for warm-up and cool-down. */
function easy(c: Ctx, ids: string[], n: number, offset: number): Exercise[] {
  const list = ids.map((i) => EX[i]).filter((e) => e && allowed(e, c.profile, c.req) && safe(c, e));
  return Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(c.seed + offset + i) % list.length]);
}
const WARM = ['march', 'arm-circles', 'cat-cow', 'inchworm'];
const COOL = ['child-pose', 'chest-stretch', 'hip-flexor', 'open-book', 'cat-cow'];
const POSTURE_MOVES = ['chin-tuck', 'wall-angel', 'bird-dog', 'open-book', 'thoracic-ext'];
const MOBILITY = ['cat-cow', 'chin-tuck', 'bird-dog', 'open-book', 'hip-flexor', 'thoracic-ext', 'wall-angel', 'chest-stretch', 'arm-circles', 'child-pose'];

function easyStep(c: Ctx, e: Exercise, block: Block, sec: number, rest: number, reason: string): SessionStep {
  const per = e.secPerRep * (e.unilateral ? 2 : 1);
  let t = Math.max(3, Math.round(sec / per));
  const max = maxFor(c, e);
  if (careful(c.profile)) t = Math.min(t, Math.max(1, Math.floor(max - 3)));
  return mkStep(c, e, block, t, 0, rest, reason);
}

/** Pick the variation where about 75 percent of max is a useful set; keep a main lift for two weeks. */
function variation(c: Ctx, p: Pattern, sessions: SessionLog[], skip: string[]): Exercise | null {
  const role = p === 'engine' ? 'cardio' : 'ladder';
  const all = EXERCISES.filter((e) => e.pattern === p && e.role === role && !skip.includes(e.id) && allowed(e, c.profile, c.req) && safe(c, e));
  if (!all.length) return null;
  const elite = abilityNow(c.brain, p, c.req.now) >= 75;
  const score = (e: Exercise): number => {
    const scale = baseOf(e) / (e.mode === 'hold' ? 20 : 8);
    const m = maxFor(c, e) / scale;
    const [lo, hi] = e.mode === 'hold' ? [22, 55] : elite ? [5, 10] : [7, 18];
    const miss = m < lo ? Math.log(lo / Math.max(0.3, m)) * 1.5 : m > hi ? Math.log(m / hi) : 0;
    return -miss * 100 + e.level * 0.3;
  };
  const recent = sessions
    .flatMap((s) => s.sets)
    .filter((s) => s.block === 'main' && c.req.now - s.t < 14 * DAY && EX[s.exerciseId]?.pattern === p)
    .sort((a, b) => b.t - a.t);
  for (const r of recent) {
    const keep = all.find((e) => e.id === r.exerciseId);
    const m = keep ? maxFor(c, keep) / (baseOf(keep) / (keep.mode === 'hold' ? 20 : 8)) : 0;
    if (keep && m >= 6 && m <= (keep.mode === 'hold' ? 70 : 22)) return keep;
  }
  return all.map((e) => ({ e, v: score(e) })).sort((a, b) => b.v - a.v)[0].e;
}

function goalWeight(goals: Profile['goals'], p: Pattern): number {
  let w = p === 'engine' ? 0.5 : p === 'posture' ? 0.6 : 1;
  if (goals.includes('posture') && (p === 'posture' || p === 'pull')) w *= 1.5;
  if ((goals.includes('stamina') || goals.includes('energy')) && p === 'engine') w *= 1.8;
  if ((goals.includes('strength') || goals.includes('muscle')) && (p === 'push' || p === 'pull' || p === 'legs')) w *= 1.2;
  return w;
}

const TITLES: Record<SessionPlan['kind'], string[]> = {
  micro: ['Quick spark', 'Tiny win', 'Fast charge', 'Pocket power'],
  standard: ['Steady builder', 'Strong start', 'Power round', 'Iron habit', 'Bright effort'],
  long: ['Deep work', 'Full forge', 'Big build', 'Long climb'],
  recovery: ['Recharge and reset', 'Calm strength', 'Loosen and grow'],
};

export function planSession(brain: BrainState, profile: Profile, sessions: SessionLog[], moves: MoveLog[], req: PlanRequest): SessionPlan {
  const today = dayKey(req.now);
  const past = sessions.filter((s) => s.startedAt <= req.now);
  const todays = past.filter((s) => dayKey(s.startedAt) === today);
  const load = dayLoad(past, moves, req.now);
  const last = past.reduce((a, s) => Math.max(a, s.startedAt), profile.createdAt);
  const c: Ctx = {
    brain, profile, req,
    seed: Math.floor((req.now - new Date(req.now).getTimezoneOffset() * 60000) / DAY) + past.length,
    daysSince: past.length ? (req.now - last) / DAY : 3, sessionsToday: todays.length, setsToday: load.sets,
  };
  const minutes = clamp(req.minutes, 1, 120);
  const budget = minutes * 60;
  const ready = readiness(brain, req.now);
  const week = weeklySets(past, req.now);
  const aim = profile.daysPerWeek <= 3 ? 7 : 10;
  const trainedAt = (p: Pattern): number => past.flatMap((s) => s.sets).reduce((a, s) => (EX[s.exerciseId]?.pattern === p && s.t > a ? s.t : a), 0);

  const value = PATTERNS.map((p) => {
    const need = clamp((aim - week[p]) / aim, 0.15, 1);
    const since = trainedAt(p) ? clamp((req.now - trainedAt(p)) / DAY, 0.2, 4) : 4;
    const focus = req.focus === p ? 20 : 1;
    return { p, v: need * Math.pow(ready[p] / 100, 2) * goalWeight(profile.goals, p) * (0.5 + since / 4) * focus };
  }).sort((a, b) => b.v - a.v);

  const avg = (ready.push + ready.pull + ready.legs + ready.core) / 4;
  const fresh = value.filter((x) => x.p === req.focus ? ready[x.p] >= 30 : ready[x.p] >= (todays.length ? 70 : 45));
  const recovery = load.capReached || avg < 40 || fresh.length === 0;
  const kind: SessionPlan['kind'] = recovery ? 'recovery' : minutes <= 5 ? 'micro' : minutes <= 22 ? 'standard' : 'long';

  const warm: SessionStep[] = [];
  const main: SessionStep[] = [];
  const cool: SessionStep[] = [];
  const pct = (p: Pattern): string => `${PATTERN_LABEL[p]} is ${ready[p]} percent recovered`;

  if (recovery) {
    const list = easy(c, MOBILITY, MOBILITY.length, 0);
    const rest = minutes <= 4 ? 5 : 12;
    let t = 0;
    for (let i = 0; list.length && i < 200; i++) {
      const s = easyStep(c, list[i % list.length], 'main', minutes <= 2 ? 25 : 40, rest, 'Gentle movement helps tired muscles rebuild');
      if (t + stepSec(s) > budget * 1.05 && main.length) break;
      main.push(s);
      t += stepSec(s);
      if (minutes <= 4 && main.length === 3) break;
    }
  } else {
    if (minutes >= 6) for (const e of easy(c, WARM, minutes >= 12 ? 2 : 1, 0)) warm.push(easyStep(c, e, 'warmup', minutes >= 20 ? 45 : 30, 5, 'Warms you up for the work ahead'));
    const wantPosture = profile.goals.includes('posture') || minutes >= 12;
    if (minutes >= 8) {
      if (wantPosture) for (const e of easy(c, POSTURE_MOVES, 1, 1)) cool.push(easyStep(c, e, 'cooldown', 30, 5, 'A little posture work to stand tall'));
      for (const e of easy(c, COOL, 1, 2)) cool.push(easyStep(c, e, 'cooldown', 35, 0, 'An easy finish to feel good'));
    } else if (minutes >= 3) for (const e of easy(c, COOL, 1, 2)) cool.push(easyStep(c, e, 'cooldown', 20, 0, 'An easy finish to feel good'));

    const room = budget - planSeconds([...warm, ...cool]);
    const PAIR: Record<Pattern, Pattern> = { push: 'pull', pull: 'push', legs: 'core', core: 'legs', posture: 'legs', engine: 'core' };
    const order: Pattern[] = [];
    const freshSet = fresh.map((x) => x.p);
    for (const { p } of fresh) {
      for (const q of [p, PAIR[p]]) if (freshSet.includes(q) && !order.includes(q)) order.push(q);
    }
    const slots: { e: Exercise; p: Pattern }[] = [];
    const used: string[] = [];
    const addSlot = (p: Pattern): boolean => {
      const e = variation(c, p, past, used);
      if (!e) return false;
      used.push(e.id);
      slots.push({ e, p });
      return true;
    };
    const wanted = minutes <= 5 ? 1 : minutes <= 8 ? 2 : minutes <= 16 ? 4 : minutes <= 30 ? 5 : 6;
    for (const p of order) if (slots.length < wanted) addSlot(p);

    const baseRest = minutes <= 5 ? 15 : minutes <= 22 ? 35 : 60;
    const maxSteps = minutes <= 4 ? 3 - cool.length : 80;
    const counts: number[] = slots.map(() => 0);
    let used_s = 0;
    const tryAdd = (i: number): boolean => {
      const { e, p } = slots[i];
      if (counts[i] >= (minutes <= 30 ? 4 : 6) || main.length >= maxSteps) return false;
      const block: Block = p === 'engine' ? 'finisher' : 'main';
      let target = targetFor(c, e, maxFor(c, e, counts[i]));
      const s = mkStep(c, e, block, target, counts[i], p === 'posture' ? 20 : baseRest, '');
      if (!main.length) while (stepSec(s) > room && s.target > 1) s.target = --target;
      s.reason = `${pct(p)}. About ${Math.max(1, Math.round(s.predictedMax))} is your limit, so aim for ${s.target}`;
      if (main.length && used_s + stepSec(s) > room * 1.04) return false;
      main.push(s);
      used_s += stepSec(s);
      counts[i]++;
      return true;
    };
    // Supersets: sets alternate inside each pair before moving to the next pair.
    for (let guard = 0; guard < 12; guard++) {
      let added = false;
      for (let i = 0; i < slots.length; i++) if (tryAdd(i)) added = true;
      if (!added) {
        const more = order.concat(value.map((x) => x.p).filter((p) => ready[p] >= 45 && !order.includes(p)));
        const before = slots.length;
        if (used_s < room * 0.85 && main.length < maxSteps) for (const p of more) if (slots.length === before && addSlot(p)) counts.push(0);
        if (slots.length === before) break;
      }
    }
    // Keep each pair together.
    const idx = (s: SessionStep): number => slots.findIndex((x) => x.e.id === s.exerciseId);
    main.sort((a, b) => (a.block === b.block ? 0 : a.block === 'main' ? -1 : 1)
      || Math.floor(idx(a) / 2) - Math.floor(idx(b) / 2) || a.setIndex - b.setIndex || idx(a) - idx(b));
    for (const s of main) s.setCount = counts[idx(s)];
  }

  const steps = [...warm, ...main, ...cool];
  fit(steps, budget);

  steps.forEach((s, i) => { s.id = `${req.now}-${i}`; });
  const focus = [...new Set(main.filter((s) => EX[s.exerciseId].role !== 'mobility').map((s) => EX[s.exerciseId].pattern))];
  const why: string[] = [];
  if (recovery) {
    why.push(load.capReached
      ? `You already did ${load.minutes} minutes today, so this is mobility. It is real training.`
      : `Your main muscles are about ${Math.round(avg)} percent recovered, so today we move gently. It is real training.`);
    why.push(`${Math.round(minutes)} easy minutes keep your joints and posture working.`);
  } else {
    if (focus[0]) why.push(`${pct(focus[0])} and has ${week[focus[0]]} of ${aim} hard sets this week.`);
    const tired = PATTERNS.filter((p) => ready[p] < 70).sort((a, b) => ready[a] - ready[b])[0];
    if (tired && !focus.includes(tired)) why.push(`${PATTERN_LABEL[tired]} is still at ${ready[tired]} percent, so it rests.`);
    why.push(`Sized to fit your ${Math.round(minutes)} minutes, with a few reps left in the tank.`);
  }
  const titles = TITLES[kind];
  return {
    id: `plan-${req.now}-${past.length}`, createdAt: req.now, title: titles[c.seed % titles.length], kind,
    minutes: req.minutes, estSeconds: planSeconds(steps), focus, steps, why,
  };
}

/** Nudge rests, then drop or shorten work, so the estimate lands on the requested time. */
function fit(steps: SessionStep[], budget: number): void {
  if (!steps.length) return;
  for (let guard = 0; guard < 2000; guard++) {
    const t = planSeconds(steps);
    if (t > budget * 1.06) {
      const r = steps.filter((s) => s.restSec > 8);
      if (r.length) { for (const s of r) s.restSec = Math.max(8, s.restSec - 3); continue; }
      const long = steps.reduce((a, s) => (stepSec(s) > stepSec(a) ? s : a));
      if (long.target > 1) { long.target--; continue; }
      if (steps.length > 1) { steps.splice(steps.length - 2, 1); continue; }
      return;
    }
    if (t < budget * 0.95) {
      const r = steps.slice(0, -1).filter((s) => s.restSec < 150);
      if (r.length) { for (const s of r) s.restSec += 2; continue; }
      return;
    }
    return;
  }
}

/** Autoregulate the remaining sets of the same exercise after one result. */
export function adaptMidSession(_brain: BrainState, plan: SessionPlan, doneIndex: number, log: SetLog): SessionPlan {
  const obs = observe(log);
  const hard = log.effort === 3 || log.done < log.target;
  const easySet = !hard && log.effort === 1;
  if (!hard && !easySet) return plan;
  const steps = plan.steps.map((s, i) => {
    if (i <= doneIndex || s.exerciseId !== log.exerciseId) return s;
    const hold = s.unit === 'sec';
    if (hard) {
      const max = Math.min(s.predictedMax, obs.reps);
      const target = Math.max(1, Math.min(s.target - 1, Math.round(max * 0.75)));
      return { ...s, target, predictedMax: Math.round(Math.max(max, target) * 10) / 10, restSec: Math.min(180, s.restSec + 20), reason: `That was tough, so ${target} with more rest` };
    }
    const max = Math.max(s.predictedMax, obs.reps);
    const reserve = s.predictedMax - s.target >= 3 ? 3 : 1;
    const target = Math.max(s.target, Math.min(s.target + (hold ? 5 : 2), Math.floor(max - reserve)));
    return { ...s, target, predictedMax: Math.round(max * 10) / 10, reason: `That looked easy, so try ${target}` };
  });
  return { ...plan, steps, estSeconds: planSeconds(steps) };
}

export function swapStep(
  brain: BrainState, profile: Profile, plan: SessionPlan, stepIndex: number, reason: 'hard' | 'easy' | 'hurts' | 'gear', req: PlanRequest,
): SessionPlan {
  const step = plan.steps[stepIndex];
  const cur = step && EX[step.exerciseId];
  if (!cur) return plan;
  const c: Ctx = { brain, profile, req, seed: stepIndex, daysSince: 1, sessionsToday: 0, setsToday: stepIndex };
  const inPlan = plan.steps.map((s) => s.exerciseId);
  let list = EXERCISES.filter((e) => e.id !== cur.id && e.pattern === cur.pattern && e.role === cur.role && allowed(e, profile, req) && safe(c, e));
  if (reason === 'hard') list = list.filter((e) => e.level < cur.level).sort((a, b) => b.level - a.level);
  else if (reason === 'easy') list = list.filter((e) => e.level > cur.level && maxFor(c, e) >= 2).sort((a, b) => a.level - b.level);
  else if (reason === 'gear') list = list.filter((e) => !e.equipment.some((q: Equipment) => cur.equipment.includes(q))).sort((a, b) => Math.abs(a.level - cur.level) - Math.abs(b.level - cur.level));
  else {
    // Pain: avoid anything that loads the same listed joints, fall back to gentle mobility.
    const bad = cur.avoidIf ?? [];
    list = list.filter((e) => !(e.avoidIf ?? []).some((s) => bad.includes(s))).sort((a, b) => a.level - b.level);
    if (!list.length) list = easy(c, MOBILITY.filter((i) => i !== cur.id && !(EX[i].avoidIf ?? []).some((s) => bad.includes(s))), 3, 0);
  }
  const next = list.find((e) => !inPlan.includes(e.id)) ?? list[0];
  if (!next) return plan;
  const note = { hard: 'An easier version that still counts', easy: 'A step up, since that was easy', hurts: 'A gentler option. Stop if anything hurts', gear: 'Same work with different gear' }[reason];
  const steps = plan.steps.map((s, i) => {
    if (i < stepIndex || s.exerciseId !== cur.id) return s;
    const made = next.role === 'mobility'
      ? easyStep(c, next, s.block, 30, s.restSec, note)
      : mkStep(c, next, s.block, targetFor(c, next, maxFor(c, next, s.setIndex)), s.setIndex, s.restSec, note);
    return { ...made, id: s.id, setCount: s.setCount };
  });
  return { ...plan, steps, estSeconds: planSeconds(steps) };
}

