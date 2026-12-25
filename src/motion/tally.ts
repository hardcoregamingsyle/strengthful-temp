/**
 * Adds accepted windows of movement up into outings, and starts a new outing when walking, running or
 * riding changes into one of the others and stays changed for about a minute.
 */
import type { ActivityKind, MoveLog } from '../types';

type Log = Omit<MoveLog, 'id' | 'xp'>;

/** One accepted window, about a second of movement. */
export interface Window {
  /** ms at its end */
  t: number;
  sec: number;
  kind: ActivityKind;
  steps: number;
  metres: number;
  climb: number;
  /** steps or pedal turns a minute, 0 if unknown */
  cadence: number;
  /** all the seconds turned down (vehicle, shaking) up to this moment */
  turned: number;
}

/** Walking and hiking are one way of moving, and so are jogging and running. */
const wayOf = (k: ActivityKind) => (k === 'cycle' ? 'ride' : k === 'walk' || k === 'hike' ? 'walk' : 'run');
type Way = ReturnType<typeof wayOf>;

/** A change has to hold for this long, and be this much of what happened meanwhile. */
export const CHANGE_SEC = 65;
const CHANGE_SHARE = 0.8;
/** How far back a change is looked for. */
const LOOK_SEC = 90;
/**
 * Going back to the old way for most of this long means the change did not stick. Long enough that getting
 * off to push a bike over a crossing does not start the count for the ride again.
 */
const BACK_SEC = 20;
/** Outings cut apart are kept this far apart, so reading the same data again never makes them overlap. */
const SEAM_MS = 5000;
/** A walk with climbing in it is a hike when it climbed this far, or was mostly climbing. */
const HIKE_M = 40;

export class Tally {
  from: number | null = null;
  to = 0;
  activeSec = 0;
  steps = 0;
  distance = 0;
  climb = 0;
  usedGps = false;
  private kindSec: Record<ActivityKind, number> = { walk: 0, jog: 0, run: 0, cycle: 0, hike: 0 };
  private cadSum = 0;
  private cadN = 0;
  private turnedFrom = 0;

  add(w: Window): void {
    if (this.from === null) { this.from = w.t - w.sec * 1000; this.turnedFrom = w.turned; }
    this.to = w.t;
    this.activeSec += w.sec;
    this.kindSec[w.kind] += w.sec;
    this.steps += w.steps;
    this.distance += w.metres;
    this.climb += w.climb;
    if (w.cadence) { this.cadSum += w.cadence; this.cadN++; }
  }

  way(): Way {
    const s = this.kindSec;
    const ways: [Way, number][] = [['walk', s.walk + s.hike], ['run', s.jog + s.run], ['ride', s.cycle]];
    return ways.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }

  kind(): ActivityKind {
    const s = this.kindSec, way = this.way();
    if (way === 'ride') return 'cycle';
    if (way === 'run') return s.run > s.jog ? 'run' : 'jog';
    // most of a hill walk is not uphill, so what counts is how far it climbed
    return s.hike >= 60 && (s.hike >= s.walk || this.climb >= HIKE_M) ? 'hike' : 'walk';
  }

  log(turned: number): Log {
    return {
      startedAt: Math.round(this.from ?? this.to),
      endedAt: Math.round(this.to),
      kind: this.kind(),
      steps: Math.round(this.steps),
      distanceM: Math.round(this.distance),
      climbM: Math.round(this.climb),
      activeSec: Math.round(this.activeSec),
      rejectedSec: Math.round(Math.max(0, turned - this.turnedFrom)),
      avgCadence: Math.round(this.cadN ? this.cadSum / this.cadN : 0),
      usedGps: this.usedGps,
    };
  }
}

const seconds = (w: Window[]) => w.reduce((n, x) => n + x.sec, 0);

export class Trip {
  /** the outing going on */
  now = new Tally();
  /** windows since it started to look like something else, not yet part of either */
  private change: Window[] = [];
  private split: ((done: Log) => void) | undefined;

  /** Without `split` everything stays one outing. */
  constructor(split?: (done: Log) => void) { this.split = split; }

  add(w: Window): void {
    const { now, change } = this;
    if (!this.split || now.from === null || (!change.length && wayOf(w.kind) === now.way())) { now.add(w); return; }
    change.push(w);
    const way = now.way();
    let back = 0, sec = 0;
    for (let i = change.length - 1; i >= 0 && sec < BACK_SEC; i--) {
      sec += change[i].sec;
      if (wayOf(change[i].kind) === way) back += change[i].sec;
    }
    if (back >= 0.7 * sec) { this.settle(); return; }
    // the change must hold, not just add up over a long stretch
    while (seconds(change) > LOOK_SEC || (change.length && wayOf(change[0].kind) === way)) now.add(change.shift()!);
    const total = seconds(change);
    for (const other of ['walk', 'run', 'ride'] as const) {
      const held = seconds(change.filter((x) => wayOf(x.kind) === other));
      if (other !== way && held >= CHANGE_SEC && held >= CHANGE_SHARE * total) { this.cut(); return; }
    }
  }

  private settle(): void {
    for (const w of this.change) this.now.add(w);
    this.change = [];
  }

  private cut(): void {
    const done = this.now, turned = this.change[0].turned;
    this.now = new Tally();
    this.settle();
    this.now.from = Math.min(this.now.to, Math.max(this.now.from!, done.to + SEAM_MS));
    this.split!(done.log(turned));
  }

  /** Everything not yet handed out, as one outing. */
  all(): Tally {
    this.settle();
    return this.now;
  }

  get from(): number | null { return this.now.from; }
  get to(): number { return this.change.length ? this.change[this.change.length - 1].t : this.now.to; }
  get activeSec(): number { return this.now.activeSec + seconds(this.change); }
  get steps(): number { return this.now.steps + this.change.reduce((n, w) => n + w.steps, 0); }
  get distance(): number { return this.now.distance + this.change.reduce((n, w) => n + w.metres, 0); }
  get climb(): number { return this.now.climb + this.change.reduce((n, w) => n + w.climb, 0); }
}
