import type { Achievement, GameState, MoveLog, SessionLog } from '../types';
import { EX } from '../data/exercises';
import { habitOf } from './state';

export type Metric = 'sessions' | 'streak' | 'cleanReps' | 'minutes' | 'xp' | 'moveKm' | 'steps' | 'golden' | 'combo' | 'early' | 'posture' | 'items' | 'patterns';
export interface AchievementDef { id: string; title: string; detail: string; goal: number; metric: Metric }

const d = (id: string, title: string, detail: string, goal: number, metric: Metric): AchievementDef => ({ id, title, detail, goal, metric });

export const ACHIEVEMENTS: AchievementDef[] = [
  d('first', 'First step', 'Finish your first session', 1, 'sessions'),
  d('ten', 'Getting regular', 'Finish 10 sessions', 10, 'sessions'),
  d('fifty', 'Part of life', 'Finish 50 sessions', 50, 'sessions'),
  d('hundred', 'Hundred club', 'Finish 100 sessions', 100, 'sessions'),
  d('streak3', 'Three in a row', 'Reach a 3 day streak', 3, 'streak'),
  d('streak7', 'One week strong', 'Reach a 7 day streak', 7, 'streak'),
  d('streak30', 'A whole month', 'Reach a 30 day streak', 30, 'streak'),
  d('streak100', 'Unshakeable', 'Reach a 100 day streak', 100, 'streak'),
  d('clean50', 'Clean start', 'Do 50 clean reps', 50, 'cleanReps'),
  d('clean500', 'Sharp form', 'Do 500 clean reps', 500, 'cleanReps'),
  d('clean5000', 'Form master', 'Do 5000 clean reps', 5000, 'cleanReps'),
  d('min60', 'First hour', 'Train for 60 minutes in total', 60, 'minutes'),
  d('min600', 'Ten hours', 'Train for 600 minutes in total', 600, 'minutes'),
  d('xp1000', 'Thousand', 'Earn 1000 XP', 1000, 'xp'),
  d('xp10000', 'Ten thousand', 'Earn 10000 XP', 10000, 'xp'),
  d('km5', 'Out and about', 'Move 5 km', 5, 'moveKm'),
  d('km50', 'Long road', 'Move 50 km', 50, 'moveKm'),
  d('steps10k', 'Ten thousand steps', 'Walk 10000 steps in total', 10000, 'steps'),
  d('golden5', 'Gold finder', 'Hit 5 golden reps', 5, 'golden'),
  d('combo10', 'On a roll', 'Reach a 10 rep clean combo', 10, 'combo'),
  d('early5', 'Early riser', 'Train before 9 in the morning 5 times', 5, 'early'),
  d('posture30', 'Stand tall', 'Do 30 posture or stretch moves', 30, 'posture'),
  d('items5', 'Collector', 'Own 5 items', 5, 'items'),
  d('allround', 'All rounder', 'Train push, pull, legs, core and posture', 5, 'patterns'),
];

export function metrics(g: GameState, sessions: SessionLog[], totals: { moveM: number; steps: number }): Record<Metric, number> {
  const sets = sessions.flatMap((s) => s.sets);
  const old = habitOf(g)?.archive;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return {
    sessions: sessions.length,
    streak: g.streak.best,
    cleanReps: sum(sets.map((s) => s.cleanReps ?? 0)) + (old?.cleanReps ?? 0),
    minutes: Math.floor(sum(sessions.map((s) => Math.max(0, s.endedAt - s.startedAt))) / 60000),
    xp: g.xp,
    moveKm: Math.floor(totals.moveM / 1000),
    steps: totals.steps,
    golden: sum(sessions.map((s) => s.goldenReps)),
    combo: Math.max(0, ...sessions.map((s) => s.bestCombo)),
    early: sessions.filter((s) => new Date(s.startedAt).getHours() < 9).length,
    posture: sets.filter((s) => EX[s.exerciseId]?.pattern === 'posture' || EX[s.exerciseId]?.role === 'mobility').length + (old?.posture ?? 0),
    items: g.items.length,
    patterns: new Set([...(old?.patterns ?? []), ...sets.map((s) => EX[s.exerciseId]?.pattern)].filter((p) => p && p !== 'engine')).size,
  };
}

export function achievementList(g: GameState, sessions: SessionLog[], moves: MoveLog[]): Achievement[] {
  const m = metrics(g, sessions, {
    moveM: moves.reduce((a, x) => a + x.distanceM, 0),
    steps: moves.reduce((a, x) => a + x.steps, 0),
  });
  return ACHIEVEMENTS.map((a) => {
    const when = g.achievements[a.id] ?? null;
    return { id: a.id, title: a.title, detail: a.detail, goal: a.goal, at: when, progress: when !== null ? a.goal : Math.min(a.goal, m[a.metric]) };
  });
}
