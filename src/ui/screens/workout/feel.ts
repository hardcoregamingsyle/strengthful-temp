/** What a rep feels like. One tracker shared by the camera and tap counters so the session can bank combo and golden reps. */
import * as game from '../../../game';
import { useApp } from '../../../store/store';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { say } from '../../fx/voice';
import { burst } from '../../fx/particles';

export const tracker = { combo: 0, best: 0, golden: 0 };
export function resetTracker(combo: number) { tracker.combo = combo; tracker.best = combo; tracker.golden = 0; }

const WORDS = ['Three to go', 'Two more, you have this', 'Last one, make it count'];

/** Returns true when the rep is golden. */
export function repFeel(o: { n: number; target: number | null; quality: number; clean: boolean; fix?: string; el?: Element | null }): boolean {
  const calm = useApp.getState().settings.calm;
  tracker.combo = game.comboNext(tracker.combo, o.quality);
  tracker.best = Math.max(tracker.best, tracker.combo);
  const r = o.el?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : undefined, y = r ? r.top + r.height / 2 : undefined;
  let golden = false;
  if (o.clean) {
    golden = !calm && game.rollGolden(Math.random());
    if (golden) { tracker.golden++; sfx('golden'); buzz('golden'); burst('gold', x, y); }
    else { sfx('rep', calm ? 0 : tracker.combo); buzz('medium'); burst('chalk', x, y, calm ? 0.4 : 1); }
  } else { sfx('sloppy'); buzz('light'); }
  const left = o.target === null ? -1 : o.target - o.n;
  const words = golden ? `${o.n}. Golden rep` : !o.clean && o.fix ? `${o.n}. ${o.fix}`
    : left >= 0 && left < 3 && o.target! > 3 ? (left === 0 ? `${o.n}. That is the target` : `${o.n}. ${WORDS[3 - left - (left ? 0 : 1)] ?? ''}`)
    : String(o.n);
  say(words, { force: true });
  return golden;
}

/** Plate colour for a combo: it heats up white, green, yellow, blue, red. */
export const heat = (c: number) => (c >= 20 ? 'var(--red)' : c >= 15 ? 'var(--blue)' : c >= 10 ? 'var(--yellow)' : c >= 5 ? 'var(--green)' : 'var(--white)');

export interface SetResult { done: number; form: number | null; cleanReps: number | null; source: 'camera' | 'tap' | 'timer'; slowdown?: number }
