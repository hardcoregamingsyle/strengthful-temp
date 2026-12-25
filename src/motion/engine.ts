import type { ActivityKind, GeoSample, LiveMotion, MotionFeatures, MotionLabel, MotionSample, MoveLog } from '../types';
import { FS, HOP, WIN, clamp, lpAlpha, mean } from './dsp';
import { spectralFeatures } from './features';
import { LABELS, classify, explain, pedalLike, type Probs } from './classify';
import { PeakDetector, StepCommitter, stepJitter, type Step } from './steps';

export interface GaitReport {
  /** 0..100 left/right evenness */
  symmetry: number;
  bounceCm: number;
  cadence: number;
  /** cadence drop from first to last third, 0..1 */
  fade: number;
  notes: string[];
}

type V3 = [number, number, number];
const DT = 1000 / FS;
const isActive = (l: MotionLabel): l is ActivityKind => l === 'walk' || l === 'run' || l === 'cycle' || l === 'hike';
const isFoot = (l: MotionLabel): boolean => l === 'walk' || l === 'run' || l === 'hike';

function metres(a: GeoSample, b: GeoSample): number {
  const x = (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  const y = (b.lat - a.lat) * 111320;
  return Math.hypot(x, y);
}

const emptyFeatures = (): MotionFeatures => ({ rms: 0, domHz: 0, rhythm: 0, highBand: 0, bounce: 0, jitter: 0, speed: null, climb: null });

export class MotionEngine {
  private height: number;
  private startedAt: number | null = null;
  private lastT = 0;
  // resampler and gravity
  private prev: MotionSample | null = null;
  private nextT = 0;
  private grav: V3 | null = null;
  private warm = 0;
  private vert: number[] = [];
  private mag2: number[] = [];
  private dirs: V3[] = [];
  private sinceTick = 0;
  private tickT: number | null = null;
  // steps
  private peaks = new PeakDetector();
  private recent: Step[] = [];
  private committer = new StepCommitter();
  private committed: Step[] = [];
  private stepDistPending = 0;
  // gps
  private lastFix: GeoSample | null = null;
  private anchor: GeoSample | null = null;
  private speed: number | null = null;
  private speedT = 0;
  private alts: { t: number; alt: number }[] = [];
  private usedGps = false;
  // output
  private probs: Probs[] = [];
  private label: MotionLabel = 'unsure';
  private conf = 0;
  private feats = emptyFeatures();
  private cadence = 0;
  private distance = 0;
  private climbM = 0;
  private climbRef: number | null = null;
  private activeSec = 0;
  private rejectedSec = 0;
  private kindSec: Record<ActivityKind, number> = { walk: 0, jog: 0, run: 0, cycle: 0, hike: 0 };
  private cadences: number[] = [];
  private bounces: number[] = [];
  private lastCycle = -1e15;
  private pedalStreak = 0;
  private held: { kind: ActivityKind; sec: number }[] = [];
  private activeStreak = 0;

  constructor(o: { heightCm: number | null }) {
    this.height = (o.heightCm ?? 170) / 100;
  }

  /** Recent vertical acceleration for a live chart. */
  wave(n = 120): number[] { return this.vert.slice(-n); }

  pushMotion(s: MotionSample): void {
    if (![s.ax, s.ay, s.az].every(Number.isFinite)) return;
    const p = this.prev;
    if (p && s.t <= p.t) return;
    if (this.startedAt === null) this.startedAt = s.t;
    this.lastT = s.t;
    this.prev = s;
    if (!p || s.t - p.t > 2000) {
      // first sample, or a pause: start a fresh window
      this.vert = []; this.mag2 = []; this.dirs = []; this.probs = []; this.tickT = null; this.sinceTick = 0;
      this.grav = null; this.warm = 0; this.held = []; this.activeStreak = 0; this.nextT = s.t;
      return;
    }
    while (this.nextT <= s.t) {
      const w = clamp((this.nextT - p.t) / (s.t - p.t));
      this.sample(this.nextT, [p.ax + (s.ax - p.ax) * w, p.ay + (s.ay - p.ay) * w, p.az + (s.az - p.az) * w]);
      this.nextT += DT;
    }
  }

  private sample(t: number, a: V3): void {
    if (!this.grav) this.grav = [...a];
    const g = this.grav;
    // fast running average while warming up, then a 0.25 Hz low-pass
    const k = Math.max(lpAlpha(0.25), 1 / ++this.warm);
    for (let i = 0; i < 3; i++) g[i] += k * (a[i] - g[i]);
    const gn = Math.hypot(...g) || 1;
    const d: V3 = [a[0] - g[0], a[1] - g[1], a[2] - g[2]];
    const v = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / gn;
    this.vert.push(v);
    this.mag2.push(d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
    this.dirs.push([g[0] / gn, g[1] / gn, g[2] / gn]);
    if (this.vert.length > WIN) { this.vert.shift(); this.mag2.shift(); this.dirs.shift(); }
    const step = this.peaks.push(t, v);
    if (step) { this.recent.push(step); this.committer.add(step); }
    if (++this.sinceTick >= HOP && this.vert.length >= WIN) { this.sinceTick = 0; this.tick(t); }
  }

  private tumble(): number {
    const m: V3 = [0, 0, 0];
    for (const d of this.dirs) for (let i = 0; i < 3; i++) m[i] += d[i];
    const n = Math.hypot(...m) || 1;
    return mean(this.dirs.map((d) => (Math.acos(clamp((d[0] * m[0] + d[1] * m[1] + d[2] * m[2]) / n, -1, 1)) * 180) / Math.PI));
  }

  private climbRate(t: number): number | null {
    const a = this.alts;
    if (a.length < 10 || t - a[0].t < 30000 || t - a[a.length - 1].t > 6000) return null;
    const mt = mean(a.map((p) => p.t)), ma = mean(a.map((p) => p.alt));
    let num = 0, den = 0;
    for (const p of a) { num += (p.t - mt) * (p.alt - ma); den += (p.t - mt) ** 2; }
    return (num / den) * 60000;
  }

  private tick(t: number): void {
    const sp = spectralFeatures(this.vert, this.mag2);
    this.recent = this.recent.filter((s) => s.t > t - WIN * DT);
    const speed = this.speed !== null && t - this.speedT < 5000 ? this.speed : null;
    this.feats = {
      rms: sp.rms, domHz: sp.domHz, rhythm: sp.rhythm, highBand: sp.highBand, bounce: sp.bounce,
      jitter: stepJitter(this.recent), speed, climb: this.climbRate(t),
    };
    this.pedalStreak = pedalLike(this.feats) ? this.pedalStreak + 1 : 0;
    this.probs.push(classify(this.feats, {
      tumbleDeg: this.tumble(), wideHz: sp.wideHz,
      wasCycling: t - this.lastCycle < 16000, pedalStreak: this.pedalStreak,
    }));
    if (this.probs.length > 4) this.probs.shift();
    let best: MotionLabel = 'unsure', bp = -1;
    for (const l of LABELS) {
      const p = mean(this.probs.map((q) => q[l]));
      if (p > bp) { bp = p; best = l; }
    }
    this.label = best;
    this.conf = bp;
    // only a fresh pedal rhythm (not coasting memory) renews the coasting allowance
    if (best === 'cycle' && this.pedalStreak >= 3) this.lastCycle = t;

    const dt = this.tickT === null ? (WIN * DT) / 1000 : (t - this.tickT) / 1000;
    this.tickT = t;
    this.peaks.hz = sp.rhythm > 0.4 && sp.domHz > 1.2 ? sp.domHz : 0;
    this.cadence = isActive(best) && sp.domHz > 0 ? sp.domHz * 60 : 0;

    if (isFoot(best) && sp.domHz > 1.2) {
      const got = this.committer.take(t, sp.domHz);
      this.committed.push(...got);
      // stride from height and cadence (rule of thumb, not measured per person)
      const stride = this.height * (best === 'run' ? clamp(0.23 * sp.domHz, 0.5, 0.8) : clamp(0.2 + 0.12 * sp.domHz, 0.32, 0.5));
      if (!this.gpsGood(t)) this.distance += got.length * stride;
      this.bounces.push(sp.bounce);
    } else {
      this.committer.drop(best === 'unsure' ? t - WIN * DT : t - 1000);
    }
    if (isActive(best)) {
      // time counts only after 3 accepted windows in a row, then retroactively
      this.held.push({ kind: best, sec: dt });
      if (++this.activeStreak >= 3) {
        for (const h of this.held) { this.activeSec += h.sec; this.kindSec[h.kind] += h.sec; }
        this.held = [];
      }
      if (this.cadence) this.cadences.push(this.cadence);
    } else {
      if (best === 'vehicle' || best === 'shake') this.rejectedSec += dt;
      this.held = [];
      this.activeStreak = 0;
      this.anchor = null;
      this.climbRef = null;
    }
  }

  private gpsGood(t: number): boolean {
    return this.lastFix !== null && t - this.lastFix.t < 4000;
  }

  pushGeo(g: GeoSample): void {
    if (!(g.acc <= 25) || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) return;
    const p = this.lastFix;
    if (p && g.t <= p.t) return;
    let v = g.speed;
    if (v === null && p && g.t - p.t < 10000) v = metres(p, g) / ((g.t - p.t) / 1000);
    if (v !== null && v >= 0 && v < 100) {
      this.speed = this.speed === null || g.t - this.speedT > 5000 ? v : this.speed + 0.35 * (v - this.speed);
      this.speedT = g.t;
    }
    if (g.alt !== null) {
      this.alts.push({ t: g.t, alt: g.alt });
      while (this.alts.length && g.t - this.alts[0].t > 60000) this.alts.shift();
    }
    this.lastFix = g;
    const l = this.label;
    if (!isActive(l)) { this.anchor = null; return; }
    if (g.alt !== null && this.alts.length >= 5) {
      // count climbs in 3 m steps of smoothed altitude so GPS noise does not add up
      const alt = mean(this.alts.slice(-10).map((a) => a.alt));
      if (this.climbRef === null || alt < this.climbRef) this.climbRef = alt;
      else if (alt - this.climbRef >= 3) { this.climbM += alt - this.climbRef; this.climbRef = alt; }
    }
    if (!this.anchor) { this.anchor = g; return; }
    const d = metres(this.anchor, g);
    const secs = (g.t - this.anchor.t) / 1000;
    const max = l === 'cycle' ? 16 : l === 'run' ? 7 : 3.2;
    if (d > max * secs + g.acc * 2) { this.anchor = g; return; } // jump
    // wait until the move is bigger than the position noise
    if (d >= Math.max(8, g.acc * 1.5)) {
      if (d / secs <= max) { this.distance += d; this.usedGps = true; }
      this.anchor = g;
    }
  }

  live(): LiveMotion {
    return {
      label: this.label,
      confidence: this.conf,
      steps: this.committed.length,
      cadence: this.cadence,
      distanceM: this.distance,
      climbM: this.climbM,
      activeSec: this.activeSec,
      rejectedSec: this.rejectedSec,
      features: { ...this.feats },
      why: explain(this.label, this.feats, this.cadence),
    };
  }

  finish(now: number): Omit<MoveLog, 'id' | 'xp'> | null {
    if (this.startedAt === null || this.activeSec < 20) return null;
    const kind = (Object.keys(this.kindSec) as ActivityKind[]).reduce((a, b) => (this.kindSec[b] > this.kindSec[a] ? b : a));
    return {
      startedAt: this.startedAt,
      endedAt: Math.max(now, this.lastT),
      kind,
      steps: this.committed.length,
      distanceM: Math.round(this.distance),
      climbM: Math.round(this.climbM),
      activeSec: Math.round(this.activeSec),
      rejectedSec: Math.round(this.rejectedSec),
      avgCadence: Math.round(mean(this.cadences)),
      usedGps: this.usedGps,
    };
  }

  gait(): GaitReport | null {
    const s = this.committed;
    if (s.length < 20) return null;
    const cad: number[] = [], diffs: number[] = [];
    let run: Step[] = [s[0]];
    const flush = (): void => {
      if (run.length >= 9) {
        const amp: [number[], number[]] = [[], []], gap: [number[], number[]] = [[], []];
        for (let i = 1; i < run.length; i++) { amp[i % 2].push(run[i].amp); gap[i % 2].push(run[i].t - run[i - 1].t); }
        const rel = (x: number[], y: number[]) => Math.abs(mean(x) - mean(y)) / ((mean(x) + mean(y)) / 2);
        diffs.push((rel(amp[0], amp[1]) + rel(gap[0], gap[1])) / 2);
        run = run.slice(-1);
      }
    };
    for (let i = 1; i < s.length; i++) {
      const gap = s[i].t - s[i - 1].t;
      if (gap > 900) { run = [s[i]]; continue; }
      cad.push(60000 / gap);
      run.push(s[i]);
      if (run.length >= 17) flush();
    }
    flush();
    if (!diffs.length || cad.length < 15) return null;
    const symmetry = Math.round(100 * clamp(1 - mean(diffs)));
    const third = Math.floor(cad.length / 3);
    const first = mean(cad.slice(0, third)), last = mean(cad.slice(-third));
    const fade = clamp((first - last) / first);
    const cadence = Math.round(mean(cad));
    const bounceCm = Math.round(mean(this.bounces) * 1000) / 10;
    const notes = [`Your left and right steps are ${symmetry} percent even.`];
    notes.push(fade > 0.05
      ? `Your rhythm eased by ${Math.round(fade * 100)} percent toward the end. That is normal, and it improves with practice.`
      : 'You held your rhythm from start to finish.');
    if (bounceCm > 10) notes.push('You have a big bounce. Quicker, lighter steps can feel easier on your legs.');
    return { symmetry, bounceCm, cadence, fade, notes };
  }
}
