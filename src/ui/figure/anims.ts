import type { AnimKey } from '../../types';
import { add, LEN, mixSpec, solve, type Limb, type P, type Pose, type Spec, type View } from './pose';

export type Prop =
  | { k: 'wall'; x: number; side?: 1 | -1 }
  | { k: 'wallBack'; x0: number; x1: number; h: number }
  | { k: 'door'; x: number; h: number }
  | { k: 'chair'; x: number; w: number; h: number; back?: 1 | -1; soft?: boolean }
  | { k: 'table'; x0: number; x1: number; h: number }
  | { k: 'bar'; y: number; x0: number; x1: number }
  | { k: 'rig'; x: number; to: number; y: number }
  | { k: 'post'; x: number; y: number }
  | { k: 'backpack'; on: 'hands' }
  | { k: 'towel'; from: 'foot' | 'hands' };

export type Contact = 'handL' | 'handR' | 'footL' | 'footR' | 'toeL' | 'toeR';

export interface Anim {
  view: View;
  /** [time 0..1, pose]; the last pose eases back into the first. */
  keys: [number, Spec][];
  plant: Contact[];
  props: Prop[];
  /** Seconds for one loop. */
  dur: number;
}

const at = (x: number, y: number, b?: 1 | -1): Limb => ({ at: [x, y], b });
const fk = (u: number, l: number = u): Limb => ({ a: [u, l] });

/** Both sides the same. */
function sym(x: number, y: number, t: number, arm: Limb, leg: Limb, more: Partial<Spec> = {}): Spec {
  return { x, y, t, aL: arm, aR: arm, lL: leg, lR: leg, ...more };
}
const w = (s: Spec, more: Partial<Spec>): Spec => ({ ...s, ...more });

/** A normal rep: lower slowly, pause, rise faster, short rest. Phase 0.5 is the bottom. */
function rep(view: View, top: Spec, bottom: Spec, plant: Contact[], props: Prop[] = [], dur = 3.4): Anim {
  return { view, keys: [[0, top], [0.46, bottom], [0.58, bottom], [0.86, top]], plant, props, dur };
}
function hold(view: View, a: Spec, b: Spec, plant: Contact[], props: Prop[] = [], dur = 4): Anim {
  return { view, keys: [[0, a], [0.5, b]], plant, props, dur };
}
/** Left then right, returning to the middle each time. */
function alt(view: View, mid: Spec, l: Spec, r: Spec, plant: Contact[], props: Prop[] = [], dur = 4): Anim {
  return { view, keys: [[0, mid], [0.2, l], [0.3, l], [0.5, mid], [0.7, r], [0.8, r]], plant, props, dur };
}

const HANDS: Contact[] = ['handL', 'handR'];
const FEET: Contact[] = ['footL', 'footR'];
const ALL: Contact[] = [...HANDS, ...FEET];

/** Straight body from a pivot (ankle or knee) at a given angle. */
function line(pivot: P, lower: number, ang: number): { x: number; y: number; t: number; s: P } {
  const hip = add(pivot, ang, lower);
  return { x: hip[0], y: hip[1], t: ang, s: add(hip, ang, LEN.torso - 0.04) };
}
/** Angle that puts the shoulder at height sy. */
const angFor = (pivotY: number, lower: number, sy: number) => (Math.asin((sy - pivotY) / (lower + LEN.torso - 0.04)) * 180) / Math.PI;

/** Push-up with the feet at ankleY and hands at (hx, hy). Shoulder heights set the depth. */
function push(ankleY: number, syTop: number, syBot: number, hy = 0.045, handShift = 0): { top: Spec; bot: Spec } {
  const lower = 0.845;
  const mk = (sy: number, hx: number) => {
    const l = line([0, ankleY], lower, angFor(ankleY, lower, sy));
    const leg = at(0, ankleY);
    return sym(l.x, l.y, l.t, at(hx, hy), leg, { fL: -75, fR: -75, n: 8 });
  };
  const hx = line([0, ankleY], lower, angFor(ankleY, lower, syTop)).s[0] + 0.02 - handShift;
  return { top: mk(syTop, hx), bot: mk(syBot, hx) };
}

/** Upright-ish pose described by where the shoulders are. */
function fromShoulder(sx: number, sy: number, t: number): { x: number; y: number; t: number } {
  const hip = add([sx, sy], t + 180, LEN.torso - 0.04);
  return { x: hip[0], y: hip[1], t };
}

const FLOOR_FOOT = 0.07;
const stand = (x = 0, arm: Limb = fk(-92, -86)): Spec => sym(x, 0.915, 90, arm, at(x, FLOOR_FOOT));

/** Lying on the back, head to the left, hips at x = 0. */
const supine = (arm: Limb, leg: Limb, more: Partial<Spec> = {}): Spec => sym(0, 0.11, 180, arm, leg, more);

/** On the front, head to the right. */
const prone = (lift: number, arm: Limb, legAng: number, more: Partial<Spec> = {}): Spec =>
  sym(0, 0.11, lift, arm, fk(legAng), { fL: 180, fR: 180, ...more });

function hangSpec(sx: number, sy: number, grip: number, more: Partial<Spec> = {}): Spec {
  return {
    x: sx, y: sy - 0.48, t: 90,
    aL: at(-grip, 2.1), aR: at(grip, 2.1),
    lL: fk(-91, -93), lR: fk(-89, -87), fL: -100, fR: -80, ...more,
  };
}
const BAR: Prop[] = [{ k: 'bar', y: 2.13, x0: -0.72, x1: 0.72 }];

function build(): Record<AnimKey, Anim> {
  const std = push(0.12, 0.6, 0.23);

  /* wall and incline push-ups: ankles stay, the whole body tips toward the hands */
  const lean = (ay: number, ang: number, hand: P): Spec => {
    const l = line([0, ay], 0.845, ang);
    return sym(l.x, l.y, l.t, at(hand[0], hand[1]), at(0, ay), { fL: ay > 0.08 ? -30 : 0, fR: ay > 0.08 ? -30 : 0 });
  };
  const knee = (ang: number): Spec => {
    const l = line([0, 0.075], LEN.thigh, ang);
    return sym(l.x, l.y, l.t, at(0.9, 0.045), fk(ang + 180, 150), { n: 8, fL: 150, fR: 150 });
  };

  const diamond = push(0.12, 0.59, 0.22, 0.045, 0.1);
  const planche = push(0.12, 0.55, 0.24, 0.045, 0.22);
  const onearm = (s: Spec): Spec => ({ ...s, aR: fk(184, 176) });

  const pikeS = (ay: number, hip: P, t: number, hx: number): Spec =>
    sym(hip[0], hip[1], t, at(hx, 0.045), at(0, ay), { fL: -70, fR: -70, n: 10 });

  const hs = (sy: number): Spec => ({ ...sym(0, sy + 0.48, -90, at(-0.07, 0.045), fk(90), { fL: 180, fR: 180, n: -6 }) });

  const dipBar = (sy: number, t: number) => {
    const b = fromShoulder(t < 80 ? 0.1 : 0.0, sy, t);
    return sym(b.x, b.y, b.t, at(0.02, 1.02), fk(-85, -155), { fL: -100, fR: -100 });
  };
  const dipChairS = (sx: number, sy: number): Spec => {
    const b = fromShoulder(sx, sy, 92);
    return sym(b.x, b.y, b.t, at(0, 0.5), at(0.72, FLOOR_FOOT), { fL: 20, fR: 20 });
  };

  const row = (sy: number): Spec => {
    const a = angFor(0.085, 0.845, sy);
    const l = line([1.25, 0.085], 0.845, 180 - a);
    return sym(l.x, l.y, 180 - a, at(0.12, 0.73), at(1.25, 0.085), { fL: 75, fR: 75 });
  };

  const quad = (more: Partial<Spec> = {}): Spec =>
    sym(0, 0.5, 3, at(0.52, 0.045), fk(-90, 180), { fL: 180, fR: 180, ...more });

  const plankS = (sy: number): Spec => {
    const l = line([0, 0.12], 0.845, angFor(0.12, 0.845, sy));
    return sym(l.x, l.y, l.t, fk(-90, 0), at(0, 0.12), { fL: -75, fR: -75, n: 6 });
  };

  const squatTop = w(stand(), { aL: fk(-80, -60), aR: fk(-80, -60) });
  const squatBot = sym(-0.24, 0.47, 52, fk(-8, 4), at(0, FLOOR_FOOT), { n: 18 });
  const split = (y: number, t: number, backY: number, backX: number): Spec => ({
    x: 0, y, t, aL: fk(-95, -35), aR: fk(-95, -35),
    lL: at(0.34, FLOOR_FOOT), lR: at(backX, backY), fL: 0, fR: -65,
  });

  const bridgeS = (a: number, more: (a: number) => Partial<Spec>): Spec => {
    const sh: P = [-0.5, 0.11];
    const hip = add(sh, a, 0.5);
    return sym(hip[0], hip[1], 180 + a, fk(-1, -1), at(0.42, FLOOR_FOOT), { n: -a * 0.8, ...more(a) });
  };

  const inchStand = w(stand(), { fL: 0, fR: 0 });
  const inchFold = sym(-0.08, 0.89, -58, at(0.38, 0.045), at(0, 0.1), { n: 10 });
  const inchPlankL = line([0, 0.12], 0.845, angFor(0.12, 0.845, 0.58));
  const inchPlank = sym(inchPlankL.x, inchPlankL.y, inchPlankL.t, at(1.29, 0.045), at(0, 0.12), { fL: -75, fR: -75, n: 8 });
  const inchMid = sym(0.3, 0.8, -22, at(0.8, 0.045), at(0, 0.11), { fL: -40, fR: -40 });

  const burpFloor = sym(0.05, 0.45, 12, at(0.52, 0.045), at(0, 0.09), { fL: -20, fR: -20, n: 15 });
  const burpPlankL = line([-0.6, 0.12], 0.845, angFor(0.12, 0.845, 0.57));
  const burpPlank = sym(burpPlankL.x, burpPlankL.y, burpPlankL.t, at(0.52, 0.045), at(-0.6, 0.12), { fL: -75, fR: -75, n: 8 });
  const burpUp = sym(0.3, 1.1, 90, fk(78, 84), fk(-92, -92), { fL: -55, fR: -55 });
  const burpStand = w(stand(0.3), { fL: 0, fR: 0 });
  const burpLand = w(burpFloor, {});

  const climbBase = push(0.12, 0.6, 0.6).top;
  const climbHand = climbBase.aL;
  const climb = (l: P, r: P): Spec => w(climbBase, { aL: climbHand, aR: climbHand, lL: at(l[0], l[1]), lR: at(r[0], r[1]) });

  const tapBase = push(0.12, 0.6, 0.6).top;
  const tapSh = line([0, 0.12], 0.845, angFor(0.12, 0.845, 0.6)).s;
  const tap = at(tapSh[0] - 0.02, tapSh[1] - 0.14);

  const march = (up: number, lift: number): { a: Spec; b: Spec; mid: Spec } => {
    const mid = w(stand(0, fk(-90, -70)), { y: 0.915 });
    return {
      mid,
      a: w(mid, { y: 0.915 + lift, lL: fk(up, -95), aL: fk(-120, -60), aR: fk(-40, 45) }),
      b: w(mid, { y: 0.915 + lift, lR: fk(up, -95), aR: fk(-120, -60), aL: fk(-40, 45) }),
    };
  };
  const mch = march(-20, 0), hk = march(2, 0.05);

  const jackA: Spec = { x: 0, y: 0.915, t: 90, aL: fk(-101, -97), aR: fk(-79, -83), lL: at(-0.11, FLOOR_FOOT), lR: at(0.11, FLOOR_FOOT) };
  const jackB: Spec = { x: 0, y: 0.86, t: 90, aL: fk(122, 100), aR: fk(58, 80), lL: at(-0.44, FLOOR_FOOT), lR: at(0.44, FLOOR_FOOT) };
  const jackAir: Spec = { x: 0, y: 0.98, t: 90, aL: fk(180, 172), aR: fk(0, 8), lL: at(-0.27, 0.16), lR: at(0.27, 0.16) };

  const skate = (d: 1 | -1): Spec => {
    const stance = at(d * 0.42, FLOOR_FOOT);
    const trail = at(d * 0.68, 0.22, d === 1 ? -1 : 1);
    return {
      x: d * 0.28, y: 0.66, t: 90 - d * 16,
      aL: d === 1 ? fk(-130, -20) : fk(-150, -165), aR: d === 1 ? fk(-30, -15) : fk(-50, -160),
      lL: d === -1 ? stance : at(0.62, 0.24, 1), lR: d === 1 ? stance : at(-0.62, 0.24, -1),
      ...(trail ? {} : {}),
    };
  };
  const skateAir: Spec = { x: 0, y: 0.95, t: 90, aL: fk(-120, -90), aR: fk(-60, -90), lL: at(-0.25, 0.3), lR: at(0.25, 0.3) };

  const cos = (x: number, y: number, t: number): Spec => ({
    x, y, t, aL: at(x - 0.025, y + 0.31, -1), aR: at(x + 0.025, y + 0.31, 1),
    lL: at(-0.55, FLOOR_FOOT), lR: at(0.55, FLOOR_FOOT),
  });

  const circle = (i: number): Spec => {
    const dy = Math.sin((i / 6) * Math.PI * 2) * 16, dx = Math.cos((i / 6) * Math.PI * 2) * 7;
    return { x: 0, y: 0.915, t: 90, aL: fk(180 - dy, 180 - dy + dx), aR: fk(dy, dy - dx), lL: at(-0.14, FLOOR_FOOT), lR: at(0.14, FLOOR_FOOT) };
  };

  const archer = (x: number, y: number): Spec => ({
    x, y, t: 90, ts: 0.3, ls: 0.2, aL: at(-0.52, 0.045, -1), aR: at(0.52, 0.045, 1),
    lL: at(x - 0.1, Math.max(0.05, y - 0.14)), lR: at(x + 0.1, Math.max(0.05, y - 0.14)),
  });

  const angel = (u: number, f: number): Spec => ({
    x: 0, y: 0.915, t: 90, aL: fk(180 - u, 180 - f), aR: fk(u, f), lL: at(-0.13, FLOOR_FOOT), lR: at(0.13, FLOOR_FOOT),
  });
  const door = (sw: number, y: number): Spec => ({
    x: 0, y, t: 90, sw, aL: at(-0.45, 1.66, 1), aR: at(0.45, 1.66, -1), lL: at(-0.12, FLOOR_FOOT), lR: at(0.12, FLOOR_FOOT),
  });

  const sidePlankS = (sy: number, up: number): Spec => {
    const a = angFor(0.09, 0.845, sy);
    const l = line([-0.7, 0.09], 0.845, a);
    return { x: l.x, y: l.y, t: a, sw: 0.3, n: 4, aL: fk(up), aR: fk(-90, -8), lL: fk(a + 181), lR: fk(a + 179), fL: a - 90, fR: a - 90 };
  };

  const hipF = (th: number): Spec => {
    const hip = add([0, 0.075], th, LEN.thigh);
    return {
      x: hip[0], y: hip[1], t: 92, aL: fk(-100, -50), aR: fk(-100, -50),
      lL: at(0.55, FLOOR_FOOT), lR: fk(th + 180, 180), fL: 0, fR: 180,
    };
  };

  const seat = (t: number, c: number, n: number): Spec =>
    sym(0, 0.55, t, fk(t - 12, t + 135), at(0.44, FLOOR_FOOT), { c, n });

  const calf = (up: number): Spec => w(sym(up * 0.04, 0.915 + up * 0.09, 90, fk(-92, -86), at(up * 0.04, FLOOR_FOOT + up * 0.09)), {
    fL: -up * 38, fR: -up * 38,
  });

  const hipSingle = (k: number): Spec => ({
    x: -0.12 * k, y: 0.915 - 0.06 * k, t: 90 - 78 * k, n: 12 * k,
    aL: fk(-90, -87), aR: fk(-90, -87),
    lL: at(0, FLOOR_FOOT), lR: fk(-92 - 92 * k, -94 - 92 * k),
  });

  return {
    pushupWall: rep('side', lean(FLOOR_FOOT, 77, [0.86, 1.34]), lean(FLOOR_FOOT, 62, [0.86, 1.34]), ALL, [{ k: 'wall', x: 0.9 }]),
    pushupIncline: rep('side', lean(0.1, 59, [0.99, 0.765]), lean(0.1, 41, [0.99, 0.765]), ALL, [{ k: 'table', x0: 0.93, x1: 1.6, h: 0.72 }]),
    pushupKnee: rep('side', knee(33), knee(11), HANDS),
    pushup: rep('side', std.top, std.bot, ALL),
    pushupDecline: (() => { const p = push(0.56, 0.6, 0.25); return rep('side', p.top, p.bot, ALL, [{ k: 'chair', x: -0.08, w: 0.42, h: 0.48, back: -1 }]); })(),
    pushupDiamond: rep('side', diamond.top, diamond.bot, ALL),
    pushupArcher: alt('front', archer(0, 0.26), archer(-0.17, 0.08), archer(0.17, 0.08), HANDS, [], 4.6),
    pushupOneArm: rep('side', onearm(std.top), onearm(std.bot), ['handL', 'footL', 'footR'], [], 4),
    pseudoPlanche: rep('side', planche.top, planche.bot, ALL),
    pike: rep('side', pikeS(0.12, [0.43, 0.85], -34, 1.0), pikeS(0.12, [0.5, 0.83], -60, 1.0), ALL),
    pikeElevated: rep('side', pikeS(0.56, [0.66, 1.04], -74, 0.98), pikeS(0.56, [0.74, 0.86], -80, 0.98), ALL, [{ k: 'chair', x: -0.08, w: 0.42, h: 0.48, back: -1 }]),
    handstandPushup: rep('side', hs(0.6), hs(0.34), HANDS, [{ k: 'wall', x: 0.19 }], 4),
    dipChair: rep('side', dipChairS(0.02, 1.07), dipChairS(0.1, 0.76), ALL, [{ k: 'chair', x: -0.42, w: 0.46, h: 0.47, back: -1 }]),
    dip: rep('side', dipBar(1.6, 84), dipBar(1.27, 66), HANDS, [{ k: 'bar', y: 0.99, x0: -0.45, x1: 0.5 }]),

    hang: hold('front', hangSpec(0, 1.55, 0.27), hangSpec(0.03, 1.56, 0.27), HANDS, BAR),
    scapPull: rep('front', hangSpec(0, 1.54, 0.27, { n: 0 }), hangSpec(0, 1.65, 0.27), HANDS, BAR, 2.8),
    negativePullup: { view: 'front', keys: [[0, hangSpec(0, 2.06, 0.3)], [0.12, hangSpec(0, 2.06, 0.3)], [0.72, hangSpec(0, 1.55, 0.3)], [0.84, hangSpec(0, 1.55, 0.3)]], plant: HANDS, props: BAR, dur: 5 },
    pullup: rep('front', hangSpec(0, 1.55, 0.34), hangSpec(0, 2.07, 0.34), HANDS, BAR),
    chinup: rep('front', hangSpec(0, 1.55, 0.15), hangSpec(0, 2.06, 0.15), HANDS, BAR),
    archerPullup: alt('front', hangSpec(0, 1.63, 0.46), hangSpec(-0.2, 1.94, 0.46), hangSpec(0.2, 1.94, 0.46), HANDS, BAR, 4.8),
    rowTable: rep('side', row(0.2), row(0.55), ALL, [{ k: 'table', x0: -0.45, x1: 0.2, h: 0.76 }]),
    rowBackpack: rep('side',
      sym(-0.16, 0.82, 28, at(0.34, 0.46), at(0, FLOOR_FOOT), { n: 14 }),
      sym(-0.16, 0.82, 28, at(0.08, 0.87), at(0, FLOOR_FOOT), { n: 14 }), FEET, [{ k: 'backpack', on: 'hands' }], 2.8),
    towelCurl: rep('side', w(stand(0, fk(-94, -72)), {}), w(stand(0, fk(-100, 52)), {}), FEET, [{ k: 'towel', from: 'foot' }], 3),

    sitToStand: rep('side', w(stand(0.0, fk(-60, -20)), {}), sym(-0.33, 0.55, 68, fk(-20, 5), at(0, FLOOR_FOOT), { n: 10 }), FEET, [{ k: 'chair', x: -0.6, w: 0.44, h: 0.45, back: -1 }]),
    squat: rep('side', squatTop, squatBot, FEET),
    squatJump: { view: 'side', keys: [[0, squatTop], [0.34, squatBot], [0.44, squatBot], [0.62, sym(0.02, 1.14, 88, fk(-112, -100), fk(-92, -94), { fL: -60, fR: -60 })], [0.8, sym(-0.12, 0.74, 70, fk(-40, -20), at(0, FLOOR_FOOT))]], plant: [], props: [], dur: 2.4 },
    splitSquat: rep('side', split(0.8, 90, 0.13, -0.42), split(0.49, 85, 0.13, -0.42), ALL.slice(2)),
    bulgarian: rep('side', split(0.82, 86, 0.54, -0.5), split(0.52, 74, 0.54, -0.5), FEET, [{ k: 'chair', x: -0.82, w: 0.4, h: 0.47, back: -1 }]),
    lunge: rep('side',
      { x: 0.32, y: 0.915, t: 90, aL: fk(-95, -40), aR: fk(-95, -40), lL: at(0.34, FLOOR_FOOT), lR: at(0.28, FLOOR_FOOT), fR: 0 },
      split(0.49, 86, 0.13, -0.42), ['footL']),
    cossack: alt('front', cos(0, 0.74, 90), cos(-0.28, 0.44, 82), cos(0.28, 0.44, 98), FEET, [], 4.6),
    shrimp: rep('side',
      { x: 0, y: 0.915, t: 88, aL: fk(-50, -10), aR: fk(-112, -105), lL: at(0, FLOOR_FOOT), lR: fk(-102, -246) },
      { x: -0.15, y: 0.50, t: 64, n: 14, aL: fk(-5, 5), aR: fk(-140, -128), lL: at(0, FLOOR_FOOT), lR: fk(-101, -246) }, ['footL'], [], 4),
    pistol: rep('side',
      { x: 0, y: 0.915, t: 90, aL: fk(-40, -20), aR: fk(-40, -20), lL: at(0, FLOOR_FOOT), lR: fk(-62, -68) },
      { x: -0.27, y: 0.38, t: 52, n: 20, aL: fk(0, 5), aR: fk(0, 5), lL: at(0, FLOOR_FOOT), lR: fk(5, 3), fR: 55 }, ['footL'], [], 4),
    bridge: rep('side', bridgeS(1, () => ({})), bridgeS(32, () => ({})), ALL, [], 3),
    bridgeSingle: rep('side', bridgeS(1, () => ({ lR: fk(38) })), bridgeS(32, () => ({ lR: fk(34) })), ['footL', 'handL'], [], 3),
    hinge: rep('side', w(stand(0, fk(-88, -86)), {}), sym(-0.24, 0.83, 16, fk(-90, -88), at(0, FLOOR_FOOT), { n: 14 }), FEET, [{ k: 'backpack', on: 'hands' }]),
    hingeSingle: rep('side', hipSingle(0), hipSingle(1), ['footL'], [], 4),
    calfRaise: rep('side', calf(0), calf(1), [], [], 2.4),
    wallSit: hold('side',
      sym(0, 0.5, 90, fk(-62, -8), at(0.43, FLOOR_FOOT)),
      sym(0, 0.49, 90, fk(-60, -6), at(0.43, FLOOR_FOOT), { n: 4 }), FEET, [{ k: 'wall', x: -0.12, side: -1 }]),

    deadBug: alt('side',
      supine(fk(90), fk(92, 0), { fL: 90, fR: 90 }),
      supine(fk(90), fk(92, 0), { aR: fk(172), lL: fk(14, 12), fL: 90, fR: 90 }),
      supine(fk(90), fk(92, 0), { aL: fk(172), lR: fk(14, 12), fL: 90, fR: 90 }), [], [], 5),
    crunch: rep('side',
      supine(fk(45, 195), at(0.45, FLOOR_FOOT)),
      supine(fk(22, 172), at(0.45, FLOOR_FOOT), { t: 146, c: 0.07, n: -14 }), FEET, [], 2.8),
    plank: hold('side', plankS(0.355), plankS(0.375), ['footL', 'footR']),
    sidePlank: hold('front', sidePlankS(0.45, 90), sidePlankS(0.48, 94), ['footL', 'footR']),
    hollow: hold('side',
      supine(fk(158), fk(18), { t: 162, c: 0.06, n: -6 }),
      supine(fk(162), fk(14), { t: 164, c: 0.05, n: -6 }), [], [], 3),
    legRaise: rep('side', supine(fk(-1), fk(82)), supine(fk(-1), fk(8)), HANDS),
    hangingLegRaise: rep('side',
      sym(0, 1.08, 90, at(0.03, 2.1), fk(-88, -96), { fL: -30, fR: -30 }),
      sym(-0.1, 1.11, 101, at(0.03, 2.1), fk(2, -2), { fL: 60, fR: 60 }), HANDS, [{ k: 'rig', x: -0.6, to: 0.03, y: 2.13 }]),
    lSit: hold('side',
      sym(-0.03, 0.13, 93, at(0.02, 0.045), fk(2), { fL: 40, fR: 40 }),
      sym(-0.03, 0.14, 94, at(0.02, 0.045), fk(5), { fL: 40, fR: 40 }), HANDS),
    dragonFlag: (() => {
      const flag = (a: number): Spec => {
        const hip = add([0, 0.12], a, 0.5);
        return sym(hip[0], hip[1], a + 180, fk(152, 205), fk(a), { n: -a * 0.75, fL: a + 30, fR: a + 30 });
      };
      return rep('side', flag(68), flag(13), [], [{ k: 'post', x: -0.5, y: 0.09 }], 4.4);
    })(),
    shoulderTap: alt('side', tapBase, w(tapBase, { aL: tap }), w(tapBase, { aR: tap }), FEET, [], 3.6),

    // a palm on the forehead: the head stays exactly where it is while both push
    neckPress: hold('side',
      w(stand(), { aL: at(0.15, 1.655) }),
      w(stand(), { aL: at(0.142, 1.657) }), FEET, [], 3),
    // the head turns about the base of the neck: chin in first and kept in, then a few centimetres off the cushion
    neckRecline: (() => {
      const rest = sym(0, 0.11, 135, at(-0.06, 0.33), at(0.45, FLOOR_FOOT), { n: 0 });
      const tuck = w(rest, { n: -9, hx: -0.028 }), up = w(rest, { n: -18, hx: -0.026 });
      return { view: 'side', keys: [[0, rest], [0.14, rest], [0.24, tuck], [0.36, up], [0.82, up], [0.92, tuck]], plant: FEET, props: [{ k: 'chair', x: -0.66, w: 0.27, h: 0.43, soft: true }], dur: 8 } as Anim;
    })(),
    neckLift: (() => {
      // upper arms on the floor, hands resting on the tummy
      const rest = supine(fk(-9, 41), at(0.45, FLOOR_FOOT), { n: 0 });
      const tuck = w(rest, { n: -9, hx: -0.028 }), up = w(rest, { n: -18, hx: -0.026 });
      return { view: 'side', keys: [[0, rest], [0.12, rest], [0.24, tuck], [0.36, up], [0.76, up], [0.9, tuck]], plant: FEET, props: [], dur: 8 } as Anim;
    })(),
    chinTuck: rep('side', w(stand(), { hx: 0.075, n: -8 }), w(stand(), { hx: -0.02, n: 2 }), FEET, [], 3),
    wallAngel: rep('front', angel(62, 82), angel(-25, 92), FEET, [{ k: 'wallBack', x0: -0.75, x1: 0.75, h: 2.05 }], 4),
    proneY: rep('side', prone(2, fk(0), 180), prone(17, fk(26), 188, { n: 6 }), [], [], 3),
    superman: rep('side', prone(1, fk(-1), 180, { n: 4 }), prone(20, fk(17), 170, { c: -0.06, n: 8 }), [], [], 3),
    birdDog: alt('side', quad(),
      quad({ aL: fk(8), lR: fk(176), fR: 190 }),
      quad({ aR: fk(8), lL: fk(176), fL: 190 }), [], [], 5),
    catCow: hold('side', quad({ c: 0.11, n: -38 }), quad({ c: -0.075, n: 30 }), ['handL', 'handR', 'footL', 'footR'], [], 5),
    openBook: (() => {
      const book = (ang: number): Spec => supine(fk(2), fk(62, -35), { aL: fk(ang), n: 0, fL: 0, fR: 0 });
      return { view: 'side', keys: [[0, book(8)], [0.42, book(168)], [0.62, book(168)], [0.95, book(8)]], plant: [], props: [], dur: 5.5 } as Anim;
    })(),
    hipFlexor: rep('side', hipF(100), hipF(68), ['footL'], [], 5),
    chestStretch: rep('front', door(1, 0.915), door(1.13, 0.9), ['footL', 'footR', 'handL', 'handR'], [{ k: 'door', x: 0.52, h: 2.05 }], 5),
    childPose: hold('side',
      sym(-0.18, 0.26, -4, at(0.83, 0.045), fk(-26, 180), { c: 0.07, fL: 180, fR: 180, n: -6 }),
      sym(-0.18, 0.255, -5, at(0.83, 0.045), fk(-25.5, 180), { c: 0.1, fL: 180, fR: 180, n: -6 }), ALL, [], 5),
    thoracicExt: rep('side', seat(90, 0.02, 0), seat(116, -0.08, 14), FEET, [{ k: 'chair', x: -0.23, w: 0.46, h: 0.47, back: -1 }], 4.5),

    jack: { view: 'front', keys: [[0, jackA], [0.22, jackAir], [0.42, jackB], [0.55, jackB], [0.76, jackAir], [0.93, jackA]], plant: [], props: [], dur: 1.8 },
    highKnees: alt('side', hk.mid, hk.a, hk.b, [], [], 1.2),
    climber: { view: 'side', keys: [[0, climb([0.58, 0.2], [0, 0.12])], [0.22, climb([0.58, 0.2], [0, 0.12])], [0.5, climb([0, 0.12], [0.58, 0.2])], [0.72, climb([0, 0.12], [0.58, 0.2])]], plant: HANDS, props: [], dur: 1.3 },
    burpee: { view: 'side', keys: [[0, burpStand], [0.14, burpLand], [0.3, burpPlank], [0.46, burpPlank], [0.62, burpFloor], [0.74, burpStand], [0.86, burpUp]], plant: [], props: [], dur: 4 },
    marchInPlace: alt('side', mch.mid, mch.a, mch.b, [], [], 2),
    skater: { view: 'front', keys: [[0, skate(-1)], [0.12, skate(-1)], [0.3, skateAir], [0.48, skate(1)], [0.62, skate(1)], [0.8, skateAir]], plant: [], props: [], dur: 2.4 },
    armCircles: { view: 'front', keys: [0, 1, 2, 3, 4, 5].map((i) => [i / 6, circle(i)] as [number, Spec]), plant: FEET, props: [], dur: 1.6 },
    inchworm: { view: 'side', keys: [[0, inchStand], [0.18, inchFold], [0.34, inchMid], [0.48, inchPlank], [0.6, inchPlank], [0.72, inchMid], [0.84, inchFold]], plant: [], props: [], dur: 5.5 },
  };
}

export const ANIMS: Record<AnimKey, Anim> = build();

/** Pure: the pose of an animation at phase 0..1 (wraps). */
export function poseAt(anim: AnimKey, phase: number): Pose {
  const a = ANIMS[anim];
  const p = ((phase % 1) + 1) % 1;
  const ks = a.keys;
  let i = ks.length - 1;
  while (i > 0 && ks[i]![0] > p) i--;
  const [t0, s0] = ks[i]!;
  const next = ks[(i + 1) % ks.length]!;
  const t1 = i + 1 < ks.length ? next[0] : 1;
  let k = t1 > t0 ? (p - t0) / (t1 - t0) : 0;
  // Circles keep a constant speed, everything else eases in and out.
  if (anim !== 'armCircles') k = k * k * (3 - 2 * k);
  return solve(mixSpec(s0, next[1], k, a.view), a.view);
}
