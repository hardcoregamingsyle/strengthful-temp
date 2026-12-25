/** What a rep feels like. One tracker shared by the camera and tap counters so the session can bank combo and golden reps. */
import * as game from '../../../game';
import { useApp } from '../../../store/store';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { speak } from '../../fx/voice';
import { heard, repLine, type Line } from '../../fx/lines';
import { burst } from '../../fx/particles';

export const tracker = { combo: 0, best: 0, golden: 0, said: null as { text: string; n: number } | null };
export function resetTracker(combo: number) { tracker.combo = combo; tracker.best = combo; tracker.golden = 0; tracker.said = null; }

/** Speak a line if the settings want it. */
export function coachSay(line: Line | null, force?: boolean) {
  speak(heard(line, useApp.getState().settings), force === undefined ? {} : { force });
}

/**
 * Returns true when the rep is golden. `checked` is false for reps the person counted themself:
 * those feel the same but build no combo and are never golden.
 */
export function repFeel(o: { n: number; target: number | null; quality: number; clean: boolean; fix?: string; el?: Element | null; checked?: boolean; quiet?: boolean }): boolean {
  const calm = useApp.getState().settings.calm, checked = o.checked ?? true;
  if (checked) {
    tracker.combo = game.comboNext(tracker.combo, o.quality);
    tracker.best = Math.max(tracker.best, tracker.combo);
  }
  const r = o.el?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : undefined, y = r ? r.top + r.height / 2 : undefined;
  let golden = false;
  if (o.clean) {
    golden = checked && !calm && game.rollGolden(Math.random());
    if (golden) { tracker.golden++; sfx('golden'); buzz('golden'); burst('gold', x, y); }
    else { sfx('rep', calm || !checked ? 0 : tracker.combo); buzz('medium'); burst('chalk', x, y, calm ? 0.4 : 1); }
  } else { sfx('sloppy'); buzz('light'); }
  if (o.quiet) return golden;
  const line = repLine({ n: o.n, target: o.target, fix: o.fix, golden, said: tracker.said });
  if (line.kind === 'fix') tracker.said = { text: line.text, n: o.n };
  coachSay(line);
  return golden;
}

export interface SetResult {
  done: number; form: number | null; cleanReps: number | null; source: 'camera' | 'tap' | 'timer'; slowdown?: number;
  /** most common thing to fix, from the camera */
  fix?: string | null;
  /** the camera ended the set because the person stopped */
  over?: boolean;
  /** "It hurts" broke the set up, or left one side of it short */
  split?: boolean;
}
