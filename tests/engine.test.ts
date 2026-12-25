import { describe, expect, it } from 'vitest';
import { EX, EXERCISES } from '../src/data/exercises';
import { PATTERNS } from '../src/types';
import type { Assessment, BrainState, Energy, Equipment, PainNote, Pattern, PlanRequest, Profile, SessionLog, SessionPlan, SetLog, SoreSpot } from '../src/types';
import * as E from '../src/engine';
import { loads } from '../src/engine/spots';

let s = 99;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const DAY = 86400000;
const T0 = new Date(2026, 0, 5, 8).getTime();

const profile = (o: Partial<Profile>): Profile => ({
  name: 'x', heightCm: null, weightKg: null, goals: ['strength'], equipment: [], sore: [], minutes: 15,
  daysPerWeek: 4, anchor: 'tea', remindHour: 18, reason: '', createdAt: T0, ...o,
});
const assess = (o: Partial<Assessment>): Assessment => ({
  pushups: null, pushupKind: 'knee', squats: null, plankSec: null, pullups: null, hangSec: null, experience: 1, jogMin: 3, ...o,
});

type Truth = Record<Pattern, number>;
const PERSONAS: { name: string; p: Profile; a: Assessment; truth: Truth }[] = [
  { name: 'beginner', p: profile({}), a: assess({ pushups: 5, squats: 12, plankSec: 20, experience: 0 }), truth: { push: 18, pull: 14, legs: 24, core: 20, posture: 16, engine: 18 } },
  { name: 'adult with chair', p: profile({ equipment: ['chair'] }), a: assess({ pushupKind: 'full', pushups: 8, squats: 25, plankSec: 40, experience: 2 }), truth: { push: 36, pull: 22, legs: 36, core: 30, posture: 24, engine: 28 } },
  { name: 'strong with bar', p: profile({ equipment: ['bar', 'chair', 'wall'] }), a: assess({ pushupKind: 'full', pushups: 30, squats: 50, plankSec: 100, pullups: 10, experience: 4 }), truth: { push: 56, pull: 58, legs: 54, core: 48, posture: 40, engine: 42 } },
  { name: 'weak with bad knees', p: profile({ sore: ['knee'], equipment: ['chair', 'wall'], goals: ['posture'] }), a: assess({ pushupKind: 'wall', pushups: 10, squats: 8, plankSec: 15, experience: 0 }), truth: { push: 12, pull: 10, legs: 14, core: 14, posture: 12, engine: 10 } },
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
    expect(loads(e).some((x) => p.sore.includes(x)), `${e.id} loads a sore spot`).toBe(false);
    if (r.quiet) expect(e.noisy).not.toBe(true);
    if (e.noisy) expect(E.abilityNow(brain, 'legs', r.now)).toBeGreaterThanOrEqual(22);
    // weak at this kind of move: nothing far above it, and reps left in the tank
    if (e.role !== 'neck' && E.abilityNow(brain, e.pattern, r.now) < 20) {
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
      const p = profile({ sore: sore.filter(() => rnd() < 0.15), equipment: eq, goals: rnd() < 0.5 ? ['posture'] : ['muscle'] });
      const brain = E.initBrain(p, assess({ pushups: Math.floor(rnd() * 30), squats: Math.floor(rnd() * 50), experience: pick([0, 1, 2, 3, 4]) }), T0);
      const req: PlanRequest = { minutes: 1 + Math.floor(rnd() * 60), now: T0 + Math.floor(rnd() * 30) * DAY, energy: pick<Energy>([1, 2, 3, 4, 5]), equipment: eq, quiet: rnd() < 0.5, focus: rnd() < 0.2 ? pick(PATTERNS) : null };
      const plan = E.planSession(brain, p, [], [], req);
      checkRules(plan, brain, p, req);
      expect(plan.steps.length).toBeGreaterThan(0);
      expect(E.planSession(brain, p, [], [], req)).toEqual(plan);
      // sore spots can leave too little safe work to fill the time: shorter is fine when the lesson says so, longer is not
      if (req.minutes >= 5 && (p.sore.length >= 2 || plan.why.some((w) => w.includes('shorter')))) {
        expect(plan.estSeconds).toBeLessThanOrEqual(req.minutes * 60 * 1.12);
      } else if (req.minutes >= 5) {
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

const req = (p: Profile, now: number, minutes = 20): PlanRequest => ({ minutes, energy: 3, now, equipment: p.equipment, quiet: false, focus: null });
const ready = profile({ equipment: ['wall', 'chair', 'table', 'backpack'], goals: ['strength'] });
const start = (p: Profile) => E.initBrain(p, assess({ pushupKind: 'full', pushups: 9, squats: 25, plankSec: 45, experience: 2, jogMin: 8 }), T0);
const planFor = (brain: BrainState, p: Profile, now = T0 + DAY, sessions: SessionLog[] = [], minutes = 20) => E.planSession(brain, p, sessions, [], req(p, now, minutes));
const ids = (plan: SessionPlan) => plan.steps.map((x) => x.exerciseId);

describe('pain', () => {
  it('knows what every move loads, at least what the move itself warns about', () => {
    for (const e of EXERCISES) {
      expect(loads(e).length, e.id).toBeGreaterThan(0);
      for (const spot of e.avoidIf ?? []) expect(loads(e), `${e.id} misses ${spot}`).toContain(spot);
    }
    expect(loads(EX.squat)).toContain('knee');
  });

  it('tells the kinds apart over time', () => {
    const at = (kind: PainNote['kind'], days: number, level: PainNote['level'] = 2) =>
      E.painState(profile({ pain: [{ spot: 'knee', kind, level, t: T0 }] }), T0 + days * DAY);
    expect(at('burn', 0)).toEqual({ avoid: [], gentle: ['knee'] });
    expect(at('burn', 3)).toEqual({ avoid: [], gentle: [] });
    expect(at('stiff', 5, 3).avoid).toEqual([]);
    expect(at('sharp', 1).avoid).toEqual(['knee']);
    expect(at('sharp', 4)).toEqual({ avoid: [], gentle: ['knee'] });
    expect(at('sharp', 20)).toEqual({ avoid: [], gentle: [] });
    // tingling never goes away by itself, and takes the trunk with it
    expect(at('nerve', 200).avoid.sort()).toEqual(['ankle', 'hip', 'knee', 'lowerBack', 'neck', 'upperBack']);
  });

  it('removes nothing for a burn, keeps training a stiff spot, and drops it for sharp pain', () => {
    const brain = start(ready);
    const knee = (kind: PainNote['kind'], level: PainNote['level'] = 2) => ({ ...ready, pain: [{ spot: 'knee' as const, kind, level, t: T0 + DAY }] });
    const loading = (p: Profile, now = T0 + DAY) => ids(planFor(brain, p, now)).filter((i) => loads(EX[i]).includes('knee'));
    expect(loading(ready).length).toBeGreaterThan(0);
    expect(loading(knee('burn')).length).toBeGreaterThan(0);
    expect(loading(knee('stiff')).length).toBeGreaterThan(0);
    expect(loading(knee('sharp'))).toEqual([]);
    expect(loading(knee('injury'))).toEqual([]);
    // weeks later the leg is used again, still without jumping
    for (const i of ids(planFor(brain, knee('injury'), T0 + 30 * DAY))) expect(EX[i].noisy).not.toBe(true);
  });

  it('reworks a running lesson, also when the report is junk', () => {
    const brain = start(ready), plan = planFor(brain, ready);
    const note = (kind: PainNote['kind'], level: PainNote['level'] = 2): PainNote => ({ spot: 'knee', kind, level, t: T0 + DAY });
    const after = (n: PainNote, at = 0) => E.applyPain(brain, { ...ready, pain: [n] }, plan, at, n, req(ready, T0 + DAY)).steps;
    expect(after(note('burn')).map((x) => x.exerciseId)).toEqual(ids(plan));
    expect(after(note('injury'), 2)).toHaveLength(2);
    expect(after(note('sharp')).some((x) => loads(EX[x.exerciseId]).includes('knee'))).toBe(false);
    for (const x of after(note('stiff'))) expect(x.target).toBeGreaterThan(0);
    expect(after(note('sharp'), 999)).toEqual(plan.steps);
    const junk = profile({ sore: ['tail' as SoreSpot], pain: [null as never, { spot: 'elsewhere' as SoreSpot, kind: 'sharp', level: 2, t: T0 }, { spot: 'knee', kind: 'sharp', level: 2, t: NaN }] });
    expect(E.painState(junk, T0)).toEqual({ avoid: [], gentle: [] });
  });

  it('keeps the newest report per spot, but a mild one never wipes out a serious one', () => {
    const n = (kind: PainNote['kind'], days: number): PainNote => ({ spot: 'knee', kind, level: 2, t: T0 + days * DAY });
    expect(E.addPain([n('injury', 0)], n('burn', 1))).toEqual([n('injury', 0)]);
    // a leg that still hurts weeks later goes back to the easiest moves, and stays an injury
    expect(E.addPain([n('injury', 0)], n('stiff', 20))).toEqual([n('injury', 17)]);
    expect(E.addPain([n('nerve', 0)], n('stiff', 60))).toEqual([n('nerve', 0)]);
    expect(E.addPain([n('stiff', 0)], n('sharp', 1))).toEqual([n('sharp', 1)]);
  });

  it('never lifts the limits of a sharp pain because a milder one is reported after it', () => {
    const n = (kind: PainNote['kind'], days: number): PainNote => ({ spot: 'knee', kind, level: 2, t: T0 + days * DAY });
    const knee = (pain: PainNote[], now: number) => EXERCISES.filter((e) => loads(e).includes('knee') && E.moveAllowed(start(ready), { ...ready, pain }, e.id, now)).map((e) => e.id);
    const sharp = [n('sharp', 0)];
    for (const kind of ['stiff', 'nagging', 'burn'] as const) {
      const after = E.addPain(sharp, n(kind, 4));
      expect(knee(after, T0 + 4 * DAY), kind).toEqual(knee(sharp, T0 + 4 * DAY));
    }
    // a sharp pain on a leg that was hurt weeks ago is the injury again, so jumping stays off
    expect(E.addPain([n('injury', 0)], n('sharp', 9))).toEqual([n('injury', 9)]);
  });

  it('leaves "a lot" of hip or upper back pain fewer moves, and a burn takes none away', () => {
    const count = (pain: PainNote[]) => EXERCISES.filter((e) => E.moveAllowed(start(ready), { ...ready, equipment: ['wall', 'chair', 'table', 'backpack', 'bar'], pain }, e.id, T0 + DAY)).length;
    for (const spot of ['hip', 'upperBack'] as const) {
      const at = (level: 1 | 3) => count([{ spot, kind: 'nagging', level, t: T0 }]);
      expect(at(3), spot).toBeLessThan(at(1));
    }
    const strong = { ...start(ready), ability: { ...start(ready).ability, legs: { mean: 45, sd: 8, t: T0 } } };
    for (const spot of ['knee', 'lowerBack', 'neck'] as const) {
      const p: Profile = { ...ready, pain: [{ spot, kind: 'burn', level: 2, t: T0 }] };
      for (const e of EXERCISES) expect(E.moveAllowed(strong, p, e.id, T0 + DAY), `${spot} ${e.id}`).toBe(E.moveAllowed(strong, ready, e.id, T0 + DAY));
    }
  });

  it('never asks for all they have on a spot that had a sharp pain or an injury lately', () => {
    for (const spot of ['knee', 'shoulder', 'neck', 'lowerBack', 'ankle', 'hip'] as const) {
      const p: Profile = { ...ready, neckClear: true, pain: [{ spot, kind: 'sharp', level: 3, t: T0 }] };
      const tests = E.assessmentTests(p, T0 + 5 * DAY);
      expect(tests.filter((e) => loads(e).includes(spot)).map((e) => e.id), spot).toEqual([]);
    }
  });

  it('brings a neck or back back with nothing that warns about it', () => {
    for (const spot of ['neck', 'lowerBack', 'upperBack'] as const) {
      const p: Profile = { ...ready, pain: [{ spot, kind: 'sharp', level: 3, t: T0 }] };
      const back = EXERCISES.filter((e) => e.role !== 'neck' && E.moveAllowed(start(p), p, e.id, T0 + 5 * DAY));
      expect(back.filter((e) => e.avoidIf?.includes(spot)).map((e) => e.id), spot).toEqual([]);
      expect(back.filter((e) => loads(e).includes(spot) && e.level > 30).map((e) => e.id), spot).toEqual([]);
    }
  });

  it('says so when nothing is safe instead of inventing something', () => {
    const all = profile({ sore: ['knee', 'shoulder', 'wrist', 'elbow', 'lowerBack', 'neck', 'ankle', 'upperBack', 'hip'] });
    const plan = planFor(start(all), all);
    expect(plan.steps).toEqual([]);
    expect(plan.why[0]).toMatch(/safe/);
  });
});

describe('neck', () => {
  const clear = { ...ready, neckClear: true, goals: ['presence' as const] };
  const measured = (sec: number, checked = true) => E.applyTest(start(clear), 'neck-test', sec, T0, checked);
  const neckSteps = (brain: BrainState, p: Profile, now = T0 + DAY) => ids(planFor(brain, p, now)).filter((i) => EX[i].role === 'neck');

  it('turns held seconds into the score table, and ignores junk', () => {
    expect([0, 5, 10, 20, 35, 60, 90, 120, 500].map(E.neckScore)).toEqual([0, 10, 20, 35, 50, 70, 88, 100, 100]);
    for (const bad of [NaN, -3, 0, 0.4, Infinity, '25' as never]) expect(E.neckMeasured(measured(bad))).toBe(false);
    // the neck result stays out of the posture score
    expect(measured(90).ability.posture).toEqual(start(clear).ability.posture);
  });

  it('opens steps only by the measured score, and only after the neck questions', () => {
    const open = (brain: BrainState, p: Profile = clear) => E.neckChoices(brain, p, T0).map((e) => e.id);
    expect(open(start(clear))).toEqual(['neck-press']);
    expect(open(measured(5))).toEqual(['neck-press']);
    expect(open(measured(12))).toContain('neck-recline');
    expect(open(measured(12))).not.toContain('neck-lift');
    expect(open(measured(90))).toContain('neck-hold');
    expect(open(measured(90, false))).not.toContain('neck-lift');
    expect(open(measured(90), ready)).toEqual(['neck-press']);
    expect(open(measured(90), { ...clear, neckClear: false })).toEqual([]);
    expect(open(measured(90), { ...clear, sore: ['neck'] })).toEqual([]);
    expect(neckSteps(measured(90), { ...clear, sore: ['neck'] })).toEqual([]);
  });

  it('starts a stiff neck one step easier and still trains it', () => {
    const stiff = { ...clear, pain: [{ spot: 'neck' as const, kind: 'stiff' as const, level: 2 as const, t: T0 }] };
    expect(E.neckChoices(measured(90), stiff, T0 + DAY).map((e) => e.id)).toEqual(['neck-press', 'neck-recline', 'neck-lift']);
    expect(E.neckChoices(start(clear), stiff, T0 + DAY).map((e) => e.id)).toEqual(['neck-press']);
    expect(neckSteps(measured(90), stiff)).toContain('neck-lift');
  });

  it('gives a neck stiff from sitting its chin tucks, however short the lesson', () => {
    for (const level of [1, 3] as const) {
      const p: Profile = { ...ready, pain: [{ spot: 'neck', kind: 'stiff', level, t: T0 }] };
      for (const minutes of [3, 5, 7, 10, 20]) expect(ids(planFor(start(p), p, T0 + DAY, [], minutes)), `${minutes} min`).toContain('chin-tuck');
    }
  });

  it('brings a neck back after a sharp pain at the press only, even when the press itself is out', () => {
    const strong = measured(90);
    const sharp = (spot: SoreSpot, t: number): PainNote => ({ spot, kind: 'sharp', level: 2, t });
    const open = (pain: PainNote[]) => E.neckChoices(strong, { ...ready, neckClear: true, pain }, T0 + 5 * DAY).map((e) => e.id);
    expect(open([sharp('neck', T0)])).toEqual(['neck-press']);
    expect(open([sharp('neck', T0), sharp('wrist', T0 + 5 * DAY)])).toEqual([]);
  });

  it('needs two weak checks in a row to take a step away', () => {
    const open = (brain: BrainState) => E.neckChoices(brain, clear, T0 + 60 * DAY).map((e) => e.id);
    const once = E.applyTest(measured(90), 'neck-test', 8, T0 + 28 * DAY);
    expect(open(once)).toContain('neck-lift');
    expect(open(E.applyTest(once, 'neck-test', 8, T0 + 56 * DAY))).not.toContain('neck-lift');
  });

  it('works the neck at most three days a week, never two days running', () => {
    let brain = measured(90);
    const days: number[] = [], sessions: SessionLog[] = [];
    for (let d = 1; d <= 28; d++) {
      const now = T0 + d * DAY, plan = planFor(brain, clear, now, sessions);
      if (ids(plan).some((i) => EX[i].role === 'neck')) days.push(d);
      const sets = plan.steps.map((x, i) => ({ ...perform(plan, i, { push: 40, pull: 30, legs: 40, core: 35, posture: 30, engine: 30 }, now + i * 1000), done: x.target }));
      for (const l of sets) brain = E.applySet(brain, l);
      sessions.push({ id: `n${d}`, planId: plan.id, title: plan.title, kind: plan.kind, startedAt: now, endedAt: now + 1000, minutesPlanned: 20, sets, xp: 0, bestCombo: 0, goldenReps: 0 });
    }
    expect(days.length).toBeGreaterThan(5);
    days.forEach((d, i) => {
      if (i) expect(d - days[i - 1]).toBeGreaterThan(1);
      expect(days.filter((x) => x > d - 7 && x <= d).length).toBeLessThanOrEqual(3);
    });
  }, 30000);
});

describe('posture', () => {
  it('quietly puts the matching moves into lessons', () => {
    const p: Profile = { ...ready, posture: ['headForward', 'roundShoulders', 'hipsTipped'] };
    const got = new Set(ids(planFor(start(p), p)));
    expect(got.has('chin-tuck') || got.has('open-book')).toBe(true);
    expect(['bridge', 'dead-bug', 'plank', 'hinge', 'hip-flexor'].some((i) => got.has(i))).toBe(true);
    expect(planFor(start(p), p).why.join(' ')).not.toMatch(/posture|pelvis|fix|correct/i);
  });

  it('reads a fresh side scan, not an old one, and survives junk', () => {
    const scan = { t: T0, headForward: 14, roundedShoulders: 0 } as never;
    expect(E.withScan(ready, [scan], T0 + DAY).posture).toContain('headForward');
    expect(E.withScan(ready, [scan], T0 + 90 * DAY).posture ?? []).toEqual([]);
    const junk = { ...ready, posture: ['banana', 'toString', 'headForward', 'headForward'] as never };
    expect(planFor(start(junk), junk).steps.length).toBeGreaterThan(5);
  });
});

describe('caution without age', () => {
  it('jumps only with measured, strong legs and nothing hurting on a leg', () => {
    const strong = { ...start(ready), ability: { ...start(ready).ability, legs: { mean: 45, sd: 8, t: T0 } } };
    expect(E.canJump(strong, ready, T0)).toBe(true);
    expect(E.canJump(start(ready), { ...ready, pain: [{ spot: 'ankle', kind: 'stiff', level: 1, t: T0 }] }, T0)).toBe(false);
    expect(E.canJump({ ...strong, ability: { ...strong.ability, legs: { mean: 45, sd: 20, t: T0 } } }, ready, T0)).toBe(false);
    expect(E.canJump({ ...strong, ability: { ...strong.ability, legs: { mean: 12, sd: 8, t: T0 } } }, ready, T0)).toBe(false);
    expect(E.moveAllowed(start(ready), ready, 'nothing', T0)).toBe(false);
  });
});
