import type { Profile, Quest, QuestKind } from '../types';
import type { Habit } from './state';

// Heuristic scaling from the person's own last active days. Every goal is reachable in one day.
export function makeQuests(day: string, profile: Profile, h: Habit, rest: boolean, hour: number): Quest[] {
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
  const patterns = [['push', 'push'], ['legs', 'leg'], ['core', 'core']] as const;
  const [pattern, word] = patterns[seed % 3]!;
  const normal = [
    q(1, 'minutes', `Train for ${mins} minutes`, mins, 25),
    q(1, 'pattern', `Do 2 ${word} sets`, 2, 25, { pattern }),
    clean >= 8 ? q(1, 'cleanReps', `Get ${clamp(clean * 0.8, 6, 80)} clean reps`, clamp(clean * 0.8, 6, 80), 25) : q(1, 'posture', 'Do 2 posture or stretch moves', 2, 25),
  ][seed % 3]!;
  const stretchPool = [
    q(2, 'moveMin', `Move for ${clamp(walk * 1.3, 10, 40)} minutes`, clamp(walk * 1.3, 10, 40), 40),
    q(2, 'minutes', `Train for ${mins + 4} minutes`, mins + 4, 40),
  ];
  if (clean >= 8) {
    stretchPool.push(q(2, 'cleanReps', `Get ${clamp(clean * 1.2, 10, 100)} clean reps`, clamp(clean * 1.2, 10, 100), 40));
    stretchPool.push(q(2, 'combo', 'Chain a 6 rep clean combo', 6, 40));
  }
  if (hour < 8) stretchPool.push(q(2, 'early', 'Train before 9 in the morning', 1, 40));
  return [q(0, 'session', 'Show up: any session counts', 1, 10), normal, stretchPool[(seed >> 1) % stretchPool.length]!];
}
