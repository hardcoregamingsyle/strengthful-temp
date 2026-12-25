/** What the coach says and when. Pure: no speaking happens here (see voice.ts). */
import type { Exercise } from '../../types';

/** fix: a correction or a warning. It wins, is not talked over, and is all that calm mode says. */
export type LineKind = 'fix' | 'info' | 'count' | 'chat';
export interface Line { text: string; kind: LineKind }
export const PRIORITY: Record<LineKind, number> = { chat: 0, info: 1, count: 1, fix: 2 };

const line = (text: string, kind: LineKind): Line => ({ text, kind });

/** The line, if the person's settings want to hear it. */
export const heard = (l: Line | null, s: { voice: boolean; calm: boolean }): Line | null => (l && s.voice && (!s.calm || l.kind === 'fix') ? l : null);

export const startLine = (ex: Pick<Exercise, 'name' | 'cues'>, tip?: string): Line => line(`${ex.name}. ${tip?.trim() || ex.cues[0]}`, 'info');

export interface RepLine {
  n: number; target: number | null; fix?: string | null; golden?: boolean;
  /** the last fix spoken in this set, so one habit does not drown out every count */
  said?: { text: string; n: number } | null;
}
export function repLine(o: RepLine): Line {
  if (o.fix && !(o.said && o.said.text === o.fix && o.n > o.said.n && o.n - o.said.n < 3)) return line(o.fix, 'fix');
  if (o.golden) return line(`${o.n}. Golden rep`, 'count');
  const left = o.target === null || o.target < 3 ? null : o.target - o.n;
  return line(`${o.n}${left === 2 ? '. Two more' : left === 1 ? '. Last one' : left === 0 ? '. That is the target' : ''}`, 'count');
}

/** Holds: halfway, the last ten seconds, and the target. `prev` and `sec` are whole seconds. */
export function holdLine(prev: number, sec: number, target: number | null): Line | null {
  if (!target || sec <= prev) return null;
  const crossed = (mark: number) => prev < mark && sec >= mark;
  if (crossed(target)) return line('Target. Hold longer if you can', 'info');
  const half = target >= 8 && crossed(Math.ceil(target / 2)), ten = target >= 20 && crossed(target - 10);
  return half || ten ? line([half && 'Halfway', ten && 'Ten seconds left'].filter(Boolean).join('. '), 'info') : null;
}

/** What the camera coach is showing: fixes, setup help, "Keep going" on a pause, a broken hold. Praise stays silent. */
export const cueLine = (cue: string | null, kind: 'setup' | 'fix' | 'good' | null): Line | null => (cue && kind !== 'good' ? line(cue, 'fix') : null);

/** The end of a set: what happened, then one thing to improve. */
export function endLine(o: { done: number; hold: boolean; over?: boolean; advice?: string | null }): Line {
  const what = !o.over ? '' : o.hold ? `Hold broken at ${o.done} seconds.` : `Set done, ${o.done} ${o.done === 1 ? 'rep' : 'reps'}.`;
  return line([what, o.advice ?? (what ? '' : 'Nice work')].filter(Boolean).join(' '), o.advice || o.over ? 'fix' : 'info');
}
