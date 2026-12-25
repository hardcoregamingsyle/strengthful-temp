/** Honest reps must count and cheap ones must not, on movement taken from the app's own demo figure. */
import { describe, expect, it } from 'vitest';
import { EX, EXERCISES } from '../src/data/exercises';
import { poseAt } from '../src/ui/figure/anims';
import type { AnimKey, Landmark, PoseFrame } from '../src/types';
import { createCoach, synthFrames } from '../src/vision';

const ASPECT = 4 / 3, FPS = 30;

/** The demo drawing turned into camera landmarks, with one fixed framing. The argument is the point in the loop, 0..1. */
function demo(anim: AnimKey) {
  const points = (ph: number) => {
    const q = poseAt(anim, ph), out: [number, number, number][] = [];
    for (const s of ['l', 'r'] as const) {
      const arm = s === 'l' ? q.armL : q.armR, leg = s === 'l' ? q.legL : q.legR, k = s === 'l' ? 0 : 1, v = k ? 0.75 : 0.97, dx = k ? -0.02 : 0;
      const fx = leg.t[0] - leg.a[0], fy = leg.t[1] - leg.a[1], n = Math.hypot(fx, fy) || 1, ux = fx / n, uy = fy / n;
      const heel = [leg.a[0] - 0.045 * ux + 0.045 * uy, leg.a[1] - 0.045 * uy - 0.045 * ux];
      const set = (i: number, p: ArrayLike<number>) => { out[i + k] = [p[0]! + dx, p[1]!, v]; };
      set(7, q.head); set(11, arm.s); set(13, arm.e); set(15, arm.h); set(23, leg.h); set(25, leg.k); set(27, leg.a); set(29, heel); set(31, leg.t);
    }
    out[0] = [q.head[0] + 0.09, q.head[1] - 0.02, 0.97];
    for (let j = 0; j < 33; j++) out[j] ??= [q.head[0], q.head[1], 0.6];
    return out;
  };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < 50; i++) for (const [x, y] of points(i / 50)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const zoom = Math.min(0.7 / Math.max(0.9, y1 - y0), (0.95 * ASPECT) / (x1 - x0)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return (p: number): Landmark[] => points(p).map(([x, y, v]) => ({ x: (ASPECT / 2 + (x - mx) * zoom) / ASPECT, y: 0.5 - (y - my) * zoom, z: 0, v }));
}

/** Synthetic movement as a function of depth 0..1. */
function synth(id: string) {
  const fr = synthFrames(EX[id]!.camera!.detector, { variant: id, reps: 1, repMs: 4000, fps: 500 });
  return (p: number): Landmark[] => fr[p <= 0 ? 0 : Math.round(((1000 + (Math.acos(1 - 2 * Math.min(1, 0.04 + 0.9 * p)) / (2 * Math.PI)) * 4000) / 1000) * 500)]!.lm;
}

/** [milliseconds, from, to, evenly paced instead of eased] */
type Seg = [number, number, number, 'linear'?];
const reps = (n: number, a = 0, b = 1): Seg[] => Array.from({ length: n }, () => [[1500, a, b], [1500, b, a]] as Seg[]).flat();

function count(id: string, pose: (p: number) => Landmark[], timeline: Seg[]) {
  const coach = createCoach(EX[id]!), cues = new Set<string>();
  const total = timeline.reduce((s, x) => s + x[0], 0);
  for (let i = 0; i <= (total / 1000) * FPS; i++) {
    const ms = (i * 1000) / FPS;
    let at = 0, p = timeline.at(-1)![2];
    for (const [d, a, b, even] of timeline) { if (ms < at + d) { const u = (ms - at) / d; p = a + (b - a) * (even ? u : (1 - Math.cos(Math.PI * u)) / 2); break; } at += d; }
    const frame: PoseFrame = { t: 1000 + ms, lm: pose(p), aspect: ASPECT };
    const s = coach.update(frame);
    if (s.cue) cues.add(s.cue);
  }
  return { done: coach.summary().done, cues: [...cues] };
}
const five: Seg[] = [[1000, 0, 0], ...reps(5), [1500, 0, 0]];

describe('the app counts its own demonstration', () => {
  it('five loops of each demo count five reps, or ten when it does both sides', () => {
    const wrong: string[] = [];
    for (const e of EXERCISES) {
      // the archer demo is drawn from the front but filmed from the side
      if (!e.camera || e.mode !== 'reps' || !e.anim || e.id === 'pushup-archer') continue;
      const anim = e.anim as AnimKey;
      // a two-sided demo is back in the middle half way through its loop
      const sides = Math.abs(poseAt(anim, 0.5).armL.h[0] - poseAt(anim, 0).armL.h[0]) + Math.abs(poseAt(anim, 0.5).hip[1] - poseAt(anim, 0).hip[1]) + Math.abs(poseAt(anim, 0.5).legL.a[0] - poseAt(anim, 0).legL.a[0]) < 0.01;
      const want = sides ? 10 : 5;
      // these two loops begin at the hard end of the move, a person begins at the easy end
      const pose = demo(anim), from = e.id === 'leg-raise' || e.id === 'wall-angel' ? 0.5 : 0;
      const n = count(e.id, (p) => pose((p + from) % 1), [[1000, 0, 0], ...Array.from({ length: 5 }, () => [3600, 0, 1, 'linear'] as Seg), [1500, 1, 1]]).done;
      if (n !== want) wrong.push(`${e.id} ${n} of ${want}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('cheap reps do not count', () => {
  it.each(['pushup', 'dip', 'row-table', 'pullup'])('%s: pumping in the middle of the range', (id) => {
    const r = count(id, synth(id), [[1000, 0, 0], [900, 0, 0.75], ...reps(7, 0.75, 0.35), [900, 0.75, 0], [800, 0, 0]]);
    expect(r.done).toBeLessThanOrEqual(1);
  });
  it('a push-up that never locks out is told to', () => {
    const r = count('pushup', synth('pushup'), [[1000, 0, 0], ...reps(1), ...reps(4, 0.38, 1)]);
    expect(r.cues).toContain('Lock your arms out');
  });
});
