import { EX } from '../data/exercises';
import type { Pattern, Profile, Quest, QuestKind, SessionStep } from '../types';
import type { Habit } from './state';

/** Sets of each movement in a lesson's main part. */
export type LessonSets = Partial<Record<Pattern, number>>;

export function lessonSets(steps: Pick<SessionStep, 'exerciseId' | 'block'>[]): LessonSets {
  const out: LessonSets = {};
  for (const s of steps) {
    const e = EX[s.exerciseId];
    if (e && (s.block === 'main' || s.block === 'finisher') && e.role === 'ladder') out[e.pattern] = (out[e.pattern] ?? 0) + 1;
  }
  return out;
}

/** Only movements a sets quest is ever about. */
const WORDS: [Pattern, string][] = [['push', 'push'], ['legs', 'leg'], ['core', 'core'], ['pull', 'pull']];
const setsTitle = (p: Pattern, n: number): string => `Do ${n} ${WORDS.find(([x]) => x === p)![1]} set${n === 1 ? '' : 's'}`;

/**
 * Nobody picks what a lesson holds, so a sets quest has to match the lesson being started.
 * One that has not been touched is moved onto something the lesson really contains.
 */
export function fitQuests(list: Quest[], lesson: LessonSets): Quest[] {
  return list.map((q) => {
    if (q.kind !== 'pattern' || q.claimed || q.progress > 0) return q;
    const has = WORDS.filter(([p]) => lesson[p]).sort((a, b) => lesson[b[0]]! - lesson[a[0]]!);
    const p = q.pattern && lesson[q.pattern] ? q.pattern : has[0]?.[0];
    if (!p) return q;
    const goal = Math.min(2, lesson[p]!);
    return p === q.pattern && goal === q.goal ? q : { ...q, pattern: p, goal, title: setsTitle(p, goal) };
  });
}

// Heuristic scaling from the person's own last active days. Every goal is reachable in one day.
export function makeQuests(day: string, profile: Profile, h: Habit, rest: boolean, hour: number, lesson?: LessonSets): Quest[] {
  const q = (slot: number, kind: QuestKind, title: string, goal: number, xp: number, extra: Partial<Quest> = {}): Quest =>
    ({ id: `${day}-${slot}`, kind, title, goal, progress: 0, xp, claimed: false, ...extra });
  const avg = (f: 'strengthMin' | 'cleanReps' | 'moveMin') => {
    const r = h.recent.filter((d) => d[f] > 0).slice(-7);
    return r.length ? r.reduce((a, d) => a + d[f], 0) / r.length : 0;
  };
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));
  const walk = clamp(avg('moveMin') || 8, 5, 30);
  if (rest) {
    return [
      q(0, 'posture', 'Do 1 gentle stretch', 1, 10),
      q(1, 'posture', 'Do 3 posture or stretch moves', 3, 20),
      q(2, 'moveMin', `Take an easy ${walk} minute walk`, walk, 30),
    ];
  }
  const seed = Array.from(day).reduce((a, c) => a + c.charCodeAt(0), 0);
  const mins = clamp(avg('strengthMin') || profile.minutes * 0.6, 3, Math.min(30, Math.max(3, profile.minutes)));
  const clean = avg('cleanReps');
  // only what today's lesson actually contains
  const inLesson = WORDS.filter(([p]) => lesson?.[p]).map(([p]) => p);
  const pattern = inLesson.length ? inLesson[seed % inLesson.length]! : null;
  const sets = pattern ? Math.min(2, lesson![pattern]!) : 0;
  const other = clean >= 8 ? q(1, 'cleanReps', `Get ${clamp(clean * 0.8, 6, 80)} clean reps`, clamp(clean * 0.8, 6, 80), 25) : q(1, 'posture', 'Do 2 posture or stretch moves', 2, 25);
  const normal = [
    q(1, 'minutes', `Train for ${mins} minutes`, mins, 25),
    pattern ? q(1, 'pattern', setsTitle(pattern, sets), sets, 25, { pattern }) : other,
    other,
  ][seed % 3]!;
  const stretchPool = [q(2, 'moveMin', `Move for ${clamp(walk * 1.3, 10, 40)} minutes`, clamp(walk * 1.3, 10, 40), 40)];
  // never two "train for" quests on one day
  if (normal.kind !== 'minutes') stretchPool.push(q(2, 'minutes', `Train for ${mins + 4} minutes`, mins + 4, 40));
  if (clean >= 8) {
    stretchPool.push(q(2, 'cleanReps', `Get ${clamp(clean * 1.2, 10, 100)} clean reps`, clamp(clean * 1.2, 10, 100), 40));
    stretchPool.push(q(2, 'combo', 'Chain a 6 rep clean combo', 6, 40));
  }
  if (hour < 8) stretchPool.push(q(2, 'early', 'Train before 9 in the morning', 1, 40));
  return [q(0, 'session', 'Show up: any session counts', 1, 10), normal, stretchPool[(seed >> 1) % stretchPool.length]!];
}
