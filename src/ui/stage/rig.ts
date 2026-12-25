/**
 * Moves the athlete. The 2D exercise data (ui/figure/anims) gives joint positions in one plane;
 * this lifts them to 3D, plants hands and feet, and returns one rigid transform per bone.
 */
import type { AnimKey } from '../../types';
import { ANIMS, poseAt } from '../figure/anims';
import type { Pose } from '../figure/pose';
import { B, FORE, J, KNUCKLE, FINGER2, LEN, NB, PALM, RIGHT, type V3 } from './skeleton';

/* ---- small maths ---- */
type Q = [number, number, number, number];
const R = Math.PI / 180;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const flat = (v: V3, n: V3): V3 => sub(v, mul(n, dot(v, n)));
const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rot = (q: Q, v: V3): V3 => { const u: V3 = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
export const axis = (a: V3, r: number): Q => { const s = Math.sin(r / 2), n = norm(a); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(r / 2)]; };
const X: V3 = [1, 0, 0], Yv: V3 = [0, 1, 0], Zv: V3 = [0, 0, 1];
const ID: Q = [0, 0, 0, 1];
const euler = (x: number, y: number, z: number): Q => qmul(qmul(axis(Yv, y * R), axis(X, x * R)), axis(Zv, z * R));
function qmix(a: Q, b: Q, k: number): Q {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => v + (b[i]! * s - v) * k), l = Math.hypot(...q) || 1;
  return q.map((v) => v / l) as Q;
}
/** Rotation that takes the frame (a, b) to (c, d); a, b and c, d are roughly perpendicular pairs. */
function frame(a: V3, b: V3, c: V3, d: V3): Q {
  const f = (p: V3, q: V3): [V3, V3, V3] => { const u = norm(p), v = norm(flat(q, u)); return [u, v, cross(u, v)]; };
  const A = f(a, b), C = f(c, d), m = (i: number, j: number) => C[0][i]! * A[0][j]! + C[1][i]! * A[1][j]! + C[2][i]! * A[2][j]!;
  const t = m(0, 0) + m(1, 1) + m(2, 2);
  let q: Q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4]; }
  else if (m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2)) { const s = Math.sqrt(1 + m(0, 0) - m(1, 1) - m(2, 2)) * 2; q = [s / 4, (m(0, 1) + m(1, 0)) / s, (m(0, 2) + m(2, 0)) / s, (m(2, 1) - m(1, 2)) / s]; }
  else if (m(1, 1) > m(2, 2)) { const s = Math.sqrt(1 + m(1, 1) - m(0, 0) - m(2, 2)) * 2; q = [(m(0, 1) + m(1, 0)) / s, s / 4, (m(1, 2) + m(2, 1)) / s, (m(0, 2) - m(2, 0)) / s]; }
  else { const s = Math.sqrt(1 + m(2, 2) - m(0, 0) - m(1, 1)) * 2; q = [(m(0, 2) + m(2, 0)) / s, (m(1, 2) + m(2, 1)) / s, s / 4, (m(1, 0) - m(0, 1)) / s]; }
  return q;
}
const mirror = (v: V3, s: number): V3 => [v[0] * s, v[1], v[2]];

/* ---- what a moment of movement looks like ---- */
export interface Arm3 { /** wrist */ w: V3; /** where the elbow points */ p: V3; /** hand direction and palm normal, used when planted */ d: V3; n: V3; /** 0 hanging free, 1 planted */ g: number; /** 0 flat, 1 fist */ c: number }
export interface Leg3 { a: V3; p: V3; f: V3; u: V3; /** toe bend, radians */ t: number }
export interface Moment { hip: V3; q: [Q, Q, Q, Q, Q]; arm: [Arm3, Arm3]; leg: [Leg3, Leg3]; /** 1 = shoulder blades pulled down */ scap?: number }

export function blend(a: Moment, b: Moment, k: number): Moment {
  if (k <= 0) return a; if (k >= 1) return b;
  const n = (x: number, y: number) => x + (y - x) * k, v = (x: V3, y: V3): V3 => [n(x[0], y[0]), n(x[1], y[1]), n(x[2], y[2])];
  const dir = (x: V3, y: V3): V3 => { const m = v(x, y); return Math.hypot(...m) < 0.05 ? y : norm(m); };
  return {
    scap: n(a.scap ?? 0, b.scap ?? 0), hip: v(a.hip, b.hip), q: a.q.map((x, i) => qmix(x, b.q[i]!, k)) as Moment['q'],
    arm: a.arm.map((x, i) => { const y = b.arm[i]!; return { w: v(x.w, y.w), p: dir(x.p, y.p), d: dir(x.d, y.d), n: dir(x.n, y.n), g: n(x.g, y.g), c: n(x.c, y.c) }; }) as Moment['arm'],
    leg: a.leg.map((x, i) => { const y = b.leg[i]!; return { a: v(x.a, y.a), p: dir(x.p, y.p), f: dir(x.f, y.f), u: dir(x.u, y.u), t: n(x.t, y.t) }; }) as Moment['leg'],
  };
}

/* ---- exercises ---- */
type Hand = 'free' | 'floor' | 'wall' | 'fist' | 'over' | 'under' | 'out' | 'edge';
interface Hint {
  hand?: Hand; /** half distance between hands */ hw?: number; /** elbow flare */ ew?: number;
  /** half distance between feet, knee flare, foot turn-out */ aw?: number; kw?: number; turn?: number;
  /** best camera angle: 0 front, 90 the athlete's left side */ yaw?: number; pitch?: number;
}
const PUSH: Hint = { hand: 'floor', hw: 0.245, ew: 42, aw: 0.075, yaw: 58, pitch: 9 };
const BAR: Hint = { hand: 'over', yaw: 24, pitch: -4 };
const SQ: Hint = { hw: 0.10, ew: 30, aw: 0.165, kw: 20, turn: 20, yaw: 42 };
export const HINTS: Partial<Record<AnimKey, Hint>> = {
  pushup: PUSH, pushupKnee: PUSH, pushupDecline: PUSH, pseudoPlanche: { ...PUSH, hand: 'out', ew: 12, hw: 0.2 }, pushupDiamond: { ...PUSH, hw: 0.045, ew: 24 }, pushupOneArm: { ...PUSH, aw: 0.24, ew: 28, hw: 0.17 },
  pushupIncline: PUSH, pushupWall: { ...PUSH, hand: 'wall', yaw: 116, pitch: 4 }, pike: { ...PUSH, ew: 34 }, pikeElevated: { ...PUSH, ew: 34 }, handstandPushup: { ...PUSH, aw: 0.06, yaw: 132, pitch: 3 }, pushupArcher: { ...PUSH, yaw: 24, pitch: 12 },
  climber: PUSH, shoulderTap: PUSH, burpee: { ...PUSH, aw: 0.13 }, inchworm: { ...PUSH, hw: 0.2 },
  dipChair: { hand: 'edge', hw: 0.24, ew: 6, aw: 0.1, yaw: 52 }, dip: { hand: 'fist', hw: 0.25, ew: 10, aw: 0.08, yaw: 46, pitch: 2 },
  hang: BAR, scapPull: BAR, negativePullup: { ...BAR, yaw: 152 }, pullup: { ...BAR, yaw: 152 }, archerPullup: { ...BAR, yaw: 160 }, chinup: { ...BAR, hand: 'under' }, hangingLegRaise: { ...BAR, hw: 0.23, yaw: 62 },
  rowTable: { hand: 'fist', hw: 0.24, ew: 40, yaw: 64 }, rowBackpack: { hand: 'fist', hw: 0.13, ew: 18, aw: 0.13, yaw: 58 }, towelCurl: { hand: 'fist', hw: 0.2, ew: 0, yaw: 40 },
  squat: SQ, squatJump: SQ, sitToStand: SQ, wallSit: { ...SQ, hw: 0.14, aw: 0.13, kw: 8, turn: 6, yaw: 52 }, splitSquat: { hw: 0.2, yaw: 54 }, bulgarian: { hw: 0.2, yaw: 54 }, lunge: { hw: 0.2, yaw: 54 },
  shrimp: { hw: 0.14, yaw: 116 }, pistol: { hw: 0.13, yaw: 52 }, cossack: { hw: 0.03, kw: 0, turn: 32, yaw: 14 }, hinge: { hand: 'fist', hw: 0.14, aw: 0.12, yaw: 60 }, hingeSingle: { hw: 0.2, yaw: 64 },
  bridge: { hand: 'floor', hw: 0.27, aw: 0.12, yaw: 66, pitch: 12 }, bridgeSingle: { hand: 'floor', hw: 0.27, aw: 0.1, yaw: 66, pitch: 12 },
  deadBug: { hw: 0.185, yaw: 64, pitch: 14 }, crunch: { hw: 0.05, ew: 75, yaw: 60, pitch: 12 }, hollow: { hw: 0.12, yaw: 66, pitch: 12 }, legRaise: { hand: 'floor', hw: 0.2, aw: 0.05, yaw: 66, pitch: 12 },
  lSit: { hand: 'floor', hw: 0.23, ew: 4, aw: 0.05, yaw: 54 }, dragonFlag: { hand: 'fist', hw: 0.12, aw: 0.05, yaw: 66 }, plank: { hand: 'floor', hw: 0.19, ew: 0, aw: 0.075, yaw: 62, pitch: 9 },
  superman: { hw: 0.17, yaw: 62, pitch: 12 }, proneY: { hw: 0.42, yaw: 112, pitch: 24 }, birdDog: { hand: 'floor', hw: 0.185, yaw: 58, pitch: 10 }, catCow: { hand: 'floor', hw: 0.185, yaw: 70, pitch: 8 }, childPose: { hand: 'floor', hw: 0.17, yaw: 58, pitch: 14 },
  sidePlank: { yaw: 166, pitch: 8 }, openBook: { yaw: 158, pitch: 30 }, chinTuck: { hw: 0.27, yaw: 74 }, hipFlexor: { hw: 0.1, yaw: 62 }, thoracicExt: { hw: 0.07, ew: 60, yaw: 58 }, calfRaise: { hw: 0.27, yaw: 118 }, wallAngel: { yaw: 14 }, chestStretch: { yaw: 30 },
};

const S2 = (ang: number): V3 => [0, Math.sin(ang * R), Math.cos(ang * R)];
const rx = (dir: number): Q => axis(X, (90 - dir) * R);

function handFor(kind: Hand, s: number): Pick<Arm3, 'd' | 'n' | 'g' | 'c'> {
  switch (kind) {
    case 'floor': return { d: norm([-0.10 * s, 0, 1]), n: [0, -1, 0], g: 1, c: 0.03 };
    case 'out': return { d: norm([s, 0, -0.35]), n: [0, -1, 0], g: 1, c: 0.03 };
    case 'wall': return { d: [0, 1, 0.05], n: [0, 0, 1], g: 1, c: 0.04 };
    case 'edge': return { d: norm([0, -0.45, 1]), n: norm([0, -1, -0.45]), g: 1, c: 0.45 };
    case 'over': return { d: norm([0, 1, 0.12]), n: [0, -0.12, 1], g: 1, c: 1 };
    case 'under': return { d: norm([0, 1, -0.05]), n: [0, 0, -1], g: 1, c: 1 };
    case 'fist': return { d: norm([0, -0.5, 1]), n: [-s, 0, 0], g: 0, c: 1 };
    default: return { d: [0, -1, 0], n: [-s, 0, 0], g: 0, c: 0.34 };
  }
}

/** Slides an ankle up or down so the ball of a tilted foot rests on the floor. */
function plantFoot(a: V3, f: V3, u: V3): { a: V3; t: number } {
  const ball = a[1] + f[1] * 0.105 - u[1] * 0.05;
  const low = Math.min(ball, a[1] - u[1] * 0.068 - f[1] * 0.04);
  const y = low < 0.012 || (low < 0.05 && a[1] < 0.16) ? a[1] - low + (f[1] < -0.2 ? 0.02 : 0) : a[1];
  return { a: [a[0], y, a[2]], t: f[1] < -0.12 && ball < 0.12 ? clamp(-Math.asin(clamp(f[1], -1, 1)), 0, 1.15) : 0 };
}

export function exercise(anim: AnimKey, phase: number): Moment {
  const a = ANIMS[anim], p: Pose = poseAt(anim, phase), h = HINTS[anim] ?? {};
  const special = SPECIAL[anim]?.(phase, p);
  if (special) return special;
  const side = a.view === 'side', hasBar = a.props.some((x) => x.k === 'bar' || x.k === 'rig') && anim !== 'dip';
  const d = Math.atan2(4 * p.curve, 0.62) / R * 0.9;
  let hip: V3, pel: Q, spi: Q, che: Q, nec: Q, hea: Q;
  if (side) {
    hip = [0, p.hip[1], p.hip[0]];
    pel = rx(p.torso + d); spi = rx(p.torso); che = rx(p.torso - d);
    const na = p.neckAngle - d * 0.6; nec = rx(na); hea = rx(na + (p.neckAngle - p.torso) * 0.2);
    const slide = Math.hypot(p.head[0] - p.chest[0], p.head[1] - p.chest[1]) > 0.2 && anim === 'chinTuck' ? Math.asin(clamp((p.head[0] - p.chest[0]) / 0.22, -0.6, 0.6)) / R : 0;
    if (slide) { nec = rx(90 - slide * 1.1); hea = rx(92); }
  } else {
    hip = [p.hip[0] * (anim === 'archerPullup' ? 1.35 : 1), p.hip[1], 0];
    const r = axis(Zv, (p.torso - 90) * R), lean = anim === 'cossack' ? 24 : anim === 'skater' ? 34 : anim === 'chestStretch' ? 4 : 0;
    pel = qmul(r, axis(X, lean * 0.7 * R)); spi = qmul(r, axis(X, lean * R)); che = spi; nec = qmul(r, axis(X, lean * 0.3 * R)); hea = nec;
    if (lean) hip = [hip[0], hip[1], -0.18 * Math.sin(lean * R) * 1.6];
    if (hasBar) { const up = clamp((p.hip[1] - 1.07) / 0.5); spi = qmul(r, axis(X, -10 * up * R)); che = qmul(r, axis(X, -16 * up * R)); hea = qmul(r, axis(X, -12 * up * R)); hip = [hip[0], hip[1], 0.05 * up]; }
  }

  const kind = h.hand ?? 'free';
  const arm = ([0, 1] as const).map((i): Arm3 => {
    const s = i === 0 ? 1 : -1, v = side ? (i === 0 ? p.armL : p.armR) : (i === 0 ? p.armR : p.armL);
    const dir = norm([v.h[0] - v.s[0], v.h[1] - v.s[1], 0]), bx = v.e[0] - v.s[0], by = v.e[1] - v.s[1], along = bx * dir[0] + by * dir[1];
    let px = bx - dir[0] * along, py = by - dir[1] * along; const pl = Math.hypot(px, py);
    if (pl < 0.02) { px = side ? dir[1] : 0; py = side ? -dir[0] : 0; if (side && dir[1] < 0 && Math.abs(dir[0]) < 0.9) { px = -1; py = 0; } } else { px /= pl; py /= pl; }
    const lying = side && Math.cos(p.torso * R) < -0.75, moving = side && i === 0 && (anim === 'openBook'), onFloor = v.h[1] < (lying && kind === 'floor' ? 0.17 : 0.09), planted = kind === 'floor' || kind === 'out' ? onFloor || v.h[1] === 0.765 || anim === 'pushupIncline' : kind !== 'free' && kind !== 'fist';
    const k: Hand = planted || kind === 'fist' ? kind : 'free', flare = (h.ew ?? 8) * R;
    let w: V3, pole: V3;
    if (side) {
      const straightUp = dir[1] > 0.85 && !planted, hw = h.hw ?? (dir[1] < -0.8 && v.h[1] > 0.3 ? 0.265 : 0.2);
      w = [s * (k === 'free' && kind === 'floor' ? 0.19 : straightUp ? 0.185 : hw), v.h[1], v.h[0]];
      if (moving) w = [s * 0.2, v.h[1], v.h[0]];
      pole = norm([s * Math.sin(flare), py * Math.cos(flare), px * Math.cos(flare)]);
    } else {
      const fwd = anim === 'cossack' ? 0.24 : anim === 'chestStretch' ? -0.10 : anim === 'wallAngel' ? -0.02 : anim === 'skater' ? 0.12 : 0;
      w = [v.h[0], v.h[1], fwd + (hasBar ? 0.02 : 0)];
      const n = anim === 'chinup' ? 1 : 0.25;
      pole = pl < 0.02 ? norm([s * 0.3, -0.2, -1]) : hasBar ? norm([px * (1 - n * 0.75), Math.min(py, 0) - 0.15, n * 0.9]) : norm([px, py, anim === 'cossack' ? 0 : -0.15]);
    }
    if (hasBar) w = [w[0], w[1] - 0.05, w[2]];
    if (lying && k === 'floor') w = [w[0], 0.035, w[2]];
    if (k === 'floor' || k === 'out') w = [w[0], w[1] + (anim === 'plank' ? 0 : 0.002), w[2] - 0.0];
    const hand = handFor(k, s);
    if (kind === 'floor' && k === 'floor' && side && Math.cos(p.torso * R) < -0.6 && dir[0] > 0) hand.d = norm([0.1 * s, 0, 1]);
    if (k === 'fist') { const f = norm([0, v.h[1] - v.e[1], v.h[0] - v.e[0]]); hand.d = f; }
    return { w, p: pole, ...hand };
  }) as Moment['arm'];

  if (hasBar && !side) {
    // Hang from the bar: keep each arm as straight in 3D as it was drawn in 2D.
    const v = p.armL, want = Math.min(0.566, Math.hypot(v.h[0] - v.s[0], v.h[1] - v.s[1]) + 0.004), dx = Math.abs(arm[0].w[0] - hip[0]) - 0.17;
    const drop = Math.sqrt(Math.max(0, want * want - dx * dx)) - (arm[0].w[1] - (hip[1] + 0.515));
    if (drop > 0) hip = [hip[0], hip[1] - drop, hip[2]];
  } else if (hasBar) hip = [hip[0], hip[1] - 0.075, hip[2]];

  const scap = anim === 'scapPull' ? 0.5 - 0.5 * Math.cos(phase * Math.PI * 2) : 0;
  if (anim === 'chinup') hip = [hip[0], hip[1] + 0.125 * clamp((p.hip[1] - 1.55) / 0.5), hip[2]];
  if (anim === 'hang' || anim === 'scapPull' || anim === 'hangingLegRaise') hip = straighten({ hip, q: [pel, spi, che, nec, hea], arm, leg: STILL, scap });
  if (anim === 'crunch') return crunch(p, hip, arm);
  const leg = ([0, 1] as const).map((i): Leg3 => {
    const s = i === 0 ? 1 : -1, v = side ? (i === 0 ? p.legL : p.legR) : (i === 0 ? p.legR : p.legL);
    const dx = v.a[0] - v.h[0], dy = v.a[1] - v.h[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    const kx = v.k[0] - v.h[0], ky = v.k[1] - v.h[1], al = kx * ux + ky * uy;
    let px = kx - ux * al, py = ky - uy * al; const pl = Math.hypot(px, py);
    const out = (h.kw ?? 4) * R, turn = (h.turn ?? 5) * R;
    if (side) {
      if (pl < 0.012) { px = -uy; py = ux; } else { px /= pl; py /= pl; }
      const fa = Math.atan2(v.t[1] - v.a[1], v.t[0] - v.a[0]), flatFoot = v.a[1] < 0.1 && Math.abs(fa) < 0.45, ang = flatFoot ? 0 : fa;
      const f = norm([s * Math.sin(turn), Math.sin(ang) * Math.cos(turn), Math.cos(ang) * Math.cos(turn)]), u = norm(flat([0, Math.cos(ang), -Math.sin(ang)], f));
      const ft = plantFoot([s * (h.aw ?? 0.1), v.a[1], v.a[0]], f, u);
      return { a: ft.a, p: norm([s * Math.sin(out), py * Math.cos(out), px * Math.cos(out)]), f, u, t: ft.t };
    }
    const wide = Math.abs(v.a[0]), hang = v.a[1] > 0.5, tn = hang ? 8 * R : (anim === 'cossack' ? 34 : 10 + wide * 30) * R;
    const f: V3 = hang ? norm([s * 0.12, -0.8, 0.6]) : [s * Math.sin(tn), 0, Math.cos(tn)], u: V3 = hang ? norm([0, 0.6, 0.8]) : Yv;
    const back = anim === 'skater' && v.a[1] > 0.12 ? -0.22 : 0;
    const ft = plantFoot([v.a[0], v.a[1], hang ? -0.05 : back], f, u);
    return { a: ft.a, p: norm([s * (anim === 'cossack' ? 0.7 : 0.35), 0.1, 1]), f, u, t: ft.t };
  }) as Moment['leg'];
  /* the lifted hand touches the opposite shoulder */
  if (anim === 'shoulderTap') for (const i of [0, 1] as const) {
    const far = i ? 1 : -1, tho = add(add(hip, rot(pel, sub(J.lumbar, J.hip))), rot(spi, sub(J.thorax, J.lumbar))), to = add(tho, rot(che, add(sub(mirror(J.shoulder, far), J.thorax), [-far * 0.03, -0.035, 0.085])));
    const k = clamp((arm[i].w[1] - 0.06) / 0.2); if (k > 0) arm[i] = { ...arm[i], w: add(arm[i].w, mul(sub(to, arm[i].w), k)), p: norm([-far * 0.5, -1, 0.1]), d: norm(rot(che, [far, 0.35, 0])), n: norm(rot(che, [0, 0, -1])), g: k, c: 0.12 };
  }
  /* grip the edge of the table: wrists outside, fingers over the top */
  if (anim === 'rowTable') for (const i of [0, 1] as const) arm[i] = { ...arm[i], w: [(i ? -1 : 1) * 0.24, 0.72, 0.235], d: norm([0, 1, -0.3]), n: [0, 0, -1], g: 1, c: 0.95 };
  /* the free hand holds the back foot by the instep, that is what makes it a shrimp squat */
  if (anim === 'shrimp') {
    const i = leg[0].a[2] < leg[1].a[2] ? 0 : 1, s = i ? -1 : 1, f: V3 = norm([0, 0.94, -0.18]), u: V3 = norm(flat([0, -0.18, -1], f)), a: V3 = [s * 0.115, leg[i].a[1], leg[i].a[2]];
    leg[i] = { ...leg[i], a, f, u, t: 0 };
    arm[i] = { ...arm[i], w: add(a, add(mul(f, 0.135), mul(u, 0.045))), p: norm([s * 0.5, 0.1, -1]), d: norm(add([-s * 0.25, 0, 0], mul(f, -1))), n: mul(u, -1), g: 1, c: 0.6 };
  }
  /* locked elbows at the top: the whole body rises until the arms are straight */
  if (anim === 'handstandPushup') {
    const k = clamp(0.5 + 0.5 * Math.cos(phase * Math.PI * 2)) ** 2, buf = new Float32Array(NB * 8), full = LEN.upper + LEN.fore - 0.006;
    let lo = 0, hi = 0.3;
    for (let n = 0; n < 9; n++) { const up = (lo + hi) / 2, j = solveBones({ hip: [hip[0], hip[1] + up, hip[2]], q: [pel, spi, che, nec, hea], arm, leg, scap }, buf).joints; if (Math.hypot(...sub(j[5]!, arm[0].w)) > full) hi = up; else lo = up; }
    hip = [hip[0], hip[1] + lo * k, hip[2]]; for (const i of [0, 1] as const) leg[i] = { ...leg[i], a: [leg[i].a[0], leg[i].a[1] + lo * k, leg[i].a[2]] };
  }
  if (anim === 'pushupOneArm') {
    /* the free hand rests on the small of the back */
    const at = add(hip, rot(pel, [-0.05, 0.13, -0.115]));
    arm[1] = { w: at, p: norm([-1, 0.35, 0.1]), d: norm(rot(pel, [1, 0.25, -0.1])), n: norm(rot(pel, [0, 0, -1])), g: 1, c: 0.25 };
  }
  return { hip, q: [pel, spi, che, nec, hea], arm, leg, scap };
}
const STILL: Moment['leg'] = [{ a: [0.1, 1, 0], p: Zv, f: Zv, u: Yv, t: 0 }, { a: [-0.1, 1, 0], p: Zv, f: Zv, u: Yv, t: 0 }];

/** Lowers or lifts a hanging body until the elbows are straight. */
function straighten(m: Moment): V3 {
  let lo = m.hip[1] - 0.35, hi = m.hip[1] + 0.25; const buf = new Float32Array(NB * 8), full = LEN.upper + LEN.fore - 0.004;
  for (let i = 0; i < 9; i++) {
    const y = (lo + hi) / 2, j = solveBones({ ...m, hip: [m.hip[0], y, m.hip[2]] }, buf).joints, sh = j[5]!, w = m.arm[0].w;
    if (Math.hypot(...sub(sh, w)) > full) lo = y; else hi = y;
  }
  return [m.hip[0], (lo + hi) / 2, m.hip[2]];
}

/** Curl-up: the lower back stays down, only the ribs and shoulders lift, fingertips by the ears. */
function crunch(p: Pose, _hip: V3, arm: Moment['arm']): Moment {
  const up = clamp((180 - p.torso) / 45), pel = rx(180), spi = rx(180 - 12 * up), che = rx(180 - 36 * up), nec = rx(180 - 46 * up), hea = rx(180 - 40 * up), hip: V3 = [0, 0.115, 0];
  const lum = add(hip, rot(pel, sub(J.lumbar, J.hip))), tho = add(lum, rot(spi, sub(J.thorax, J.lumbar))), nk = add(tho, rot(che, sub(J.neck, J.thorax))), sk = add(nk, rot(nec, sub(J.skull, J.neck)));
  const a = ([1, -1] as const).map((s, i) => ({ ...arm[i]!, w: add(sk, rot(hea, [s * 0.145, 0.045, -0.035])), p: norm(rot(che, [s, 0.35, 0.12])), d: norm(rot(hea, [-s * 0.55, 0.75, -0.25])), n: norm(rot(hea, [-s, -0.2, 0.25])), g: 0.9, c: 0.3 })) as Moment['arm'];
  return { hip, q: [pel, spi, che, nec, hea], arm: a, leg: ([1, -1] as const).map((s) => ({ a: [s * 0.13, 0.068, 0.47] as V3, p: norm([s * 0.08, 1, 0.2]), f: norm([s * 0.12, 0, 1]), u: Yv, t: 0 })) as Moment['leg'] };
}

const armFree = (w: V3, p: V3, c = 0.34, d: V3 = [0, -1, 0], n: V3 = [0, 0, 1], g = 0): Arm3 => ({ w, p: norm(p), d: norm(d), n: norm(n), g, c });
const legStand = (a: V3, turn: number, k: V3 = [0.12, 0, 1]): Leg3 => { const s = Math.sign(a[0]) || 1; return { a, p: norm([k[0] * s, k[1], k[2]]), f: norm([Math.sin(turn * R) * s, 0, Math.cos(turn * R)]), u: Yv, t: 0 }; };

/** Movements the flat drawing could only hint at. */
const SPECIAL: Partial<Record<AnimKey, (ph: number, p: Pose) => Moment>> = {
  sidePlank(ph) {
    const b = Math.sin(ph * Math.PI * 2) * 0.012, a = 19 * R + b, ax: V3 = [Math.cos(a), Math.sin(a), 0], up: V3 = [-Math.sin(a), Math.cos(a), 0];
    const hip = add([-0.72, 0.10, 0], mul(ax, 0.86)), body = frame(Yv, X, ax, up), ch = add(hip, mul(ax, 0.48));
    const lo = add(ch, mul(up, -0.185));
    return {
      hip, q: [body, body, body, body, body],
      arm: [armFree(add(ch, mul(up, 0.735)), [0, 0, 1], 0.1, [0, 1, 0], [0, 0, -1], 0.2), { ...armFree([lo[0] + 0.01, 0.045, lo[2] - 0.262], [0, -1, 0.35], 0.1), d: [0, 0, -1], n: [0, -1, 0], g: 1 }],
      leg: [{ a: [-0.72, 0.165, -0.02], p: [0, 0, -1], f: norm([0.1, 0.12, -1]), u: ax, t: 0 }, { a: [-0.74, 0.055, -0.03], p: [0, 0, -1], f: norm([0.1, 0.02, -1]), u: ax, t: 0 }],
    };
  },
  /** Lying on the right side, knees stacked; the top arm opens like a book and the chest follows it. */
  openBook(ph) {
    const c = ph % 1, e = (x: number) => x * x * (3 - 2 * x), k = c < 0.42 ? e(c / 0.42) : c < 0.62 ? 1 : c < 0.95 ? 1 - e((c - 0.62) / 0.33) : 0;
    const side = frame(Yv, X, X, Yv), turn = (deg: number): Q => qmul(axis(X, deg * k * R), side), hip: V3 = [-0.35, 0.165, 0], ch: V3 = [0.10, 0.175, 0.02 * k], fi = (4 + 160 * k) * R;
    return {
      hip, q: [side, turn(26), turn(58), turn(66), turn(74)],
      arm: [armFree(add(ch, [0.03, 0.17 * Math.cos(58 * k * R) + 0.55 * Math.sin(fi) - 0.10 * k, 0.16 * Math.sin(58 * k * R) - 0.55 * Math.cos(fi)]), [-1, 0.2, 0.2], 0.08, [0, Math.sin(fi), -Math.cos(fi)], [0, -Math.cos(fi), -Math.sin(fi)], 0.8), { ...armFree([0.14, 0.045, -0.60], [-1, 0.1, 0], 0.08), d: [0, 0, -1], n: [0, 1, 0], g: 0.9 }],
      leg: ([1, -1] as const).map((s) => ({ a: [-0.77, s > 0 ? 0.245 : 0.068, -0.40] as V3, p: norm([0.55, 0, -1]), f: norm([-0.25, 0, -1]), u: X, t: 0 })) as Moment['leg'],
    };
  },
  pushupArcher(ph) {
    const w = Math.sin(ph * Math.PI * 2), k = Math.abs(w) ** 0.8 * Math.sign(w), dn = Math.abs(k), y = 0.56 - 0.31 * dn, x = 0.24 * k;
    const ang = Math.asin((y - 0.13) / 1.325), hip: V3 = [x * 0.62, 0.13 + Math.sin(ang) * 0.845, Math.cos(ang) * 0.845], q = qmul(axis(Yv, x * 0.55), rx(ang / R)), hz = hip[2] + Math.cos(ang) * 0.46;
    const f = (s: number): Leg3 => { const fw = S2(-76), u: V3 = [0, Math.cos(76 * R), Math.sin(76 * R)], ft = plantFoot([s * 0.16, 0.12, 0], fw, u); return { a: ft.a, p: [0, -1, 0.1], f: fw, u, t: ft.t }; };
    return { hip, q: [q, q, q, rx(ang / R + 10), rx(ang / R + 16)], arm: ([1, -1] as const).map((s) => ({ ...armFree([s * 0.52, 0.045, hz], [s * 0.35, 0.55, -0.75]), d: norm([s * 0.55, 0, 0.85]), n: [0, -1, 0] as V3, g: 1, c: 0.03 })) as Moment['arm'], leg: [f(1), f(-1)] };
  },
};

/* ---- the statue's own poses ---- */
export type StatueKey = 'stand' | 'proud' | 'flex' | 'cheer' | 'thinker' | 'rest' | 'wave' | 'ready' | 'walk' | 'run' | 'discus' | 'bust' | 'block';
export type PoseKey = AnimKey | StatueKey;
const breathe = (t: number) => Math.sin(t * 1.55);

/** posture 0 = slumped, 1 = tall */
export function statue(k: StatueKey, t: number, posture = 1): Moment {
  const b = breathe(t), sl = (1 - posture) * 1, sway = Math.sin(t * 0.55) * 0.006;
  const spine = (pitch: number, yaw = 0, roll = 0): Moment['q'] => [
    euler(-2 - pitch * 0.2 - sl * 4, yaw * 0.2, roll), euler(-3 + sl * 6 + b * 0.5 + pitch * 0.4, yaw * 0.5, roll * 0.2 - roll * 0.6), euler(-4 + sl * 22 - b * 1.1 + pitch, yaw * 0.8, -roll * 0.9),
    euler(8 + sl * 30 + pitch, yaw, -roll * 0.4), euler(1 + sl * 8 + pitch * 0.4 + Math.sin(t * 0.4) * 1.2, yaw * 1.3 + Math.sin(t * 0.33) * 3, -roll * 0.2)];
  switch (k) {
    case 'proud': return { hip: [0.018 + sway, 0.908, 0], q: spine(-3, 6, 2.5), arm: ([1, -1] as const).map((s) => armFree([s * 0.185, 1.045, 0.075], [s, 0.12, -0.5], 0.55, [-s * 0.7, -0.35, 0.55], [-s * 0.55, 0, -0.8], 0.9)) as Moment['arm'], leg: [legStand([0.17, 0.068, 0.02], 22), legStand([-0.16, 0.068, -0.02], 20)] };
    case 'flex': { const p = Math.max(0, Math.sin(t * 2.1)) * 0.012; return { hip: [sway, 0.905, 0], q: spine(-5, 0, 0), arm: ([1, -1] as const).map((s) => armFree([s * (0.335 - p), 1.63 + p, 0.045], [s, -0.18, 0.06], 1, [-s * 0.75, 0.6, 0.1], [0, -0.3, 1], 0.55)) as Moment['arm'], leg: [legStand([0.18, 0.068, 0.0], 24), legStand([-0.18, 0.068, 0.0], 24)] }; }
    case 'cheer': { const j = Math.abs(Math.sin(t * 4.2)), y = j * 0.07; return { hip: [0, 0.885 + y, 0], q: spine(-10, 0, 0), arm: ([1, -1] as const).map((s) => armFree([s * (0.46 + j * 0.03), 1.86 + y, 0.02], [s, 0, -0.3], 1, [s * 0.4, 1, 0], [0, 0, 1], 0.3)) as Moment['arm'], leg: [legStand([0.2, 0.068 + y * 0.9, 0.0], 18), legStand([-0.2, 0.068 + y * 0.9, 0.0], 18)] }; }
    case 'thinker': return { hip: [0, 0.545, -0.12], q: [euler(20, 0, 0), euler(36 + b, -5, 0), euler(48 + b, -12, 0), euler(42, -12, 0), euler(24 + Math.sin(t * 0.5) * 2, -14, 0)],
      arm: [armFree([0.05, 0.60, 0.33], [1, -0.3, 0], 0.5, [-0.7, -0.6, 0.5], [0, -1, 0], 0.8), armFree([-0.015, 0.925, 0.375], [-0.5, -1, 0.3], 0.95, [0.25, 0.75, -0.45], [0.2, 0.4, -0.9], 0.9)], leg: [legStand([0.14, 0.068, 0.24], 10, [0.25, 0.3, 1]), legStand([-0.13, 0.068, 0.12], 10, [0.25, 0.3, 1])] };
    case 'rest': return { hip: [0, 0.12, -0.05], q: [euler(-22, 0, 0), euler(-12 + b * 0.6, 0, 0), euler(-4 + b * 0.8, 0, 0), euler(10, 0, 0), euler(8, 14 + Math.sin(t * 0.3) * 8, 0)],
      arm: [{ ...armFree([0.27, 0.045, -0.40], [0.4, 0, -1], 0.05), d: norm([0.5, 0, -0.8]), n: [0, -1, 0], g: 1 }, armFree([-0.19, 0.50, 0.30], [-1, -0.4, 0], 0.4, [0, -0.6, 1], [0, -1, 0], 0.4)], leg: [legStand([0.13, 0.068, 0.72], 14, [0.2, 1, 0.2]), legStand([-0.12, 0.068, 0.30], 8, [0.1, 1, 0.3])] };
    case 'wave': { const m = statue('stand', t, posture); m.arm[1] = armFree([-0.36 + Math.sin(t * 7) * 0.05, 1.70, 0.12], [-1, -0.6, -0.1], 0.05, [0.02 + Math.sin(t * 7) * 0.3, 1, 0], [0, 0, 1], 1); return m; }
    case 'ready': return { hip: [sway * 2, 0.80 + b * 0.004, -0.10], q: [euler(20, 0, 0), euler(24, 0, 0), euler(26 + b, 0, 0), euler(10, 0, 0), euler(-2, 0, 0)], arm: ([1, -1] as const).map((s) => armFree([s * 0.16, 1.18, 0.30], [s * 0.8, -1, 0], 0.95, [-s * 0.3, 0.7, 0.4], [-s, 0, 0], 0.5)) as Moment['arm'], leg: [legStand([0.19, 0.068, 0.08], 16), legStand([-0.19, 0.068, -0.08], 16)] };
    case 'discus': return { hip: [0.02, 0.70, 0], q: [euler(26, -14, 0), euler(40, -34, 6), euler(46, -62, 10), euler(30, -70, 0), euler(10, -78, 0)], arm: [armFree([0.02, 0.62, 0.34], [0.6, 0, 0.8], 0.4, [-0.3, -1, 0], [-0.5, 0, -1], 0.4), armFree([-0.50, 1.44 + b * 0.006, -0.42], [-0.5, 0.2, -0.8], 0.7, [-0.7, 0.1, -0.6], [0, -1, 0.2], 0.6)], leg: [{ ...legStand([0.13, 0.10, -0.34], 0, [0.1, 0, 1]), f: norm([0, -0.75, 0.6]), u: norm([0, 0.6, 0.75]), t: 0.8 }, legStand([-0.08, 0.068, 0.10], 6, [0.05, 0, 1])] };
    case 'walk': case 'run': return gait(t, k === 'run');
    default: return { hip: [0.034 + sway, 0.900, 0], q: spine(0, -5, 4.2), arm: [armFree([0.292, 0.868, 0.035 + b * 0.002], [0.5, 0, -1]), armFree([-0.262, 0.862, 0.055 + b * 0.002], [-0.35, 0, -1])], leg: [legStand([0.082, 0.068, -0.02], 10, [0.05, 0, 1]), legStand([-0.165, 0.068, 0.095], 26, [0.3, 0, 1])] };
  }
}

/** Walking and running on the spot. t is seconds. */
function gait(t: number, run: boolean): Moment {
  const f = run ? 1.42 : 0.92, ph = (t * f) % 1, duty = run ? 0.36 : 0.6, stride = run ? 0.36 : 0.30;
  const foot = (o: number): Leg3 => {
    const p = (ph + o) % 1, s = o === 0 ? 1 : -1, x = s * (run ? 0.055 : 0.075);
    if (p < duty) { const k = p / duty, roll = k > 0.55 ? (k - 0.55) / 0.45 : 0, pitch = -roll * (run ? 48 : 40) + (k < 0.12 ? (0.12 - k) * (run ? 60 : 130) : 0); const fw = S2(pitch), u: V3 = [0, Math.cos(pitch * R), -Math.sin(pitch * R)]; return { a: [x, 0.068 + roll * 0.062, stride - 2 * stride * k * (run ? 1.1 : 1)], p: [s * 0.05, 0, 1], f: fw, u, t: roll * 0.7 }; }
    const k = (p - duty) / (1 - duty), e = k * k * (3 - 2 * k), lift = Math.sin(Math.PI * Math.min(1, k * 1.08)) * (run ? 0.46 : 0.13) * (1 - k * 0.35), pitch = (run ? -78 : -42) * (1 - e) + (run ? 4 : 14) * e;
    return { a: [x, 0.13 * (1 - k) + 0.075 * k + lift, -stride * (run ? 1.2 : 1) + stride * 2.2 * e], p: [s * 0.05, 0.1, 1], f: S2(pitch), u: [0, Math.cos(pitch * R), -Math.sin(pitch * R)], t: 0 };
  };
  const sw = Math.sin(ph * Math.PI * 2 + 0.6), bob = Math.cos(ph * Math.PI * 4 + (run ? 0.9 : 2.6)), hy = run ? 0.885 + bob * 0.032 : 0.898 + bob * 0.013, lean = run ? 9 : 3;
  const hand = (s: number): Arm3 => { const z = -sw * s * (run ? 0.24 : 0.20); return run ? armFree([s * (0.19 - Math.max(0, z) * 0.35), 1.10 + z * 0.75, 0.12 + z], [s * 0.5, -0.3, -1], 0.9, [-s * 0.2, 0.3, 1], [-s, 0, 0], 0.6) : armFree([s * 0.245, 0.875 + Math.abs(z) * 0.14, 0.02 + z], [s * 0.3, 0, -1], 0.45); };
  return { hip: [Math.sin(ph * Math.PI * 2) * 0.012, hy, 0], q: [euler(lean * 0.6, sw * 7, 0), euler(lean, 0, 0), euler(lean, -sw * 10, 0), euler(lean * 0.6, -sw * 3, 0), euler(-1, 0, 0)], arm: [hand(1), hand(-1)], leg: [foot(0), foot(0.5)] };
}

const STATUES = new Set<string>(['stand', 'proud', 'flex', 'cheer', 'thinker', 'rest', 'wave', 'ready', 'walk', 'run', 'discus', 'bust', 'block']);
export const isStatue = (k: PoseKey): k is StatueKey => STATUES.has(k);
export const moment = (k: PoseKey, t: number, posture = 1): Moment => (isStatue(k) ? statue(k, t, posture) : exercise(k, t / ANIMS[k].dur));

/* ---- solve to bones ---- */
const E0 = (s: number) => ({ u: norm(mirror(sub(J.elbow, J.shoulder), s)), f: mirror(FORE, s), n: norm(cross(mirror(sub(J.elbow, J.shoulder), s), mirror(FORE, s))), palm: mirror(PALM, s) });
const SIDE = ([1, -1] as const).map((s) => ({ s, ...E0(s), kn: norm(cross(mirror(sub(J.knee, J.thigh), s), mirror(sub(J.ankle, J.knee), s))), th: norm(mirror(sub(J.knee, J.thigh), s)), sh: norm(mirror(sub(J.ankle, J.knee), s)) }));

/** joints in world space, handy for framing and props */
export interface Solved { dq: Float32Array; joints: V3[]; hands: [V3, V3]; feet: [V3, V3]; head: V3 }

function bend(root: V3, end: V3, l1: number, l2: number, pole: V3): { mid: V3; end: V3; dir: V3 } {
  const d = sub(end, root), L = Math.hypot(...d) || 1e-5, D = clamp(L, Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.0015), dir = mul(d, 1 / L);
  let p = flat(pole, dir); if (Math.hypot(...p) < 1e-3) p = flat([0.01, 0.02, 1], dir);
  p = norm(p);
  const x = (l1 * l1 + D * D - l2 * l2) / (2 * D), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return { mid: add(root, add(mul(dir, x), mul(p, y))), end: add(root, mul(dir, D)), dir };
}

export function solveBones(m: Moment, out = new Float32Array(NB * 8)): Solved {
  /** bone with rotation q, whose sculpted joint `rest` sits at `now` */
  const set = (i: number, q: Q, rest: V3, now: V3) => {
    const t = sub(now, rot(q, rest)), o = i * 8;
    out[o] = q[0]; out[o + 1] = q[1]; out[o + 2] = q[2]; out[o + 3] = q[3];
    out[o + 4] = 0.5 * (t[0] * q[3] + t[1] * q[2] - t[2] * q[1]); out[o + 5] = 0.5 * (-t[0] * q[2] + t[1] * q[3] + t[2] * q[0]);
    out[o + 6] = 0.5 * (t[0] * q[1] - t[1] * q[0] + t[2] * q[3]); out[o + 7] = -0.5 * (t[0] * q[0] + t[1] * q[1] + t[2] * q[2]);
  };
  const [pel, spi, che, nec, hea] = m.q;
  const lum = add(m.hip, rot(pel, sub(J.lumbar, J.hip))), tho = add(lum, rot(spi, sub(J.thorax, J.lumbar))), nk = add(tho, rot(che, sub(J.neck, J.thorax))), sk = add(nk, rot(nec, sub(J.skull, J.neck)));
  set(B.pelvis, pel, J.hip, m.hip); set(B.spine, spi, J.lumbar, lum); set(B.chest, che, J.thorax, tho); set(B.neck, nec, J.neck, nk); set(B.head, hea, J.skull, sk);
  const joints: V3[] = [m.hip, tho, nk, add(sk, rot(hea, [0, 0.19, 0])), add(sk, rot(hea, [0, 0.06, 0.12]))], hands: V3[] = [], feet: V3[] = [];

  for (const [i, S] of SIDE.entries()) {
    const o = i * RIGHT, a = m.arm[i]!, l = m.leg[i]!, cl0 = mirror(J.clav, S.s), sh0 = mirror(J.shoulder, S.s);
    /* shoulder girdle follows the arm */
    const clav = add(tho, rot(che, sub(cl0, J.thorax))), sh1 = add(tho, rot(che, sub(sh0, J.thorax)));
    const inv: Q = [-che[0], -che[1], -che[2], che[3]], reach = rot(inv, norm(sub(a.w, sh1))), far = clamp((Math.hypot(...sub(a.w, sh1)) - 0.2) / 0.3);
    const lift = clamp((reach[1] + 0.25) * 0.36, 0, 0.44) * (0.45 + 0.55 * far) * (1 - 0.9 * (m.scap ?? 0)), fwd = clamp(reach[2] * 0.26, -0.18, 0.26) * far;
    const cq = qmul(che, qmul(axis(Zv, lift * S.s), axis(Yv, -fwd * S.s)));
    const sh = add(clav, rot(cq, sub(sh0, cl0)));
    set(B.clav + o, cq, cl0, clav);
    const k = bend(sh, a.w, LEN.upper, LEN.fore, a.p), u = norm(sub(k.mid, sh)), f = norm(sub(k.end, k.mid));
    let n = cross(u, f); if (Math.hypot(...n) < 0.06) n = cross(u, norm(sub(mul(k.dir, 1), mul(flat(a.p, k.dir), 0.2))));
    if (Math.hypot(...n) < 1e-4) n = cross(u, [0, 0, 1]);
    n = norm(n);
    const qu = frame(S.u, S.n, u, n), qf = frame(S.f, S.n, f, n);
    const free = qmul(qf, axis(S.f, 0)), planted = frame(S.f, S.palm, a.d, a.n), qh = a.g > 0 ? qmix(free, planted, a.g) : free;
    /* half of a wrist turn happens along the forearm */
    const palm = flat(rot(qh, S.palm), f), base = rot(qf, S.palm); let tw = Math.atan2(dot(cross(base, palm), f), dot(base, palm)); if (Math.hypot(...palm) < 0.25) tw *= 0.4; tw = clamp(tw, -2.4, 2.4);
    const qt = qmul(axis(f, tw), qf);
    set(B.arm + o, qu, sh0, sh); set(B.fore + o, qf, mirror(J.elbow, S.s), k.mid); set(B.twist + o, qt, mirror(J.wrist, S.s), k.end); set(B.hand + o, qh, mirror(J.wrist, S.s), k.end);
    const hingeAxis = cross(S.f, S.palm), kn = add(k.end, rot(qh, sub(mirror(KNUCKLE, S.s), mirror(J.wrist, S.s)))), q1 = qmul(qh, axis(hingeAxis, a.c * 1.35)), f2 = add(kn, rot(q1, sub(mirror(FINGER2, S.s), mirror(KNUCKLE, S.s)))), q2 = qmul(qh, axis(hingeAxis, a.c * 2.9));
    set(B.fing + o, q1, mirror(KNUCKLE, S.s), kn); set(B.tip + o, q2, mirror(FINGER2, S.s), f2);
    /* leg */
    const hp = add(m.hip, rot(pel, sub(mirror(J.thigh, S.s), J.hip))), g = bend(hp, l.a, LEN.thigh, LEN.shin, l.p), tu = norm(sub(g.mid, hp)), su = norm(sub(g.end, g.mid));
    const side = norm(cross(flat(l.p, g.dir), g.dir)), restSide = X;
    const qth = frame(S.th, restSide, tu, side), qs = frame(S.sh, restSide, su, side), qft = frame(Zv, Yv, l.f, l.u);
    set(B.thigh + o, qth, mirror(J.thigh, S.s), hp); set(B.shin + o, qs, mirror(J.knee, S.s), g.mid); set(B.foot + o, qft, mirror(J.ankle, S.s), g.end);
    const toe = add(g.end, rot(qft, sub(mirror(J.toe, S.s), mirror(J.ankle, S.s)))); set(B.toe + o, qmul(qft, axis(X, -l.t)), mirror(J.toe, S.s), toe);
    joints.push(sh, k.mid, k.end, add(k.end, rot(qh, mul(S.f, 0.12))), g.mid, g.end, toe); hands.push(add(k.end, rot(qh, mul(S.f, 0.085)))); feet.push(g.end);
  }
  joints.push(add(m.hip, rot(pel, [0, -0.03, -0.15])), add(tho, rot(che, [0, 0.12, -0.13])), add(sk, rot(hea, [0, 0.12, -0.11])));
  return { dq: out, joints, hands: hands as [V3, V3], feet: feet as [V3, V3], head: joints[3]! };
}
