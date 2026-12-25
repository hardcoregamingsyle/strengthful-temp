/**
 * Evidence-score classifier. All thresholds are tuned on the simulator in sim.ts and on
 * published gait ranges. They are heuristics and need real-phone recordings before being trusted.
 */
import type { MotionFeatures, MotionLabel } from '../types';
import { clamp } from './dsp';

export const LABELS: MotionLabel[] = ['still', 'walk', 'run', 'cycle', 'hike', 'vehicle', 'shake', 'unsure'];
export interface Context {
  /** typical tilt of the gravity direction inside the window, degrees */
  tumbleDeg: number;
  wideHz: number;
  /** cycling was accepted a few seconds ago (coasting keeps it) */
  wasCycling: boolean;
  /** windows in a row with a clean pedal-like rhythm; one lucky bus bounce is not enough */
  pedalStreak: number;
}
export type Probs = Record<MotionLabel, number>;

/** A clean, low-buzz rhythm in the pedalling range. */
export const pedalLike = (f: MotionFeatures): boolean =>
  f.rhythm > 0.53 && f.highBand < 0.47 && f.domHz >= 0.75 && f.domHz <= 2.05;

/** 0 below a, 1 above b, linear between. */
const up = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));
const within = (x: number, lo: number, hi: number, soft: number): number =>
  Math.min(up(x, lo - soft, lo + soft), 1 - up(x, hi - soft, hi + soft));

export function classify(f: MotionFeatures, c: Context): Probs {
  const { rms, domHz, rhythm, highBand, bounce, jitter, speed, climb } = f;
  const v = speed ?? 0;
  const stride = domHz > 0 ? v / domHz : 0;
  const moving = up(rms, 0.25, 0.6);
  // a body rhythm: periodic, not mostly buzz
  const periodic = up(rhythm, 0.3, 0.55) * (1 - up(highBand, 0.5, 0.7));
  // footfalls need real impact and a step-like frequency
  const foot = periodic * up(rhythm, 0.45, 0.6) * up(rms, 0.8, 1.4) * up(domHz, 1.2, 1.4) * (1 - up(domHz, 3.8, 4)) * up(bounce, 0.008, 0.016);
  const runLike = up(domHz, 2.15, 2.4) * up(rms, 3.5, 5.5) * up(bounce, 0.03, 0.05);
  const fast = up(v, 3, 5);
  // speed the step rate cannot explain
  const unexplainedWalk = speed === null ? 0 : up(stride, 1.3, 1.6);
  const unexplainedRun = speed === null ? 0 : up(stride, 2.4, 2.9);
  const pedal = (c.pedalStreak >= 3 ? 1 : 0) * within(domHz, 0.75, 2.0, 0.1) * moving * (1 - up(bounce, 0.05, 0.08)) * (1 - up(rms, 2.8, 4));
  const inCycleSpeed = speed === null ? 0 : within(v, 2.5, 14, 0.4);
  // violent, robotic, impossibly fast, or the phone is tumbling
  const robotic = jitter > 0 || rhythm > 0.8 ? (1 - up(jitter, 0.008, 0.014)) * up(rms, 4, 5) : 0;
  const violent = Math.max(
    up(rms, 14, 17),
    robotic,
    up(c.wideHz, 4.2, 4.6) * up(rms, 3, 5) * periodic,
    up(c.tumbleDeg, 18, 28) * up(rms, 1, 2),
  );
  const climbing = climb === null ? 0 : up(climb, 2.5, 4);

  const onFoot = 6 * foot * (1 - violent);
  const walkS = onFoot * (1 - runLike) * (1 - unexplainedWalk);
  const runS = onFoot * runLike * (1 - unexplainedRun);
  const s: Probs = {
    // no energy at all
    still: 7 * (1 - moving) * (1 - fast),
    walk: walkS * (1 - climbing),
    hike: walkS * climbing,
    jog: 0,
    run: runS,
    // bike speed plus pedal rhythm; coasting borrows from recent history
    cycle: 8 * inCycleSpeed * Math.max(pedal, c.wasCycling ? 0.75 : 0) * (1 - violent),
    // energy without a body rhythm, road buzz, slow sway, or speed the legs cannot make
    vehicle:
      4.5 * moving * (1 - periodic) * (1 - violent) +
      3 * up(highBand, 0.4, 0.65) * moving +
      2 * moving * (1 - up(domHz, 0.7, 1.1)) * (1 - violent) +
      8 * fast * (1 - foot * (1 - unexplainedRun)) * (1 - pedal * inCycleSpeed) +
      6 * fast * foot * (runLike > 0.5 ? unexplainedRun : unexplainedWalk),
    shake: 9 * violent,
    // fallback: moving, but not convincing as anything
    unsure: 1.8,
  };
  let z = 0;
  for (const l of LABELS) z += Math.exp(s[l]);
  for (const l of LABELS) s[l] = Math.exp(s[l]) / z;
  return s;
}

export function explain(label: MotionLabel, f: MotionFeatures, cadence: number): string {
  const n = Math.round(cadence);
  switch (label) {
    case 'walk': return `Steady ${n} steps a minute with a real walking bounce.`;
    case 'run': return `Running at ${n} steps a minute, with a clear flight and landing rhythm.`;
    case 'hike': return `Walking while climbing about ${Math.round(f.climb ?? 0)} metres a minute. That counts as a hike.`;
    case 'cycle': return 'Bike speed with a pedal rhythm and very little bounce. Cycling.';
    case 'vehicle': return 'No body rhythm that explains this, just road vibration or speed. Looks like a vehicle, so the clock is paused.';
    case 'shake': return 'This motion does not match a body on the move, so the clock is paused.';
    case 'still': return 'Holding still. The clock starts when you move.';
    default: return 'Listening for your rhythm.';
  }
}
