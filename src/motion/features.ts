/**
 * What a phone in a trouser pocket says about the thigh. Everything here gives the same answer
 * whichever way round the phone is lying, because only lengths and angles between readings are used.
 */
import { FS, powerSpectrum } from './dsp';

export interface Thigh {
  /** size of the movement with gravity removed, m/s^2 */
  rms: number;
  /** the same after buzz and sensor noise are smoothed away */
  soft: number;
  /** turns of the thigh a second: one stride, or one turn of the pedals. 0 = no steady rhythm */
  cycleHz: number;
  /** strongest beat in the size of the acceleration, 1.1-4.2 Hz: the step rate when on foot */
  stepHz: number;
  /** a knock once a stride: the other foot hardly reaches the pocket */
  lopsided: boolean;
  /** 0..1 how alike one turn is to the next */
  regular: number;
  /** -1..1 likeness half a turn apart: a pedalling leg is its own mirror image, a walking one is not */
  half: number;
  /** 0..1 share of the up and down beat that comes twice a turn: two foot strikes against one push */
  twice: number;
  /** strongest frequency of any kind, 0.5-8 Hz */
  domHz: number;
  /** 0..1 share of energy above 5 Hz */
  highBand: number;
  /** size of the hardest jolts, m/s^2 */
  impact: number;
  /** 0..1 share of the beat's energy that is sharp knocks: footfalls are sharp, pedalling is smooth */
  sharp: number;
  /** the same, but only up to 6 Hz: footfalls land here, a rough road mostly buzzes higher */
  knock: number;
  /** degrees the thigh swings, from the slowly filtered direction of gravity */
  swing: number;
  /** estimated up and down travel, metres */
  bounce: number;
  /** window average direction of the phone */
  dir: [number, number, number];
}

/** One-pole low-pass run forwards and then backwards, so nothing is delayed. */
function smooth(x: number[], hz: number): number[] {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / FS), y = x.slice();
  for (let i = 1; i < y.length; i++) y[i] = y[i - 1] + k * (y[i] - y[i - 1]);
  for (let i = y.length - 2; i >= 0; i--) y[i] = y[i + 1] + k * (y[i] - y[i + 1]);
  return y;
}

const average = (x: number[]) => { let s = 0; for (const v of x) s += v; return s / x.length; };
// a typed array sorts numbers without a compare function, which is several times faster
const quantile = (x: number[], q: number) => Float64Array.from(x).sort()[Math.min(x.length - 1, Math.floor(q * x.length))];

/** Gives, for any lag, how alike the movement is to itself that many samples later, -1..1. */
function likeness(d: number[][]): (lag: number) => number {
  const n = d[0].length, sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + d[0][i] ** 2 + d[1][i] ** 2 + d[2][i] ** 2;
  return (lag) => {
    let ab = 0;
    for (const x of d) for (let i = 0; i + lag < n; i++) ab += x[i] * x[i + lag];
    return ab / (Math.sqrt(sum[n - lag] * (sum[n] - sum[lag])) || 1);
  };
}

/**
 * The shortest lag that repeats about as well as the best one, searched from 0.34 s to 1.8 s.
 * `gentle`: not a running-sized movement, so a two-turn pick may be halved (noise can make it look best).
 */
function period(like: (lag: number) => number, gentle: boolean): { lag: number; regular: number } {
  const lo = Math.round(0.34 * FS), hi = Math.round(1.8 * FS);
  const r: number[] = [];
  for (let l = lo - 1; l <= hi + 1; l++) r[l] = like(l);
  const peaks: number[] = [];
  for (let l = lo; l <= hi; l++) if (r[l] > 0.2 && r[l] >= r[l - 1] && r[l] > r[l + 1]) peaks.push(l);
  if (!peaks.length) return { lag: 0, regular: 0 };
  const best = Math.max(...peaks.map((l) => r[l]));
  let l = peaks.find((p) => r[p] >= 0.92 * best)!;
  const halved = peaks.find((p) => Math.abs(p - l / 2) <= l * 0.06);
  if (gentle && halved && r[halved] >= 0.85 * r[l] && like(Math.round(l / 4)) < -0.3) l = halved;
  const bend = r[l - 1] - 2 * r[l] + r[l + 1];
  return { lag: l + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (r[l - 1] - r[l + 1])) / bend)) : 0), regular: Math.min(1, r[l]) };
}

/** Strongest frequency between lo and hi, fitted between the bins. */
function peakHz(p: Float64Array, lo: number, hi: number): number {
  const df = FS / ((p.length - 1) * 2);
  let k = 0, best = 0;
  for (let i = Math.ceil(lo / df); i <= Math.floor(hi / df); i++) if (p[i] > best) { best = p[i]; k = i; }
  if (!k) return 0;
  const l = Math.log(p[k - 1] + 1e-12), c = Math.log(p[k] + 1e-12), r = Math.log(p[k + 1] + 1e-12), d = l - 2 * c + r;
  return (k + (d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / d)) : 0)) * df;
}

/** Power near one frequency. */
function near(p: Float64Array, hz: number): number {
  const k = Math.round((hz * (p.length - 1) * 2) / FS);
  let s = 0;
  for (let i = Math.max(1, k - 1); i <= Math.min(p.length - 1, k + 1); i++) s += p[i];
  return s;
}

export function thighFeatures(a: [number[], number[], number[]]): Thigh {
  const n = a[0].length;
  const mean = a.map(average) as [number, number, number];
  const g = Math.hypot(...mean) || 1;
  const dir = mean.map((v) => v / g) as [number, number, number];
  const dyn = a.map((x, k) => x.map((v) => v - mean[k]));
  let sq = 0;
  for (const x of dyn) for (const v of x) sq += v * v;
  const rms = Math.sqrt(sq / n);

  const spectra = a.map((x) => powerSpectrum(x));
  const all = spectra[0].map((v, i) => v + spectra[1][i] + spectra[2][i]);
  const df = FS / n;
  let total = 0, high = 0, top = 0, domHz = 0;
  for (let i = 0; i < all.length; i++) {
    const f = i * df;
    if (f < 0.3) continue;
    total += all[i];
    if (f > 5) high += all[i];
    if (f >= 0.5 && f <= 8 && all[i] > top) { top = all[i]; domHz = f; }
  }

  const smoothed = dyn.map((x) => smooth(x, 6));
  let ss = 0;
  for (const x of smoothed) for (const v of x) ss += v * v;
  const soft = Math.sqrt(ss / n);
  const like = likeness(smoothed);
  const { lag, regular } = period(like, rms < 8);
  const cycleHz = lag ? FS / lag : 0;
  const half = lag ? like(Math.round(lag / 2)) : 0;

  const size = a[0].map((x, i) => Math.hypot(x, a[1][i], a[2][i]));
  const middle = quantile(size, 0.5);
  const impact = quantile(size.map((v) => Math.abs(v - middle)), 0.97);
  const beat = powerSpectrum(size);
  let twice = 0, sharp = 0, knock = 0;
  if (cycleHz) {
    /** share of the beat below `top` Hz that is well above the thigh's own turning */
    const above = (top: number) => {
      let all = 0, high = 0;
      for (let i = Math.ceil(0.5 / df); i <= Math.floor(top / df); i++) { all += beat[i]; if (i * df > 2.5 * cycleHz) high += beat[i]; }
      return high / (all || 1);
    };
    sharp = above(12);
    knock = above(6);
    const one = near(beat, cycleHz), two = near(beat, 2 * cycleHz);
    twice = two / (one + two || 1);
  }
  let stepHz = peakHz(beat, 1.1, 4.2), lopsided = false;
  // on foot the thigh turns once for every two steps. A beat at one or three times that is a faint far foot,
  // and at four times it is only the echo of the steps
  const times = cycleHz ? stepHz / cycleHz : 0;
  if (cycleHz >= 0.6 && cycleHz <= 1.95 && (half > -0.2 || knock > 0.12) && (Math.abs(times - 1) < 0.1 || Math.abs(times - 3) < 0.25 || Math.abs(times - 4) < 0.3)) {
    stepHz = 2 * cycleHz;
    lopsided = sharp > 0.3;
  }
  let bounce = 0;
  if (stepHz) {
    // Parseval with a Hann window (mean w^2 = 3/8): size of the beat, then travel = size / (2 pi f)^2
    const amp = Math.sqrt((2 * 2 * near(beat, stepHz)) / (n * n * 0.375));
    bounce = (2 * amp) / (2 * Math.PI * stepHz) ** 2;
  }

  // the slow direction of gravity, and how far it leans away from its own average
  const slow = a.map((x) => smooth(x, 2.5));
  const lean = slow[0].map((x, i) => {
    const y = slow[1][i], z = slow[2][i];
    return (Math.acos(Math.max(-1, Math.min(1, (x * dir[0] + y * dir[1] + z * dir[2]) / (Math.hypot(x, y, z) || 1)))) * 180) / Math.PI;
  });
  const swing = 2 * quantile(lean.slice(10, -10), 0.9);

  return { rms, soft, cycleHz, stepHz, lopsided, regular, half, twice, domHz, highBand: total > 1e-9 ? high / total : 0, impact, sharp, knock, swing, bounce, dir };
}
