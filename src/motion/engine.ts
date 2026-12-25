import type { ActivityKind, GeoSample, LiveMotion, MotionFeatures, MotionLabel, MotionSample, MoveLog } from '../types';
import { FS, HOP, WIN, clamp, lpAlpha, mean } from './dsp';
import { thighFeatures } from './features';
import { LABELS, classify, explain, pedalling, type Probs } from './classify';

type V3 = [number, number, number];
const DT = 1000 / FS;
const KINDS: ActivityKind[] = ['walk', 'jog', 'run', 'cycle', 'hike'];
const isActive = (l: MotionLabel): l is ActivityKind => (KINDS as MotionLabel[]).includes(l);
const isFoot = (l: MotionLabel): boolean => l === 'walk' || l === 'jog' || l === 'run' || l === 'hike';
const angle = (a: V3, b: V3) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

function metres(a: GeoSample, b: GeoSample): number {
  const x = (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  const y = (b.lat - a.lat) * 111320;
  return Math.hypot(x, y);
}

/** Step length from height and cadence (rule of thumb, not measured per person), metres. */
function strideOf(label: MotionLabel, hz: number, height: number): number {
  if (label === 'run') return height * clamp(0.23 * hz, 0.55, 0.8);
  if (label === 'jog') return height * clamp(0.22 * hz, 0.45, 0.65);
  return height * clamp(0.2 + 0.12 * hz, 0.32, 0.5);
}

const emptyFeatures = (): MotionFeatures => ({ rms: 0, domHz: 0, rhythm: 0, highBand: 0, bounce: 0, jitter: 0, speed: null, climb: null });

export class MotionEngine {
  private height: number;
  private lastT = 0;
  // resampler; gravity is only used to draw the up and down trace
  private prev: MotionSample | null = null;
  private nextT = 0;
  private grav: V3 | null = null;
  private warm = 0;
  private vert: number[] = [];
  private raw: [number[], number[], number[]] = [[], [], []];
  private sinceTick = 0;
  private tickT: number | null = null;
  private steps = 0;
  private beats: number[] = [];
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
  private cadSum = 0;
  private cadN = 0;
  private lastPedal = -1e15;
  private saddle: V3 = [0, 0, 1];
  private pedalStreak = 0;
  private held: { kind: ActivityKind; sec: number; hz: number }[] = [];
  private activeStreak = 0;
  private from: number | null = null;
  private to = 0;

  constructor(o: { heightCm: number | null }) {
    this.height = (o.heightCm ?? 170) / 100;
  }

  /** Recent vertical acceleration for a live chart. */
  wave(n = 120): number[] { return this.vert.slice(-n); }

  /** When the first and the last counted movement happened (ms), and how many seconds counted in between. */
  span(): { from: number; to: number; activeSec: number } | null {
    return this.from === null ? null : { from: this.from, to: this.to, activeSec: this.activeSec };
  }

  pushMotion(s: MotionSample): void {
    if (![s.ax, s.ay, s.az].every(Number.isFinite)) return;
    const p = this.prev;
    if (p && s.t <= p.t) return;
    this.lastT = s.t;
    this.prev = s;
    if (!p || s.t - p.t > 2000) {
      // first sample, or a pause: start a fresh window
      this.vert = []; this.raw = [[], [], []]; this.probs = []; this.tickT = null; this.sinceTick = 0;
      this.grav = null; this.warm = 0; this.held = []; this.activeStreak = 0; this.pedalStreak = 0; this.beats = []; this.nextT = s.t;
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
    this.vert.push(((a[0] - g[0]) * g[0] + (a[1] - g[1]) * g[1] + (a[2] - g[2]) * g[2]) / gn);
    for (let i = 0; i < 3; i++) this.raw[i].push(a[i]);
    if (this.vert.length > WIN) { this.vert.shift(); for (const x of this.raw) x.shift(); }
    if (++this.sinceTick >= HOP && this.vert.length >= WIN) { this.sinceTick = 0; this.tick(t); }
  }

  private climbRate(t: number): number | null {
    const a = this.alts;
    if (a.length < 10 || t - a[0].t < 30000 || t - a[a.length - 1].t > 6000) return null;
    const mt = mean(a.map((p) => p.t)), ma = mean(a.map((p) => p.alt));
    let num = 0, den = 0;
    for (const p of a) { num += (p.t - mt) * (p.alt - ma); den += (p.t - mt) ** 2; }
    return (num / den) * 60000;
  }

  /**
   * How much the last second moved, m/s^2. `step` averages groups of samples first, which cancels sensor
   * noise; 1 keeps the buzz of a rolling wheel.
   */
  private stir(step: number): number {
    let sq = 0;
    for (const x of this.raw) {
      const v: number[] = [];
      for (let i = x.length - 50; i < x.length; i += step) v.push(mean(x.slice(i, i + step)));
      const m = mean(v);
      sq += mean(v.map((q) => (q - m) ** 2));
    }
    return Math.sqrt(sq);
  }

  private tick(t: number): void {
    const th = thighFeatures(this.raw);
    const speed = this.speed !== null && t - this.speedT < 5000 ? this.speed : null;
    const climb = this.climbRate(t);
    const pedal = pedalling(th);
    this.pedalStreak = pedal > 0.5 ? this.pedalStreak + 1 : 0;
    // legs resting on a bike: the road still shakes and the thigh stays where it was
    const coasting = pedal <= 0.5 && t - this.lastPedal < 16000 && angle(th.dir, this.saddle) < 35 && this.stir(1) >= 0.3;
    this.probs.push(classify(th, { speed, climb, pedalStreak: this.pedalStreak, coasting }));
    if (this.probs.length > 4) this.probs.shift();
    let best: MotionLabel = 'unsure', bp = -1;
    for (const l of LABELS) {
      const p = mean(this.probs.map((q) => q[l]));
      if (p > bp) { bp = p; best = l; }
    }
    // the window looks back five seconds, so a stop is noticed from the last second alone
    // (coasting on a bike is quiet too, but the road can still be felt)
    if (isActive(best) && (best === 'cycle' ? this.stir(1) < 0.3 : this.stir(5) < 0.5)) best = 'still';
    this.label = best;
    this.conf = bp;
    // only real pedalling (not coasting memory) renews the coasting allowance
    if (best === 'cycle' && this.pedalStreak >= 3) { this.lastPedal = t; this.saddle = th.dir; }

    const dt = this.tickT === null ? (WIN * DT) / 1000 : (t - this.tickT) / 1000;
    this.tickT = t;
    const onFoot = isFoot(best) && th.stepHz > 1.2;
    const hz = onFoot ? th.stepHz : best === 'cycle' ? (this.pedalStreak ? th.cycleHz : 0) : th.cycleHz ? th.stepHz : 0;
    this.beats = onFoot || (best === 'cycle' && hz) ? [...this.beats, hz].slice(-6) : [];
    const beat = mean(this.beats);
    const jitter = beat ? Math.sqrt(mean(this.beats.map((b) => (b - beat) ** 2))) / beat : 0;
    this.feats = { rms: th.rms, domHz: hz, rhythm: th.regular, highBand: th.highBand, bounce: th.bounce, jitter, speed, climb };
    this.cadence = isActive(best) ? hz * 60 : 0;

    if (isActive(best)) {
      // time counts only after 3 accepted windows in a row, then retroactively
      this.held.push({ kind: best, sec: dt, hz: onFoot ? th.stepHz : 0 });
      if (++this.activeStreak >= 3) {
        this.from ??= t - this.held.reduce((n, h) => n + h.sec, 0) * 1000;
        this.to = t;
        for (const h of this.held) {
          this.activeSec += h.sec;
          this.kindSec[h.kind] += h.sec;
          // steps come from the steady beat times the time it lasted, which misses no soft footfall
          this.steps += h.sec * h.hz;
          if (!this.gpsGood(t)) this.distance += h.hz ? h.sec * h.hz * strideOf(h.kind, h.hz, this.height) : 0;
        }
        this.held = [];
      }
      if (this.cadence) { this.cadSum += this.cadence; this.cadN++; }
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
    const max = l === 'cycle' ? 16 : l === 'run' ? 7 : l === 'jog' ? 5 : 3.2;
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
      steps: Math.round(this.steps),
      cadence: this.cadence,
      distanceM: this.distance,
      climbM: this.climbM,
      activeSec: this.activeSec,
      rejectedSec: this.rejectedSec,
      features: { ...this.feats },
      why: explain(this.label, this.feats, this.cadence),
    };
  }

  /** The kind that took the most time. */
  kind(): ActivityKind {
    return KINDS.reduce((a, b) => (this.kindSec[b] > this.kindSec[a] ? b : a));
  }

  finish(): Omit<MoveLog, 'id' | 'xp'> | null {
    if (this.from === null || this.activeSec < 20) return null;
    return {
      startedAt: Math.round(this.from),
      endedAt: Math.round(this.to),
      kind: this.kind(),
      steps: Math.round(this.steps),
      distanceM: Math.round(this.distance),
      climbM: Math.round(this.climbM),
      activeSec: Math.round(this.activeSec),
      rejectedSec: Math.round(this.rejectedSec),
      avgCadence: Math.round(this.cadN ? this.cadSum / this.cadN : 0),
      usedGps: this.usedGps,
    };
  }

  /** Time of the newest reading given to the engine. */
  get lastSample(): number { return this.lastT; }
}
