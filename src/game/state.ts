import type { GameState } from '../types';
import { addDays, dayKey, mondayOf } from './dates';

/** Counters for one local day, used for caps and quest progress. */
export interface DayStats {
  key: string;
  strengthMin: number;
  moveMin: number;
  cleanReps: number;
  boostMin: number;
}

/** Extra bookkeeping the shared GameState has no field for. Persist it with the rest. */
export interface Habit {
  first: string;
  /** last day already judged for streak purposes */
  checked: string;
  /** days kept by real activity */
  done: string[];
  /** days protected as rest */
  rested: string[];
  chestDay: string;
  sweepDay: string;
  chromeGap: number;
  boostDay: string;
  today: DayStats;
  /** past days, newest last, for scaling quests */
  recent: DayStats[];
  totals: { moveM: number; steps: number; climbM: number };
}

export interface HabitState extends GameState { habit?: Habit }
export type FullState = GameState & { habit: Habit };

export const emptyDay = (key: string): DayStats => ({ key, strengthMin: 0, moveMin: 0, cleanReps: 0, boostMin: 0 });

export function newHabit(today: string): Habit {
  return {
    first: today, checked: addDays(today, -1), done: [], rested: [], chestDay: '', sweepDay: '',
    chromeGap: 0, boostDay: '', today: emptyDay(today), recent: [], totals: { moveM: 0, steps: 0, climbM: 0 },
  };
}

/** Deep enough copy that callers' state is never mutated. */
export function copy(g: GameState, now: number): FullState {
  const c = JSON.parse(JSON.stringify(g)) as HabitState;
  c.habit ??= newHabit(dayKey(now));
  return c as FullState;
}

export const habitOf = (g: GameState): Habit | undefined => (g as HabitState).habit;

export const activeDays = (g: GameState): string[] =>
  habitOf(g)?.done ?? Object.keys(g.xpDays).filter((k) => g.xpDays[k]! > 0);

export function trainedInWeekBefore(g: GameState, key: string): number {
  const mon = mondayOf(key);
  return activeDays(g).filter((k) => k >= mon && k < key).length;
}
