import type { Equipment, Pattern } from '../../../types';

export const GEAR: Record<Equipment, string> = {
  bar: 'a pull-up bar', chair: 'a chair', wall: 'a wall', table: 'a sturdy table', band: 'a band', dumbbell: 'a dumbbell', backpack: 'a backpack',
};

/** A muscle score as a whole number from 0 to 100, whatever it is handed. */
export const pts = (v: number | undefined) => (Number.isFinite(v) ? Math.round(Math.max(0, Math.min(100, v!))) : 0);

/** Same weights as engine.strengthScore, for past snapshots. */
export const scoreOf = (a: Record<Pattern, number>) =>
  0.2 * a.push + 0.2 * a.pull + 0.2 * a.legs + 0.18 * a.core + 0.12 * a.posture + 0.1 * a.engine;

export const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
