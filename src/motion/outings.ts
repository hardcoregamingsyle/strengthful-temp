/** Splits one long stream of readings (hours of a day, say) into outings. */
import type { MotionSample, MoveLog } from '../types';
import { MotionEngine } from './engine';

export type Outing = Omit<MoveLog, 'id' | 'xp'>;

/** An outing is over after this long without movement. */
export const QUIET_MS = 120_000;
/** Less movement than this is not an outing. */
export const MIN_ACTIVE_SEC = 60;
/** Readings kept from before an outing, so that reading them again gives the same answer. */
const MARGIN_MS = 30_000;

export class Outings {
  engine: MotionEngine;
  private heightCm: number | null;
  private done: (o: Outing) => void;
  private last = -Infinity;
  /** seconds turned down (a ride, a shaken phone) before this outing began */
  private turnedDown = 0;

  constructor(heightCm: number | null, done: (o: Outing) => void) {
    this.heightCm = heightCm;
    this.done = done;
    this.engine = new MotionEngine({ heightCm });
  }

  /** Readings must come in time order; a repeat or a slightly late one is ignored. */
  push(s: MotionSample): void {
    // the phone's clock was set back: what came before cannot be joined to what follows
    if (s.t < this.last - QUIET_MS) { this.close(); this.last = -Infinity; }
    if (!(s.t > this.last)) return;
    const span = this.engine.span();
    if (s.t - (span ? span.to : this.last) > QUIET_MS) this.close();
    this.last = s.t;
    const fresh = !this.engine.span();
    this.engine.pushMotion(s);
    if (fresh && this.engine.span()) this.turnedDown = this.engine.live().rejectedSec;
  }

  /** The wall clock: ends an outing even when the recorder has gone to sleep and sends nothing. */
  tick(now: number): void {
    const span = this.engine.span();
    if (span && now - span.to > QUIET_MS) this.close();
  }

  /** Ends whatever is going on. */
  close(): void {
    const log = this.engine.finish();
    const down = this.turnedDown;
    this.engine = new MotionEngine({ heightCm: this.heightCm });
    this.turnedDown = 0;
    if (log && log.activeSec >= MIN_ACTIVE_SEC) this.done({ ...log, rejectedSec: Math.max(0, Math.round(log.rejectedSec - down)) });
  }

  /** Readings from before this time will never be needed again. */
  safeUntil(): number {
    return (this.engine.span()?.from ?? this.last) - MARGIN_MS;
  }

  /** Time of the newest reading seen. */
  get newest(): number { return this.last; }
}
