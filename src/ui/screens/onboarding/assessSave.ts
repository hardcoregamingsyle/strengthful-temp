import type { BrainState } from '../../../types';

/** Where someone is in the muscle check, so closing the app does not send them back to the start. */
export interface AssessSave {
  /** which profile this belongs to (its createdAt) */
  who: number;
  phase: 'intro' | 'test' | 'posture' | 'reveal';
  /** the moves of this run, by exercise id */
  ids?: string[];
  /** index of the move on screen */
  at: number;
  /** by exercise id: what was recorded, null = skipped */
  done: Record<string, number | null>;
  /** by exercise id: the camera counted it and the number was not raised */
  checked?: Record<string, boolean>;
  /** the neck questions were answered in this run of the check */
  neckAsked?: boolean;
  /** the scores as they were before the first move, so a corrected number replaces the wrong one */
  base?: Pick<BrainState, 'ability' | 'muscles'>;
}

const KEY = 'strengthful-assess';
const fresh = (who: number): AssessSave => ({ who, phase: 'intro', at: 0, done: {} });

export function loadAssess(who: number): AssessSave {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AssessSave> | null;
    if (!s || s.who !== who || !['intro', 'test', 'posture', 'reveal'].includes(s.phase!) || !Number.isInteger(s.at) || s.at! < 0 || typeof s.done !== 'object' || !s.done || (s.ids !== undefined && !Array.isArray(s.ids))) return fresh(who);
    return s as AssessSave;
  } catch { return fresh(who); }
}

export const saveAssess = (s: AssessSave) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode or full */ } };
export const clearAssess = () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } };
