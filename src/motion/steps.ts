import { lpAlpha, mean } from './dsp';

export interface Step { t: number; amp: number }

/** Adaptive-threshold peak finder on band-passed vertical acceleration. */
export class PeakDetector {
  private a = 0; private b = 0; private slow = 0;
  private p1 = 0; private p2 = 0; private t1 = 0;
  private env = 0;
  private lastT = -1e15;
  /** current body rhythm in Hz, sets the refractory time */
  hz = 0;

  push(t: number, v: number): Step | null {
    const k = lpAlpha(3.6);
    this.a += k * (v - this.a);
    this.b += k * (this.a - this.b);
    this.slow += lpAlpha(0.5) * (this.b - this.slow);
    const y = this.b - this.slow;
    this.env = Math.max(Math.abs(y), this.env * 0.985);
    let out: Step | null = null;
    const refractory = this.hz > 0 ? (0.65 / this.hz) * 1000 : 250;
    if (this.p1 > this.p2 && this.p1 >= y && this.p1 > Math.max(0.45, 0.35 * this.env) && this.t1 - this.lastT > refractory) {
      out = { t: this.t1, amp: this.p1 };
      this.lastT = this.t1;
    }
    this.p2 = this.p1; this.p1 = y; this.t1 = t;
    return out;
  }
}

/** Spread of intervals between peaks, as a share of the median. 0 = robotic. */
export function stepJitter(peaks: Step[]): number {
  const d: number[] = [];
  for (let i = 1; i < peaks.length; i++) d.push(peaks[i].t - peaks[i - 1].t);
  if (d.length < 4) return 0;
  const med = [...d].sort((x, y) => x - y)[d.length >> 1];
  const ok = d.filter((x) => x > med * 0.6 && x < med * 1.5);
  const m = mean(ok);
  return Math.sqrt(mean(ok.map((x) => (x - m) ** 2))) / m;
}

/** Holds back steps until 6 in a row are consistent, then counts them retroactively. */
export class StepCommitter {
  private pending: Step[] = [];
  private run: Step[] = [];
  private locked = false;

  add(s: Step): void { this.pending.push(s); }
  drop(before: number): void {
    this.pending = this.pending.filter((s) => s.t >= before);
    this.run = []; this.locked = false;
  }
  /** Commit pending peaks up to `until`, given the step rhythm in Hz. */
  take(until: number, hz: number): Step[] {
    const out: Step[] = [];
    const period = 1000 / hz;
    while (this.pending.length && this.pending[0].t <= until) {
      const s = this.pending.shift()!;
      const prev = this.run[this.run.length - 1];
      if (prev) {
        const gap = s.t - prev.t;
        if (gap < period * 0.55 || gap > period * (this.locked ? 2.4 : 1.6)) { this.run = []; this.locked = false; }
      }
      this.run.push(s);
      if (this.locked) out.push(s);
      else if (this.run.length >= 6) { this.locked = true; out.push(...this.run); }
      if (this.run.length > 8) this.run.shift();
    }
    return out;
  }
}
