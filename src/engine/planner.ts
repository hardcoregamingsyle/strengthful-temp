/** Session planner. Scoring weights are hand-picked heuristics. */
import { EX, EXERCISES, PATTERN_LABEL } from '../data/exercises';
import { MUSCLES, PATTERNS } from '../types';
import type {
  BrainState, Equipment, Exercise, MoveLog, Muscle, Pattern, PlanRequest, Profile, SessionLog, SessionPlan, SessionStep, SetLog, SoreSpot, Block,
} from '../types';
import { MUSCLE_LABEL } from '../ui/figure/muscles';
import { abilityNow, baseOf, clamp, DAY, dayKey, fatigueNow, PATTERN_MUSCLES, readiness, weightedFatigue } from './ability';
import { dayLoad, isHardSet, observe, predictMax, weeklySets } from './brain';
import { finite, muscleScores, neckMeasured, neckMemory } from './muscles';
import { chinReps, neckChoices, neckDayOk, neckFirstWeek } from './neck';
import { defaultFeatures } from './net';
import { daysWith, POSTURE_PLAN } from './posture';
import { isKeyPresence, isPresenceMuscle, priorities } from './priorities';
import { isEasiest, jumps, LEG, loads, painDetail, permitted, SPOT_LABEL, touches, type PainDetail } from './spots';

const CHANGE = 8;
const SLOW_TIP = 'Lower for three seconds';
const HOLD_TIP = 'Hold steady';
const CARE_TIP = 'Slow and easy. Stop if it hurts';
/** Caution is earned by what someone has shown, never assumed from who they are. */
const NEW_UNTIL = 6; // camera-checked lessons
const WEAK = 20; // movement ability under this
const JUMP_LEGS = 22; // measured leg ability needed before any jumping
export const stepSec = (s: SessionStep): number => {
  const e = EX[s.exerciseId];
  const per = s.tip === SLOW_TIP && e.mode === 'reps' ? Math.max(e.secPerRep, 4.5) : e.secPerRep;
  return s.target * per * (e.unilateral ? 2 : 1) + s.restSec + CHANGE;
};
export const planSeconds = (steps: SessionStep[]): number => Math.round(steps.reduce((a, s) => a + stepSec(s), 0));

const neckWork = (e: Exercise): boolean => (e.muscles.neck ?? 0) >= 0.5;

interface Ctx {
  brain: BrainState; profile: Profile; req: PlanRequest; seed: number;
  daysSince: number; sessionsToday: number; setsToday: number;
  /** predictions already made for this plan */
  known: Map<string, number>;
  pain: PainDetail;
  /** few camera-checked lessons so far */
  isNew: boolean;
  jump: boolean;
  /** neck steps open today */
  neck: Set<string>;
}

const cameraLessons = (sessions: SessionLog[]): number => sessions.filter((s) => s.sets.some((x) => x.source === 'camera' && x.done > 0)).length;

/** Jumping waits for legs that have been measured and are strong enough, and for nothing on a leg to hurt. */
export function canJump(brain: BrainState, profile: Profile, now: number, pain: PainDetail = painDetail(profile, now)): boolean {
  const legs = brain.ability.legs;
  return !pain.noJump && !LEG.some((x) => pain.avoid.has(x) || pain.aching.has(x))
    && finite(legs.sd) && legs.sd <= 12 && abilityNow(brain, 'legs', now) >= JUMP_LEGS;
}

function context(brain: BrainState, profile: Profile, sessions: SessionLog[], req: PlanRequest, at: Pick<Ctx, 'seed' | 'daysSince' | 'sessionsToday' | 'setsToday'>): Ctx {
  const pain = painDetail(profile, req.now);
  return {
    brain, profile, req, ...at, known: new Map(), pain,
    isNew: cameraLessons(sessions) < NEW_UNTIL,
    jump: canJump(brain, profile, req.now, pain),
    neck: new Set(neckChoices(brain, profile, req.now).map((e) => e.id)),
  };
}

function allowed(e: Exercise, c: Ctx): boolean {
  if (e.id === 'neck-test' || (e.role === 'neck' && !c.neck.has(e.id))) return false;
  // neck questions not passed: the chin tuck stays out too
  if (e.id === 'chin-tuck' && c.profile.neckClear === false) return false;
  return e.equipment.every((q) => c.req.equipment.includes(q))
    && permitted(e, c.pain, c.req.equipment)
    && !(e.noisy && (c.req.quiet || !c.jump))
    && !(c.pain.noJump && jumps(e));
}

/** May this person do this move today? For screens that offer a single move outside a lesson. */
export function moveAllowed(brain: BrainState, profile: Profile, exerciseId: string, now: number): boolean {
  const e = EX[exerciseId];
  if (!e) return false;
  const req: PlanRequest = { minutes: 15, now, energy: 3, equipment: profile.equipment, quiet: false, focus: null };
  const c = context(brain, profile, [], req, { seed: 0, daysSince: 1, sessionsToday: 0, setsToday: 0 });
  if (e.id === 'neck-test') return profile.neckClear !== false && !c.pain.avoid.has('neck') && !c.pain.recovering.has('neck');
  return allowed(e, c);
}

function featuresFor(c: Ctx, e: Exercise, setIndex: number): number[] {
  return defaultFeatures({
    now: c.req.now, daysSince: c.daysSince, sessionsToday: c.sessionsToday, minutes: c.req.minutes, energy: c.req.energy,
    fatigue: weightedFatigue(fatigueNow(c.brain, c.req.now), e.muscles), setsToday: c.setsToday, setIndex,
    gap: abilityNow(c.brain, e.pattern, c.req.now) - e.level, isHold: e.mode === 'hold',
  });
}

function maxFor(c: Ctx, e: Exercise, setIndex = 0): number {
  const key = `${e.id} ${setIndex}`;
  let v = c.known.get(key);
  if (v === undefined) c.known.set(key, v = predictMax(c.brain, e.id, c.req.now, featuresFor(c, e, setIndex)) * (1 - 0.04 * Math.min(setIndex, 5)));
  return v;
}

/** The camera saw rough form on this kind of movement lately. */
const rough = (c: Ctx, p: Pattern): boolean => Object.keys(c.brain.form ?? {}).some((id) => EX[id]?.pattern === p && sloppy(c, id));

/** Reason to hold harder moves back: new here, weak on it, shaky form lately, or a spot it uses aches. */
const wary = (c: Ctx, e: Exercise): boolean =>
  c.isNew || touches(e, c.pain.aching) || abilityNow(c.brain, e.pattern, c.req.now) < WEAK || rough(c, e.pattern);

/** Room to spare on this move. A burning muscle gets that too, but loses no moves over it. */
const careful = (c: Ctx, e: Exercise): boolean => wary(c, e) || touches(e, c.pain.eased);

/** Careful moves are at most 6 levels above ability, with room for 3 reps in reserve. */
function safe(c: Ctx, e: Exercise): boolean {
  if (e.role === 'neck') return true; // the neck score decides these, in neckChoices
  const ability = abilityNow(c.brain, e.pattern, c.req.now);
  // what aches is still trained, about where they are (one step easier if it keeps coming back)
  if (e.role === 'ladder' && touches(e, c.pain.aching) && e.level > ability + (touches(e, c.pain.nagging) ? -3 : 2)
    && !loads(e).every((x) => !c.pain.aching.has(x) || isEasiest(e, x, c.pain, c.req.equipment))) return false;
  if (!wary(c, e)) return true;
  return e.level <= ability + 6 && maxFor(c, e, 3) >= (e.mode === 'hold' ? 12 : 4);
}

/** Enough in the tank for a real set: careful work also needs its reserve on top. */
const doable = (c: Ctx, e: Exercise): boolean => maxFor(c, e) >= (wary(c, e) ? (e.mode === 'hold' ? 12 : 5) : e.mode === 'hold' ? 8 : 3);

/** The wanted reps or seconds, never more than is in the tank, and well short of it when careful. */
function within(c: Ctx, e: Exercise, max: number, want: number): number {
  const hold = e.mode === 'hold';
  const t = Math.min(want, careful(c, e) ? Math.floor(max - (hold ? 6 : 3)) : Math.max(1, Math.floor(max)));
  return Math.max(hold ? 5 : 1, t);
}

/** A smaller share of the tank for what aches or burns. */
const share = (c: Ctx, e: Exercise): number => (touches(e, c.pain.eased) ? 0.75 : touches(e, c.pain.gentle) ? 0.85 : 1);

function targetFor(c: Ctx, e: Exercise, max: number): number {
  const hold = e.mode === 'hold';
  const ease = (c.req.energy <= 2 ? 0.9 : 1) * share(c, e);
  // cardio moves are counted in big numbers, so their sets may be longer
  const cap = Math.max(hold ? 60 : 20, e.role === 'cardio' ? Math.round(baseOf(e) * 1.5) : 0);
  return within(c, e, max, Math.min(Math.round(max * (hold ? 0.7 : 0.75) * ease), cap));
}

function mkStep(c: Ctx, e: Exercise, block: Block, target: number, setIndex: number, restSec: number, reason: string): SessionStep {
  const f = featuresFor(c, e, setIndex);
  const pm = Math.round(maxFor(c, e, setIndex) * 10) / 10;
  if (e.id === 'chin-tuck') target = Math.min(target, chinReps(c.brain, c.req.now));
  return {
    id: '', exerciseId: e.id, block, target, unit: e.mode === 'hold' ? 'sec' : 'reps',
    setIndex, setCount: 1, restSec, predictedMax: pm, features: f, reason,
    ...(touches(e, c.pain.gentle) ? { tip: CARE_TIP } : {}),
  };
}

/** Easy moves used for warm-up and cool-down. */
function easy(c: Ctx, ids: string[], n: number, offset: number): Exercise[] {
  // nothing they can barely do once belongs in a warm-up
  const list = ids.map((i) => EX[i]).filter((e) => e && allowed(e, c) && safe(c, e) && maxFor(c, e) >= (e.mode === 'hold' ? 8 : 4));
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
  // warm-ups and cool-downs stay well inside what the person can do
  t = Math.min(t, Math.max(1, Math.floor((careful(c, e) ? Math.min(max * 0.6, max - 3) : max * 0.6) * share(c, e))));
  return mkStep(c, e, block, t, 0, rest, reason);
}

/** What the camera saw on this move in the last three weeks. */
function memory(c: Ctx, id: string) {
  const f = c.brain.form?.[id];
  return f && finite(f.form) && finite(f.t) && c.req.now - f.t < 21 * DAY ? f : null;
}
const sloppy = (c: Ctx, id: string): boolean => (memory(c, id)?.form ?? 100) < 60;

const TIPS: Record<string, string> = {
  'Hips are sagging': 'Squeeze your glutes and keep your hips up',
  'Hips too high': 'Bring your hips into line',
  'Go lower': 'Go a little lower each time',
  'Chest up': 'Keep your chest up',
  'Slow down': 'Slow down and count it out',
};
const tipFor = (fix: unknown): string =>
  typeof fix === 'string' && fix.trim() ? TIPS[fix] ?? `Watch this one: ${fix.trim().toLowerCase().slice(0, 60)}` : 'Go slower and keep your shape';

/** A fault the camera keeps seeing, and a move that builds what is missing. */
const HELPERS: [RegExp, string[]][] = [
  [/sagging|body straight|swinging/i, ['plank', 'dead-bug']],
  [/chest up|straighten your back/i, ['superman', 'bird-dog', 'prone-y']],
  [/knees out|hips higher|lift your hips/i, ['bridge']],
  [/chin over|pull|shoulders down/i, ['scap-pull', 'prone-pulldown']],
];

/** Areas that like slow, controlled work, and the move for each. Never named on screen. */
const SLOW_WORK: { spots: SoreSpot[]; ids: string[] }[] = [
  { spots: ['ankle'], ids: ['calf-raise'] },
  { spots: ['knee'], ids: ['wall-sit'] },
  { spots: ['elbow', 'wrist', 'shoulder'], ids: ['hang'] },
  { spots: [], ids: ['side-plank', 'bridge'] },
];

/** How far outside a comfortable set size this move sits for this person. */
function miss(c: Ctx, e: Exercise, lo: number, hi: number): number {
  const m = maxFor(c, e) / (baseOf(e) / (e.mode === 'hold' ? 20 : 8));
  return m < lo ? Math.log(lo / Math.max(0.3, m)) * 1.5 : m > hi ? Math.log(m / hi) : 0;
}

/** A move they could not do even once is never planned, even when it is the only one their gear allows. */
const pool = (c: Ctx, p: Pattern): Exercise[] =>
  EXERCISES.filter((e) => e.pattern === p && e.role === (p === 'engine' ? 'cardio' : 'ladder') && allowed(e, c) && safe(c, e)
    && maxFor(c, e) >= (e.mode === 'hold' ? 5 : 1.5));

/** Pick the variation where about 75 percent of max is a useful set; keep a main lift for two weeks. */
function variation(c: Ctx, p: Pattern, sessions: SessionLog[], skip: string[]): Exercise | null {
  let all = pool(c, p).filter((e) => !skip.includes(e.id));
  if (!all.length) return null;
  if (all.some((e) => doable(c, e))) all = all.filter((e) => doable(c, e) || !wary(c, e));
  const elite = abilityNow(c.brain, p, c.req.now) >= 75;
  const want = priorities(c.profile).strength;
  const score = (e: Exercise): number => {
    const [lo, hi] = e.mode === 'hold' ? [22, 55] : elite ? [5, 10] : [7, 18];
    const parts = Object.entries(e.muscles) as [Muscle, number][];
    const pull = parts.reduce((a, [m, v]) => a + want[m] * v, 0) / parts.reduce((a, [, v]) => a + v, 0);
    // for strength work, a move the camera can check is worth more than one it cannot
    return -miss(c, e, lo, hi) * 100 + e.level * 0.3 + (e.camera && e.role === 'ladder' ? 12 : 0) + (pull - 1) * 8;
  };
  // The main lift of a past session is the one with several sets, not an extra done once.
  const recent = sessions.filter((s) => c.req.now - s.startedAt < 15 * DAY).sort((a, b) => b.startedAt - a.startedAt);
  for (const s of recent) {
    const sets = s.sets.filter((x) => x.block === 'main' && c.req.now - x.t < 14 * DAY && EX[x.exerciseId]?.pattern === p);
    const lift = sets.find((x) => sets.filter((y) => y.exerciseId === x.exerciseId).length >= 2);
    const keep = lift && all.find((e) => e.id === lift.exerciseId);
    const m = keep ? maxFor(c, keep) / (baseOf(keep) / (keep.mode === 'hold' ? 20 : 8)) : 0;
    if (keep && m >= 6 && m <= (keep.mode === 'hold' ? 70 : 22)) return keep;
  }
  return all.map((e) => ({ e, v: score(e) })).sort((a, b) => b.v - a.v)[0].e;
}

/** The target met last time on a move the camera then called clean, else null. */
function cleanTarget(c: Ctx, e: Exercise, sessions: SessionLog[]): number | null {
  if ((memory(c, e.id)?.form ?? 0) < 85) return null;
  for (let i = sessions.length - 1; i >= 0; i--) {
    for (let k = sessions[i].sets.length - 1; k >= 0; k--) {
      const x = sessions[i].sets[k];
      if (x.exerciseId === e.id && (x.block === 'main' || x.block === 'finisher')) return finite(x.target) && x.done >= x.target ? x.target : null;
    }
  }
  return null;
}

interface Lag { m: Muscle; kind: 'strength' | 'stamina'; gap: number }

/** Which muscles trail behind what this person is training for, worst first. Tired, busy or just-worked ones wait. */
function lagging(c: Ctx, sessions: SessionLog[]): Record<Lag['kind'], Lag[]> {
  const now = c.req.now, want = priorities(c.profile), score = muscleScores(c.brain, now), tired = fatigueNow(c.brain, now);
  const hits: Partial<Record<Muscle, number>> = {}, lately = new Set<Muscle>();
  for (const s of sessions) for (const x of s.sets) {
    if (!(now - x.t < 7 * DAY && isHardSet(x))) continue;
    for (const [m, v] of Object.entries(EX[x.exerciseId].muscles) as [Muscle, number][]) {
      if (v < 0.5) continue;
      hits[m] = (hits[m] ?? 0) + 1;
      if (now - x.t < 2 * DAY) lately.add(m);
    }
  }
  // anything left alone for ten days jumps the queue, however strong it already is
  const worked = new Set<Muscle>();
  for (const s of sessions) for (const x of s.sets) {
    if (!(now - x.t < 10 * DAY && x.done > 0)) continue;
    for (const [m, v] of Object.entries(EX[x.exerciseId]?.muscles ?? {}) as [Muscle, number][]) if (v >= 0.4) worked.add(m);
  }
  const limbs = MUSCLES.filter((m) => m !== 'heart' && m !== 'neck');
  const list = (kind: Lag['kind']): Lag[] => {
    const ref = limbs.reduce((a, m) => a + score[m][kind], 0) / limbs.length + 8;
    return MUSCLES.filter((m) => m !== 'neck' && (kind === 'stamina' || m !== 'heart')).map((m) => {
      // muscles with only easy moves cannot close their gap, so this is what makes them take turns
      const rest = Math.pow(1 - tired[m] / 100, 2) / (1 + (hits[m] ?? 0) / 8) * (lately.has(m) ? 0.4 : 1);
      const asked = c.req.focus && PATTERN_MUSCLES[c.req.focus][m] ? 1.5 : 1;
      let short = want[kind][m] * ref - score[m][kind];
      if (sessions.length >= 3 && !worked.has(m)) short = Math.max(0, short) + 30;
      return { m, kind, gap: short * rest * asked };
    }).filter((x) => x.gap > 0).sort((a, b) => b.gap - a.gap);
  };
  return { strength: list('strength'), stamina: list('stamina') };
}

/** The best single move for one muscle: mostly that muscle, checkable, and the right size. */
function targetedFor(c: Ctx, m: Muscle, light: boolean, fresh: Pattern[], skip: string[]): Exercise | null {
  const ok = EXERCISES.filter((e) => e.role === 'ladder' && fresh.includes(e.pattern) && !skip.includes(e.id)
    && allowed(e, c) && safe(c, e)
    // a stiff spot is still trained, but gets no extra work from moves that warn about it
    && !(e.avoidIf ?? []).some((x) => c.pain.gentle.has(x))
    && e.level <= abilityNow(c.brain, e.pattern, c.req.now) + 10 && doable(c, e));
  let list = ok.filter((e) => (e.muscles[m] ?? 0) >= 0.6);
  if (!list.length) list = ok.filter((e) => (e.muscles[m] ?? 0) >= 0.4);
  const score = (e: Exercise): number => {
    const share = e.muscles[m]!, all = Object.values(e.muscles).reduce((a, v) => a + v, 0);
    const [lo, hi] = e.mode === 'hold' ? (light ? [30, 60] : [22, 55]) : light ? [14, 30] : [7, 18];
    return share * 2 + (share / all) * 1.5 + (e.camera ? 1 : 0) - miss(c, e, lo, hi) * 1.5 - (sloppy(c, e.id) ? 2 : 0);
  };
  return list.map((e) => ({ e, v: score(e) })).sort((a, b) => b.v - a.v)[0]?.e ?? null;
}

/** The last set of this move in a saved lesson. */
function lastSet(sessions: SessionLog[], id: string): SetLog | null {
  for (let i = sessions.length - 1; i >= 0; i--) {
    for (let k = sessions[i].sets.length - 1; k >= 0; k--) if (sessions[i].sets[k].exerciseId === id) return sessions[i].sets[k];
  }
  return null;
}

/** Longest clean hold the camera has seen on this move. */
const bestHold = (sessions: SessionLog[], id: string): number => sessions.reduce((best, s) =>
  s.sets.reduce((a, x) => (x.exerciseId === id && x.source === 'camera' && (x.form ?? 0) >= 70 ? Math.max(a, x.done) : a), best), 0);

/** Neck work is sized from the neck check and clean sets, never from how much is left in the tank. */
function neckTarget(c: Ctx, e: Exercise, sessions: SessionLog[]): number {
  const tests = neckMemory(c.brain).tests, test = tests[tests.length - 1]?.sec ?? 10;
  if (e.id === 'neck-recline') {
    const best = bestHold(sessions, e.id);
    return clamp(Math.round(best ? best / 2 : test), 5, 30);
  }
  if (e.id === 'neck-hold') return clamp(Math.round(Math.max(test, bestHold(sessions, e.id)) / 2), 5, 30);
  if (e.id === 'neck-lift') {
    const last = lastSet(sessions, e.id);
    if (!last || last.done < last.target) return 5;
    const clean = last.source === 'camera' && (last.form ?? 0) >= 85;
    return clamp(last.target + (clean ? 1 : 0), 5, 8);
  }
  return 30; // the hand press: front, back and each side, about 7 seconds each
}

const NECK_PLAN: Record<string, { sets: number; rest: number; tip: string }> = {
  'neck-press': { sets: 2, rest: 30, tip: 'Press lightly: front, back, each side' },
  'neck-recline': { sets: 4, rest: 45, tip: 'Tuck your chin. Stop while it still feels steady' },
  'neck-lift': { sets: 2, rest: 60, tip: 'Tuck, lift a little, lower slowly' },
  'neck-hold': { sets: 3, rest: 60, tip: 'Stop as soon as the chin tuck slips' },
};
const NECK_NOTE = 'Gentle neck work, well short of your limit';

function neckStep(c: Ctx, e: Exercise, sessions: SessionLog[], setIndex: number): SessionStep {
  const plan = NECK_PLAN[e.id];
  let target = neckTarget(c, e, sessions);
  if (touches(e, c.pain.eased)) target = Math.max(e.mode === 'hold' ? 5 : 1, Math.round(target * share(c, e)));
  const s = mkStep(c, e, 'main', target, setIndex, plan.rest, NECK_NOTE);
  s.tip = e.id === 'neck-press' && neckMeasured(c.brain) && muscleScores(c.brain, c.req.now).neck.strength >= 20 ? 'Press about half as hard as you can: front, back, each side' : plan.tip;
  return s;
}

/** The neck part of a lesson, or nothing. A chin tuck first, then the top open step, the hand press beside it. */
function neckBlock(c: Ctx, sessions: SessionLog[]): SessionStep[] {
  const open = EXERCISES.filter((e) => c.neck.has(e.id)).sort((a, b) => (a.minNeck ?? 0) - (b.minNeck ?? 0));
  if (!open.length || c.req.minutes < 8) return [];
  const loud = c.profile.goals.includes('presence') && isPresenceMuscle(c.profile, 'neck');
  const stiff = (c.profile.pain ?? []).some((n) => n?.spot === 'neck' && (n.kind === 'stiff' || n.kind === 'nagging') && c.pain.gentle.has('neck'));
  const forward = !!c.profile.posture?.includes('headForward');
  if (!(loud || stiff || forward || c.profile.goals.includes('posture') || neckMeasured(c.brain))) return [];
  if (!neckDayOk(c.brain, c.req.now, loud || stiff || forward ? 3 : 2)) return [];

  // the press can be out on its own (a hurt wrist or shoulder), then only the head moves are left
  const press = open.find((e) => e.id === 'neck-press'), top = open[open.length - 1];
  const sets = (e: Exercise, n: number): number => {
    if (c.req.minutes < 15) n = Math.min(n, 2);
    return neckFirstWeek(c.brain, e.id, c.req.now) ? Math.max(1, Math.floor(n / 2)) : n;
  };
  const out: SessionStep[] = [];
  const add = (e: Exercise, n: number): void => { for (let i = 0; i < n; i++) out.push(neckStep(c, e, sessions, i)); };
  if (allowed(EX['chin-tuck'], c)) out.push(mkStep(c, EX['chin-tuck'], 'main', 5, 0, 15, 'Chin tuck first, it sets up what follows'));
  if (top !== press) add(top, sets(top, NECK_PLAN[top.id].sets + (loud && top.id !== 'neck-lift' ? 1 : 0)));
  if (press) add(press, sets(press, top === press ? NECK_PLAN[press.id].sets + (loud ? 1 : 0) : 1));
  return out;
}

/** A posture strength move that suits them: near their level, the easiest if a doctor gave advice. */
function postureMove(c: Ctx, ids: string[], fresh: Pattern[]): Exercise | null {
  const ok = ids.map((i) => EX[i]).filter((e) => allowed(e, c) && safe(c, e) && doable(c, e) && fresh.includes(e.pattern))
    .sort((a, b) => a.level - b.level);
  if (!ok.length) return null;
  const near = ok.filter((e) => e.level <= abilityNow(c.brain, e.pattern, c.req.now) + 4).reverse().slice(0, 2);
  return c.profile.doctorSaid || !near.length ? ok[0] : near[c.seed % near.length];
}

const spotNames = (spots: Set<SoreSpot>): string => {
  const names = [...spots].map((x) => SPOT_LABEL[x]);
  if (names.length > 3) return 'sore spots';
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
};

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

/** A line of exercises in the plan. rank: 0 main work, 1 targeted, 2 one-off extra. */
interface Slot {
  e: Exercise; rank: 0 | 1 | 2; sets: number; done: number; style: 'work' | 'light' | 'slow';
  ease: number; tip?: string; note?: string; muscle?: Muscle;
}

export function planSession(brain: BrainState, profile: Profile, sessions: SessionLog[], moves: MoveLog[], asked: PlanRequest): SessionPlan {
  const req: PlanRequest = {
    ...asked,
    minutes: finite(asked.minutes) ? clamp(asked.minutes, 1, 120) : 15,
    energy: finite(asked.energy) ? asked.energy : 3,
    now: finite(asked.now) ? asked.now : 0,
  };
  const today = dayKey(req.now);
  const past = sessions.filter((s) => s.startedAt <= req.now);
  const todays = past.filter((s) => dayKey(s.startedAt) === today);
  const load = dayLoad(past, moves, req.now);
  const last = past.reduce((a, s) => Math.max(a, s.startedAt), profile.createdAt);
  const c = context(brain, profile, past, req, {
    seed: Math.floor((req.now - new Date(req.now).getTimezoneOffset() * 60000) / DAY) + past.length,
    daysSince: past.length ? (req.now - last) / DAY : 3, sessionsToday: todays.length, setsToday: load.sets,
  });
  const minutes = req.minutes;
  const budget = minutes * 60;
  const ready = readiness(brain, req.now);
  const week = weeklySets(past, req.now);
  const aim = profile.daysPerWeek <= 3 ? 7 : 10;
  const trained: Partial<Record<Pattern, number>> = {};
  for (const s of past) for (const x of s.sets) {
    const p = EX[x.exerciseId]?.pattern;
    if (p && x.t > (trained[p] ?? 0)) trained[p] = x.t;
  }

  const want = priorities(profile).strength;
  const value = PATTERNS.map((p) => {
    const need = clamp((aim - week[p]) / aim, 0.15, 1);
    const since = trained[p] ? clamp((req.now - trained[p]) / DAY, 0.2, 4) : 4;
    const focus = req.focus === p ? 20 : 1;
    const parts = Object.entries(PATTERN_MUSCLES[p]) as [Muscle, number][];
    const pull = parts.reduce((a, [m, v]) => a + want[m] * v, 0) / parts.reduce((a, [, v]) => a + v, 0);
    return { p, v: need * Math.pow(ready[p] / 100, 2) * goalWeight(profile.goals, p) * pull * (0.5 + since / 4) * focus };
  }).sort((a, b) => b.v - a.v);

  const avg = (ready.push + ready.pull + ready.legs + ready.core) / 4;
  const fresh = value.filter((x) => x.p === req.focus ? ready[x.p] >= 30 : ready[x.p] >= (todays.length ? 70 : 45));
  const recovery = load.capReached || avg < 40 || fresh.length === 0;
  const kind: SessionPlan['kind'] = recovery ? 'recovery' : minutes <= 5 ? 'micro' : minutes <= 22 ? 'standard' : 'long';

  const warm: SessionStep[] = [];
  const main: SessionStep[] = [];
  const cool: SessionStep[] = [];
  let extra: Muscle[] = [];
  const pct = (p: Pattern): string => `${PATTERN_LABEL[p]} is ${ready[p]} percent recovered`;

  // what they say about how they stand, taking turns when there is a lot of it
  const said = [...new Set(profile.posture ?? [])].filter((x) => Object.hasOwn(POSTURE_PLAN, x));
  const issues = said.map((_, i) => said[(i + c.seed) % said.length]);
  // an aching neck gets its chin tucks most days, however short the lesson
  const tuck = c.pain.aching.has('neck') ? ['chin-tuck'] : [];
  const gentleIds = [...new Set([...tuck, ...issues.flatMap((x) => POSTURE_PLAN[x].daily), ...issues.flatMap((x) => POSTURE_PLAN[x].stretch)])];
  const gentleMoves = gentleIds.map((i) => EX[i]).filter((e) => allowed(e, c) && safe(c, e) && maxFor(c, e) >= (e.mode === 'hold' ? 8 : 4));

  /** Easy movement only: the recovery lesson, and the fallback when nothing else is safe. */
  const mobility = (): void => {
    let list = [...gentleMoves, ...easy(c, MOBILITY.filter((i) => !gentleIds.includes(i)), MOBILITY.length, 0)];
    if (!list.length) list = easy(c, ['march'], 1, 0);
    const rest = minutes <= 4 ? 5 : 12;
    let t = 0;
    for (let i = 0; list.length && i < 200; i++) {
      const s = easyStep(c, list[i % list.length], 'main', minutes <= 2 ? 25 : 40, rest, 'Gentle movement helps tired muscles rebuild');
      if (t + stepSec(s) > budget * 1.05 && main.length) break;
      main.push(s);
      t += stepSec(s);
      if (minutes <= 4 && main.length === 3) break;
    }
  };

  if (recovery) {
    mobility();
  } else {
    if (minutes >= 6) for (const e of easy(c, WARM, minutes >= 12 ? 2 : 1, 0)) warm.push(easyStep(c, e, 'warmup', minutes >= 20 ? 45 : 30, 5, 'Warms you up for the work ahead'));
    const wantPosture = profile.goals.includes('posture') || minutes >= 12;
    const finish = COOL.filter((i) => !gentleIds.includes(i));
    if (minutes >= 8) {
      if (gentleMoves.length) for (const e of gentleMoves.slice(0, 2)) cool.push(easyStep(c, e, 'cooldown', 30, 5, 'A little easy work before you finish'));
      else if (wantPosture) for (const e of easy(c, POSTURE_MOVES, 1, 1)) cool.push(easyStep(c, e, 'cooldown', 30, 5, 'A little easy work before you finish'));
      for (const e of easy(c, finish, 1, 2)) cool.push(easyStep(c, e, 'cooldown', 35, 0, 'An easy finish to feel good'));
    } else if (minutes >= 3) for (const e of gentleMoves.length ? gentleMoves.slice(0, 1) : easy(c, COOL, 1, 2)) cool.push(easyStep(c, e, 'cooldown', 20, 0, 'An easy finish to feel good'));
    const neck = neckBlock(c, past);

    const room = budget - planSeconds([...warm, ...neck, ...cool]);
    const PAIR: Record<Pattern, Pattern> = { push: 'pull', pull: 'push', legs: 'core', core: 'legs', posture: 'legs', engine: 'core' };
    const order: Pattern[] = [];
    const freshSet = fresh.map((x) => x.p);
    for (const { p } of fresh) {
      for (const q of [p, PAIR[p]]) if (freshSet.includes(q) && !order.includes(q)) order.push(q);
    }
    const slots: Slot[] = [];
    const used: string[] = [];
    // "Look intimidating" picked: moves for those muscles get more sets, the rest a little fewer
    const loud = profile.goals.includes('presence');
    const key = (e: Exercise): boolean => loud && isKeyPresence(profile, (Object.entries(e.muscles) as [Muscle, number][]).sort((a, b) => b[1] - a[1])[0][0]);
    const push = (e: Exercise, o: Partial<Slot>): void => {
      used.push(e.id);
      const sets = (minutes <= 30 ? 4 : 6) + (loud ? (key(e) ? 2 : -1) : 0);
      const slot: Slot = { e, rank: 0, sets, done: 0, style: 'work', ease: 1, ...o };
      // a set fewer for what aches or burns
      if (touches(e, c.pain.gentle)) slot.sets = Math.max(1, slot.sets - 1);
      // two sets of chin tucks are plenty, however little else there is to do
      if (e.id === 'chin-tuck') slot.sets = Math.min(slot.sets, 2);
      slots.push(slot);
    };
    const addSlot = (p: Pattern): boolean => {
      let e = variation(c, p, past, used);
      if (!e) return false;
      const saw = memory(c, e.id), cur = e;
      // versions of the same movement, nearest level first
      const kin = (sign: 1 | -1) => pool(c, p)
        .filter((x) => x.camera?.detector === cur.camera?.detector && sign * (x.level - cur.level) > 0 && !used.includes(x.id) && !sloppy(c, x.id))
        .sort((a, b) => sign * (a.level - b.level))[0];
      if (saw && saw.form < 60) {
        // rough form last time: an easier version if there is one, otherwise fewer
        const easier = kin(-1);
        push(easier ?? e, { ease: easier ? 1 : 0.75, tip: tipFor(saw.fix) });
        return true;
      }
      if ((cleanTarget(c, cur, past) ?? 0) >= (cur.mode === 'hold' ? 60 : 20) && !touches(cur, c.pain.gentle)) {
        const harder = kin(1);
        if (harder && harder.level <= abilityNow(brain, p, req.now) + 10 && maxFor(c, harder) >= (harder.mode === 'hold' ? 12 : 5)) e = harder;
      }
      push(e, {});
      return true;
    };
    const wanted = minutes <= 5 ? 1 : minutes <= 8 ? 2 : minutes <= 16 ? 3 : minutes <= 30 ? 4 : 5;
    for (const p of order) if (slots.length < wanted) addSlot(p);

    // Targeted moves for whatever trails behind, one of them for staying power.
    const count = minutes < 4 ? 0 : Math.min(3, (minutes <= 12 ? 1 : minutes <= 30 ? 2 : 3) + (profile.goals.includes('presence') && minutes >= 8 ? 1 : 0));
    const lag = lagging(c, past);
    if (loud) for (const list of [lag.strength, lag.stamina]) {
      for (const x of list) if (isKeyPresence(profile, x.m)) x.gap *= 1.6;
      list.sort((a, b) => b.gap - a.gap);
    }
    const top = lag.strength.slice(0, Math.max(0, count - 1)).map((x) => x.m);
    const breath = lag.stamina.find((x) => !top.includes(x.m));
    const lasting = !!breath && (count >= 2 ? breath.gap > 4 : breath.gap > (lag.strength[0]?.gap ?? 0) + 4);
    const queue = lasting ? [...lag.strength.slice(0, count - 1), breath!, ...lag.strength.slice(count - 1), ...lag.stamina] : [...lag.strength, ...lag.stamina];
    const chosen: Muscle[] = [];
    for (const { m, kind } of queue) {
      if (chosen.length >= count) break;
      if (chosen.includes(m)) continue;
      if (m === 'heart') {
        // the heart gets a cardio finisher
        if (freshSet.includes('engine') && (slots.some((x) => x.e.pattern === 'engine') || addSlot('engine'))) chosen.push(m);
        continue;
      }
      const light = kind === 'stamina';
      const e = targetedFor(c, m, light, freshSet, used);
      if (!e) continue;
      chosen.push(m);
      const name = MUSCLE_LABEL[m].toLowerCase();
      push(e, {
        rank: 1, muscle: m, sets: (light || minutes <= 12 ? 1 : 2) + (loud && isKeyPresence(profile, m) ? 1 : 0), style: light ? 'light' : 'work',
        ease: sloppy(c, e.id) ? 0.75 : 1,
        tip: sloppy(c, e.id) ? tipFor(memory(c, e.id)!.fix) : light ? 'Keep a steady pace' : undefined,
        note: light ? `More reps, lighter, so your ${name} can last longer` : `A bit of extra work for your ${name}`,
      });
    }

    // Posture work, two or three days a week, without making a show of it.
    if (minutes >= 8) {
      let spare = minutes >= 15 ? 2 : 1;
      for (const issue of issues) {
        const ids = POSTURE_PLAN[issue].strength;
        if (!spare || used.some((i) => ids.includes(i)) || daysWith(past, ids, req.now) >= 3) continue;
        const e = postureMove(c, ids.filter((i) => !used.includes(i)), freshSet);
        if (!e) continue;
        const top = (Object.entries(e.muscles) as [Muscle, number][]).sort((a, b) => b[1] - a[1])[0][0];
        push(e, { rank: 2, sets: profile.doctorSaid ? 1 : 2, tip: profile.doctorSaid ? CARE_TIP : undefined, note: `A bit of work for your ${MUSCLE_LABEL[top].toLowerCase()}` });
        spare--;
      }
    }

    // Now and then, one slow and careful set.
    const days = new Set(past.map((s) => dayKey(s.startedAt)).filter((d) => d !== today)).size;
    const every = profile.daysPerWeek <= 3 ? 1 : profile.daysPerWeek <= 5 ? 2 : 3;
    let slow: Slot | null = null;
    if (minutes >= 6 && !todays.length && days % every === 0) {
      for (let k = 0; k < SLOW_WORK.length && !slow; k++) {
        const area = SLOW_WORK[(days / every + k) % SLOW_WORK.length];
        if (area.spots.some((x) => c.pain.avoid.has(x) || c.pain.gentle.has(x))) continue;
        const e = area.ids.map((i) => EX[i]).find((x) => allowed(x, c) && !touches(x, c.pain.gentle) && safe(c, x) && freshSet.includes(x.pattern) && maxFor(c, x) >= (x.mode === 'hold' ? 10 : 5));
        if (!e) continue;
        const have = slots.find((x) => x.e.id === e.id);
        if (!have) push(e, { rank: 2, sets: 1, style: 'slow', tip: e.mode === 'hold' ? HOLD_TIP : SLOW_TIP, note: 'Slow and steady builds control' });
        slow = have ?? slots[slots.length - 1];
      }
    }

    // A fault the camera saw twice running gets a move that helps it.
    const fault = Object.keys(brain.form ?? {}).map((id) => memory(c, id)).filter((f) => f && typeof f.fix === 'string' && f.sets >= 2).sort((a, b) => b!.t - a!.t)[0];
    const helper = fault && HELPERS.find(([re]) => re.test(fault.fix!))?.[1].map((i) => EX[i])
      .find((e) => allowed(e, c) && safe(c, e) && doable(c, e) && freshSet.includes(e.pattern));
    if (helper && minutes >= 6 && !used.includes(helper.id)) push(helper, { rank: 2, sets: 1, tip: 'Move slowly and hold your shape', note: 'This helps your form on other moves' });

    const baseRest = minutes <= 5 ? 15 : minutes <= 22 ? 35 : 60;
    const maxSteps = minutes <= 4 ? 3 - cool.length : 80;
    const slowTarget = (e: Exercise, max: number): number =>
      within(c, e, max, Math.min(e.mode === 'hold' ? 40 : 10, Math.round(max * (e.mode === 'hold' ? 0.6 : 0.55))));
    let used_s = 0;
    const tryAdd = (slot: Slot): boolean => {
      const { e } = slot;
      if (slot.done >= slot.sets || main.length >= maxSteps) return false;
      const block: Block = e.pattern === 'engine' ? 'finisher' : 'main';
      const max = maxFor(c, e, slot.done);
      let target = slot.style === 'slow' ? slowTarget(e, max)
        : slot.style === 'light' ? within(c, e, max, Math.min(e.mode === 'hold' ? 60 : 30, Math.round(max * 0.65 * share(c, e))))
          : targetFor(c, e, max);
      const hold = e.mode === 'hold';
      const clean = slot.style === 'work' && slot.ease === 1 && !touches(e, c.pain.gentle) ? cleanTarget(c, e, past) : null;
      // clean and complete last time: one step further, still keeping one in the tank
      if (clean !== null) target = Math.max(target, within(c, e, max - 1, Math.min(hold ? 60 : 20, clean + (hold ? 5 : 1))));
      if (slot.ease < 1) target = Math.max(hold ? 5 : 1, Math.round(target * slot.ease));
      const s = mkStep(c, e, block, target, slot.done, e.pattern === 'posture' ? 20 : baseRest, '');
      if (slot.tip) s.tip = slot.tip;
      if (!main.length) while (stepSec(s) > room && s.target > 1) s.target--;
      s.reason = slot.note ?? `${pct(e.pattern)}. About ${Math.max(1, Math.round(s.predictedMax))} is your limit, so aim for ${s.target}`;
      if (main.length && used_s + stepSec(s) > room * 1.04) return false;
      main.push(s);
      used_s += stepSec(s);
      slot.done++;
      return true;
    };
    // Supersets: sets alternate inside each pair before moving to the next pair.
    for (let guard = 0; guard < 12; guard++) {
      let added = false;
      // first time round in order, after that the chosen muscles get the spare room first
      const turn = guard ? [...slots].sort((a, b) => Number(key(b.e)) - Number(key(a.e))) : [...slots];
      for (const slot of turn) if (tryAdd(slot)) added = true;
      if (!added) {
        const more = order.concat(value.map((x) => x.p).filter((p) => ready[p] >= 45 && !order.includes(p)));
        const before = slots.length;
        if (used_s < room * 0.85 && main.length < maxSteps) for (const p of more) if (slots.length === before) addSlot(p);
        if (slots.length === before) break;
      }
    }
    // Main work first and in pairs, then the targeted moves, the finisher last.
    const lifts = slots.filter((x) => x.rank === 0);
    const at = (s: SessionStep): number => slots.findIndex((x) => x.e.id === s.exerciseId);
    const group = (s: SessionStep): number => { const x = slots[at(s)]; return x.rank ? 1000 * x.rank + at(s) : Math.floor(lifts.indexOf(x) / 2); };
    main.sort((a, b) => (a.block === b.block ? 0 : a.block === 'main' ? -1 : 1)
      || group(a) - group(b) || a.setIndex - b.setIndex || at(a) - at(b));
    if (slow && slow.style !== 'slow') {
      // the move is already in the plan: its last set is the slow one
      const s = main.filter((x) => x.exerciseId === slow!.e.id).pop();
      if (s) {
        s.tip = slow.e.mode === 'hold' ? HOLD_TIP : SLOW_TIP;
        s.target = Math.min(s.target, slowTarget(slow.e, s.predictedMax));
      }
    }
    extra = slots.filter((x) => x.rank === 1 && x.done && x.muscle).map((x) => x.muscle!);
    // the neck goes after the lifting and before the puffing
    const at2 = main.findIndex((s) => s.block === 'finisher');
    main.splice(at2 < 0 ? main.length : at2, 0, ...neck);
    if (neck.length && profile.goals.includes('presence') && isPresenceMuscle(profile, 'neck')) extra = ['neck', ...extra];
    // everything that could be worked today hurts: move gently instead
    if (!main.length) mobility();
  }

  // no need to repeat in the cool-down what the session already did
  const steps = [...warm, ...main, ...cool.filter((x) => recovery || !main.some((y) => y.exerciseId === x.exerciseId))];
  // when pain leaves too little to fill the time, a shorter lesson beats very long rests
  const thin = (c.pain.avoid.size > 0 || c.pain.gentle.size > 0) && planSeconds(steps) < budget * 0.6;
  fit(steps, budget, thin ? 60 : 150);
  if (!recovery) for (const s of main) {
    const same = main.filter((x) => x.exerciseId === s.exerciseId && steps.includes(x));
    s.setIndex = Math.max(0, same.indexOf(s));
    s.setCount = same.length;
  }

  steps.forEach((s, i) => { s.id = `${req.now}-${i}`; });
  const focus = [...new Set(main.filter((s) => EX[s.exerciseId].role === 'ladder' || EX[s.exerciseId].role === 'cardio').map((s) => EX[s.exerciseId].pattern))];
  const why: string[] = [];
  if (recovery) {
    why.push(load.capReached
      ? `You already did ${load.minutes} minutes today, so this is mobility. It is real training.`
      : `Your main muscles are about ${Math.round(avg)} percent recovered, so today we move gently. It is real training.`);
    why.push(`${Math.round(minutes)} easy minutes keep your joints and posture working.`);
  } else {
    if (focus[0]) why.push(`${pct(focus[0])} and has ${week[focus[0]] > aim ? `had more than its ${aim}` : `${week[focus[0]]} of ${aim}`} hard sets this week.`);
    if (extra.length) {
      const said = profile.goals.includes('presence') ? extra.filter((m) => isPresenceMuscle(profile, m)) : [];
      const names = (said.length ? said : extra).slice(0, 3).map((m) => MUSCLE_LABEL[m].toLowerCase());
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
      const one = names.length === 1 && /back|chest|neck|heart/.test(list);
      why.push(said.length
        ? `You picked "Look intimidating", so your ${list} ${one ? 'gets' : 'get'} extra work.`
        : `Some extra work for your ${list}.`);
    }
    const tired = PATTERNS.filter((p) => ready[p] < 70).sort((a, b) => ready[a] - ready[b])[0];
    if (tired && !focus.includes(tired)) why.push(`${PATTERN_LABEL[tired]} is still at ${ready[tired]} percent, so it rests.`);
    why.push(`Sized to fit your ${Math.round(minutes)} minutes, with a few reps left in the tank.`);
  }
  if (thin) why.splice(1, 0, 'Few moves are safe for you today, so this is shorter.');
  if (c.pain.avoid.size) why.splice(1, 0, `Leaving out moves that load your ${spotNames(c.pain.avoid)}.`);
  else if (c.pain.gentle.size) why.splice(1, 0, `Going gently on your ${spotNames(c.pain.gentle)}.`);
  if (!steps.length) why.splice(0, why.length, 'Nothing here is safe to load today.', 'Rest, and talk to a doctor or someone you trust.');
  why.splice(4);
  const titles = TITLES[kind];
  return {
    id: `plan-${req.now}-${past.length}`, createdAt: req.now, title: titles[c.seed % titles.length], kind,
    minutes: req.minutes, estSeconds: planSeconds(steps), focus, steps, why,
  };
}

/** Nudge rests, then drop or shorten work, so the estimate lands on the requested time. */
function fit(steps: SessionStep[], budget: number, longest: number): void {
  if (!steps.length) return;
  for (let guard = 0; guard < 2000; guard++) {
    const t = planSeconds(steps);
    if (t > budget * 1.06) {
      // neck holds keep a real breather
      const floor = (s: SessionStep): number => (EX[s.exerciseId].role === 'neck' ? 20 : 8);
      const r = steps.filter((s) => s.restSec > floor(s));
      if (r.length) { for (const s of r) s.restSec = Math.max(floor(s), s.restSec - 3); continue; }
      const long = steps.reduce((a, s) => (stepSec(s) > stepSec(a) ? s : a));
      if (long.target > 1) { long.target--; continue; }
      if (steps.length > 1) { steps.splice(steps.length - 2, 1); continue; }
      return;
    }
    if (t < budget * 0.95) {
      const r = steps.slice(0, -1).filter((s) => s.restSec < longest);
      if (r.length) { for (const s of r) s.restSec += 2; continue; }
      return;
    }
    return;
  }
}

/** Autoregulate the remaining sets of the same exercise after one result. */
export function adaptMidSession(brain: BrainState, plan: SessionPlan, doneIndex: number, log: SetLog): SessionPlan {
  if (!finite(log.done)) return plan;
  const obs = observe(log);
  const seen = log.source === 'camera' && finite(log.form);
  const rough = seen && log.form! < 60;
  const clean = seen && log.form! >= 85 && log.done >= log.target && log.effort !== 3;
  const hard = log.effort === 3 || log.done < log.target;
  const easySet = !hard && log.effort === 1;
  if (!hard && !easySet && !rough && !clean) return plan;
  const tip = tipFor(log.fix ?? brain.form?.[log.exerciseId]?.fix);
  const neck = !!EX[log.exerciseId] && neckWork(EX[log.exerciseId]);
  const steps = plan.steps.flatMap((s, i): SessionStep[] => {
    if (i <= doneIndex || s.exerciseId !== log.exerciseId) return [s];
    const hold = s.unit === 'sec';
    // who is careful is not known here, so everyone keeps the reserve
    const spare = hold ? 6 : 3;
    if (hard) {
      const max = Math.min(s.predictedMax, obs.reps);
      // barely managed at all: more sets would only be more failures, so that move is over for today
      const gone = hold ? 8 : 2;
      if (max < gone && log.done < gone) return [];
      const target = Math.max(hold ? 5 : 1, Math.min(s.target - 1, Math.round(max * 0.75), Math.floor(max - spare)));
      return [{ ...s, target, predictedMax: Math.round(Math.max(max, target) * 10) / 10, restSec: Math.min(180, s.restSec + 20), reason: `That was tough, so ${target} with more rest`, ...(rough ? { tip } : {}) }];
    }
    if (rough) {
      const target = Math.max(hold ? Math.min(5, s.target) : 1, Math.min(s.target, Math.round(s.target * 0.75)));
      return [{ ...s, target, reason: 'Fewer this time, so each one is clean', tip }];
    }
    // warm-ups, cool-downs, slow sets, sore spots and neck work never grow mid-session
    if (neck || s.block === 'warmup' || s.block === 'cooldown' || s.tip === SLOW_TIP || s.tip === HOLD_TIP || s.tip === CARE_TIP) return [s];
    const max = Math.max(s.predictedMax, obs.reps);
    const bump = easySet ? (hold ? 5 : 2) : hold ? 5 : 1;
    const target = Math.max(s.target, Math.min(s.target + bump, Math.floor(max - spare)));
    return [{ ...s, target, predictedMax: Math.round(max * 10) / 10, reason: easySet ? `That looked easy, so try ${target}` : `Clean work, so try ${target}` }];
  });
  return { ...plan, steps, estSeconds: planSeconds(steps) };
}

export function swapStep(
  brain: BrainState, profile: Profile, plan: SessionPlan, stepIndex: number, reason: 'hard' | 'easy' | 'hurts' | 'gear', req: PlanRequest,
  sessions: SessionLog[] = [],
): SessionPlan {
  const step = plan.steps[stepIndex];
  const cur = step && EX[step.exerciseId];
  if (!cur) return plan;
  const c = context(brain, profile, sessions, req, { seed: stepIndex, daysSince: 1, sessionsToday: 0, setsToday: stepIndex });
  const inPlan = plan.steps.map((s) => s.exerciseId);
  // a warm-up or cool-down stays an easy move, whatever the reason
  const gentle = step.block === 'warmup' || step.block === 'cooldown';
  const ids = step.block === 'warmup' ? WARM : [...COOL, ...POSTURE_MOVES];
  let list = EXERCISES.filter((e) => e.id !== cur.id && (gentle ? ids.includes(e.id) && maxFor(c, e) >= (e.mode === 'hold' ? 8 : 4) : e.pattern === cur.pattern && e.role === cur.role)
    && allowed(e, c) && safe(c, e));
  if (gentle && reason !== 'easy') list.sort((a, b) => a.level - b.level);
  // we do not know which spot it was, so nothing that uses any of the same ones
  const bad = new Set(reason === 'hurts' ? loads(cur) : []);
  const simple = gentle || cur.role === 'neck';
  if (reason === 'hurts') {
    list = list.filter((e) => !touches(e, bad) && (simple || doable(c, e))).sort((a, b) => a.level - b.level);
    if (!list.length) list = easy(c, MOBILITY.filter((i) => i !== cur.id && !touches(EX[i], bad)), 3, 0);
  } else if (reason === 'gear') {
    list = list.filter((e) => !e.equipment.some((q: Equipment) => cur.equipment.includes(q)) && (gentle || doable(c, e))).sort((a, b) => Math.abs(a.level - cur.level) - Math.abs(b.level - cur.level));
  } else if (!gentle) {
    if (reason === 'hard') list = list.filter((e) => e.level < cur.level).sort((a, b) => b.level - a.level);
    else list = list.filter((e) => e.level > cur.level && doable(c, e)).sort((a, b) => a.level - b.level);
  }
  const next = list.find((e) => !inPlan.includes(e.id)) ?? list[0];
  if (!next) return plan;
  const note = { hard: 'An easier version that still counts', easy: 'A step up, since that was easy', hurts: 'A gentler option. Stop if anything hurts', gear: 'Same work with different gear' }[reason];
  const steps = plan.steps.map((s, i) => {
    const soft = s.block === 'warmup' || s.block === 'cooldown';
    // pain swaps the move everywhere; other swaps leave its warm-up and working sets to themselves
    if (i < stepIndex || s.exerciseId !== cur.id || (reason !== 'hurts' && soft !== gentle)) return s;
    const made = next.role === 'neck'
      ? { ...neckStep(c, next, sessions, s.setIndex), reason: note }
      : soft || next.role === 'mobility'
        ? easyStep(c, next, s.block, 30, s.restSec, note)
        : mkStep(c, next, s.block, targetFor(c, next, maxFor(c, next, s.setIndex)), s.setIndex, s.restSec, note);
    return { ...made, id: s.id, setCount: s.setCount };
  });
  return { ...plan, steps, estSeconds: planSeconds(steps) };
}

