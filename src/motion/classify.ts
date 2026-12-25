/**
 * Evidence-score classifier for a phone in a trouser pocket. All thresholds are tuned on the simulator
 * in sim.ts and on published gait and cycling ranges. They are heuristics and need real-phone
 * recordings before being trusted.
 */
import type { MotionFeatures, MotionLabel } from '../types';
import { clamp } from './dsp';
import type { Thigh } from './features';

export const LABELS: MotionLabel[] = ['still', 'walk', 'jog', 'run', 'cycle', 'hike', 'vehicle', 'shake', 'unsure'];
export interface Context {
  /** m/s from GPS, null if none */
  speed: number | null;
  /** metres climbed a minute (by air pressure: 0 unless it has gone on for two minutes), null if unknown */
  climb: number | null;
  /** windows in a row that looked like pedalling; one lucky bus bounce is not enough */
  pedalStreak: number;
  /** pedalled a moment ago and the leg has not moved from the saddle position */
  coasting: boolean;
}
export type Probs = Record<MotionLabel, number>;

/** 0 below a, 1 above b, linear between. */
const up = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));
const within = (x: number, lo: number, hi: number, soft: number): number =>
  Math.min(up(x, lo - soft, lo + soft), 1 - up(x, hi - soft, hi + soft));

/**
 * A thigh going round on pedals: smooth, one push a turn, a real swing, no foot strikes.
 * With the pocket far from the hip, the push of the turning thigh hides part of the swing in the gravity
 * direction, so a strong push with a smaller swing counts too, as long as it is free of knocks.
 */
export const pedalling = (t: Thigh): number =>
  up(t.regular, 0.4, 0.55) * (1 - up(t.twice, 0.3, 0.45)) * (1 - up(t.half, -0.35, -0.15)) *
  within(t.cycleHz, 0.75, 2.1, 0.07) * (1 - up(t.swing, 92, 105)) *
  Math.max(up(t.swing, 12, 16), up(t.swing, 6, 7.5) * up(t.impact, 2.5, 3.5) * (1 - up(t.sharp, 0.035, 0.055))) *
  // an easy ride with the pocket near the hip hardly pushes the phone: a big, very even swing makes up for it
  Math.max(up(t.impact, 1.3, 2), up(t.impact, 1, 1.25) * up(t.swing, 20, 23) * up(t.regular, 0.85, 0.95)) *
  (1 - up(t.impact, 13, 16)) * (1 - up(t.rms, 11, 13)) * (1 - up(t.highBand, 0.35, 0.5)) *
  // feet landing (on stairs a leg can otherwise pass for pedalling)
  (1 - up(t.knock, 0.1, 0.18));

/** A thigh walking or running: feet landing, two for every swing. A very steady gait may swing less. */
export const stepping = (t: Thigh): number =>
  up(t.regular, 0.3, 0.45) * Math.max(up(t.twice, 0.25, 0.45), up(t.rms, 6, 8), t.lopsided ? 1 : 0, up(t.knock, 0.1, 0.18)) *
  // soft shoes barely jolt the pocket: clear footfalls in a very even swing count with less
  Math.max(up(t.impact, 1.7, 2.5), up(t.impact, 1.4, 1.8) * up(t.knock, 0.11, 0.15) * up(t.regular, 0.9, 0.96) * up(t.swing, 14, 17)) *
  Math.max(up(t.swing, 14, 20), up(t.swing, 7, 11) * up(t.regular, 0.6, 0.75)) *
  within(t.stepHz, 1.3, 4.1, 0.1) * (1 - up(t.highBand, 0.38, 0.5)) *
  // a leg bouncing on the spot buzzes fast and barely swings
  (1 - up(t.domHz, 3.6, 4.2) * (1 - up(t.swing, 35, 50)));

export function classify(t: Thigh, c: Context): Probs {
  const v = c.speed ?? 0;
  const moving = up(t.soft, 0.65, 1);
  const fast = up(v, 3, 5);
  // faster than any leg turns, or thrown about harder than any run
  const violent = Math.max(
    up(t.rms, 26, 30),
    // a sprinter is fast and violent too, but lands twice for every swing
    up(t.domHz, 3.1, 3.35) * up(t.rms, 9, 12) * up(t.swing, 70, 95) * (1 - up(t.twice, 0.15, 0.3)),
    up(t.domHz, 4.3, 4.8) * up(t.rms, 8, 11),
    // no thigh swings this far, at any pace
    up(t.swing, 100, 115) * up(t.rms, 9, 12),
  );
  // speed that the step rate cannot explain
  const stride = t.stepHz > 0 ? v / t.stepHz : 0;
  const unexplainedWalk = c.speed === null ? 0 : up(stride, 1.3, 1.6);
  const unexplainedRun = c.speed === null ? 0 : up(stride, 2.4, 2.9);
  const foot = stepping(t) * (1 - violent);
  // hard landings and a quick step set jogging apart from walking; harder and quicker still is running
  const hard = Math.max(up(t.rms, 5, 7), up(t.impact, 7.5, 9.5)) * up(t.stepHz, 2.05, 2.25);
  const runness = up((up(t.stepHz, 2.55, 2.85) + up(t.rms, 11, 13) + up(t.impact, 13.5, 16.5)) / 3, 0.3, 0.7);
  const climbing = c.climb === null ? 0 : up(c.climb, 2.5, 4);
  const pedal = c.pedalStreak >= 3 ? pedalling(t) : 0;
  const bikeSpeed = c.speed === null ? 1 : 1 - up(v, 13, 15);
  const coast = (c.coasting ? 0.8 : 0) * bikeSpeed;
  const ride = Math.max(pedal * bikeSpeed, coast);
  const leg = Math.max(foot * (1 - unexplainedRun), ride);
  // road buzz without a swinging thigh
  const road = up(t.highBand, 0.22, 0.4) * (1 - up(t.swing, 35, 50));

  const s: Probs = {
    still: 7 * (1 - moving) * (1 - fast) * (coast ? 0.3 : 1),
    walk: 6 * foot * (1 - hard) * (1 - unexplainedWalk) * (1 - climbing),
    hike: 6 * foot * (1 - hard) * (1 - unexplainedWalk) * climbing,
    jog: 6 * foot * hard * (1 - runness) * (1 - unexplainedRun),
    run: 6 * foot * hard * runness * (1 - unexplainedRun),
    // a quiet, smooth road is allowed while coasting
    cycle: 7.5 * Math.max(pedal * bikeSpeed * moving, coast) * (1 - violent),
    vehicle:
      moving * (1 - leg) * (1 - violent) * (1.5 + 3.5 * road) +
      8 * fast * (1 - leg) +
      6 * fast * foot * (hard > 0.5 ? unexplainedRun : unexplainedWalk),
    shake: 9 * violent,
    // fallback: moving, but not convincing as anything
    unsure: 2.5,
  };
  let z = 0;
  for (const l of LABELS) z += Math.exp(s[l]);
  for (const l of LABELS) s[l] = Math.exp(s[l]) / z;
  return s;
}

export function explain(label: MotionLabel, f: MotionFeatures, cadence: number): string {
  const n = Math.round(cadence);
  switch (label) {
    case 'walk': return `Your leg is swinging at an easy ${n} steps a minute.`;
    case 'jog': return `Bouncier landings and ${n} steps a minute. That is a jog.`;
    case 'run': return `Big leg swings, hard landings and ${n} steps a minute. That is running.`;
    case 'hike': return f.climb ? `Walking while climbing about ${Math.round(f.climb)} metres a minute. That counts as a hike.` : 'Walking a hill. That counts as a hike.';
    case 'cycle': return n ? `Your leg is going round smoothly, ${n} turns a minute. Cycling.` : 'Rolling along. Still on the bike.';
    case 'vehicle': return 'Road shaking but your leg is not working. That looks like a vehicle, so it does not count.';
    case 'shake': return 'No leg moves like this, so it does not count.';
    case 'still': return 'Holding still.';
    default: return 'Feeling for a rhythm.';
  }
}
