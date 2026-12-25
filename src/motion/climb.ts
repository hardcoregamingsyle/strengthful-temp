/**
 * Height from air pressure: whether someone on foot has been climbing for a while, and how many metres
 * they climbed. Only height that changes while the person moves under their own power is looked at, so a
 * lift, a drive up a hill or a change in the weather adds nothing.
 */

/** Height of a pressure above sea level on a standard day, metres. Only differences are ever used. */
export const heightOf = (hPa: number): number => 44330 * (1 - (hPa / 1013.25) ** 0.1903);

/** Height is the middle reading of the last quarter minute, which shrugs off a squeezed phone or a slammed door. */
const SMOOTH_MS = 15_000;
/** A break in moving longer than this may have been a lift: the height change across it is not counted. */
const GAP_MS = 3500;
/** If the height moved this far during a break, the smoothed height is given SETTLE_MS to catch up. */
const MOVED_M = 2;
const SETTLE_MS = 9000;
/** m/s straight up or down: faster than this is not legs. */
const TOO_FAST = 1;
/** Metres are counted in steps of this size, so sensor noise does not add up... */
const STEP_M = 3;
/** ...and each step must be climbed within this many seconds of moving, or it is only the weather. */
const STEP_SEC = 90;
/** A sustained climb is judged over four half minutes of walking: a staircase fills one or two, a hill keeps going. */
const PIECE_SEC = 30;
const PIECES = 4;
const PIECE_RISE = 1.5;
const TOTAL_RISE = 8;
/** Those two minutes start again after a ride this long, or this long with no height to go by. */
const RIDE_SEC = 45;
const FORGET_MS = 150_000;

interface Point { at: number; h: number }

export class Climb {
  private readings: { t: number; h: number }[] = [];
  private lastT = -Infinity;
  private lastH = 0;
  private settled = 0;
  /** height gained and lost while moving, and for how long */
  private moving: Point = { at: 0, h: 0 };
  private from: Point | null = null;
  /** the same on foot only, over the last two minutes of walking */
  private foot: Point = { at: 0, h: 0 };
  private track: Point[] = [];
  /** seconds ridden since the last step on foot */
  private rode = 0;

  /** Readings may arrive a little out of order. */
  add(t: number, hPa: number): void {
    if (!Number.isFinite(t) || !(hPa > 300 && hPa < 1100)) return;
    const r = this.readings;
    let i = r.length;
    while (i && r[i - 1].t > t) i--;
    r.splice(i, 0, { t, h: heightOf(hPa) });
    while (r[0].t < r[r.length - 1].t - 60_000) r.shift();
  }

  /** True when this phone is giving pressure readings. */
  get has(): boolean { return this.readings.length > 0; }

  private height(t: number): number | null {
    let end = this.readings.length;
    while (end && this.readings[end - 1].t > t) end--;
    const newest = end ? this.readings[end - 1].t : -Infinity;
    if (t - newest > 12_000) return null;
    const near: number[] = [];
    for (let i = end - 1; i >= 0 && newest - this.readings[i].t < SMOOTH_MS; i--) near.push(this.readings[i].h);
    near.sort((a, b) => a - b);
    return (near[(near.length - 1) >> 1] + near[near.length >> 1]) / 2;
  }

  /** Call once for every window. Returns the metres of climbing to add. */
  step(t: number, active: boolean, onFoot: boolean): number {
    const h = active ? this.height(t) : null;
    if (h === null) return 0;
    const sec = (t - this.lastT) / 1000, broke = t - this.lastT > GAP_MS;
    const before = this.lastH;
    // two short climbs with a ride between them are not one long climb
    if (!onFoot) this.rode += Math.min(sec, 1);
    if (t - this.lastT > FORGET_MS || (onFoot && this.rode >= RIDE_SEC)) this.track = [];
    if (onFoot) this.rode = 0;
    this.lastT = t;
    this.lastH = h;
    // a rest on a hill changes nothing; a lift does, and takes a moment to show in full
    if (broke && Math.abs(h - before) > MOVED_M) this.settled = t + SETTLE_MS;
    if (broke || t < this.settled) return 0;
    const d = Math.abs(h - before) > TOO_FAST * sec ? 0 : h - before;

    if (onFoot) {
      this.foot = { at: this.foot.at + sec, h: this.foot.h + d };
      this.track.push(this.foot);
      while (this.track[0].at < this.foot.at - PIECE_SEC * PIECES - 2) this.track.shift();
    }
    this.moving = { at: this.moving.at + sec, h: this.moving.h + d };
    const now = this.moving, from = this.from;
    if (from && now.h - from.h >= STEP_M) {
      this.from = now;
      return now.h - from.h;
    }
    if (!from || now.h < from.h || now.at - from.at > STEP_SEC) this.from = now;
    return 0;
  }

  /**
   * Metres a minute climbed on foot over the last two minutes of walking, as of `t`; 0 unless it kept going up,
   * and 0 once the pressure readings stop: an old climb says nothing about the ground underfoot now.
   */
  rate(t: number): number {
    if (this.height(t) === null) return 0;
    const track = this.track, end = track[track.length - 1];
    const start = end ? end.at - PIECE_SEC * PIECES : 0;
    if (!end || track[0].at > start + 2) return 0;
    const heightAt = (at: number) => {
      let h = track[0].h;
      for (const p of track) { if (p.at > at) break; h = p.h; }
      return h;
    };
    let rising = 0;
    for (let i = 0; i < PIECES; i++) if (heightAt(start + PIECE_SEC * (i + 1)) - heightAt(start + PIECE_SEC * i) >= PIECE_RISE) rising++;
    const rise = end.h - heightAt(start);
    return rising >= PIECES && rise >= TOTAL_RISE ? (rise * 60) / (PIECE_SEC * PIECES) : 0;
  }
}
