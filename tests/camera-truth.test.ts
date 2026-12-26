/** Honest reps must count and cheap ones must not, on movement taken from the app's own demo figure. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EX, EXERCISES } from '../src/data/exercises';
import { poseAt } from '../src/ui/figure/anims';
import type { AnimKey, Landmark, PoseFrame } from '../src/types';
import { createCoach, synthFrames, type SynthOpts } from '../src/vision';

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
    // the face turns with the head where a move is made of exactly that
    const face = anim.startsWith('neck') ? ((q.neckAngle - 90) * Math.PI) / 180 : 0;
    out[0] = [q.head[0] + 0.09 * Math.cos(face) + 0.02 * Math.sin(face), q.head[1] + 0.09 * Math.sin(face) - 0.02 * Math.cos(face), 0.97];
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
      const neck = e.camera.detector === 'necklift';
      // a two-sided demo is back in the middle half way through its loop. The head lift rests there too, but has one side
      const sides = !neck && Math.abs(poseAt(anim, 0.5).armL.h[0] - poseAt(anim, 0).armL.h[0]) + Math.abs(poseAt(anim, 0.5).hip[1] - poseAt(anim, 0).hip[1]) + Math.abs(poseAt(anim, 0.5).legL.a[0] - poseAt(anim, 0).legL.a[0]) < 0.01;
      const want = sides ? 10 : 5;
      // these two loops begin at the hard end of the move, a person begins at the easy end
      const pose = demo(anim), from = e.id === 'leg-raise' || e.id === 'wall-angel' ? 0.5 : 0;
      // a head lift is measured from stillness, shown once as practice, and is slow
      const loop = (ms: number): Seg => [ms, 0, 1, 'linear'];
      const n = count(e.id, (p) => pose((p + from) % 1), neck
        ? [[7000, 0, 0], loop(8000), [2000, 1, 1], ...Array.from({ length: 5 }, () => loop(8000)), [1500, 1, 1]]
        : [[1000, 0, 0], ...Array.from({ length: 5 }, () => loop(3600)), [1500, 1, 1]]).done;
      if (n !== want) wrong.push(`${e.id} ${n} of ${want}`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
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

/* ------------------------------------------------------------------ cheats: nothing counts unless it really moves */

function noise(seed: number) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
}
const JITTER = [0, 0.003, 0.006, 0.012];
const clip = (id: string, o: SynthOpts) => synthFrames(EX[id]!.camera!.detector, { variant: id, ...o });
/** one pose held still for ms, with the pose model's usual shiver */
function still(f: PoseFrame, ms: number, jitter = 0, seed = 3): PoseFrame[] {
  const g = noise(seed);
  return Array.from({ length: Math.round((ms / 1000) * FPS) }, () => ({ ...f, lm: f.lm.map((l) => ({ ...l, x: l.x + g() * jitter, y: l.y + g() * jitter })) }));
}
const empty = (ms: number) => still({ t: 0, lm: [], aspect: ASPECT }, ms);
/** play clips back to back on one clock and report what the coach made of it */
function play(id: string, parts: PoseFrame[][], target?: number) {
  const coach = createCoach(EX[id]!, target);
  const said: { at: number; cue: string }[] = [], reps: number[] = [];
  let i = 0, last: string | null = null, overAt: number | null = null, sec = 0;
  coach.onRep(() => reps.push((i * 1000) / FPS));
  for (const f of parts.flat()) {
    const s = coach.update({ ...f, t: 1000 + (i * 1000) / FPS });
    if (s.cue && s.cue !== last) said.push({ at: (i * 1000) / FPS, cue: s.cue });
    last = s.cue; sec = s.holdSec;
    if (s.over && overAt === null) overAt = (i * 1000) / FPS;
    i++;
  }
  return { sum: coach.summary(), said, reps, overAt, sec };
}
const REP_IDS = EXERCISES.filter((e) => e.camera && e.mode === 'reps').map((e) => e.id);
const HOLD_IDS = EXERCISES.filter((e) => e.camera && e.mode === 'hold').map((e) => e.id);
const STATIC_IDS = HOLD_IDS.filter((id) => !['highknee', 'climber'].includes(EX[id]!.camera!.detector));
const TIMED_IDS = HOLD_IDS.filter((id) => !STATIC_IDS.includes(id));

describe('a frozen picture counts nothing', () => {
  it.each(JITTER)('rep moves, frozen at the start, half way and the far end, jitter %s', (jitter) => {
    const wrong: string[] = [];
    for (const id of REP_IDS) {
      const fr = clip(id, { reps: 1, repMs: 4000 });
      for (const [name, at] of [['start', 0], ['half', 2], ['end', 3]] as const) {
        const n = play(id, [still(fr[Math.round(at * FPS)]!, 12000, jitter)]).sum.done;
        if (n) wrong.push(`${id}/${name}:${n}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);
  it.each(JITTER)('timed moves, frozen with a knee up or down, jitter %s', (jitter) => {
    for (const id of TIMED_IDS) {
      const fr = clip(id, { seconds: 4 });
      for (const f of [fr[0]!, fr[Math.round(1.4 * FPS)]!, fr[Math.round(2.2 * FPS)]!]) expect(play(id, [still(f, 10000, jitter)]).sum.done, id).toBe(0);
    }
  });
  it.each(JITTER)('marching and then freezing with a knee up stops the clock within about a second, jitter %s', (jitter) => {
    for (const id of TIMED_IDS) {
      const fr = clip(id, { seconds: 9 }), moving = fr.slice(0, Math.round(7.4 * FPS));
      const honest = play(id, [moving]), r = play(id, [moving, still(moving.at(-1)!, 6000, jitter)]);
      expect(honest.sum.done, id).toBeGreaterThanOrEqual(4);
      expect(r.sec - honest.sec, id).toBeLessThanOrEqual(1.4);
      expect(r.overAt, id).not.toBeNull();
    }
  });
});

describe('holds are one unbroken stretch', () => {
  const rest = () => clip('superman', { rom: 0, seconds: 2 })[10]!; // flat on the floor
  const plank = (s: number) => clip('plank', { seconds: s });
  it('resting mid hold ends the set at the time of the break', () => {
    const r = play('plank', [plank(6), still(rest(), 3000), plank(8)]);
    expect(r.sum.done).toBeGreaterThanOrEqual(5);
    expect(r.sum.done).toBeLessThanOrEqual(6);
    expect(r.overAt! - 6000).toBeLessThanOrEqual(1700);
    expect(r.said.map((s) => s.cue)).toContain('Hold broken');
  });
  it('a one second wobble carries on, but earns no time while out of position', () => {
    const r = play('plank', [plank(6), still(rest(), 1000), plank(6)]);
    expect(r.overAt).toBeNull();
    expect(r.sec).toBeGreaterThanOrEqual(11.5);
    expect(r.sec).toBeLessThanOrEqual(12.5);
  });
  it('a break before three seconds starts again from zero', () => {
    const r = play('plank', [plank(2.5), still(rest(), 3000), plank(5)]);
    expect(r.overAt).toBeNull();
    expect(r.sum.done).toBeGreaterThanOrEqual(4);
    expect(r.sum.done).toBeLessThanOrEqual(5);
  });
  it('flickering back for one frame at a time does not keep a rest alive', () => {
    const flicker = Array.from({ length: 30 }, () => [...still(rest(), 200), plank(1)[5]!]).flat();
    const r = play('plank', [plank(6), flicker]);
    expect(r.overAt).not.toBeNull();
    expect(r.sec).toBeLessThanOrEqual(6.5);
  });
  it('a short tracking blink does not end an honest hold, a long one does', () => {
    const blink = play('plank', [plank(6), empty(1000), plank(6)]);
    expect(blink.overAt).toBeNull();
    expect(blink.sec).toBeGreaterThanOrEqual(11.5);
    const gone = play('plank', [plank(6), empty(4000), plank(6)]);
    expect(gone.overAt).not.toBeNull();
    expect(gone.sum.done).toBeLessThanOrEqual(6);
  });
  it.each([{ noise: 0.004 }, { noise: 0.01 }, { dropout: 0.1 }, { noise: 0.006, dropout: 0.05, tilt: 8 }, { fps: 15, noise: 0.006 }, { scale: 0.6, noise: 0.004 }])('honest noisy holds are not cut short: %o', (o) => {
    const wrong: string[] = [];
    for (const id of HOLD_IDS) {
      const fr = clip(id, { seconds: 15, ...o }), rate = (o as SynthOpts).fps ?? FPS;
      const coach = createCoach(EX[id]!);
      let last = coach.update(fr[0]!);
      for (const f of fr.slice(1)) last = coach.update(f);
      const need = TIMED_IDS.includes(id) ? 12 : 13.5;
      if (last.over || last.holdSec < need) wrong.push(`${id} ${last.holdSec.toFixed(1)}s of ${(fr.length / rate).toFixed(0)} over=${last.over}`);
    }
    expect(wrong).toEqual([]);
  });
  it('a sag that ends a plank is named, unless the target was already reached', () => {
    const sag = clip('plank', { seconds: 4, fault: 'sag' });
    expect(play('plank', [plank(8), sag], 20).sum.topFix).toBe('Hips are sagging');
    expect(play('plank', [plank(8), sag], 7).sum.topFix).toBeNull();
    expect(play('plank', [plank(8), sag], 20).sum.form).toBeGreaterThanOrEqual(90);
  });
});

describe('stopping in a rep set', () => {
  const three = () => clip('squat', { reps: 3 });
  it.each(JITTER)('is called out after 2 s and ends the set after 4 s, jitter %s', (jitter) => {
    const moving = three(), r = play('squat', [moving, still(moving.at(-1)!, 8000, jitter), three()]);
    const last = r.reps.at(-1)!;
    expect(r.sum.done).toBe(3);
    const call = r.said.find((s) => s.cue === 'Keep going')!;
    expect(call.at - last).toBeGreaterThan(1500);
    expect(call.at - last).toBeLessThan(3200);
    expect(r.overAt! - last).toBeGreaterThan(3500);
    expect(r.overAt! - last).toBeLessThan(5500);
  });
  it('after the target, stopping is finishing, so nobody is told to keep going', () => {
    const moving = three(), r = play('squat', [moving, still(moving.at(-1)!, 8000, 0.004)], 3);
    expect(r.said.map((s) => s.cue)).not.toContain('Keep going');
    expect([r.sum.done, r.overAt === null]).toEqual([3, false]);
  });
  it('stuck at the bottom ends it too', () => {
    const fr = clip('squat', { reps: 3 }), low = fr[Math.round(((1000 + 2 * 2600 + 1300) / 1000) * FPS)]!;
    const r = play('squat', [fr.slice(0, Math.round(((1000 + 2 * 2600 + 1300) / 1000) * FPS)), still(low, 8000, 0.004)]);
    expect([r.sum.done, r.overAt === null]).toEqual([2, false]);
  });
  it('a short breather between reps, and slow reps, do not end it', () => {
    const one = clip('squat', { reps: 1 }), top = one[0]!;
    const r = play('squat', [one, still(top, 1200), one, still(top, 1200), one]);
    expect([r.sum.done, r.overAt]).toEqual([3, null]);
    const slow = play('squat', [clip('squat', { reps: 4, repMs: 7000, noise: 0.004 })]);
    expect([slow.sum.done, slow.overAt]).toEqual([4, null]);
  });
});

/* Not exercising at all: strolling about in front of the phone, or sitting down. */
const smooth = (u: number) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, u)))) / 2;
/** side view: walks to and fro, knees bending a little, arms swinging */
function stroll(ms: number): Landmark[] {
  const x = 0.5 * Math.sin(ms / 1900), k = (ms / 1100) * 2 * Math.PI;
  const side = (ph: number): Limbs => {
    const hip: P = [x, 0.9 + 0.02 * Math.cos(2 * k)], sh: P = [x + 0.04, hip[1] + 0.5];
    const an: P = [x + 0.26 * Math.sin(k + ph), 0.08 + 0.1 * Math.max(0, Math.cos(k + ph))];
    const wr: P = [sh[0] - 0.18 * Math.sin(k + ph), sh[1] - 0.54];
    return { sh, el: [(sh[0] + wr[0]) / 2, sh[1] - 0.29], wr, hip, kn: joint(hip, an, 0.43, 0.42, 1), an, heel: [an[0] - 0.05, an[1] - 0.05], toe: [an[0] + 0.15, an[1] - 0.06] };
  };
  return figure(side(0), side(Math.PI));
}
/** facing the camera: ambling towards it and away, small steps */
function amble(ms: number): Landmark[] {
  const k = (ms / 1200) * 2 * Math.PI, x = 0.3 * Math.sin(ms / 2300), near = 1 + 0.15 * Math.sin(ms / 1700);
  const side = (s: 1 | -1): Limbs => {
    const lift = 0.07 * Math.max(0, s * Math.sin(k)), hip: P = [x + s * 0.1, 0.9], sh: P = [x + s * 0.19, 1.4];
    const an: P = [x + s * 0.12, 0.08 + lift], kn: P = [x + s * 0.11, 0.49 + lift];
    return { sh, el: [sh[0] + s * 0.04, 1.11], wr: [sh[0] + s * 0.05, 0.85], hip, kn, an, heel: [an[0], an[1] - 0.05], toe: [an[0] + s * 0.02, an[1] - 0.07] };
  };
  return figure(side(1), side(-1), 0.97).map((l) => ({ ...l, x: 0.5 + (l.x - 0.5) * near, y: 0.5 + (l.y - 0.5) * near }));
}
/** stands, sits down on a chair over 1.5 s, stays there; side view or facing the camera */
function sit(ms: number, front: boolean): Landmark[] {
  const u = smooth((ms - 1000) / 1500), hy = 0.93 - 0.41 * u;
  const side = (s: 1 | -1): Limbs => {
    if (front) {
      const hip: P = [s * 0.1, hy], sh: P = [s * 0.19, hy + 0.5], kn: P = [s * 0.14, 0.49 + 0.03 * u], an: P = [s * 0.13, 0.08];
      return { sh, el: [s * 0.23, hy + 0.21], wr: [s * 0.2, hy - 0.05], hip, kn, an, heel: [an[0], 0.03], toe: [an[0] + s * 0.02, 0.01] };
    }
    const hip: P = [-0.42 * u, hy], sh: P = [hip[0] + 0.05 + 0.02 * u, hy + 0.5], an: P = [0, 0.08];
    return { sh, el: [sh[0] + 0.05, sh[1] - 0.29], wr: [sh[0] + 0.2 * u, sh[1] - 0.52], hip, kn: joint(hip, an, 0.43, 0.42, 1), an, heel: [-0.05, 0.03], toe: [0.15, 0.02] };
  };
  return figure(side(1), side(-1), front ? 0.97 : 0.75);
}
const scene = (pose: (ms: number) => Landmark[], ms: number, jitter: number, seed = 5): PoseFrame[] => {
  const g = noise(seed);
  return Array.from({ length: Math.round((ms / 1000) * FPS) }, (_, i) => ({ t: 0, aspect: ASPECT, lm: pose((i * 1000) / FPS).map((l) => ({ ...l, x: l.x + g() * jitter, y: l.y + g() * jitter })) }));
};
const CAMERA_IDS = EXERCISES.filter((e) => e.camera).map((e) => e.id);

describe('not exercising counts nothing', () => {
  it.each(JITTER)('walking about, jitter %s', (jitter) => {
    const wrong: string[] = [];
    for (const id of CAMERA_IDS) {
      const n = play(id, [scene(EX[id]!.camera!.view === 'front' ? amble : stroll, 20000, jitter)]).sum.done;
      if (n) wrong.push(`${id}:${n}`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
  it.each(JITTER)('sitting down and staying there, jitter %s', (jitter) => {
    const wrong: string[] = [];
    for (const id of CAMERA_IDS) {
      // a wall sit is exactly this shape, and the camera cannot see a chair
      if (id === 'wall-sit') continue;
      const n = play(id, [scene((ms) => sit(ms, EX[id]!.camera!.view === 'front'), 15000, jitter)]).sum.done;
      if (n) wrong.push(`${id}:${n}`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
  it.each(JITTER)('squatting up and down is not marching, jitter %s', (jitter) => {
    const both = (ms: number) => sit(1000 + 1500 * ((1 - Math.cos(ms / 500)) / 2), true);
    for (const id of ['march', 'high-knees']) expect(play(id, [scene(both, 12000, jitter)]).sum.done, id).toBe(0);
  });
});

/* ------------------------------------------------------------------ found by trying to fool it */

/** side view standing, one leg: the foot can be anywhere */
function leg(hip: P, lean: number, an: P): Limbs {
  const sh: P = [hip[0] + 0.5 * Math.sin(lean), hip[1] + 0.5 * Math.cos(lean)];
  return { sh, el: [sh[0], sh[1] - 0.29], wr: [sh[0] + 0.01, sh[1] - 0.56], hip, kn: joint(hip, an, 0.43, 0.42, 1), an, heel: [an[0] - 0.05, an[1] - 0.05], toe: [an[0] + 0.15, an[1] - 0.06] };
}
/** facing the camera: arms raised 0..1, feet jumped apart 0..1 */
function jumper(arms: number, legsOut: number): Landmark[] {
  const side = (s: 1 | -1): Limbs => {
    const sh: P = [s * 0.19, 1.43], hip: P = [s * 0.1, 0.93], an: P = [s * (0.12 + 0.3 * legsOut), 0.08];
    const wr: P = [s * (0.24 + 0.35 * Math.sin(Math.PI * arms)), 0.88 + 1.02 * arms];
    const el: P = [(sh[0] + wr[0]) / 2 + s * 0.04, (sh[1] + wr[1]) / 2];
    return { sh, el, wr, hip, kn: [(hip[0] + an[0]) / 2, 0.5], an, heel: [an[0], 0.03], toe: [an[0] + s * 0.02, 0.01] };
  };
  return figure(side(1), side(-1), 0.97);
}
/** side view on the floor, head to the right; knees on the floor or off it */
function prone(shoulder: number, kneesDown: boolean): Landmark[] {
  const sh: P = [0.6, shoulder], hand: P = [0.62, 0.03], an: P = kneesDown ? [-0.72, 0.08] : [-0.72, 0.11];
  const along = (from: P, x: number): P => [from[0] + (sh[0] - from[0]) * x, from[1] + (sh[1] - from[1]) * x];
  const kn: P = kneesDown ? [-0.3, 0.06] : along(an, 0.31), hip: P = kneesDown ? along(kn, 0.46) : along(an, 0.63);
  const s: Limbs = { sh, el: joint(sh, hand, 0.3, 0.27, 1), wr: hand, hip, kn, an, heel: [an[0] - 0.04, an[1] + 0.04], toe: [an[0] + 0.02, an[1] - 0.08] };
  return figure(s, s).map((l) => ({ ...l, y: l.y - 0.1 }));
}
const cycle = (ms: number, period: number) => (1 - Math.cos((2 * Math.PI * ms) / period)) / 2;
const moved = (id: string, pose: (ms: number) => Landmark[], ms = 20000) => play(id, [scene(pose, ms, 0.003)]);

describe('one kind of movement is not another', () => {
  it('lifting a knee is not a squat or a wall sit', () => {
    const lift = (ms: number) => { const u = cycle(ms, 2000); return figure(leg([0, 0.93], 0, [0.12 * u, 0.08 + 0.28 * u]), leg([0, 0.93], 0, [0, 0.08])); };
    expect(['squat', 'sit-to-stand', 'squat-jump', 'pistol', 'wall-sit'].map((id) => moved(id, lift).sum.done)).toEqual([0, 0, 0, 0, 0]);
  });
  it('sitting on the floor is not a wall sit', () => {
    expect(moved('wall-sit', () => figure(leg([0, 0.12], -0.05, [0.62, 0.08]), leg([0, 0.12], -0.05, [0.62, 0.08]))).sum.done).toBe(0);
  });
  it('a squat with the feet together is not a lunge, and the coach says why', () => {
    const squat = (ms: number) => { const u = cycle(ms, 2600), s = leg([-0.28 * u, 0.93 - 0.42 * u], 0.75 * u, [0, 0.08]); return figure(s, s); };
    for (const id of ['lunge', 'split-squat', 'bulgarian']) {
      const r = moved(id, squat);
      expect(r.sum.done, id).toBe(0);
      expect(r.said.map((s) => s.cue), id).toContain('Step one foot further back');
    }
    expect(moved('squat', squat).sum.done).toBeGreaterThanOrEqual(7);
  });
  it('jumping jacks need both the arms and the legs', () => {
    const jacks = (a: number, l: number) => moved('jacks', (ms) => { const u = cycle(ms, 900); return jumper(a * u, l * u); }, 9000).sum.done;
    expect([jacks(1, 0), jacks(0, 1)]).toEqual([0, 0]);
    expect(jacks(1, 1)).toBeGreaterThanOrEqual(9);
  });
  it('walking up to the phone and back is not squatting', () => {
    const pose = (ms: number) => { const z = 1 + 0.45 * cycle(ms, 4000), s = leg([0, 0.93], 0, [0, 0.08]); return figure(s, s).map((l) => ({ ...l, x: 0.5 + (l.x - 0.5) * z, y: 0.5 + (l.y - 0.5) * z })); };
    expect(['squat', 'sit-to-stand', 'pistol', 'hinge'].map((id) => moved(id, pose).sum.done)).toEqual([0, 0, 0, 0]);
  });
});

describe('knees on the floor', () => {
  it('resting on them ends a plank', () => {
    for (const id of ['plank', 'plank-long']) {
      const r = play(id, [scene(() => prone(0.33, false), 8000, 0.003), scene(() => prone(0.33, true), 8000, 0.003)]);
      expect(r.sum.done, id).toBeLessThanOrEqual(8);
      expect(r.sum.done, id).toBeGreaterThanOrEqual(7);
      expect(r.overAt, id).not.toBeNull();
      expect(r.said.map((s) => s.cue)).toContain('Knees off the floor');
    }
  });
  it('knee push-ups are not clean full push-ups', () => {
    const set = (id: string) => moved(id, (ms) => prone(0.57 - 0.32 * (ms < 1000 || ms > 14000 ? 0 : cycle(ms - 1000, 2600)), true), 15500).sum;
    expect(set('pushup').topFix).toBe('Knees off the floor');
    expect(set('pushup').form).toBeLessThan(70);
    expect(set('pushup-knee').topFix).not.toBe('Knees off the floor');
  });
});

describe('honest sets are not refused', () => {
  const squats = () => clip('squat', { reps: 1, repMs: 3000, noise: 0.003 });
  it('starting close to the phone, then stepping back, still counts every rep', () => {
    const zoom = (f: PoseFrame, k: number) => ({ ...f, lm: f.lm.map((l) => ({ ...l, x: 0.5 + (l.x - 0.5) * k, y: 0.5 + (l.y - 0.5) * k })) });
    const wrong: string[] = [];
    for (const id of ['squat', 'hinge', 'sit-to-stand', 'pullup', 'calf-raise']) for (const near of [1.3, 1.6]) {
      const fr = clip(id, { reps: 5 }), back = Array.from({ length: 30 }, (_, i) => zoom(fr[0]!, near - (near - 1) * (i / 29)));
      const n = play(id, [still(zoom(fr[0]!, near), 2000), back, still(fr[0]!, 1500), fr]).sum.done;
      if (n !== 5) wrong.push(`${id} ${near}: ${n}`);
    }
    expect(wrong).toEqual([]);
  });
  it('a breather of a second and a half at the top is not called out', () => {
    for (const id of ['squat', 'pushup', 'dip', 'bridge', 'lunge']) {
      const fr = clip(id, { reps: 1, repMs: 3000, noise: 0.003 }), one = fr.slice(30, 121), rest = still(fr[121]!, 1500, 0.003);
      const r = play(id, [fr.slice(0, 30), one, rest, one, rest, one]);
      expect([r.sum.done, r.said.filter((s) => s.cue === 'Keep going').length], id).toEqual([3, 0]);
    }
  });
  it('holding the bottom of a rep for three seconds does not end the set', () => {
    const fr = squats(), at = 75, one = [...fr.slice(30, at), ...still(fr[at]!, 3000, 0.003), ...fr.slice(at, 121)];
    const r = play('squat', [fr.slice(0, 30), one, one, one]);
    expect([r.sum.done, r.overAt]).toEqual([3, null]);
  });
  it('bobbing about at the top is still a stop', () => {
    const fr = squats(), bob = scene((ms) => { const u = cycle(ms, 1500), s = leg([-0.05 * u, 0.93 - 0.08 * u], 0.08 * u, [0, 0.08]); return figure(s, s); }, 12000, 0.003);
    const r = play('squat', [fr.slice(0, 121), fr.slice(30, 121), bob]);
    expect(r.overAt).not.toBeNull();
  });
  it('climbing back up between negative pull-ups does not end the set', () => {
    const fr = clip('negative-pullup', { reps: 1, repMs: 8000 }), down = fr.slice(150, 270);
    // arms dropped: off the bar, finding the step again
    const off = { ...down.at(-1)!, lm: down.at(-1)!.lm.map((l, i) => (i >= 13 && i <= 22 ? { ...l, y: l.y + (i <= 14 ? 0.22 : 0.45) } : l)) };
    const one = [still(fr[150]!, 300), down, still(down.at(-1)!, 400), still(off, 4500)];
    const r = play('negative-pullup', [still(off, 1000), ...one, ...one, ...one]);
    expect([r.sum.done, r.overAt]).toEqual([3, null]);
  });
  it.each([1700, 2000, 2400])('slow marching, one step every %s ms, is counted', (repMs) => {
    for (const id of TIMED_IDS) expect(play(id, [clip(id, { seconds: 20, repMs, noise: 0.003 })]).sum.done, id).toBeGreaterThanOrEqual(14);
  });
  it('a short burst of nonsense from the tracker does not end a plank', () => {
    const g = noise(9);
    const fr = clip('plank', { seconds: 20 }).map((f) => ((f.t - 1000) % 4000 > 3800 ? { ...f, lm: f.lm.map((l) => ({ ...l, x: l.x + g() * 0.15, y: l.y + g() * 0.15 })) } : f));
    const r = play('plank', [fr]);
    expect(r.overAt).toBeNull();
    expect(r.sum.done).toBeGreaterThanOrEqual(18);
  });
});

/* ------------------------------------------------------------------ a slow machine: only a few pictures a second */

/** Landmarks the pose model really gave. `go` is the picture at which the count-in ended and the coach started afresh */
function recording(name: string) {
  const r = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as { aspect: number; go: number; points: number[]; frames: number[][] };
  const frames = r.frames.map(([t, ...v]): PoseFrame => {
    const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, v: 0 }));
    r.points.forEach((p, i) => { lm[p] = { x: v[3 * i]!, y: v[3 * i + 1]!, z: 0, v: v[3 * i + 2]! }; });
    return { t: 1000 + t!, lm, aspect: r.aspect };
  });
  return { frames, go: r.go };
}
/** like `play`, but on the clip's own clock, so a slow camera really is slow */
function atOwnPace(id: string, frames: PoseFrame[]) {
  const coach = createCoach(EX[id]!);
  for (const f of frames) coach.update(f);
  return coach.summary().done;
}

describe('a slow machine', () => {
  it('counts all five dips of a real run that managed about 3 pictures a second', () => {
    const { frames, go } = recording('dip-3fps'), coach = createCoach(EX.dip!);
    frames.forEach((f, i) => { if (i === go) coach.reset(); coach.update(f); });
    expect(coach.summary().done).toBe(5);
  });
  it.each([3, 4, 5, 8])('full honest reps all count at %s pictures a second', (fps) => {
    const wrong: string[] = [];
    for (const id of ['squat', 'pushup', 'dip', 'split-squat', 'pullup', 'row-table', 'hinge', 'bridge']) for (const repMs of [2600, 4000]) {
      const n = atOwnPace(id, clip(id, { reps: 5, repMs, fps, noise: 0.003 }));
      if (n !== 5) wrong.push(`${id} ${repMs}: ${n}`);
    }
    expect(wrong).toEqual([]);
  });
  // part moves that count nothing on a fast camera: a slow one must not start counting them
  it.each([
    ['squat', 4, 0.35, 1600, 0.006],
    ['squat', 5, 0.42, 1200, 0.003],
    ['sit-to-stand', 4, 0.42, 1600, 0.003],
    ['cossack', 8, 0.42, 1200, 0.006],
    ['cossack', 10, 0.42, 1200, 0.006],
  ] as const)('%s: small bounces count nothing at %s pictures a second either', (id, fps, depth, period, jitter) => {
    const pose = synth(id), g = noise(9);
    const frames = Array.from({ length: 20 * fps }, (_, i): PoseFrame => {
      const ms = (i * 1000) / fps, p = ms < 1000 ? 0 : (depth * (1 - Math.cos((2 * Math.PI * (ms - 1000)) / period))) / 2;
      return { t: 1000 + ms, aspect: ASPECT, lm: pose(p).map((l) => ({ ...l, x: l.x + g() * jitter, y: l.y + g() * jitter })) };
    });
    expect(atOwnPace(id, frames)).toBe(0);
  });
  it('a very jumpy picture of a still body is not a calf raise on a slow camera', () => {
    const fr = clip('calf-raise', { reps: 1, repMs: 4000 });
    let n = 0;
    for (const fps of [3, 4, 5, 8]) for (const at of [0, 1, 2, 3]) for (const seed of [11, 12, 13, 14, 15]) {
      const g = noise(seed), f = fr[Math.round(at * FPS)]!;
      n += atOwnPace('calf-raise', Array.from({ length: 20 * fps }, (_, i) => ({ ...f, t: 1000 + (i * 1000) / fps, lm: f.lm.map((l) => ({ ...l, x: l.x + g() * 0.012, y: l.y + g() * 0.012 })) })));
    }
    expect(n).toBe(0);
  });
  it.each([0, 0.003, 0.006])('a still body counts nothing at a few pictures a second either, jitter %s', (jitter) => {
    const wrong: string[] = [];
    for (const fps of [3, 5, 10]) for (const id of REP_IDS) {
      const fr = clip(id, { reps: 1, repMs: 4000 });
      for (const at of [0, 2, 3]) {
        const g = noise(3), f = fr[Math.round(at * FPS)]!;
        const n = atOwnPace(id, Array.from({ length: 12 * fps }, (_, i) => ({ ...f, t: 1000 + (i * 1000) / fps, lm: f.lm.map((l) => ({ ...l, x: l.x + g() * jitter, y: l.y + g() * jitter })) })));
        if (n) wrong.push(`${id} ${fps}fps ${at}s: ${n}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);
});

/* ------------------------------------------------------------------ head lifts: a few centimetres, so easy to fake */

const NECK_HOLDS = ['neck-test', 'neck-recline', 'neck-hold'], NECKS = [...NECK_HOLDS, 'neck-lift'];
const neckSet = (id: string, o: SynthOpts = {}) => clip(id, { ...(id === 'neck-lift' ? { reps: 5 } : { seconds: 20 }), ...o });
/** everything up to the set itself: lying still, the practice lift, head down again */
const calibrated = (id: string) => neckSet(id).slice(0, 14 * FPS);
/** shake that drifts: each point wanders for a second or so instead of jumping every picture */
function wander(fr: PoseFrame[], size: number, seed = 9): PoseFrame[] {
  const g = noise(seed), at = Array.from({ length: 66 }, () => 0), keep = 0.95, fresh = Math.sqrt(1 - keep * keep);
  return fr.map((f) => ({ ...f, lm: f.lm.map((l, i) => ({ ...l, x: l.x + (at[2 * i] = at[2 * i]! * keep + g() * size * fresh), y: l.y + (at[2 * i + 1] = at[2 * i + 1]! * keep + g() * size * fresh) })) }));
}
const unreadable = (id: string, parts: PoseFrame[][]) => {
  const coach = createCoach(EX[id]!);
  let seen = false, i = 0;
  for (const f of parts.flat()) seen = !!(coach.update({ ...f, t: 1000 + (i++ * 1000) / FPS }) as { unreadable?: boolean }).unreadable || seen;
  return { done: coach.summary().done, seen };
};

describe('head lifts', () => {
  it.each(NECKS)('%s: an honest set counts across shake, tilt, mirroring, distance and gaps', (id) => {
    const wrong: string[] = [];
    const cases: SynthOpts[] = [{}, { noise: 0.004 }, { noise: 0.01 }, { tilt: 10 }, { tilt: -10 }, { mirror: true }, { scale: 0.6, noise: 0.004 }, { scale: 1.2 }, { dropout: 0.1 }, { dropout: 0.25 }, { fps: 15, noise: 0.006 }, { fps: 8, noise: 0.006 }];
    for (const o of cases) {
      // on the clip's own clock, so a slow camera really is slow
      const coach = createCoach(EX[id]!);
      for (const f of neckSet(id, o)) coach.update(f);
      const done = coach.summary().done;
      if (id === 'neck-lift' ? done < (o.noise === 0.01 ? 4 : 5) : done < 13 || done > 21) wrong.push(`${JSON.stringify(o)}: ${done}`);
    }
    expect(wrong).toEqual([]);
  }, 60000);
  it.each(NECKS)('%s: a head that stays down counts nothing, however the picture shakes', (id) => {
    const down = calibrated(id), rest = down[0]!;
    for (const jitter of JITTER) expect(play(id, [down, still(rest, 40000, jitter)]).sum.done, `shiver ${jitter}`).toBe(0);
    for (const size of [0.003, 0.006, 0.012]) expect(play(id, [down, wander(still(rest, 40000), size)]).sum.done, `drift ${size}`).toBe(0);
    // and nobody who never lifts gets past the practice
    for (const jitter of JITTER) expect(play(id, [still(rest, 60000, jitter)]).sum.done, `never lifted ${jitter}`).toBe(0);
  }, 60000);
  it.each(['situp', 'shrug', 'hands', 'chin', 'nod', 'roll'])('%s counts nothing', (fault) => {
    for (const id of NECKS) for (const noise of [0, 0.004]) expect(play(id, [neckSet(id, { fault, noise })]).sum.done, `${id} ${noise}`).toBe(0);
  }, 60000);
  // a level chin is only told apart on a steady picture: the pose model reads the tuck to a few degrees
  it('a lift with no chin tuck counts nothing on a steady picture', () => {
    for (const id of NECKS) for (const noise of [0, 0.002]) expect(play(id, [neckSet(id, { fault: 'notuck', noise })]).sum.done, `${id} ${noise}`).toBe(0);
  }, 60000);
  it('hands behind the head are seen by the elbows when the head hides the wrists', () => {
    for (const id of NECKS) {
      const hidden = neckSet(id, { fault: 'hands' }).map((f) => ({ ...f, lm: f.lm.map((l, i) => (i === 15 || i === 16 ? { ...l, v: 0.2 } : l)) }));
      expect(play(id, [hidden]).sum.done, id).toBe(0);
    }
  });
  it.each(NECKS)('%s: a head that comes to rest a little higher after the practice still counts', (id) => {
    for (const rest of [0.15, 0.3]) expect(play(id, [neckSet(id, { rest })]).sum.done, `${rest}`).toBeGreaterThanOrEqual(id === 'neck-lift' ? 5 : 7);
  });
  it('a head that stays half up in the middle of a rep set ends it instead of hanging', () => {
    const fr = neckSet('neck-lift'), at = (s: number) => fr[Math.round(s * FPS)]!;
    // two honest reps, then the third lift comes half way down and stays there
    const r = play('neck-lift', [fr.slice(0, 30 * FPS), still(at(30), 60000)]);
    expect(r.sum.done).toBe(2);
    expect(r.overAt).not.toBeNull();
  });
  it('a resting picture that is fine is not blamed when no lift comes', () => {
    const down = calibrated('neck-hold');
    const said = play('neck-hold', [down.slice(0, 7 * FPS), still(down[0]!, 60000, 0.002)]).said.map((s) => s.cue);
    expect(said).toContain('I did not see a lift');
    expect(said).not.toContain('I cannot see this well enough');
  });
  it('says what is wrong', () => {
    const cue = (fault: string) => play('neck-hold', [neckSet('neck-hold', { fault })]).said.map((s) => s.cue);
    expect(cue('situp')).toContain('Only your head lifts');
    expect(cue('hands')).toContain('Hands off your head');
    expect(cue('chin')).toContain('Tuck your chin first');
    expect(cue('notuck')).toContain('Tuck your chin first');
    expect(cue('roll')).toContain('Do not turn your head');
    expect(cue('high')).toContain('A bit lower');
  });
  it('lifting far too high stops the clock on holds and spoils the reps', () => {
    for (const id of NECK_HOLDS) expect(play(id, [neckSet(id, { fault: 'high' })]).sum.done, id).toBe(0);
    expect(play('neck-lift', [neckSet('neck-lift', { fault: 'high' })]).sum.cleanReps).toBe(0);
  });
  it('quick jerks are not reps', () => {
    expect(play('neck-lift', [neckSet('neck-lift', { fault: 'fast' })]).sum.done).toBe(0);
  });
  it('a picture of a lifted head is not a lift: it becomes the resting position', () => {
    for (const id of NECKS) {
      const fr = neckSet(id), up = fr[Math.round(17.5 * FPS)]!;
      for (const jitter of JITTER) expect(play(id, [still(up, 60000, jitter)]).sum.done, `${id} ${jitter}`).toBe(0);
    }
  }, 60000);
  it.each(NECK_HOLDS)('%s: a hold ends when the head goes down, at about the time it did', (id) => {
    const fr = neckSet(id), r = play(id, [fr.slice(0, 24 * FPS), still(fr[0]!, 8000, 0.003)]);
    expect(r.sum.done).toBeGreaterThanOrEqual(7);
    expect(r.sum.done).toBeLessThanOrEqual(10);
    expect(r.overAt! - 24000).toBeLessThanOrEqual(3000);
  });
  it('a bumped phone does not count as holding', () => {
    const fr = neckSet('neck-hold'), bumped = fr.slice(22 * FPS).map((f) => ({ ...f, lm: f.lm.map((l) => ({ ...l, y: l.y - 0.08 })) }));
    const r = play('neck-hold', [fr.slice(0, 22 * FPS), bumped]);
    expect(r.sum.done).toBeLessThanOrEqual(8);
    expect(r.overAt).not.toBeNull();
  });
  it('a picture too shaky to judge a few centimetres says so instead of counting', () => {
    for (const id of NECKS) {
      const r = unreadable(id, [neckSet(id, { noise: 0.03 }), neckSet(id, { noise: 0.03 })]);
      expect([id, r.done, r.seen]).toEqual([id, 0, true]);
    }
  }, 60000);
});
