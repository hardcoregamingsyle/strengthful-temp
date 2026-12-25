/**
 * Keeps the saved history small enough for a browser (about 5 million characters).
 * Old lessons lose their detail, never their totals: the lesson count, times, clean reps and bests all stay.
 */
import type { GameState, MoveLog, Pattern, SessionLog, SetLog } from '../types';
import { EX } from '../data/exercises';
import { dayKey } from './dates';
import { copy, habitOf, type Archive } from './state';

const DAY = 86400000;
const WHOLE = 20; // the newest lessons are never touched
const SLIM_DAYS = 45, MERGE_DAYS = 180, MERGE_AFTER = 300, EMPTY_AFTER = 1000, MOVE_DAYS = 60;

const posture = (s: Pick<SetLog, 'exerciseId'>): boolean => EX[s.exerciseId]?.pattern === 'posture' || EX[s.exerciseId]?.role === 'mobility';
const seen = (s: SetLog): boolean => s.source === 'camera' || !EX[s.exerciseId]?.camera;

/** Drop what only the live coach needed. */
function slim(s: SessionLog): SessionLog {
  if (s.sets.every((x) => !x.id && !x.features?.length)) return s;
  return { ...s, sets: s.sets.map(({ fix: _fix, ...x }) => ({ ...x, id: '', features: [], predictedMax: Math.round(x.predictedMax) })) };
}

/** One row per move (counted by camera or not): the best set, with the clean reps of all of them. */
function merge(s: SessionLog, a: Archive): SessionLog {
  const groups = new Map<string, SetLog[]>();
  for (const x of s.sets) {
    const key = `${x.exerciseId} ${x.source === 'camera'}`;
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  if (groups.size === s.sets.length) return slim(s);
  const sets = [...groups.values()].map((g) => {
    const best = g.reduce((p, q) => (q.done > p.done ? q : p));
    const forms = g.flatMap((x) => (x.form === null ? [] : [x.form]));
    return {
      ...best,
      form: forms.length ? Math.round(forms.reduce((p, q) => p + q, 0) / forms.length) : null,
      cleanReps: g.every((x) => x.cleanReps === null) ? null : g.reduce((p, q) => p + (q.cleanReps ?? 0), 0),
    };
  });
  a.posture += s.sets.filter(posture).length - sets.filter(posture).length;
  return slim({ ...s, sets });
}

/** The very old keep only their line in the diary; what the sets added up to moves into the totals. */
function empty(s: SessionLog, a: Archive): SessionLog {
  if (!s.sets.length) return s;
  for (const x of s.sets) {
    a.cleanReps += x.cleanReps ?? 0;
    if (posture(x)) a.posture += 1;
    const p: Pattern | undefined = EX[x.exerciseId]?.pattern;
    if (p && !a.patterns.includes(p)) a.patterns.push(p);
    if (seen(x) && x.done > (a.best[x.exerciseId] ?? 0)) a.best[x.exerciseId] = x.done;
  }
  return { ...s, planId: '', sets: [] };
}

/** Old outings of one kind on one day become one. `n` remembers how many there were. */
function joinMoves(moves: MoveLog[], now: number): MoveLog[] {
  const out: (MoveLog & { n?: number })[] = [];
  const at = new Map<string, number>();
  let changed = false;
  for (const m of moves as (MoveLog & { n?: number })[]) {
    if (!(now - m.startedAt > MOVE_DAYS * DAY)) { out.push(m); continue; }
    const key = `${dayKey(m.startedAt)} ${m.kind}`, i = at.get(key);
    if (i === undefined) { at.set(key, out.push(m) - 1); continue; }
    const p = out[i], active = p.activeSec + m.activeSec;
    changed = true;
    out[i] = {
      ...p, n: (p.n ?? 1) + (m.n ?? 1), startedAt: Math.min(p.startedAt, m.startedAt), endedAt: Math.max(p.endedAt, m.endedAt),
      steps: p.steps + m.steps, distanceM: p.distanceM + m.distanceM, climbM: p.climbM + m.climbM, activeSec: active,
      rejectedSec: p.rejectedSec + m.rejectedSec, xp: p.xp + m.xp, usedGps: p.usedGps || m.usedGps,
      avgCadence: active ? Math.round((p.avgCadence * p.activeSec + m.avgCadence * m.activeSec) / active) : 0,
    };
  }
  return changed ? out : moves;
}

/** Returns the same objects when there is nothing to do. */
export function compact(g: GameState, sessions: SessionLog[], moves: MoveLog[], now: number): { game: GameState; sessions: SessionLog[]; moves: MoveLog[] } {
  const old = habitOf(g)?.archive;
  const a: Archive = { cleanReps: old?.cleanReps ?? 0, posture: old?.posture ?? 0, patterns: [...(old?.patterns ?? [])], best: { ...old?.best } };
  let changed = false;
  const next = sessions.map((s, i) => {
    const newer = sessions.length - 1 - i, age = now - s.startedAt;
    if (newer < WHOLE || !Array.isArray(s.sets)) return s;
    const out = newer >= EMPTY_AFTER ? empty(s, a) : newer >= MERGE_AFTER || age > MERGE_DAYS * DAY ? merge(s, a) : age > SLIM_DAYS * DAY ? slim(s) : s;
    if (out !== s) changed = true;
    return out;
  });
  let game = g;
  const total = (x: Archive | undefined) => JSON.stringify(x ?? { cleanReps: 0, posture: 0, patterns: [], best: {} });
  if (changed && total(a) !== total(old)) {
    const c = copy(g, now);
    c.habit.archive = a;
    game = c;
  }
  return { game, sessions: changed ? next : sessions, moves: joinMoves(moves, now) };
}
