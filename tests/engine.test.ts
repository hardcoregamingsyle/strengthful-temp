import { describe, expect, it } from 'vitest';
import { EX } from '../src/data/exercises';
import { PATTERNS } from '../src/types';
import type { Assessment, BrainState, Energy, Equipment, Pattern, PlanRequest, Profile, SessionLog, SessionPlan, SetLog, SoreSpot } from '../src/types';
import * as E from '../src/engine';

let s = 99;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const DAY = 86400000;
const T0 = new Date(2026, 0, 5, 8).getTime();

const profile = (o: Partial<Profile>): Profile => ({
  name: 'x', age: 30, heightCm: null, weightKg: null, goals: ['strength'], equipment: [], sore: [], minutes: 15,
  daysPerWeek: 4, anchor: 'tea', remindHour: 18, reason: '', createdAt: T0, ...o,
});
const assess = (o: Partial<Assessment>): Assessment => ({
  pushups: null, pushupKind: 'knee', squats: null, plankSec: null, pullups: null, hangSec: null, experience: 1, jogMin: 3, ...o,
});

type Truth = Record<Pattern, number>;
const PERSONAS: { name: string; p: Profile; a: Assessment; truth: Truth }[] = [
  { name: 'teen beginner', p: profile({ age: 14 }), a: assess({ pushups: 5, squats: 12, plankSec: 20, experience: 0 }), truth: { push: 18, pull: 14, legs: 24, core: 20, posture: 16, engine: 18 } },
  { name: 'adult with chair', p: profile({ equipment: ['chair'] }), a: assess({ pushupKind: 'full', pushups: 8, squats: 25, plankSec: 40, experience: 2 }), truth: { push: 36, pull: 22, legs: 36, core: 30, posture: 24, engine: 28 } },
  { name: 'strong with bar', p: profile({ equipment: ['bar', 'chair', 'wall'] }), a: assess({ pushupKind: 'full', pushups: 30, squats: 50, plankSec: 100, pullups: 10, experience: 4 }), truth: { push: 56, pull: 58, legs: 54, core: 48, posture: 40, engine: 42 } },
  { name: '65 bad knees', p: profile({ age: 65, sore: ['knee'], equipment: ['chair', 'wall'], goals: ['posture'] }), a: assess({ pushupKind: 'wall', pushups: 10, squats: 8, plankSec: 15, experience: 0 }), truth: { push: 12, pull: 10, legs: 14, core: 14, posture: 12, engine: 10 } },
];

/** Simulated set: hidden ability plus noise decides how many reps were possible. */
function perform(plan: SessionPlan, i: number, truth: Truth, t: number): SetLog {
  const st = plan.steps[i];
  const e = EX[st.exerciseId];
  const max = (e.base ?? (e.mode === 'hold' ? 20 : 8)) * Math.exp((truth[e.pattern] + (rnd() - 0.5) * 4 - e.level) / 14);
  const done = Math.max(0, Math.min(st.target, Math.floor(max)));
  const rir = max - done;
  const effort = rir < 1.5 ? 3 : rir < Math.max(5, max * 0.4) ? 2 : 1;
  return { id: st.id, t, exerciseId: e.id, block: st.block, target: st.target, done, unit: st.unit, form: null, cleanReps: null, effort, source: 'camera', predictedMax: st.predictedMax, features: st.features };
}

function checkRules(plan: SessionPlan, brain: BrainState, p: Profile, r: PlanRequest) {
  for (const st of plan.steps) {
    const e = EX[st.exerciseId];
    expect(e.equipment.every((q) => r.equipment.includes(q))).toBe(true);
    expect((e.avoidIf ?? []).some((x) => p.sore.includes(x))).toBe(false);
    if (r.quiet) expect(e.noisy).not.toBe(true);
    if (p.age < 16 || p.age > 60) {
      expect(e.level).toBeLessThanOrEqual(E.abilityNow(brain, e.pattern, r.now) + 6.01);
      expect(st.target).toBeLessThanOrEqual(Math.max(5, st.predictedMax - 3 + 0.1));
    }
  }
}

describe('coach brain', () => {
  it('tracks 4 simulated people over 8 irregular weeks', () => {
    for (const per of PERSONAS) {
      let brain = E.initBrain(per.p, per.a, T0);
      const sessions: SessionLog[] = [];
      const trained: Record<string, number> = {};
      for (let d = 0; d < 56; d++) {
        if (rnd() < 0.25) continue;
        const n = rnd() < 0.7 ? 1 : rnd() < 0.6 ? 2 : 3;
        for (let k = 0; k < n; k++) {
          const now = T0 + d * DAY + k * 4 * 3600000;
          const req: PlanRequest = { minutes: 2 + Math.floor(rnd() * 49), now, energy: pick<Energy>([2, 3, 4]), equipment: per.p.equipment, quiet: false, focus: null };
          const plan = E.planSession(brain, per.p, sessions, [], req);
          checkRules(plan, brain, per.p, req);
          const sets = plan.steps.map((_, i) => perform(plan, i, per.truth, now + i * 60000));
          for (const l of sets) {
            brain = E.applySet(brain, l);
            const e = EX[l.exerciseId];
            if (e.role !== 'mobility' && l.block !== 'warmup') trained[e.pattern] = (trained[e.pattern] ?? 0) + 1;
          }
          brain = E.snapshot(brain, now);
          sessions.push({ id: `s${sessions.length}`, planId: plan.id, title: plan.title, kind: plan.kind, startedAt: now, endedAt: now + plan.estSeconds * 1000, minutesPlanned: req.minutes, sets, xp: 0, bestCombo: 0, goldenReps: 0 });
        }
      }
      const end = T0 + 56 * DAY;
      const rows = PATTERNS.filter((p) => (trained[p] ?? 0) >= 20).map((p) => ({ p, err: E.abilityNow(brain, p, end) - per.truth[p], n: trained[p] }));
      console.log(per.name, rows.map((r) => `${r.p} ${r.err.toFixed(1)} (${r.n})`).join(', '), 'sessions', sessions.length);
      expect(rows.length).toBeGreaterThanOrEqual(3);
      for (const r of rows) expect(Math.abs(r.err), `${per.name} ${r.p}`).toBeLessThanOrEqual(6);
    }
  }, 30000);

  it('obeys rules and time on 400 random requests', () => {
    const gear: Equipment[] = ['bar', 'chair', 'wall', 'table', 'band', 'dumbbell', 'backpack'];
    const sore: SoreSpot[] = ['knee', 'shoulder', 'wrist', 'elbow', 'lowerBack', 'neck', 'ankle'];
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      const eq = gear.filter(() => rnd() < 0.3);
      const p = profile({ age: 13 + Math.floor(rnd() * 60), sore: sore.filter(() => rnd() < 0.15), equipment: eq, goals: rnd() < 0.5 ? ['posture'] : ['muscle'] });
      const brain = E.initBrain(p, assess({ pushups: Math.floor(rnd() * 30), squats: Math.floor(rnd() * 50), experience: pick([0, 1, 2, 3, 4]) }), T0);
      const req: PlanRequest = { minutes: 1 + Math.floor(rnd() * 60), now: T0 + Math.floor(rnd() * 30) * DAY, energy: pick<Energy>([1, 2, 3, 4, 5]), equipment: eq, quiet: rnd() < 0.5, focus: rnd() < 0.2 ? pick(PATTERNS) : null };
      const plan = E.planSession(brain, p, [], [], req);
      checkRules(plan, brain, p, req);
      expect(plan.steps.length).toBeGreaterThan(0);
      expect(E.planSession(brain, p, [], [], req)).toEqual(plan);
      if (req.minutes >= 5) {
        const off = Math.abs(plan.estSeconds / (req.minutes * 60) - 1);
        worst = Math.max(worst, off);
        expect(off, `${req.minutes} min got ${plan.estSeconds}s`).toBeLessThanOrEqual(0.12);
      } else {
        expect(plan.steps.length).toBeLessThanOrEqual(3);
        expect(plan.estSeconds).toBeLessThanOrEqual(req.minutes * 60 * 1.12);
      }
      const j = Math.floor(rnd() * plan.steps.length);
      checkRules(E.swapStep(brain, p, plan, j, pick(['hard', 'easy', 'hurts', 'gear'] as const), req), brain, p, req);
    }
    console.log('worst time error', (worst * 100).toFixed(1), 'percent');
  }, 30000);

  it('moves to fresh muscles on a second session, rests after the cap', () => {
    const per = PERSONAS[1];
    let brain = E.initBrain(per.p, per.a, T0);
    const req: PlanRequest = { minutes: 12, now: T0, energy: 3, equipment: ['chair'], quiet: true, focus: null };
    const sessions: SessionLog[] = [];
    const first = E.planSession(brain, per.p, sessions, [], req);
    const sets = first.steps.map((_, i) => perform(first, i, per.truth, T0 + i * 60000));
    for (const l of sets) brain = E.applySet(brain, l);
    sessions.push({ id: 'a', planId: first.id, title: first.title, kind: first.kind, startedAt: T0, endedAt: T0 + 720000, minutesPlanned: 12, sets, xp: 0, bestCombo: 0, goldenReps: 0 });
    const later = T0 + 3600000;
    const ready = E.readiness(brain, later);
    const second = E.planSession(brain, per.p, sessions, [], { ...req, now: later });
    for (const p of second.focus) expect(ready[p]).toBeGreaterThanOrEqual(70);
    const capped = E.planSession(brain, per.p, [{ ...sessions[0], endedAt: T0 + 46 * 60000 }], [], { ...req, now: later });
    expect(capped.kind).toBe('recovery');
    const hardLog = { ...sets[2], effort: 3 as const, done: Math.max(2, Math.floor(sets[2].target / 2)) };
    const adapted = E.adaptMidSession(brain, first, 2, hardLog);
    const rest = adapted.steps.filter((st, i) => i > 2 && st.exerciseId === hardLog.exerciseId);
    expect(rest.length).toBeGreaterThan(0);
    for (const st of rest) expect(st.target).toBeLessThan(first.steps.find((x) => x.id === st.id)!.target);
    // not even one: that move is dropped for today
    const gone = E.adaptMidSession(brain, first, 2, { ...hardLog, done: 0 });
    expect(gone.steps.filter((st, i) => i > 2 && st.exerciseId === hardLog.exerciseId)).toHaveLength(0);
    expect(E.nextUnlock(brain, 'push', ['chair'], later)?.exercise.pattern).toBe('push');
    expect(E.abilityNow(brain, 'push', later + 200 * DAY)).toBeGreaterThanOrEqual(brain.ability.push.mean * 0.749);
  });

  it('net beats no net for a strong time-of-day person', () => {
    const run = (useNet: boolean) => {
      s = 5;
      let brain = E.initBrain(PERSONAS[1].p, PERSONAS[1].a, T0);
      let err = 0, n = 0;
      for (let d = 0; d < 80; d++) {
        const hour = rnd() < 0.5 ? 6 : 18;
        const now = new Date(2026, 0, 5 + d, hour).getTime();
        const x = E.defaultFeatures({ now, daysSince: 1, gap: 0 });
        const truth = 36 + (hour === 18 ? 6 : -6);
        const max = 8 * Math.exp((truth + (rnd() - 0.5) * 3 - 34) / 14);
        if (!useNet) brain = { ...brain, net: { ...brain.net, w: [brain.net.w[0].map(() => 0), brain.net.w[1].map(() => 0)], b: [brain.net.b[0].map(() => 0), [0]] } };
        const pred = E.predictMax(brain, 'pushup', now, useNet ? x : undefined);
        if (d >= 20) { err += Math.abs(14 * Math.log(Math.max(0.5, pred) / max)); n++; }
        const done = Math.round(max);
        brain = E.applySet(brain, { id: 'n', t: now, exerciseId: 'pushup', block: 'main', target: done, done, unit: 'reps', form: null, cleanReps: null, effort: 3, source: 'camera', predictedMax: pred, features: useNet ? x : [] });
      }
      return err / n;
    };
    const a = run(true), b = run(false);
    console.log('prediction error in ability points: net', a.toFixed(2), 'no net', b.toFixed(2));
    expect(a).toBeLessThan(b);
  });
});
