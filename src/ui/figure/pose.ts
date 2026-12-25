/** 2D kinematics for the demo athlete. Units are roughly metres, y points up, floor is y = 0. */
export type P = [number, number];

export const LEN = { torso: 0.52, neck: 0.19, head: 0.108, upper: 0.3, fore: 0.27, thigh: 0.43, shin: 0.42, foot: 0.17 };

/** A limb is either a fixed target for its end (2-bone IK) or two absolute angles (0 = +x, 90 = up). */
export type Limb = { at: P; b?: 1 | -1 } | { a: [number, number] };

export interface Spec {
  x: number; y: number;          // hips
  t: number;                     // torso angle
  c?: number;                    // spine curve, + bulges toward the back
  n?: number;                    // neck angle relative to torso
  hx?: number;                   // head slide forward
  ts?: number;                   // torso length scale (foreshortening)
  ls?: number;                   // leg length scale
  sw?: number;                   // shoulder/hip width scale, front view
  aL: Limb; aR: Limb; lL: Limb; lR: Limb;
  fL?: number; fR?: number;      // foot angle
}

export interface Arm { s: P; e: P; h: P }
export interface Leg { h: P; k: P; a: P; t: P }

export interface Pose {
  hip: P; chest: P; torso: number; curve: number; head: P; neckAngle: number;
  armL: Arm; armR: Arm; legL: Leg; legR: Leg;
}

export const rad = (d: number) => (d * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;
export const add = (p: P, ang: number, len: number): P => [p[0] + Math.cos(rad(ang)) * len, p[1] + Math.sin(rad(ang)) * len];
export const angleOf = (a: P, b: P) => deg(Math.atan2(b[1] - a[1], b[0] - a[0]));

/** 2-bone IK. bend = sign of cross(root->end, root->mid). Out of reach targets are clamped. */
export function ik(root: P, end: P, l1: number, l2: number, bend: number): { mid: P; end: P } {
  const dx = end[0] - root[0], dy = end[1] - root[1];
  const d0 = Math.hypot(dx, dy) || 1e-6;
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, d0));
  const base = Math.atan2(dy, dx);
  const off = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const m = base + bend * off;
  return {
    mid: [root[0] + Math.cos(m) * l1, root[1] + Math.sin(m) * l1],
    end: [root[0] + Math.cos(base) * d, root[1] + Math.sin(base) * d],
  };
}

export type View = 'side' | 'front';

interface Frame { hip: P; chest: P; t: number; sL: P; sR: P; hL: P; hR: P; l1: number; l2: number }

function frame(s: Spec, view: View): Frame {
  const hip: P = [s.x, s.y];
  const chest = add(hip, s.t, LEN.torso * (s.ts ?? 1));
  const w = s.sw ?? 1;
  const front = view === 'front';
  // In front view "L" is the limb on the left of the screen.
  const across = (p: P, half: number): [P, P] => front ? [add(p, s.t + 90, half * w), add(p, s.t - 90, half * w)] : [p, p];
  const [sL, sR] = across(add(chest, s.t + 180, 0.04), 0.185);
  const [hL, hR] = across(hip, 0.095);
  const ls = s.ls ?? 1;
  return { hip, chest, t: s.t, sL, sR, hL, hR, l1: LEN.thigh * ls, l2: LEN.shin * ls };
}

/** Default joint direction. Side view: knees +1, elbows -1. Front view: both flare outward. */
export function bendOf(view: View, limb: 'aL' | 'aR' | 'lL' | 'lR'): 1 | -1 {
  if (view === 'side') return limb[0] === 'a' ? -1 : 1;
  if (limb === 'aL') return 1;
  if (limb === 'aR') return -1;
  return limb === 'lL' ? -1 : 1;
}

function solveLimb(root: P, limb: Limb, l1: number, l2: number, bend: number): [P, P] {
  if ('at' in limb) { const r = ik(root, limb.at, l1, l2, limb.b ?? bend); return [r.mid, r.end]; }
  const mid = add(root, limb.a[0], l1);
  return [mid, add(mid, limb.a[1], l2)];
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpAng = (a: number, b: number, k: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * k;

function mixLimb(a: Limb, b: Limb, k: number, ra: P, rb: P, l1: number, l2: number, bend: number): Limb {
  if ('at' in a && 'at' in b) return { at: [lerp(a.at[0], b.at[0], k), lerp(a.at[1], b.at[1], k)], b: a.b ?? b.b };
  const angles = (limb: Limb, root: P): [number, number] => {
    if ('a' in limb) return limb.a;
    const [m, e] = solveLimb(root, limb, l1, l2, bend);
    return [angleOf(root, m), angleOf(m, e)];
  };
  const x = angles(a, ra), y = angles(b, rb);
  return { a: [lerpAng(x[0], y[0], k), lerpAng(x[1], y[1], k)] };
}

export function mixSpec(a: Spec, b: Spec, k: number, view: View): Spec {
  const n = (p: number | undefined, q: number | undefined, d: number) => lerp(p ?? d, q ?? d, k);
  const fa = frame(a, view), fb = frame(b, view);
  const arm = (id: 'aL' | 'aR', ra: P, rb: P) => mixLimb(a[id], b[id], k, ra, rb, LEN.upper, LEN.fore, bendOf(view, id));
  const leg = (id: 'lL' | 'lR', ra: P, rb: P) => mixLimb(a[id], b[id], k, ra, rb, fa.l1, fa.l2, bendOf(view, id));
  return {
    x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), t: lerpAng(a.t, b.t, k),
    c: n(a.c, b.c, 0), n: n(a.n, b.n, 0), hx: n(a.hx, b.hx, 0), ts: n(a.ts, b.ts, 1), ls: n(a.ls, b.ls, 1), sw: n(a.sw, b.sw, 1),
    fL: a.fL === undefined && b.fL === undefined ? undefined : lerpAng(a.fL ?? 0, b.fL ?? 0, k),
    fR: a.fR === undefined && b.fR === undefined ? undefined : lerpAng(a.fR ?? 0, b.fR ?? 0, k),
    aL: arm('aL', fa.sL, fb.sL), aR: arm('aR', fa.sR, fb.sR), lL: leg('lL', fa.hL, fb.hL), lR: leg('lR', fa.hR, fb.hR),
  };
}

export function solve(s: Spec, view: View): Pose {
  const f = frame(s, view);
  const arm = (id: 'aL' | 'aR', root: P): Arm => {
    const [e, h] = solveLimb(root, s[id], LEN.upper, LEN.fore, bendOf(view, id));
    return { s: root, e, h };
  };
  const leg = (id: 'lL' | 'lR', root: P, foot: number | undefined, side: number): Leg => {
    const [k, a] = solveLimb(root, s[id], f.l1, f.l2, bendOf(view, id));
    let fa = foot;
    // A foot with no angle lies flat when low, otherwise follows the shin.
    if (fa === undefined) fa = view === 'front' ? -90 + side * 40 : a[1] < 0.11 ? 0 : angleOf(k, a) + 90;
    let t = add(a, fa, view === 'front' ? 0.09 : LEN.foot);
    if (t[1] < 0.025) t = [t[0], 0.025];
    return { h: root, k, a, t };
  };
  const neckAngle = s.t + (s.n ?? 0);
  const h0 = add(f.chest, neckAngle, LEN.neck * ((s.ts ?? 1) < 0.6 ? 0.75 : 1));
  return {
    hip: f.hip, chest: f.chest, torso: s.t, curve: s.c ?? 0, neckAngle,
    head: add(h0, s.t - 90, s.hx ?? 0),
    armL: arm('aL', f.sL), armR: arm('aR', f.sR),
    legL: leg('lL', f.hL, s.fL, -1), legR: leg('lR', f.hR, s.fR, 1),
  };
}
