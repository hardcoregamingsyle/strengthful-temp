import type { Landmark, PoseFrame } from '../types';

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

/** One Euro filter (Casiez et al. 2012) for a single value. */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  constructor(private minCutoff = 1.6, private beta = 6, private dCutoff = 1) {}
  next(v: number, dt: number): number {
    if (this.x === null || dt <= 0) return (this.x = v);
    this.dx += alpha(this.dCutoff, dt) * ((v - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (v - this.x);
    return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}

/** Filters all landmarks. A briefly hidden point keeps its last good value for 0.5 s. */
export class PoseFilter {
  private fx: OneEuro[] = [];
  private fy: OneEuro[] = [];
  private last: ({ l: Landmark; t: number } | null)[] = [];
  private t = 0;
  next(f: PoseFrame): Landmark[] {
    const dt = this.t ? Math.min(0.2, (f.t - this.t) / 1000) : 0;
    this.t = f.t;
    return f.lm.map((l, i) => {
      const prev = this.last[i];
      if (l.v < 0.4) {
        if (prev && f.t - prev.t < 500) return prev.l;
        this.fx[i]?.reset(); this.fy[i]?.reset();
        return l;
      }
      const fx = (this.fx[i] ??= new OneEuro()), fy = (this.fy[i] ??= new OneEuro());
      const out = { x: fx.next(l.x, dt), y: fy.next(l.y, dt), z: l.z, v: l.v };
      this.last[i] = { l: out, t: f.t };
      return out;
    });
  }
  reset() { this.fx = []; this.fy = []; this.last = []; this.t = 0; }
}
