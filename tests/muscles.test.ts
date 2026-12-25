import { describe, expect, it } from 'vitest';
import { EX, EXERCISES } from '../src/data/exercises';
import { MUSCLES } from '../src/types';
import type { Assessment, BrainState, Equipment, Gender, Goal, Muscle, PlanRequest, Profile, SessionLog, SessionPlan, SetLog, SoreSpot } from '../src/types';
import * as E from '../src/engine';
import { loads } from '../src/engine/spots';

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const DAY = 86400000;
const T0 = new Date(2026, 0, 5, 8).getTime();
const GEAR: Equipment[] = ['bar', 'chair', 'wall', 'table', 'band', 'dumbbell', 'backpack'];
const SORE: SoreSpot[] = ['knee', 'shoulder', 'wrist', 'elbow', 'lowerBack', 'neck', 'ankle'];

const profile = (o: Partial<Profile> = {}): Profile => ({
  name: 'x', heightCm: null, weightKg: null, goals: ['strength'], equipment: ['wall', 'chair'], sore: [], minutes: 20,
  daysPerWeek: 4, anchor: 'tea', remindHour: 18, reason: '', createdAt: T0, ...o,
});
const assess: Assessment = { pushups: 9, pushupKind: 'full', squats: 25, plankSec: 45, pullups: null, hangSec: null, experience: 2, jogMin: 8 };
const start = (p: Profile = profile()) => E.initBrain(p, assess, T0);
const set = (id: string, o: Partial<SetLog> = {}): SetLog => ({
  id: 's', t: T0 + 3600000, exerciseId: id, block: 'main', target: 10, done: 10, unit: EX[id].mode === 'hold' ? 'sec' : 'reps',
  form: null, cleanReps: null, effort: 3, source: 'camera', predictedMax: 12, features: [], ...o,
});
const req = (o: Partial<PlanRequest> = {}): PlanRequest => ({ minutes: 20, now: T0 + DAY, energy: 3, equipment: ['wall', 'chair'], quiet: false, focus: null, ...o });
const strength = (b: BrainState, m: Muscle) => E.muscleScores(b, T0 + 3600000)[m].strength;
const stamina = (b: BrainState, m: Muscle) => E.muscleScores(b, T0 + 3600000)[m].stamina;

/** Several planned sessions done exactly as asked, on camera where there is one. */
function train(p: Profile, days: number, r: Partial<PlanRequest> = {}) {
  let brain = start(p);
  const sessions: SessionLog[] = [], plans: SessionPlan[] = [];
  for (let d = 0; d < days; d++) {
    const now = T0 + (d * 2 + 1) * DAY;
    const plan = E.planSession(brain, p, sessions, [], req({ equipment: p.equipment, ...r, now }));
    const sets = plan.steps.map((s, i) => set(s.exerciseId, { id: s.id, t: now + i * 60000, block: s.block, target: s.target, done: s.target, form: EX[s.exerciseId].camera ? 80 : null, effort: s.block === 'main' || s.block === 'finisher' ? 2 : null, source: EX[s.exerciseId].camera ? 'camera' : 'tap', predictedMax: s.predictedMax, features: s.features }));
    for (const l of sets) brain = E.applySet(brain, l);
    sessions.push({ id: `s${d}`, planId: plan.id, title: plan.title, kind: plan.kind, startedAt: now, endedAt: now + plan.estSeconds * 1000, minutesPlanned: plan.minutes, sets, xp: 0, bestCombo: 0, goldenReps: 0 });
    plans.push(plan);
  }
  return { brain, sessions, plans };
}

const sane = (b: BrainState, now = T0 + DAY) => {
  for (const s of Object.values(E.muscleScores(b, now))) for (const v of [s.strength, s.stamina]) {
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
  }
  for (const a of Object.values(b.ability)) expect(Number.isFinite(a.mean) && a.mean >= 0 && a.mean <= 100).toBe(true);
  for (const f of Object.values(b.fatigue)) expect(Number.isFinite(f)).toBe(true);
};

describe('who gets the credit', () => {
  it('only the camera really raises a score', () => {
    const big = { done: 40, target: 40, predictedMax: 40 };
    const b = start();
    const cam = E.applySet(b, set('pushup', big)), tap = E.applySet(b, set('pushup', { ...big, source: 'tap' }));
    const gain = (x: BrainState) => x.ability.push.mean - b.ability.push.mean;
    expect(gain(cam)).toBeGreaterThan(3);
    expect(gain(tap)).toBeGreaterThanOrEqual(0);
    expect(gain(tap)).toBeLessThanOrEqual(gain(cam) * 0.3);
    expect(strength(tap, 'chest') - strength(b, 'chest')).toBeLessThanOrEqual((strength(cam, 'chest') - strength(b, 'chest')) * 0.3);
    // a whole day of wild claims still does not reach the far end of the ladder
    let liar = b;
    for (let i = 0; i < 10; i++) liar = E.applySet(liar, set('pushup', { done: 1e9, target: 1e9, predictedMax: 1e9, source: 'tap', t: T0 + i * 60000 }));
    expect(liar.ability.push.mean - b.ability.push.mean).toBeLessThanOrEqual(18);
    // and a net that only ever hears claims learns nothing
    expect(liar.net.seen).toBe(b.net.seen);
  });

  it('honest bad news counts in full without a camera', () => {
    const b = start();
    const tap = E.applySet(b, set('pushup', { done: 2, target: 10, source: 'tap' }));
    const cam = E.applySet(b, set('pushup', { done: 2, target: 10 }));
    expect(tap.ability.push.mean).toBeCloseTo(cam.ability.push.mean, 6);
    expect(tap.ability.push.mean).toBeLessThan(b.ability.push.mean);
  });

  it('main muscles move much more than helpers', () => {
    const b = start();
    const after = E.applySet(b, set('pushup', { done: 30, target: 30, predictedMax: 30 }));
    const up = (m: Muscle) => strength(after, m) - strength(b, m);
    expect(up('chest')).toBeGreaterThan(1);
    expect(up('chest')).toBeGreaterThan(up('shoulders') * 1.5);
    expect(up('chest')).toBeGreaterThan(up('abs') * 4);
    expect(up('abs')).toBeGreaterThanOrEqual(0);
    expect(up('calves')).toBe(0);
    // failing the move says nothing bad about a helper
    const failed = E.applySet(b, set('pushup', { done: 1, target: 10 }));
    expect(strength(failed, 'chest')).toBeLessThan(strength(b, 'chest'));
    expect(strength(failed, 'abs')).toBeCloseTo(strength(b, 'abs'), 6);
  });

  it('stamina follows reps, and walking feeds heart and legs only', () => {
    const b = start();
    const many = E.applySet(b, set('bridge', { done: 45, target: 45, predictedMax: 45 }));
    expect(stamina(many, 'glutes') - stamina(b, 'glutes')).toBeGreaterThan(1);
    expect(strength(many, 'glutes')).toBeCloseTo(strength(b, 'glutes'), 6);
    const walked = E.applyMove(b, { id: 'm', startedAt: T0, endedAt: T0 + 1800000, kind: 'jog', steps: 3000, distanceM: 2000, climbM: 0, activeSec: 1800, rejectedSec: 0, avgCadence: 100, usedGps: true, xp: 0 });
    expect(stamina(walked, 'heart')).toBeGreaterThanOrEqual(stamina(b, 'heart'));
    expect(stamina(walked, 'calves')).toBeGreaterThan(stamina(b, 'calves'));
    for (const m of MUSCLES) expect(strength(walked, m)).toBeCloseTo(strength(b, m), 6);
  });

  it('an easy or slow set never drags a score down', () => {
    const b = start();
    // a light set on a move far below them, rated "just right"
    const light = E.applySet(b, set('calf-raise', { done: 10, target: 10, predictedMax: 40, effort: 2 }));
    expect(light.ability.legs.mean).toBeCloseTo(b.ability.legs.mean, 6);
    expect(strength(light, 'calves')).toBeGreaterThanOrEqual(strength(b, 'calves') - 1e-9);
    const cool = E.applySet(b, set('chin-tuck', { block: 'cooldown', effort: null, source: 'tap' }));
    expect(cool.ability.posture.mean).toBe(b.ability.posture.mean);
  });
});

describe('getting to know you', () => {
  const signedUp = ['pushup', 'squat', 'plank', 'pullup', 'hang'];
  it('gives 6 to 9 camera moves that cover a lot and repeat nothing', () => {
    for (const equipment of [[], ['wall'], ['chair', 'wall', 'table', 'bar', 'backpack']] as Equipment[][]) {
      const list = E.assessmentTests(profile({ equipment }));
      expect(list.length).toBeGreaterThanOrEqual(6);
      expect(list.length).toBeLessThanOrEqual(9);
      for (const e of list) {
        expect(e.camera).not.toBeNull();
        expect(signedUp).not.toContain(e.id);
        expect(e.noisy).not.toBe(true);
        expect(e.equipment.every((q) => equipment.includes(q))).toBe(true);
        if (e.role !== 'neck') expect(e.level).toBeLessThanOrEqual(30);
      }
      const covered = new Set(list.flatMap((e) => Object.keys(e.muscles)));
      expect(covered.size).toBeGreaterThanOrEqual(11);
    }
  });

  it('respects sore spots, even when that leaves fewer than 6', () => {
    for (let i = 0; i < 200; i++) {
      const p = profile({ sore: SORE.filter(() => rnd() < 0.4), equipment: GEAR.filter(() => rnd() < 0.4) });
      for (const e of E.assessmentTests(p)) expect((e.avoidIf ?? []).some((s) => p.sore.includes(s))).toBe(false);
    }
    // where it breaks: with seven spots sore every testable move loads one of them, so there is nothing to ask
    expect(E.assessmentTests(profile({ sore: SORE, equipment: [] }))).toEqual([]);
  });

  it('a typed number raises far less than a camera count', () => {
    const b = start();
    for (const id of ['calf-raise', 'prone-pulldown', 'row-table', 'climbers']) {
      const cam = E.applyTest(b, id, 500, T0), typed = E.applyTest(b, id, 500, T0, false);
      for (const m of MUSCLES) for (const read of [strength, stamina]) {
        const got = read(typed, m) - read(b, m);
        expect(got).toBeLessThanOrEqual(Math.max(0, read(cam, m) - read(b, m)) * 0.3 + 1e-9);
      }
      const p = EX[id].pattern;
      expect(typed.ability[p].mean - b.ability[p].mean).toBeLessThanOrEqual(1.81);
    }
  });

  it('a result moves the muscles it used', () => {
    const b = start();
    const weak = E.applyTest(b, 'calf-raise', 4, T0), strong = E.applyTest(b, 'calf-raise', 60, T0);
    expect(strength(weak, 'calves')).toBeLessThan(strength(b, 'calves') - 5);
    expect(stamina(strong, 'calves')).toBeGreaterThan(stamina(b, 'calves'));
    expect(strength(strong, 'calves')).toBeGreaterThanOrEqual(strength(b, 'calves') - 1e-9);
    expect(Math.abs(strength(weak, 'hamstrings') - strength(b, 'hamstrings'))).toBeLessThan(1);
    // one weak calf test does not wreck a leg score that squats already measured
    expect(weak.ability.legs.mean).toBe(b.ability.legs.mean);
    // a short march says nothing bad about the heart
    expect(stamina(E.applyTest(b, 'march', 20, T0), 'heart')).toBeCloseTo(stamina(b, 'heart'), 6);
  });
});

describe('the planner', () => {
  it('adds targeted moves for what lags', () => {
    const p = profile({ gender: 'man' });
    let b = start(p);
    b = E.applyTest(b, 'calf-raise', 3, T0);
    const plan = E.planSession(b, p, [], [], req());
    expect(plan.steps.some((s) => s.exerciseId === 'calf-raise')).toBe(true);
    expect(plan.why.join(' ')).toMatch(/calves/);
  });

  it("'presence' raises the share of priority work, and only then says so", () => {
    for (const gender of ['man', 'woman'] as Gender[]) {
      const wanted: Muscle[] = gender === 'man' ? ['neck', 'upperBack', 'shoulders', 'lats', 'forearms', 'chest'] : ['upperBack', 'shoulders', 'glutes', 'quads', 'hamstrings', 'abs', 'obliques', 'lats'];
      // share of main sets whose hardest-working muscle is one presence leans on
      const share = (goals: Goal[], minutes: number) => {
        const { plans } = train(profile({ gender, goals, equipment: ['wall', 'chair', 'table', 'bar'] }), 14, { minutes });
        let hit = 0, all = 0;
        for (const plan of plans) for (const s of plan.steps) if (s.block === 'main') {
          const top = (Object.entries(EX[s.exerciseId].muscles) as [Muscle, number][]).sort((a, b) => b[1] - a[1])[0][0];
          all++;
          if (wanted.slice(0, gender === 'man' ? 6 : 3).includes(top)) hit++;
        }
        return { share: hit / all, why: plans.flatMap((x) => x.why).join(' ') };
      };
      for (const minutes of [10, 20]) {
        const plain = share(['strength'], minutes), loud = share(['strength', 'presence'], minutes);
        console.log(gender, minutes, 'min: priority sets', plain.share.toFixed(2), '->', loud.share.toFixed(2));
        expect(loud.share).toBeGreaterThan(plain.share + 0.05);
      }
      const plain = share(['strength'], 20), loud = share(['strength', 'presence'], 20);
      expect(plain.why).not.toMatch(/intimidat|presence/i);
      expect(loud.why).toMatch(/Look intimidating/);
    }
  });

  it('includes a slow careful set 2 to 3 times a week and never names it', () => {
    for (const daysPerWeek of [2, 3, 4, 5, 6, 7]) {
      const p = profile({ daysPerWeek });
      const brain = start(p), sessions: SessionLog[] = [];
      let slow = 0;
      for (let d = 0; d < 28; d++) {
        if (d % 7 >= daysPerWeek) continue;
        const now = T0 + d * DAY;
        const plan = E.planSession(brain, p, sessions, [], req({ now }));
        if (plan.steps.some((s) => s.tip === 'Hold steady' || s.tip === 'Lower for three seconds')) slow++;
        expect(JSON.stringify(plan)).not.toMatch(/tendon|ligament|presence/i);
        sessions.push({ id: `s${d}`, planId: plan.id, title: plan.title, kind: plan.kind, startedAt: now, endedAt: now + 1, minutesPlanned: 20, sets: [], xp: 0, bestCombo: 0, goldenReps: 0 });
      }
      expect(slow / 4).toBeGreaterThanOrEqual(2);
      expect(slow / 4).toBeLessThanOrEqual(3);
    }
  });

  it('keeps hidden work safe: sore spots, gear, quiet, new and weak people', () => {
    let necks = 0;
    for (let i = 0; i < 60; i++) {
      const p = profile({ gender: (['man', 'woman', 'unsaid'] as Gender[])[i % 3], goals: ['presence', 'muscle'], sore: i % 2 ? ['knee'] : SORE.filter(() => rnd() < 0.2), equipment: GEAR.filter(() => rnd() < 0.5), minutes: 8 + (i % 30) });
      const quiet = i % 4 < 2;
      const { brain, plans } = train(p, 5, { quiet, minutes: p.minutes });
      sane(brain);
      plans.forEach((plan, day) => {
        for (const s of plan.steps) {
          const e = EX[s.exerciseId];
          expect(loads(e).some((x) => p.sore.includes(x)), e.id).toBe(false);
          expect(e.equipment.every((q) => p.equipment.includes(q))).toBe(true);
          if (quiet) expect(e.noisy).not.toBe(true);
          if (p.sore.includes('knee')) expect(e.id).not.toBe('wall-sit');
          // the neck was never measured: nothing past the chin tuck and the hand press
          if ((e.muscles.neck ?? 0) >= 0.5) { necks++; expect(['chin-tuck', 'neck-press']).toContain(e.id); }
          if (e.id === 'chin-tuck') expect(s.target).toBeLessThanOrEqual(5);
          // the first five lessons are new ground: reps in reserve on everything that is real work
          if (day < 5 && (e.role === 'ladder' || e.role === 'cardio')) expect(s.target, e.id).toBeLessThanOrEqual(Math.max(e.mode === 'hold' ? 5 : 1, s.predictedMax - (e.mode === 'hold' ? 5.9 : 2.9)));
        }
      });
    }
    expect(necks).toBeGreaterThan(0);
  }, 60000);

  it('reacts to what the camera saw', () => {
    const p = profile({ minutes: 15 });
    const b = start(p);
    const push = E.planSession(b, p, [], [], req()).steps.find((s) => EX[s.exerciseId].camera?.detector === 'pushup' && s.block === 'main')!;
    expect(push).toBeDefined();
    let rough = E.applySet(b, set(push.exerciseId, { form: 40, fix: 'Hips are sagging' }));
    expect(rough.form![push.exerciseId]).toMatchObject({ form: 40, fix: 'Hips are sagging', sets: 1 });
    rough = E.applySet(rough, set(push.exerciseId, { form: 45, fix: 'Hips are sagging' }));
    expect(rough.form![push.exerciseId].sets).toBe(2);
    const after = E.planSession(rough, p, [], [], req());
    const main = after.steps.filter((s) => s.block === 'main');
    const same = main.find((s) => s.exerciseId === push.exerciseId);
    const easier = main.find((s) => EX[s.exerciseId].camera?.detector === 'pushup' && EX[s.exerciseId].level < EX[push.exerciseId].level);
    expect(!!easier || !same || same.target < push.target).toBe(true);
    expect(main.some((s) => /glutes|hips/i.test(s.tip ?? ''))).toBe(true);
    // sagging twice brings in a plank
    expect(after.steps.some((s) => s.exerciseId === 'plank' || s.exerciseId === 'dead-bug')).toBe(true);
    // no camera, no memory
    expect(E.applySet(b, set('pushup', { form: 20, source: 'tap' })).form).toEqual({});

    const first = E.planSession(b, p, [], [], req());
    const i = first.steps.findIndex((s) => s.block === 'main' && s.setCount > 1 && EX[s.exerciseId].camera);
    const st = first.steps[i];
    const later = (plan: SessionPlan) => plan.steps.filter((s, k) => k > i && s.exerciseId === st.exerciseId);
    const bad = E.adaptMidSession(b, first, i, set(st.exerciseId, { target: st.target, done: st.target, form: 35, effort: 2, fix: 'Go lower' }));
    for (const s of later(bad)) { expect(s.target).toBeLessThan(st.target); expect(s.tip).toBe('Go a little lower each time'); }
    const good = E.adaptMidSession(b, first, i, set(st.exerciseId, { target: st.target, done: st.target, form: 95, effort: 2 }));
    later(good).forEach((s, k) => expect(s.target).toBeGreaterThanOrEqual(later(first)[k].target));
    expect(later(good).some((s, k) => s.target > later(first)[k].target)).toBe(true);
    const claimed = E.adaptMidSession(b, first, i, set(st.exerciseId, { target: st.target, done: st.target, form: 95, effort: 2, source: 'tap' }));
    expect(claimed).toBe(first);
  });
});

describe('what stress runs turned up', () => {
  it('weeks of claims without the camera climb no faster than training would', () => {
    const p = profile({ equipment: ['wall', 'chair', 'bar', 'table'], minutes: 30 });
    let b = start(p);
    const was = b.ability;
    const sessions: SessionLog[] = [];
    for (let d = 0; d < 40; d++) {
      const now = T0 + (d + 1) * DAY;
      const plan = E.planSession(b, p, sessions, [], req({ now, equipment: p.equipment, minutes: 30 }));
      const sets = plan.steps.map((s) => set(s.exerciseId, { t: now, block: s.block, target: s.target, done: 500, effort: 1, source: 'tap', predictedMax: s.predictedMax }));
      for (const l of sets) b = E.applySet(b, l);
      sessions.push({ id: `s${d}`, planId: plan.id, title: plan.title, kind: plan.kind, startedAt: now, endedAt: now + 1, minutesPlanned: 30, sets, xp: 0, bestCombo: 0, goldenReps: 0 });
    }
    for (const k of ['push', 'pull', 'legs', 'core'] as const) expect(b.ability[k].mean - was[k].mean).toBeLessThan(25);
  });

  it('completing what was asked never lowers a score', () => {
    const b = start();
    for (const id of ['plank', 'side-plank', 'crunch', 'pushup', 'wall-sit']) {
      const after = E.applySet(b, set(id, { target: 6, done: 6, predictedMax: 9, effort: 2, form: 90 }));
      for (const m of MUSCLES) for (const read of [strength, stamina]) expect(read(after, m)).toBeGreaterThanOrEqual(read(b, m) - 1e-9);
      expect(after.ability[EX[id].pattern].mean).toBeGreaterThanOrEqual(b.ability[EX[id].pattern].mean - 1e-9);
    }
  });

  it('no jumping on a sore leg, no neck work on a sore neck, warm-ups stay easy', () => {
    for (let i = 0; i < 40; i++) {
      const leg = i % 2 === 0;
      const p = profile({ gender: 'man', goals: ['presence', 'stamina'], sore: leg ? ['knee'] : ['neck'], equipment: GEAR.filter(() => rnd() < 0.5), minutes: 10 + i });
      for (const plan of train(p, 6, { minutes: p.minutes }).plans) for (const s of plan.steps) {
        if (leg) expect(EX[s.exerciseId].noisy).not.toBe(true);
        else expect(loads(EX[s.exerciseId])).not.toContain('neck');
        if (s.block === 'warmup') expect(s.target).toBeLessThanOrEqual(Math.max(1, s.predictedMax * 0.6 + 0.1));
      }
    }
  }, 60000);

  it('rotates through a muscle that has been left alone', () => {
    const p = profile({ gender: 'man', goals: ['strength', 'presence'], minutes: 30 });
    const hit = new Set(train(p, 9).sessions.flatMap((s) => s.sets.flatMap((x) => Object.entries(EX[x.exerciseId].muscles).filter(([, v]) => v! >= 0.4).map(([m]) => m))));
    for (const m of ['chest', 'lats', 'abs', 'glutes', 'quads', 'hamstrings', 'calves']) expect(hit).toContain(m);
  });

  it('a date set a year ahead does not leave the muscles tired for good', () => {
    let b = start();
    for (let i = 0; i < 8; i++) b = E.applySet(b, set('squat', { t: T0 + 365 * DAY }));
    expect(E.readiness(b, T0 + DAY).legs).toBe(100);
    expect(E.applySet(b, set('squat', { t: T0 + DAY })).fatigueT).toBe(T0 + DAY);
  });

  it('a run found days later keeps the tiredness of the work done since, and moves no clock back', () => {
    const now = T0 + 5 * DAY;
    const b = E.applySet(start(), set('squat', { t: now, done: 30, target: 30, predictedMax: 35 }));
    const late = E.applyMove(b, { id: 'm', startedAt: T0 + DAY, endedAt: T0 + DAY + 1800000, kind: 'run', steps: 4000, distanceM: 4000, climbM: 0, activeSec: 1800, rejectedSec: 0, avgCadence: 160, usedGps: true, xp: 0 }, now);
    expect(late.fatigueT).toBe(b.fatigueT);
    for (const m of ['quads', 'glutes', 'heart'] as const) expect(late.fatigue[m]).toBeGreaterThanOrEqual(b.fatigue[m]);
    expect(late.ability.engine.t).toBeGreaterThanOrEqual(b.ability.engine.t);
    expect(late.muscles!.heart.t).toBeGreaterThanOrEqual(b.muscles!.heart.t);
  });
  it('a zero from a camera that saw nothing changes nothing', () => {
    const b = start();
    expect(E.applyTest(b, 'calf-raise', 0, T0)).toBe(b);
  });
});

describe('messy input', () => {
  const junk = [NaN, Infinity, -Infinity, -5, 0, 1e12, undefined, null, '12'] as unknown as number[];
  const pickJunk = () => junk[Math.floor(rnd() * junk.length)];

  it('junk sets, tests, moves and requests do not break anything', () => {
    const p = profile();
    let b = start(p);
    for (let i = 0; i < 600; i++) {
      const e = EXERCISES[Math.floor(rnd() * EXERCISES.length)];
      const messy = <T,>(good: T) => (rnd() < 0.35 ? (pickJunk() as unknown as T) : good);
      b = E.applySet(b, set(e.id, { t: messy(T0 + i * 1000), target: messy(10), done: messy(12), form: messy(70), cleanReps: messy(8), effort: messy(2 as const), predictedMax: messy(14), features: rnd() < 0.3 ? [NaN, 1] : [], fix: messy('Go lower'), source: rnd() < 0.5 ? 'tap' : 'camera' }));
      b = E.applyTest(b, rnd() < 0.1 ? 'not-a-move' : e.id, messy(15), messy(T0 + i * 1000));
      b = E.applyMove(b, { id: 'm', startedAt: T0, endedAt: messy(T0 + i * 1000), kind: rnd() < 0.2 ? ('swim' as never) : 'walk', steps: 0, distanceM: 0, climbM: 0, activeSec: messy(900), rejectedSec: 0, avgCadence: 0, usedGps: false, xp: 0 });
    }
    sane(b);
    for (const minutes of junk) {
      const plan = E.planSession(b, p, [], [], req({ minutes, energy: minutes as never }));
      expect(plan.steps.length).toBeGreaterThan(0);
      for (const s of plan.steps) expect(Number.isInteger(s.target) && s.target >= 1 && s.target <= 180 && Number.isFinite(s.restSec)).toBe(true);
    }
  }, 30000);

  it('loads old and damaged saves', () => {
    const p = profile();
    const b = start(p);
    const { muscles: _m, form: _f, ...old } = b;
    sane(old);
    for (const m of MUSCLES) expect(E.muscleScores(old, T0)[m].strength).toBeGreaterThan(0);
    expect(E.planSession(old, p, [], [], req()).steps.length).toBeGreaterThan(0);
    const next = E.applySet(old, set('pushup', { form: 90 }));
    expect(Object.keys(next.muscles!)).toHaveLength(MUSCLES.length);
    const broken = { ...b, muscles: { chest: { strength: NaN, stamina: 'x' } } as never, form: { pushup: { form: NaN, fix: 7, t: 'y', sets: 'z' }, squat: null } as never };
    sane(broken);
    expect(E.planSession(broken, p, [], [], req()).steps.length).toBeGreaterThan(0);
    // saved data goes through JSON and comes back the same
    expect(E.muscleScores(JSON.parse(JSON.stringify(next)), T0)).toEqual(E.muscleScores(next, T0));
  });

  it('long breaks fade muscles gently', () => {
    const b = start();
    const now = E.muscleScores(b, T0).chest.strength, later = E.muscleScores(b, T0 + 400 * DAY).chest.strength;
    expect(later).toBeLessThan(now);
    expect(later).toBeGreaterThanOrEqual(now * 0.749);
  });
});
