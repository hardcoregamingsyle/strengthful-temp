/** Development and automated-test helper: opens any screen with a believable state. Not in release builds. */
import * as engine from './engine';
import * as game from './game';
import { EX } from './data/exercises';
import { useApp, abilities, uid, type Route } from './store/store';
import type { Assessment, Equipment, Pattern, Profile, SessionLog, SetLog, Tier } from './types';
import { PATTERNS } from './types';

const DAY = 86400000;
const PEOPLE: Record<string, { p: Partial<Profile>; a: Assessment; days: number }> = {
  fresh: { p: { name: 'Sam', equipment: ['wall', 'chair'] }, a: { pushups: 6, pushupKind: 'knee', squats: 18, plankSec: 30, pullups: null, hangSec: null, experience: 1, jogMin: 5 }, days: 0 },
  week3: { p: { name: 'Sam', equipment: ['wall', 'chair', 'table'] }, a: { pushups: 9, pushupKind: 'full', squats: 25, plankSec: 45, pullups: null, hangSec: null, experience: 2, jogMin: 12 }, days: 19 },
  strong: { p: { name: 'Alexandria', equipment: ['wall', 'chair', 'table', 'bar', 'backpack'] }, a: { pushups: 38, pushupKind: 'full', squats: 60, plankSec: 150, pullups: 11, hangSec: 60, experience: 4, jogMin: 40 }, days: 45 },
};

function seed(kind: string) {
  const { p, a, days } = PEOPLE[kind] ?? PEOPLE.week3;
  const end = Date.now();
  let now = end - days * DAY;
  const profile: Profile = {
    name: 'Sam', heightCm: 172, weightKg: null, goals: ['strength', 'posture'], equipment: ['wall'] as Equipment[], sore: [],
    minutes: 15, daysPerWeek: 5, anchor: 'brush my teeth', remindHour: 18, reason: 'I want to do ten pull-ups by summer', createdAt: now, ...p,
  };
  // ?hurt=1 gives them aches and a way of standing, to see the screens that show those
  if (new URLSearchParams(location.search).get('hurt')) Object.assign(profile, {
    pain: [{ spot: 'neck', kind: 'stiff', level: 1, t: now }, { spot: 'knee', kind: 'sharp', level: 3, t: now }], sore: ['ankle'], posture: ['headForward', 'roundShoulders'],
  } satisfies Partial<Profile>);
  useApp.getState().resetAll();
  let brain = engine.snapshot(engine.initBrain(profile, a, now), now);
  let g = game.tick(game.initGame(now), { profile, now }).game;
  const sessions: SessionLog[] = [];
  let r = 11; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let d = 0; d < days; d++) {
    now = end - (days - d) * DAY + rnd() * 3600000;
    g = game.tick(g, { profile, now }).game;
    if (rnd() < 0.24) continue;
    const before = abilities(brain, now);
    const plan = engine.planSession(brain, profile, sessions, [], { minutes: [7, 15, 15, 20][(rnd() * 4) | 0], now, energy: 3, equipment: profile.equipment, quiet: false, focus: null });
    const sets: SetLog[] = [];
    let xp = 0, t = now;
    for (const s of plan.steps) {
      t += engineSec(s.target, s.exerciseId) * 1000 + s.restSec * 1000;
      const log: SetLog = { id: uid(), t, exerciseId: s.exerciseId, block: s.block, target: s.target, done: Math.max(1, Math.round(s.target * (0.9 + rnd() * 0.35))), unit: s.unit, form: EX[s.exerciseId].camera ? Math.round(72 + rnd() * 26) : null, cleanReps: null, effort: s.block === 'main' ? (rnd() < 0.3 ? 1 : 2) : null, source: EX[s.exerciseId].camera ? 'camera' : 'tap', predictedMax: s.predictedMax, features: s.features };
      if (log.form !== null && log.unit === 'reps') log.cleanReps = Math.round(log.done * (log.form / 100));
      sets.push(log); brain = engine.applySet(brain, log); xp += game.setXp(log, 6);
    }
    const log: SessionLog = { id: uid(), planId: plan.id, title: plan.title, kind: plan.kind, startedAt: now, endedAt: t, minutesPlanned: plan.minutes, sets, xp: Math.round(xp), bestCombo: 8 + ((rnd() * 20) | 0), goldenReps: (rnd() * 3) | 0 };
    g = game.finishSession(g, log, { profile, now: t, sessions, abilityBefore: before, abilityAfter: abilities(brain, t) }).game;
    sessions.push(log); brain = engine.snapshot(brain, t);
  }
  g = game.tick(g, { profile, now: end }).game;
  useApp.setState({ assessed: new URLSearchParams(location.search).get('dev') !== 'assess', profile, assessment: a, brain, game: g, sessions, settings: { ...useApp.getState().settings, reminders: false }, prefs: { minutes: 15, energy: 3, focus: null } });
}
const engineSec = (target: number, id: string) => target * (EX[id].mode === 'hold' ? 1 : EX[id].secPerRep) * (EX[id].unilateral ? 2 : 1);

export async function applyDevRoute() {
  (window as unknown as { app: typeof useApp }).app = useApp;
  const q = new URLSearchParams(location.search);
  const dev = q.get('dev');
  if (!dev) return;
  if (dev === 'onboarding') { useApp.getState().resetAll(); return; }
  seed(q.get('seed') ?? 'week3');
  const s = useApp.getState();
  if (dev === 'ladder') { s.go({ name: 'ladder', pattern: (q.get('pattern') as Pattern) ?? 'push' }); return; }
  if (dev === 'dare' && q.get('incoming')) s.receiveDare({ from: 'Maya', exerciseId: 'pushup', score: 23, form: 91, t: Date.now() - DAY });
  if (dev === 'single') {
    const e = EX[q.get('ex') ?? 'pushup'], n = Number(q.get('n') ?? 5);
    s.startSession({
      id: uid(), createdAt: Date.now(), title: 'One set', kind: 'micro', minutes: 2, estSeconds: 60, focus: [e.pattern], why: ['Test set'],
      steps: [{ id: uid(), exerciseId: e.id, block: 'main', target: n, unit: e.mode === 'hold' ? 'sec' : 'reps', setIndex: 0, setCount: 1, restSec: 0, predictedMax: n + 3, features: engine.defaultFeatures(), reason: 'Test set' }],
    });
    return;
  }
  if (dev === 'workout') { const plan = s.makePlan(); if (plan) s.startSession(plan); return; }
  if (dev === 'rewards') {
    const plan = s.makePlan()!; s.startSession(plan);
    for (const st of plan.steps) s.recordSet({ id: uid(), t: Date.now(), exerciseId: st.exerciseId, block: st.block, target: st.target, done: st.target + 2, unit: st.unit, form: 90, cleanReps: st.unit === 'reps' ? st.target : null, effort: 1, source: 'camera', predictedMax: st.predictedMax, features: st.features }, { xp: 22, combo: 12, bestCombo: 12, golden: 1 });
    s.endSession();
    if (q.get('up')) useApp.setState((x) => ({ reel: x.reel && { ...x.reel, events: [...x.reel.events, { type: 'tierUp' as const, pattern: 'push' as const, tier: q.get('up') as Tier }] } }));
    return;
  }
  s.go({ name: dev } as Route);
  void PATTERNS;
}
