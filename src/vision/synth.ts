/**
 * Synthetic 33 point skeleton doing each movement, built from joint angles and two-bone IK.
 * World units are torso lengths, y up, the person faces +x in side view. Used by tests and the demo.
 */
import type { Detector, Landmark, PoseFrame } from '../types';
import type { P } from './geometry';
import { clamp, LM, SIDE_IDX } from './geometry';

export interface SynthOpts {
  reps?: number; seconds?: number; fps?: number; noise?: number; rom?: number; fault?: string; mirror?: boolean;
  tilt?: number; scale?: number; dropout?: number; cheat?: boolean; seed?: number; repMs?: number;
  /** exercise id, for movements that look different from their detector's usual one */
  variant?: string;
  /** head lifts: after the practice the head rests this share of a lift higher than it began */
  rest?: number;
}

type Limb = { el: P; wr: P; kn: P; an: P; heel: P; toe: P };
interface Pose { sh: P; hip: P; head: P; l: Limb; r: Limb; front?: boolean; nose?: P }

const UA = 0.62, FA = 0.56, TH = 0.85, SN = 0.82;
const pt = (x: number, y: number): P => ({ x, y });
const add = (a: P, b: P) => pt(a.x + b.x, a.y + b.y);
/** 0 deg = +x, 90 = up */
const dir = (deg: number, len: number) => pt(len * Math.cos((deg * Math.PI) / 180), len * Math.sin((deg * Math.PI) / 180));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const span = (a: number, b: number, deg: number) => Math.sqrt(a * a + b * b - 2 * a * b * Math.cos((deg * Math.PI) / 180));

/** Middle joint of a two-bone limb from a to c; side picks which way it bends. */
function ik(a: P, c: P, l1: number, l2: number, side: 1 | -1): P {
  const dx = c.x - a.x, dy = c.y - a.y;
  const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const base = Math.atan2(dy, dx);
  const off = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) * side;
  return pt(a.x + l1 * Math.cos(base + off), a.y + l1 * Math.sin(base + off));
}

const flatFoot = (an: P) => ({ heel: pt(an.x - 0.08, an.y - 0.1), toe: pt(an.x + 0.3, an.y - 0.12) });
const limb = (sh: P, wr: P, hip: P, an: P, elSide: 1 | -1, knSide: 1 | -1 = 1): Limb => ({
  el: ik(sh, wr, UA, FA, elSide), wr, kn: ik(hip, an, TH, SN, knSide), an, ...flatFoot(an),
});
const sidePose = (sh: P, hip: P, l: Limb, r: Limb = l, head?: P): Pose => {
  const ux = sh.x - hip.x, uy = sh.y - hip.y, n = Math.hypot(ux, uy) || 1;
  return { sh, hip, head: head ?? add(sh, pt((ux / n) * 0.35, (uy / n) * 0.35)), l, r };
};

interface Ctx { p: number; k: number; fault: string }

/** Plank-like body: straight from the feet end up to the shoulders. */
function proneBody(sh: P, feet: P, fault: string) {
  const hip = pt(lerp(sh.x, feet.x, 0.4), lerp(sh.y, feet.y, 0.4) + (fault === 'sag' ? -0.34 : fault === 'high' ? 0.45 : 0));
  return { hip, kn: pt(lerp(hip.x, feet.x, 0.52), lerp(hip.y, feet.y, 0.52)) };
}

function prone(sh: P, wr: P, feet: P, fault: string): Pose {
  const { hip, kn } = proneBody(sh, feet, fault);
  const l: Limb = { el: ik(sh, wr, UA, FA, 1), wr, kn, an: feet, heel: add(feet, pt(-0.1, 0.1)), toe: add(feet, pt(0.02, -0.14)) };
  return sidePose(sh, hip, l);
}

function standingSide(o: { hipY?: number; hipX?: number; lean?: number; wr?: P; an?: P } = {}): Pose {
  const an = o.an ?? pt(0, 0.12);
  const hip = pt(o.hipX ?? 0, o.hipY ?? 1.77);
  const sh = add(hip, dir(90 - (o.lean ?? 3), 1));
  return sidePose(sh, hip, limb(sh, o.wr ?? add(sh, pt(0.05, -1.14)), hip, an, -1));
}

function frontPose(o: { hipY: number; wr: P; feet: number; elSide?: 1 | -1; kneeL?: number; kneeR?: number }): Pose {
  const hip = pt(0, o.hipY), sh = pt(0, o.hipY + 1);
  const leg = (s: 1 | -1, lift: number) => {
    const h = pt(s * 0.2, o.hipY);
    const an = pt(s * o.feet, 0.12 + lift * 0.9);
    const kn = pt(lerp(h.x, an.x, 0.5), lerp(o.hipY - TH, o.hipY - 0.05, lift));
    return { kn, an, heel: add(an, pt(0, -0.1)), toe: add(an, pt(s * 0.08, -0.12)) };
  };
  const arm = (s: 1 | -1) => {
    const shoulder = pt(s * 0.37, sh.y), wr = pt(s * o.wr.x, o.wr.y);
    return { el: ik(shoulder, wr, UA, FA, (s * (o.elSide ?? -1)) as 1 | -1), wr };
  };
  return { sh, hip, head: pt(0, sh.y + 0.35), l: { ...arm(1), ...leg(1, o.kneeL ?? 0) }, r: { ...arm(-1), ...leg(-1, o.kneeR ?? 0) }, front: true };
}

/**
 * Lying (or leaning back at `lean` degrees), knees bent, hands on the tummy. `p` is how far the head is up:
 * it turns about the base of the neck and the chin comes in, a few centimetres in all. The faults are the ways
 * of not doing it: the whole chest comes up, a shrug, hands on the head, chin poking out, no chin tuck, lifting
 * far too high, only nodding with the head still resting, or resting with the face turned to the phone and then
 * turning it back up, which moves the nose and ear without lifting anything.
 */
function headLift(p: number, fault: string, lean: number): Pose {
  const hip = pt(0, 0.15), up = 180 - lean;
  const trunk = up - (fault === 'situp' ? 32 * p : 0);
  const sh = add(add(hip, dir(trunk, 1)), dir(up, fault === 'shrug' ? 0.13 * p : 0));
  const turn = (fault === 'high' ? 36 : fault === 'nod' || fault === 'roll' ? 0 : fault === 'shrug' || fault === 'situp' ? 3 : 12.5) * p;
  const tuck = (fault === 'chin' ? -16 : fault === 'notuck' ? 0 : fault === 'roll' ? 10 : 14) * p;
  // turned 30 degrees towards the camera the near ear is lower and the nose a little lower than face up
  const rolled = fault === 'roll' ? 1 - p : 0;
  const low = (q: P, by: number) => add(q, dir(trunk - 90, -by * rolled));
  const ear = low(add(sh, dir(trunk - 8 - turn, 0.33)), 0.075);
  const nose = low(add(add(sh, dir(trunk - 8 - turn, 0.33)), dir(trunk - 98.5 - turn - tuck, 0.2)), 0.027);
  const held = fault === 'hands' && p > 0;
  const wr = held ? add(ear, pt(0.04, -0.05)) : add(add(hip, dir(up, 0.38)), dir(up - 90, 0.16));
  const an = pt(1.05, 0.12);
  const arm: Limb = { el: held ? add(ear, pt(0.02, 0.07)) : add(hip, dir(up, 0.7)), wr, kn: ik(hip, an, TH, SN, 1), an, ...flatFoot(an) };
  return { ...sidePose(sh, hip, arm, arm, ear), nose };
}

/* A person following the coach: still, a practice lift, head down, then the set. Times in ms. */
const NECK_PRACTICE = 8000, NECK_WORK = 14500, NECK_REP = 7000;
const ease = (a: number, b: number, v: number) => (1 - Math.cos(Math.PI * clamp((v - a) / (b - a)))) / 2;

/** How far the head is up at `ms`: the practice lift, then one long hold or slow reps. */
function neckAt(ms: number, hold: boolean, reps: number, fault: string): number {
  if (ms < NECK_WORK) return ease(NECK_PRACTICE, NECK_PRACTICE + 800, ms) * (1 - ease(NECK_PRACTICE + 3300, NECK_PRACTICE + 4100, ms));
  const u = ms - NECK_WORK;
  if (hold) return ease(0, 800, u);
  const len = fault === 'fast' ? 2400 : NECK_REP, k = Math.floor(u / len);
  if (k >= reps) return 0;
  const v = u - k * len;
  return fault === 'fast' ? ease(0, 300, v) * (1 - ease(900, 1200, v)) : ease(0, 1000, v) * (1 - ease(4000, 5500, v));
}

const BUILD: Record<Detector, (c: Ctx) => Pose> = {
  necklift: ({ p, fault }) => headLift(p, fault, 0),
  pushup: ({ p, fault }) => {
    const e = lerp(170, 78, p), feet = pt(-2.2, 0.15);
    const h = span(UA, FA, e);
    return prone(pt(0.28 - 0.0 * p, h), pt(0.3, 0), feet, fault);
  },
  pike: ({ p }) => {
    const h = span(UA, FA, lerp(170, 78, p));
    const sh = pt(0.2, h), wr = pt(0.45, 0), hip = pt(-0.45, h + 0.75), an = pt(-1.3, 0.12);
    return sidePose(sh, hip, limb(sh, wr, hip, an, 1), undefined, pt(0.4, h - 0.2));
  },
  dip: ({ p }) => {
    const h = span(UA, FA, lerp(170, 82, p));
    const wr = pt(-0.15, 0.9), sh = pt(-0.1, 0.9 + h), hip = pt(0.02, sh.y - 1);
    return sidePose(sh, hip, limb(sh, wr, hip, pt(1.35, 0.12), -1));
  },
  pullup: ({ p, fault }) => {
    const h = lerp(1.1, 0.16, p), barY = 3.9, sway = fault === 'swing' ? 0.7 : 0;
    const po = frontPose({ hipY: barY - h - 1, wr: pt(0.55, barY), feet: 0.15, elSide: -1 });
    if (sway) for (const q of [po.hip, po.sh, po.head]) q.x += sway * p;
    return po;
  },
  row: ({ p, fault }) => {
    const h = span(UA, FA, lerp(170, 80, p));
    const wr = pt(0.1, 1.45), sh = pt(0, 1.45 - h), an = pt(-2.1, 0.12);
    const { hip, kn } = proneBody(sh, an, fault);
    return sidePose(sh, hip, { el: ik(sh, wr, UA, FA, -1), wr, kn, an, ...flatFoot(an) });
  },
  hang: ({ p }) => {
    const h = lerp(1.15, 0.97, p), barY = 3.9;
    return frontPose({ hipY: barY - h - 1, wr: pt(0.45, barY), feet: 0.15, elSide: -1 });
  },
  squat: ({ p, fault }) => {
    const hipY = lerp(1.77, 0.93, p);
    const po = standingSide({ hipY, hipX: -0.55 * p, lean: fault === 'chest' ? lerp(3, 70, p) : lerp(3, 36, p) });
    po.l.wr = add(po.sh, pt(1.0, -0.3)); po.l.el = ik(po.sh, po.l.wr, UA, FA, -1);
    if (fault === 'heels') { po.l.heel.y += 0.28 * p; po.l.an.y += 0.14 * p; }
    return po;
  },
  lunge: ({ p, fault }) => {
    const hip = pt(0, lerp(1.62, 0.98, p)), sh = add(hip, dir(fault === 'chest' ? lerp(87, 45, p) : 87, 1));
    const wr = add(sh, pt(0.05, -1.14));
    return sidePose(sh, hip, limb(sh, wr, hip, pt(0.62, 0.12), -1), limb(sh, wr, hip, pt(-0.75, 0.2), -1, -1));
  },
  hinge: ({ p, fault }) => {
    const hip = pt(-0.45 * p, 1.74 - 0.08 * p), sh = add(hip, dir(lerp(87, 12, p), 1));
    const po = sidePose(sh, hip, limb(sh, add(sh, pt(0.02, -1.14)), hip, pt(0, 0.12), -1));
    if (fault === 'back') po.head = add(sh, dir(lerp(87, -70, p), 0.35));
    return po;
  },
  bridge: ({ p }) => {
    const sh = pt(-1, 0.15), an = pt(1.05, 0.12), hip = add(sh, dir(lerp(0, 34, p), 1));
    return sidePose(sh, hip, limb(sh, pt(0.1, 0.08), hip, an, 1), undefined, pt(-1.35, 0.15));
  },
  calf: ({ p }) => {
    const rise = 0.2 * p, an = pt(rise * 0.2, 0.15 + rise);
    const po = standingSide({ hipY: 1.8 + rise, an });
    po.l.toe = pt(0.3, 0.03); po.l.heel = pt(-0.08 + rise * 0.3, 0.04 + rise * 1.2);
    return po;
  },
  situp: ({ p }) => {
    const hip = pt(0, 0.12), an = pt(1.1, 0.12), kn = ik(hip, an, TH, SN, 1);
    const thigh = (Math.atan2(kn.y - hip.y, kn.x - hip.x) * 180) / Math.PI;
    const sh = add(hip, dir(thigh + lerp(133, 70, p), 1));
    return sidePose(sh, hip, limb(sh, add(sh, pt(0.45, -0.1)), hip, an, -1));
  },
  legraise: ({ p, fault }) => {
    const sh = pt(-1, 0.15), hip = pt(0, 0.12), a = lerp(3, 82, p);
    const kn = add(hip, dir(a, TH)), an = add(kn, dir(fault === 'knees' ? a - 60 * p : a, SN));
    return sidePose(sh, hip, { el: pt(-0.45, 0.06), wr: pt(0.1, 0.06), kn, an, ...flatFoot(an) }, undefined, pt(-1.35, 0.15));
  },
  plank: ({ fault }) => {
    const po = prone(pt(0.25, 0.65), pt(0.8, 0.05), pt(-2.2, 0.15), fault);
    po.l.el = pt(0.25, 0.05);
    return po;
  },
  sideplank: ({ fault }) => {
    const sh = pt(0.2, 1.0), feet = pt(-2.2, 0.12);
    const hip = pt(lerp(sh.x, feet.x, 0.4), lerp(sh.y, feet.y, 0.4) + (fault === 'sag' ? -0.36 : 0));
    const kn = pt(lerp(hip.x, feet.x, 0.5), lerp(hip.y, feet.y, 0.5));
    const low = { el: pt(0.22, 0.38), wr: pt(0.75, 0.36), kn, an: feet, ...flatFoot(feet) };
    return { ...sidePose(sh, hip, low, { ...low, el: pt(0.25, 1.62), wr: pt(0.27, 2.15) }), front: true };
  },
  hollow: ({ fault }) => {
    const hip = pt(0, 0.12), sh = add(hip, dir(fault === 'shoulders' ? 179 : 162, 1));
    const kn = add(hip, dir(16, TH)), an = add(kn, dir(16, SN));
    return sidePose(sh, hip, { el: add(sh, pt(-0.6, 0.12)), wr: add(sh, pt(-1.15, 0.2)), kn, an, ...flatFoot(an) });
  },
  wallsit: ({ fault }) => {
    const hipY = fault === 'high' ? 1.6 : 0.95;
    return standingSide({ hipY, lean: 2, an: pt(fault === 'high' ? 0.35 : 0.85, 0.12) });
  },
  superman: ({ p }) => {
    const hip = pt(0, 0.15), sh = add(hip, dir(lerp(1, 20, p), 1));
    const kn = add(hip, dir(lerp(180, 160, p), TH)), an = add(kn, dir(lerp(180, 160, p), SN));
    return sidePose(sh, hip, { el: add(sh, pt(0.6, 0.02)), wr: add(sh, pt(1.15, 0.05)), kn, an, ...flatFoot(an) });
  },
  jack: ({ p }) => {
    const hipY = 1.77, shY = hipY + 1, a = lerp(-84, 80, p);
    return frontPose({ hipY, wr: pt(0.37 + 1.15 * Math.cos((a * Math.PI) / 180), shY + 1.15 * Math.sin((a * Math.PI) / 180)), feet: lerp(0.18, 0.75, p) });
  },
  highknee: ({ p, k }) => frontPose({ hipY: 1.77, wr: pt(0.5, 1.7), feet: 0.2, kneeL: k % 2 ? 0 : p, kneeR: k % 2 ? p : 0 }),
  climber: ({ p, k }) => {
    const sh = pt(0.25, 1.1), wr = pt(0.3, 0), feet = pt(-2.0, 0.15);
    const po = prone(sh, wr, feet, '');
    const an = pt(lerp(feet.x, -0.55, p), lerp(feet.y, 0.25, p));
    const drive: Limb = { ...po.l, an, kn: ik(po.hip, an, TH, SN, 1), heel: add(an, pt(-0.1, 0.1)), toe: add(an, pt(0.05, -0.12)) };
    return k % 2 ? { ...po, r: drive } : { ...po, l: drive };
  },
  burpee: ({ p }) => {
    const hip = pt(lerp(0, -0.95, p), lerp(1.77, 0.55, p)), sh = add(hip, dir(lerp(87, 17, p), 1));
    const an = pt(lerp(0, -2.1, p), lerp(0.12, 0.2, p)), wr = pt(lerp(0.05, sh.x, p), lerp(sh.y - 1.14, 0, p));
    return sidePose(sh, hip, limb(sh, wr, hip, an, -1));
  },
  wallangel: ({ p }) => {
    const hipY = 1.77, shY = hipY + 1;
    return frontPose({ hipY, wr: pt(lerp(0.92, 0.55, p), shY + lerp(0.3, 1.12, p)), feet: 0.25, elSide: -1 });
  },
  birddog: ({ p, k }) => {
    const hip = pt(-0.5, 0.87), sh = pt(0.5, 0.95);
    const rest: Limb = { el: pt(0.5, 0.45), wr: pt(0.5, 0), kn: pt(-0.5, 0.05), an: pt(-1.3, 0.1), heel: pt(-1.35, 0.2), toe: pt(-1.4, 0.02) };
    const armDir = lerp(-90, 2, p), el = add(sh, dir(armDir, UA));
    const arm = { el, wr: add(el, dir(armDir, FA)) };
    const thigh = lerp(-90, -178, p), kn = add(hip, dir(thigh, TH)), an = add(kn, dir(lerp(-177, -180, p), SN));
    const leg = { kn, an, heel: add(an, pt(-0.1, 0.08)), toe: add(an, pt(-0.15, -0.1)) };
    const a: Limb = { ...rest, ...arm }, b: Limb = { ...rest, ...leg };
    return sidePose(sh, hip, k % 2 ? a : b, k % 2 ? b : a);
  },
};

/** Exercises whose shape differs from the rest of their detector family. */
const VARIANT: Record<string, (c: Ctx) => Pose> = {
  'neck-recline': ({ p, fault }) => headLift(p, fault, 45),
  'pushup-wall': ({ p }) => {
    const an = pt(0, 0.12), wr = pt(1.82, 2.66), x = wr.x - span(UA, FA, lerp(170, 78, p));
    const sh = pt(x, an.y + Math.sqrt(2.65 * 2.65 - x * x));
    const hip = pt(lerp(sh.x, an.x, 0.38), lerp(sh.y, an.y, 0.38));
    return sidePose(sh, hip, limb(sh, wr, hip, an, -1));
  },
  'row-backpack': ({ p }) => {
    const hip = pt(-0.3, 1.55), sh = add(hip, dir(38, 1)), wr = pt(sh.x - 0.05, sh.y - span(UA, FA, lerp(170, 80, p)));
    return sidePose(sh, hip, limb(sh, wr, hip, pt(0, 0.12), -1));
  },
  'hanging-leg-raise': ({ p }) => {
    const sh = pt(0, 2.8), hip = pt(0, 1.8), a = lerp(-88, 0, p), kn = add(hip, dir(a, TH)), an = add(kn, dir(a, SN)), wr = pt(0.05, 3.97);
    return sidePose(sh, hip, { el: ik(sh, wr, UA, FA, -1), wr, kn, an, ...flatFoot(an) });
  },
  'dragon-flag': ({ p }) => {
    const sh = pt(0, 0.2), a = lerp(75, 14, p), hip = add(sh, dir(a, 1)), kn = add(hip, dir(a, TH)), an = add(kn, dir(a, SN)), wr = pt(-0.7, 0.15);
    return sidePose(sh, hip, { el: ik(sh, wr, UA, FA, 1), wr, kn, an, ...flatFoot(an) }, undefined, pt(-0.35, 0.18));
  },
};

/** Fake form that must score nothing. */
function cheatPose(d: Detector, p: number): Pose {
  if (d === 'squat') {
    // sitting and kicking the legs out: knees bend, hips never move
    const hip = pt(0, 0.95), sh = pt(-0.05, 1.95), kn = pt(0.85, 0.95), an = add(kn, dir(lerp(-90, -10, p), SN));
    return sidePose(sh, hip, { el: pt(0.1, 1.35), wr: pt(0.5, 1.05), kn, an, ...flatFoot(an) });
  }
  if (d === 'pullup') {
    // standing with arms up, pulling the hands down
    return frontPose({ hipY: 1.77, wr: pt(0.55, lerp(3.87, 2.95, p)), feet: 0.2, elSide: -1 });
  }
  // standing, only the elbows bend
  const po = standingSide();
  po.l.el = add(po.sh, pt(0.02, -UA));
  po.l.wr = add(po.l.el, dir(lerp(-85, 45, p), FA));
  return po;
}

const HOLD: Detector[] = ['plank', 'sideplank', 'hollow', 'wallsit', 'highknee', 'climber'];
const ALT: Detector[] = ['highknee', 'climber'];

export function synthFrames(detector: Detector, o: SynthOpts = {}): PoseFrame[] {
  const fps = o.fps ?? 30, aspect = 4 / 3, noise = o.noise ?? 0, drop = o.dropout ?? 0;
  const fault = o.fault ?? '';
  const neck = detector === 'necklift';
  // which of the two a neck move is: by its name, else by what was asked for
  const neckHold = o.variant ? o.variant !== 'neck-lift' : o.seconds !== undefined && o.reps === undefined;
  // lying down, the person is filmed from closer than someone standing
  const scale = (neck ? 0.36 : 0.18) * (o.scale ?? 1);
  let seed = (o.seed ?? 7) >>> 0;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

  const still = (detector === 'hang' || detector === 'superman') && o.reps === undefined && o.seconds !== undefined;
  const isHold = still || HOLD.includes(detector), alt = ALT.includes(detector);
  const repMs = fault === 'fast' ? 850 : (o.repMs ?? (alt ? 800 : detector === 'burpee' ? 3200 : 2600));
  const rom = o.rom ?? (fault === 'shallow' || (fault === 'chin' && detector !== 'necklift') ? 0.65 : 1);
  const reps = o.reps ?? 5;
  const lead = isHold && !alt ? 0 : 1000;
  const total = neck ? NECK_WORK + (neckHold ? 800 + (o.seconds ?? 10) * 1000 + 500 : reps * (fault === 'fast' ? 2400 : NECK_REP) + 1500)
    : isHold ? (o.seconds ?? 10) * 1000 : reps * repMs + lead + 1200;

  const poseAt = (ms: number): Pose => {
    if (neck && !o.cheat) {
      // a fault shows in the set itself, never in the practice lift. A turned head is there from the start
      const bad = ms >= NECK_WORK || fault === 'roll' ? fault : '';
      const floor = ms > NECK_PRACTICE + 3500 ? o.rest ?? 0 : 0;
      const up = floor + (1 - floor) * neckAt(ms, neckHold, reps, fault) * (ms >= NECK_WORK ? rom : 1);
      return (VARIANT[o.variant ?? ''] ?? BUILD.necklift)({ p: up, k: 0, fault: bad });
    }
    let p = 0, k = 0;
    const u = (ms - lead) / repMs;
    if (u >= 0 && (isHold || u < reps)) {
      k = Math.floor(u);
      const s = (1 - Math.cos(2 * Math.PI * (u - k))) / 2;
      p = clamp((s - 0.04) / 0.9) * rom;
    }
    if (isHold && !alt) p = detector === 'superman' ? rom : 0;
    if (fault === 'lockout') p = 0.25 * Math.min(1, rom) + p * 0.75;
    if (o.cheat) return cheatPose(detector, p);
    // the lockout fault still starts from straight arms, then never returns to them
    if (fault === 'lockout' && ms < lead) p = 0;
    return (VARIANT[o.variant ?? ''] ?? BUILD[detector])({ p, k, fault });
  };

  // one fixed camera framing for the whole clip
  const all: P[] = [];
  for (let i = 0; i < 24; i++) {
    const q = poseAt((total * i) / 24 + (i % 2) * repMs * 0.5);
    all.push(q.head, q.hip, q.l.wr, q.r.wr, q.l.toe, q.r.toe, q.l.heel);
  }
  const mx = (Math.min(...all.map((a) => a.x)) + Math.max(...all.map((a) => a.x))) / 2;
  const my = (Math.min(...all.map((a) => a.y)) + Math.max(...all.map((a) => a.y))) / 2;
  const tilt = ((o.tilt ?? 0) * Math.PI) / 180;

  const frames: PoseFrame[] = [];
  const n = Math.round((total / 1000) * fps);
  for (let i = 0; i <= n; i++) {
    const ms = (i * 1000) / fps;
    const q = poseAt(ms);
    const lm: Landmark[] = [];
    const put = (idx: number, p: P, v: number, dx = 0) => {
      const x = (p.x + dx - mx) * scale, y = -(p.y - my) * scale;
      const rx = x * Math.cos(tilt) - y * Math.sin(tilt), ry = x * Math.sin(tilt) + y * Math.cos(tilt);
      let px = (aspect / 2 + rx) / aspect, py = 0.5 + ry;
      px += gauss() * noise; py += gauss() * noise;
      if (o.mirror) px = 1 - px;
      lm[idx] = { x: px, y: py, z: 0, v: drop && rnd() < drop ? 0.1 : v };
    };
    for (const s of ['l', 'r'] as const) {
      const limbs = q[s], ids = SIDE_IDX[s], near = s === 'l' || q.front;
      const dx = q.front ? 0 : s === 'l' ? 0 : -0.05;
      const sx = q.front ? (s === 'l' ? 1 : -1) * (detector === 'sideplank' ? 0.02 : 0.37) : dx;
      const hx = q.front ? (s === 'l' ? 1 : -1) * (detector === 'sideplank' ? 0.02 : 0.2) : dx;
      const v = near ? 0.97 : 0.75;
      put(ids.sh, q.sh, v, sx); put(ids.hip, q.hip, v, hx); put(ids.ear, q.head, v, sx * 0.3);
      for (const part of ['el', 'wr', 'kn', 'an', 'heel', 'toe'] as const) put(ids[part], limbs[part], v, dx);
    }
    put(LM.nose, q.nose ?? (q.front ? q.head : add(q.head, pt(0.16, -0.05))), 0.97);
    for (let j = 0; j < 33; j++) {
      if (!lm[j]) put(j, j < 11 ? q.head : j < 23 ? (j % 2 ? q.l.wr : q.r.wr) : q.hip, 0.6);
    }
    frames.push({ t: 1000 + ms, lm: drop && rnd() < drop / 5 ? [] : lm, aspect });
  }
  return frames;
}
