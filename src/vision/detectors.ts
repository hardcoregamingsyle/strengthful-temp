/**
 * One entry per detector: a position gate, a 0..1 depth signal and alignment faults.
 * All thresholds are hand-set heuristics on 2D points, not a trained classifier.
 */
import type { Detector, Exercise } from '../types';
import { angle, belowLine, clamp, dist, fromHorizontal, fromVertical, mid, type P, type Side } from './geometry';

export interface Body {
  /** The more visible side in side view, the average of both in front view. */
  s: Side; l: Side; r: Side; nose: P;
  /** torso, leg (thigh+shin) and arm lengths, slowly tracked maxima */
  T: number; L: number; A: number;
  /** ms, the frame's own clock */
  t: number;
}

export interface Fault { msg: string; joints: number[] }

export interface Measure {
  ok: boolean;
  /** 0 = rest, 1 = full range */
  depth: number;
  /** must change by minTravel during a rep, else it does not count */
  travel?: number;
  /** must stay put during a rep */
  anchor?: P;
  faults?: Fault[];
  /** said instead of the spec's short-range message when this position cannot count */
  short?: string;
}

export interface Spec {
  /** parts that must be visible */
  need: (keyof Side)[];
  /** short-range message */
  short: string;
  minTravel?: number;
  /** null = no lockout check */
  lockout?: string | null;
  minRepMs?: number;
  measure(b: Body, mem: Record<string, number>): Measure;
}

const HIPS = [23, 24], SHOULDERS = [11, 12], KNEES = [25, 26], ELBOWS = [13, 14], HEELS = [29, 30], FEET = [27, 28];
const fault = (cond: boolean, msg: string, joints: number[]): Fault[] => (cond ? [{ msg, joints }] : []);
const elbow = (s: Side) => angle(s.sh, s.el, s.wr);
const knee = (s: Side) => angle(s.hip, s.kn, s.an);
const hipAngle = (s: Side) => angle(s.sh, s.hip, s.kn);
const upright = (b: Body, max = 35) => b.s.sh.y < b.s.hip.y && fromVertical(b.s.sh, b.s.hip) < max;
const standing = (b: Body) => upright(b) && (b.s.an.y - b.s.hip.y) / b.L > 0.75;

/** A part of the move is missing: enough to be noticed and told, never enough to count. */
const partly = (depth: number, whole: boolean) => (whole ? depth : Math.min(depth, 0.4));
/** Is that part there? Harder to gain than to keep, so a value hovering at the line cannot flicker into extra reps. */
const there = (mem: Record<string, number>, v: number, need: number) => (mem.whole = v > need * (mem.whole ? 0.75 : 1) ? 1 : 0) === 1;

/** Sag or pike relative to the shoulder-to-feet (or knee) line. */
function lineFaults(b: Body, end: P): Fault[] {
  const d = belowLine(b.s.sh, b.s.hip, end) / b.T;
  return [...fault(d > 0.17, 'Hips are sagging', HIPS), ...fault(d < -0.25, 'Hips too high', HIPS)];
}

const kneeDown = (b: Body) => belowLine(b.s.sh, b.s.kn, b.s.an) / b.T > 0.15;

function pushup(ex: Exercise): Spec {
  const wall = ex.id === 'pushup-wall', knees = ex.id === 'pushup-knee';
  const maxTilt = ex.id === 'pushup-incline' ? 65 : 38;
  return {
    need: ['sh', 'el', 'wr', 'hip', knees ? 'kn' : 'an'], short: 'Go lower', minTravel: wall ? 0.12 : 0.14, lockout: 'Lock your arms out',
    measure(b) {
      const { sh, wr, hip } = b.s;
      const end = knees ? b.s.kn : b.s.an;
      // archer push-up: one arm stays straight, so read the arm that bends
      const depth = (165 - (ex.id === 'pushup-archer' ? Math.min(elbow(b.l), elbow(b.r)) : elbow(b.s))) / 75;
      const faults = lineFaults(b, end);
      // hips in line but the knee well below the shoulder-to-ankle line: it is resting on the floor
      if (!knees && !wall && !faults.length && kneeDown(b)) faults.push({ msg: 'Knees off the floor', joints: KNEES });
      if (wall) {
        const ok = fromVertical(sh, b.s.an) < 42 && sh.y < hip.y && Math.abs(wr.y - sh.y) < 0.65 * b.T && Math.abs(wr.x - sh.x) > 0.3 * b.T;
        // the shoulders must come towards the wall: bending the arms alone does not
        return { ok, depth, travel: Math.abs(sh.x - b.s.an.x) / b.T, anchor: wr, faults };
      }
      const ok = fromHorizontal(sh, end) < maxTilt && fromHorizontal(sh, hip) < maxTilt + 20 && (wr.y - sh.y) / b.T > 0.25;
      return { ok, depth, travel: (wr.y - sh.y) / b.T, anchor: wr, faults };
    },
  };
}

function pike(ex: Exercise): Spec {
  const hand = ex.id === 'handstand-pushup';
  return {
    need: ['sh', 'el', 'wr', 'hip'], short: 'Go lower', minTravel: 0.14, lockout: 'Lock your arms out',
    measure(b) {
      const { sh, wr, hip, an } = b.s;
      const ok = hip.y < sh.y - 0.25 * b.T && wr.y > sh.y + 0.2 * b.T && (hand || hip.y < an.y - 0.1 * b.T);
      return { ok, depth: (165 - elbow(b.s)) / 75, travel: (wr.y - sh.y) / b.T, anchor: wr };
    },
  };
}

const dip: Spec = {
  need: ['sh', 'el', 'wr', 'hip'], short: 'Go lower', minTravel: 0.13, lockout: 'Lock your arms out',
  measure(b) {
    const { sh, wr } = b.s;
    const ok = upright(b, 40) && wr.y - sh.y > 0.35 * b.T && Math.abs(wr.x - sh.x) < b.T;
    return { ok, depth: (165 - elbow(b.s)) / 70, travel: (wr.y - sh.y) / b.T, anchor: wr };
  },
};

/** Shoulder height under the hands, as a share of the longest hang seen. */
function hangDrop(b: Body, mem: Record<string, number>) {
  const h = (b.s.sh.y - b.s.wr.y) / b.T;
  mem.h0 = clamp(Math.max(mem.h0 ?? 0.9, h), 0.9, 1.6);
  return { h, h0: mem.h0, share: (mem.h0 - h) / mem.h0 };
}

const pullup: Spec = {
  need: ['sh', 'wr', 'hip'], short: 'Chin over the bar', minTravel: 0.4, lockout: 'Lock your arms out',
  measure(b, mem) {
    const { sh, wr, hip } = b.s;
    const { share } = hangDrop(b, mem);
    const ok = wr.y < sh.y + 0.15 * b.T && hip.y > sh.y;
    const faults = [
      ...fault(share > 0.55 && b.nose.y > wr.y + 0.05 * b.T, 'Chin over the bar', [0]),
      ...fault(Math.abs(hip.x - wr.x) > 0.45 * b.T, 'Stop swinging', HIPS),
    ];
    return { ok, depth: share / 0.72, travel: hip.y / b.T, anchor: wr, faults };
  },
};

function hang(): Spec {
  return {
    need: ['sh', 'el', 'wr'], short: 'Pull your shoulders down more', minTravel: 0.07,
    measure(b, mem) {
      const { sh, wr, hip } = b.s;
      const { share } = hangDrop(b, mem);
      const ok = wr.y < b.nose.y - 0.1 * b.T && hip.y > sh.y;
      // a straight-arm scap pull barely moves the elbows: follow how far hips and head rise towards the hands
      let depth = share / 0.15;
      if (ok) {
        const v = ((b.l.hip.y + b.r.hip.y) / 2 + b.nose.y - b.l.wr.y - b.r.wr.y) / b.T / 2;
        mem.v = mem.v === undefined ? v : mem.v + (v - mem.v) * 0.5;
        mem.v0 = mem.v0 === undefined ? mem.v : mem.v0 + (mem.v - mem.v0) * (mem.v > mem.v0 ? 0.03 : 0.002);
        depth = (mem.v0 - mem.v) / 0.14;
      }
      return { ok, depth, travel: hip.y / b.T, anchor: wr, faults: fault(elbow(b.l) < 140 && elbow(b.r) < 140, 'Keep your arms straight', ELBOWS) };
    },
  };
}

function row(ex: Exercise): Spec {
  const pack = ex.id === 'row-backpack';
  return {
    need: ['sh', 'el', 'wr', 'hip'], short: pack ? 'Pull higher' : 'Pull your chest higher', minTravel: 0.25, lockout: 'Lock your arms out',
    measure(b) {
      const { sh, wr, hip, an } = b.s;
      const depth = (165 - elbow(b.s)) / 75;
      if (pack) {
        const ok = sh.y < hip.y && fromVertical(sh, hip) > 25 && wr.y > sh.y;
        return { ok, depth, travel: (wr.y - sh.y) / b.T, anchor: hip };
      }
      const ok = wr.y < sh.y - 0.2 * b.T && fromHorizontal(sh, hip) < 55;
      return { ok, depth, travel: (sh.y - wr.y) / b.T, anchor: wr, faults: lineFaults(b, an) };
    },
  };
}

function squat(ex: Exercise): Spec {
  const front = ex.camera?.view === 'front';
  return {
    need: ['sh', 'hip', 'kn', 'an'], short: 'Go lower', minTravel: 0.18,
    measure(b) {
      const { sh, hip, heel, toe } = b.s;
      // height is measured from the foot that is standing, so lifting a leg is not going down
      const stand = Math.abs(b.l.an.y - b.r.an.y) < 0.15 * b.L ? b.s : b.l.an.y > b.r.an.y ? b.l : b.r;
      const { kn, an } = stand;
      const hh = (an.y - hip.y) / b.L;
      const ok = sh.y < hip.y && fromVertical(sh, hip) < 70 && an.y - kn.y > 0.2 * b.L && hh > 0.15;
      const depth = (0.95 - hh) / 0.36;
      const low = depth > 0.5;
      const faults = [
        ...fault(fromVertical(sh, hip) > 52, 'Chest up', SHOULDERS),
        ...fault(!front && (toe.y - heel.y) / b.L > 0.07, 'Keep heels down', HEELS),
        ...fault(front && ex.id !== 'cossack' && low && Math.abs(b.l.kn.x - b.r.kn.x) < 0.8 * Math.abs(b.l.an.x - b.r.an.x), 'Knees out', KNEES),
      ];
      return { ok, depth, travel: hh, anchor: an, faults };
    },
  };
}

const lunge: Spec = {
  need: ['sh', 'hip', 'kn', 'an'], short: 'Go lower', minTravel: 0.14,
  measure(b, mem) {
    const low = Math.max(b.l.an.y, b.r.an.y);
    const hh = (low - b.s.hip.y) / b.L;
    // read the leg that carries the weight, the one with the lower ankle: the back leg never straightens
    const front = b.l.an.y >= b.r.an.y ? b.l : b.r;
    // feet together is a squat, not a lunge
    const split = there(mem, dist(b.l.an, b.r.an) / b.L, 0.35);
    return {
      ok: upright(b, 55) && hh > 0.3,
      depth: partly((150 - knee(front)) / 55, split),
      short: split ? undefined : 'Step one foot further back',
      travel: hh,
      faults: fault(fromVertical(b.s.sh, b.s.hip) > 30, 'Chest up', SHOULDERS),
    };
  },
};

const hinge: Spec = {
  need: ['sh', 'hip', 'kn', 'an'], short: 'Push your hips further back', minTravel: 0.35,
  measure(b) {
    const { ear, sh, hip, an } = b.s;
    const depth = (170 - hipAngle(b.s)) / 70;
    const ok = knee(b.s) > 125 && (an.y - hip.y) / b.L > 0.75 && sh.y < hip.y + 0.35 * b.T;
    // Back rounding is not visible with 33 points; a dropped head against the torso line is the proxy.
    const faults = [
      ...fault(depth > 0.4 && angle(hip, sh, ear) < 140, 'Straighten your back', SHOULDERS),
      ...fault(knee(b.s) < 140, 'Keep your legs longer', KNEES),
    ];
    return { ok, depth, travel: (sh.y - hip.y) / b.T, anchor: an, faults };
  },
};

const bridge: Spec = {
  need: ['sh', 'hip', 'kn', 'an'], short: 'Lift your hips higher', minTravel: 0.18,
  measure(b, mem) {
    const { sh, hip, kn, an } = b.s;
    const ok = fromHorizontal(sh, hip) < 50 && Math.abs(sh.y - an.y) < 0.7 * b.T && kn.y < an.y - 0.25 * b.T && knee(b.s) < 140;
    let open = hipAngle(b.s);
    // past straight the angle folds back, so read it as more than 180
    if (((hip.x - sh.x) * (kn.y - hip.y) - (hip.y - sh.y) * (kn.x - hip.x)) * (hip.x - sh.x) > 0) open = 360 - open;
    // learn how open the hips are lying down: it depends on where the feet are
    if (ok && fromHorizontal(sh, hip) < 10) { const v = clamp(open, 125, 150); mem.base = mem.base === undefined ? v : mem.base + (v - mem.base) * (v < mem.base ? 0.2 : 0.005); }
    const base = mem.base ?? 125;
    return { ok, depth: (open - base) / Math.max(35, 170 - base), travel: (sh.y - hip.y) / b.T, anchor: sh };
  },
};

const calf: Spec = {
  need: ['hip', 'an', 'toe'], short: 'Rise higher', minTravel: 0.1,
  measure(b, mem) {
    const r = (b.l.toe.y - b.l.an.y + b.r.toe.y - b.r.an.y + b.l.toe.y - b.l.heel.y + b.r.toe.y - b.r.heel.y) / 4 / b.L;
    mem.n = (mem.n ?? 0) + 1;
    mem.r0 ??= r;
    mem.r0 += (r - mem.r0) * (mem.n < 12 ? 1 / mem.n : r < mem.r0 ? 0.08 : 0.002);
    const depth = (r - mem.r0) / 0.085;
    return { ok: standing(b) && knee(b.s) > 150, depth, travel: depth * 0.2 };
  },
};

function situp(ex: Exercise): Spec {
  const range = ex.id === 'crunch' ? 32 : 50;
  return {
    need: ['sh', 'hip', 'kn'], short: 'Come up higher', minTravel: 0.22,
    measure(b) {
      const { sh, hip, kn, an } = b.s;
      const ok = kn.y < hip.y - 0.2 * b.T && Math.abs(hip.y - an.y) < 0.8 * b.T && sh.y < hip.y + 0.3 * b.T;
      return { ok, depth: (130 - hipAngle(b.s)) / range, travel: (hip.y - sh.y) / b.T, anchor: hip };
    },
  };
}

function legraise(ex: Exercise): Spec {
  const hanging = ex.id === 'hanging-leg-raise', flag = ex.id === 'dragon-flag';
  return {
    need: ['sh', 'hip', 'an'], short: flag ? 'Lower further' : 'Lift your legs higher', minTravel: 0.3,
    measure(b) {
      const { sh, hip, an, wr } = b.s;
      if (flag) {
        const elev = (Math.atan2(sh.y - an.y, Math.abs(an.x - sh.x)) * 180) / Math.PI;
        return { ok: sh.y > an.y - 0.2 * b.T, depth: (75 - elev) / 55, travel: (sh.y - an.y) / b.L, anchor: sh, faults: fault(angle(sh, hip, an) < 150, 'Keep your body straight', HIPS) };
      }
      const ok = hanging ? wr.y < b.nose.y && upright(b, 40) : fromHorizontal(sh, hip) < 35;
      return { ok, depth: (170 - angle(sh, hip, an)) / 70, travel: (hip.y - an.y) / b.L, anchor: sh, faults: fault(knee(b.s) < 145, 'Keep your legs straight', KNEES) };
    },
  };
}

const plank: Spec = {
  need: ['sh', 'el', 'hip', 'an'], short: '',
  measure(b) {
    const { sh, el, wr, an } = b.s;
    const ok = fromHorizontal(sh, an) < 30 && Math.max(el.y, wr.y) - sh.y > 0.3 * b.T;
    const faults = lineFaults(b, an);
    if (!faults.length && kneeDown(b)) faults.push({ msg: 'Knees off the floor', joints: KNEES });
    return { ok, depth: 0, faults: [...faults, ...fault(knee(b.s) < 145, 'Straighten your legs', KNEES)] };
  },
};

const sideplank: Spec = {
  need: ['sh', 'hip', 'an'], short: '',
  measure(b) {
    const { sh, hip, an } = b.s;
    const low = Math.max(b.l.wr.y, b.r.wr.y, b.l.el.y, b.r.el.y);
    const d = belowLine(sh, hip, an) / b.T;
    const ok = fromHorizontal(sh, an) < 45 && low - sh.y > 0.3 * b.T;
    return { ok, depth: 0, faults: [...fault(d > 0.18, 'Lift your hips', HIPS), ...fault(d < -0.35, 'Hips too high', HIPS)] };
  },
};

const hollow: Spec = {
  need: ['sh', 'hip', 'an'], short: '',
  measure(b) {
    const { sh, hip, an } = b.s;
    const ok = fromHorizontal(sh, an) < 30 && hip.y - sh.y > -0.1 * b.T && hip.y - an.y > -0.1 * b.T && angle(sh, hip, an) > 120;
    return { ok, depth: 0, faults: [...fault(hip.y - sh.y < 0.1 * b.T, 'Lift your shoulders', SHOULDERS), ...fault(hip.y - an.y < 0.1 * b.T, 'Lift your heels', HEELS)] };
  },
};

const wallsit: Spec = {
  need: ['sh', 'hip', 'kn', 'an'], short: '',
  measure(b) {
    const k = knee(b.s);
    // both feet down and the hips well off the floor: not a lifted knee, not sitting on the ground
    const ok = upright(b, 30) && k < 135 && b.s.an.y - b.s.kn.y > 0.25 * b.L
      && Math.abs(b.l.an.y - b.r.an.y) < 0.25 * b.L && b.s.an.y - b.s.hip.y > 0.3 * b.L;
    return { ok, depth: 0, faults: [...fault(k > 115, 'Go lower', KNEES), ...fault(k < 65, 'Come up a little', KNEES)] };
  },
};

function superman(ex: Exercise): Spec {
  const hold = ex.mode === 'hold';
  return {
    need: ['sh', 'hip', 'an'], short: 'Lift higher', minTravel: 0.18,
    measure(b) {
      const { sh, hip, an } = b.s;
      const lift = (hip.y - sh.y + hip.y - an.y) / 2 / b.T;
      const ok = fromHorizontal(sh, hip) < 40 && fromHorizontal(hip, an) < 35 && knee(b.s) > 135;
      return { ok, depth: lift / 0.3, travel: lift, anchor: hip, faults: hold ? fault(lift < 0.16, 'Lift higher', [...SHOULDERS, ...FEET]) : [] };
    },
  };
}

const jack: Spec = {
  need: ['sh', 'wr', 'hip', 'an'], short: 'Arms all the way up, feet wide', minRepMs: 450,
  measure(b, mem) {
    const arm = clamp(((b.s.sh.y - b.s.wr.y) / b.T + 0.9) / 1.7);
    const legs = clamp((Math.abs(b.l.an.x - b.r.an.x) / b.T - 0.5) / 0.6);
    return { ok: upright(b, 25), depth: partly((arm + legs) / 2 / 0.92, there(mem, Math.min(arm, legs), 0.35)) };
  },
};

/**
 * Knees taking turns, judged by the clock so it works at any frame rate. `l` and `r` are small when that knee is up.
 * True while both sides have had their turn lately and something moved in the last second.
 */
function alternating(mem: Record<string, number>, t: number, l: number, r: number, up: number, down: number): boolean {
  const lifted = l < up && r > down ? 1 : r < up && l > down ? 2 : 0;
  if (lifted && lifted !== mem.side) { mem.side = lifted; mem[lifted === 1 ? 'l' : 'r'] = mem.at = t; mem.isUp = 1; }
  else if (mem.side) {
    // the lifted knee coming down, or going up again, is movement too
    const v = mem.side === 1 ? l : r;
    if (mem.isUp ? v > down : v < up) { mem.isUp = mem.isUp ? 0 : 1; mem.at = t; }
  }
  if (mem.l === undefined || mem.r === undefined) return false;
  // a slow marcher is given a little longer between moves: 1 s when brisk, 1.5 s at most
  return t - mem.at! < clamp(0.7 * Math.abs(mem.l - mem.r), 1000, 1500) && t - mem.l < 5000 && t - mem.r < 5000;
}

const highknee: Spec = {
  need: ['sh', 'hip', 'kn', 'an'], short: '',
  measure(b, mem) {
    const height = (s: Side) => (s.kn.y - s.hip.y) / b.L;
    const moving = alternating(mem, b.t, height(b.l), height(b.r), 0.33, 0.4);
    return { ok: upright(b, 30), depth: 0, faults: fault(!moving, 'Lift your knees, one then the other', KNEES) };
  },
};

const climber: Spec = {
  need: ['sh', 'wr', 'hip', 'kn'], short: '',
  measure(b, mem) {
    const ok = fromHorizontal(b.s.sh, b.s.hip) < 45 && b.s.wr.y - b.s.sh.y > 0.35 * b.T;
    const moving = alternating(mem, b.t, hipAngle(b.l), hipAngle(b.r), 120, 135);
    return { ok, depth: 0, faults: fault(!moving, 'Drive your knees in', KNEES) };
  },
};

const burpee: Spec = {
  need: ['sh', 'hip', 'an'], short: 'Get all the way down', minTravel: 0.4, minRepMs: 900,
  measure(b, mem) {
    const h = (b.s.an.y - b.s.sh.y) / (b.T + b.L);
    // without the plank at the bottom it is a squat or a bow
    return { ok: true, depth: partly((0.92 - h) / 0.55, there(mem, fromVertical(b.s.sh, b.s.an), 50)), travel: h };
  },
};

const wallangel: Spec = {
  need: ['sh', 'el', 'wr', 'hip'], short: 'Reach higher', minTravel: 0.3,
  measure(b) {
    const h = (b.s.sh.y - b.s.wr.y) / b.T;
    return { ok: upright(b, 25) && h > -0.1 && b.l.el.y < b.l.sh.y + 0.6 * b.T, depth: (h - 0.3) / 0.7, travel: h, anchor: b.s.hip };
  },
};

const birddog: Spec = {
  need: ['sh', 'wr', 'hip', 'an'], short: 'Reach long, arm and leg level',
  measure(b, mem) {
    const fromDown = (a: P, c: P) => (Math.atan2(Math.abs(c.x - a.x), c.y - a.y) * 180) / Math.PI;
    const arm = clamp(Math.max(fromDown(b.l.sh, b.l.wr), fromDown(b.r.sh, b.r.wr)) / 78);
    const leg = clamp((Math.max(fromDown(b.l.hip, b.l.an), fromDown(b.r.hip, b.r.an)) - 45) / 38);
    const hip = mid(b.l.hip, b.r.hip);
    const ok = fromHorizontal(b.s.sh, hip) < 30 && dist(b.s.sh, hip) > 0.5 * b.T;
    return { ok, depth: partly((arm + leg) / 2, there(mem, Math.min(arm, leg), 0.35)) };
  },
};

export function specFor(ex: Exercise): Spec {
  const d: Detector = ex.camera?.detector ?? 'squat';
  // head lifts never come here: they have their own coach (neck.ts)
  const table: Record<Exclude<Detector, 'necklift'>, () => Spec> = {
    pushup: () => pushup(ex), pike: () => pike(ex), dip: () => dip, pullup: () => pullup, row: () => row(ex), hang,
    squat: () => squat(ex), lunge: () => lunge, hinge: () => hinge, bridge: () => bridge, calf: () => calf,
    situp: () => situp(ex), legraise: () => legraise(ex), plank: () => plank, sideplank: () => sideplank,
    hollow: () => hollow, wallsit: () => wallsit, superman: () => superman(ex), jack: () => jack,
    highknee: () => highknee, climber: () => climber, burpee: () => burpee, wallangel: () => wallangel, birddog: () => birddog,
  };
  return table[d as Exclude<Detector, 'necklift'>]();
}
