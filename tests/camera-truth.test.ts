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

/* Each case below was once counted wrong. Stick figure measured in metres, side view unless said. */
type P = [number, number];
type Limbs = { sh: P; el: P; wr: P; hip: P; kn: P; an: P; heel: P; toe: P };
const joint = (a: P, c: P, l1: number, l2: number, side: 1 | -1): P => {
  const dx = c[0] - a[0], dy = c[1] - a[1], d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, Math.hypot(dx, dy)));
  const at = Math.atan2(dy, dx) + Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))) * side;
  return [a[0] + l1 * Math.cos(at), a[1] + l1 * Math.sin(at)];
};
function figure(l: Limbs, r: Limbs, farSeen = 0.75): Landmark[] {
  const lm: Landmark[] = [];
  const head: P = [l.sh[0], l.sh[1] + 0.2];
  const put = (i: number, q: P, v: number) => { lm[i] = { x: 0.5 + q[0] / (2.6 * ASPECT), y: 0.5 - (q[1] - 0.95) / 2.6, z: 0, v }; };
  for (const [s, k, v] of [[l, 0, 0.97], [r, 1, farSeen]] as const) {
    [head, s.sh, s.el, s.wr, s.hip, s.kn, s.an, s.heel, s.toe].forEach((q, n) => put([7, 11, 13, 15, 23, 25, 27, 29, 31][n]! + k, q, v));
  }
  put(0, [head[0] + 0.09, head[1] - 0.02], 0.97);
  for (let j = 0; j < 33; j++) if (!lm[j]) put(j, head, 0.6);
  return lm;
}
/** [milliseconds, value]: eases from the previous value to this one */
function track(start: number, keys: [number, number][]) {
  const total = keys.reduce((s, k) => s + k[0], 0);
  return { total, at: (ms: number) => { let from = start, t = 0; for (const [d, to] of keys) { if (ms < t + d) return from + ((to - from) * (1 - Math.cos((Math.PI * (ms - t)) / d))) / 2; from = to; t += d; } return from; } };
}
function watch(id: string, total: number, pose: (ms: number) => Landmark[]) {
  const coach = createCoach(EX[id]!);
  for (let i = 0; i <= (total / 1000) * FPS; i++) coach.update({ t: 1000 + (i * 1000) / FPS, lm: pose((i * 1000) / FPS), aspect: ASPECT });
  return coach.summary();
}

/** ankles this far apart, arms hanging */
function legs(hipY: number, frontX: number, backX: number, backY: number): Landmark[] {
  const hip: P = [0, hipY], sh: P = [0.01, hipY + 0.5];
  const leg = (an: P): Limbs => ({ sh, el: [sh[0], sh[1] - 0.3], wr: [sh[0], sh[1] - 0.56], hip, kn: joint(hip, an, 0.43, 0.42, 1), an, heel: [an[0] - 0.05, an[1] - 0.05], toe: [an[0] + 0.15, an[1] - 0.06] });
  return figure(leg([frontX, 0.08]), leg([backX, backY]));
}
/** both heels raised by h metres */
function tiptoe(h: number): Landmark[] {
  const hip: P = [0, 0.93 + h], sh: P = [0.01, hip[1] + 0.5], an: P = [h * 0.2, 0.08 + h];
  const side: Limbs = { sh, el: [sh[0], sh[1] - 0.3], wr: [sh[0] + 0.01, sh[1] - 0.56], hip, kn: joint(hip, an, 0.43, 0.42, 1), an, heel: [-0.05 + h * 0.25, 0.025 + h * 1.2], toe: [0.16, 0.02] };
  return figure(side, side);
}

describe('counting mistakes that must stay fixed', () => {
  it('bouncing at the bottom of a split squat is one rep, not nine', () => {
    const hip = track(0.92, [[1000, 0.92], [900, 0.58], ...Array.from({ length: 8 }, () => [[500, 0.74], [500, 0.58]] as [number, number][]).flat(), [900, 0.92], [1000, 0.92]]);
    expect(watch('split-squat', hip.total, (ms) => legs(hip.at(ms), 0.36, -0.55, 0.14)).done).toBeLessThanOrEqual(1);
  });
  it('a long-step lunge with a fairly straight back leg is clean', () => {
    const hip = track(0.92, [[1000, 0.92], ...Array.from({ length: 6 }, () => [[1300, 0.58], [1300, 0.92]] as [number, number][]).flat(), [1000, 0.92]]);
    const r = watch('split-squat', hip.total, (ms) => legs(hip.at(ms), 0.4, -0.6, 0.14));
    expect([r.done, r.cleanReps]).toEqual([6, 6]);
  });
  it.each([[0.05, 500], [0.08, 3000]])('calf raises %s m high with %s ms at the top all count', (h, top) => {
    const rise = track(0, [[1500, 0], ...Array.from({ length: 15 }, () => [[1000, h], [top, h], [1000, 0], [600, 0]] as [number, number][]).flat(), [1500, 0]]);
    const r = watch('calf-raise', rise.total, (ms) => tiptoe(rise.at(ms)));
    expect(r.done).toBe(15);
    if (h > 0.07) expect(r.cleanReps).toBe(15);
  });
  it('quick small calf raises count', () => {
    const rise = track(0, [[1500, 0], ...Array.from({ length: 10 }, () => [[350, 0.05], [350, 0]] as [number, number][]).flat(), [1500, 0]]);
    expect(watch('calf-raise', rise.total, (ms) => tiptoe(rise.at(ms))).done).toBe(10);
  });
  it('six reverse lunges count six, even though a foot is in the air on the way', () => {
    // each row: milliseconds, hip forward, hip height, stepping ankle forward, stepping ankle height
    const rep = [[400, -0.11, 0.87, -0.37, 0.22], [300, -0.26, 0.8, -0.75, 0.14], [700, -0.34, 0.7, -0.75, 0.14], [200, -0.34, 0.7, -0.75, 0.14], [700, -0.26, 0.8, -0.75, 0.14], [400, -0.07, 0.89, -0.37, 0.22], [300, 0, 0.92, 0.02, 0.08], [500, 0, 0.92, 0.02, 0.08]];
    const stand = [1500, 0, 0.92, 0.02, 0.08], rows = [stand, ...Array.from({ length: 6 }, () => rep).flat(), stand];
    const at = [1, 2, 3, 4].map((c) => track(stand[c]!, rows.map((r) => [r[0]!, r[c]!] as [number, number])));
    const pose = (ms: number) => {
      const [hx, hy, ax, ay] = at.map((t) => t.at(ms)) as [number, number, number, number], hip: P = [hx, hy], sh: P = [hx + 0.03, hy + 0.5];
      const leg = (an: P): Limbs => ({ sh, el: [sh[0], sh[1] - 0.3], wr: [sh[0] + 0.01, sh[1] - 0.56], hip, kn: joint(hip, an, 0.43, 0.42, 1), an, heel: [an[0] - 0.05, an[1] - 0.05], toe: [an[0] + 0.15, an[1] - 0.06] });
      // a real camera has perspective: phone 0.9 m up, 2.7 m away, so the near side looks bigger and its foot lower
      const seen = (l: Limbs, z: number) => Object.fromEntries(Object.entries(l).map(([k, [x, y]]) => [k, [(x * 2.7) / (2.7 - z), 0.9 + ((y - 0.9) * 2.7) / (2.7 - z)]])) as unknown as Limbs;
      return figure(seen(leg([ax, ay]), 0.11), seen(leg([-0.02, 0.08]), -0.11));
    };
    expect(watch('lunge', at[0]!.total, pose).done).toBe(6);
  });
  it('hopping up into a hang is not a negative pull-up', () => {
    // front view, bar at 2.4 m: stand, raise the hands half way, jump to a dead hang, stay, step down
    const body = track(0.91, [[2000, 0.91], [600, 0.91], [500, 1.35], [3000, 1.35], [500, 0.91], [2900, 0.91]]);
    const hands = track(0, [[2000, 0], [600, 0.5], [500, 1], [3000, 1], [500, 1], [900, 0], [2000, 0]]);
    const pose = (ms: number) => {
      const y = body.at(ms), up = hands.at(ms), shY = y + 0.5;
      const side = (s: 1 | -1): Limbs => {
        const low: P = [s * 0.24, shY - 0.55], level: P = [s * 0.3, shY + 0.02], bar: P = [s * 0.3, Math.min(2.4, shY + 0.55)];
        const [from, to, u] = up < 0.5 ? [low, level, up * 2] : [level, bar, up * 2 - 1];
        const sh: P = [s * 0.19, shY], wr: P = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u], hip: P = [s * 0.1, y];
        const one = joint(sh, wr, 0.3, 0.26, 1), two = joint(sh, wr, 0.3, 0.26, -1), an: P = [s * 0.11, y < 0.93 ? 0.08 : y - 0.83];
        return { sh, el: one[0] * s > two[0] * s ? one : two, wr, hip, kn: [s * 0.11, (y + an[1]) / 2], an, heel: [an[0], an[1] - 0.05], toe: [an[0] + s * 0.03, an[1] - 0.07] };
      };
      const lm = figure(side(1), side(-1), 0.97);
      // the bar is higher than the other scenes, so frame it from further back
      return lm.map((l) => ({ ...l, x: 0.5 + ((l.x - 0.5) * 2.6) / 3, y: 0.5 - (((0.5 - l.y) * 2.6 + 0.95 - 1.35) / 3) }));
    };
    expect(watch('negative-pullup', body.total, pose).done).toBe(0);
  });
  it('a push-up stopped a little short of straight still counts', () => {
    expect(count('pushup', synth('pushup'), [[1000, 0, 0], [1300, 0, 1], ...Array.from({ length: 4 }, () => [[1300, 1, 0.3], [1300, 0.3, 1]] as Seg[]).flat(), [1300, 1, 0], [1000, 0, 0]]).done).toBe(5);
  });
});
