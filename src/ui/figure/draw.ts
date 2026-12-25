/** Turns a pose into a fixed list of SVG paths, so the component only rewrites `d` each frame. */
import type { AnimKey } from '../../types';
import { ANIMS, poseAt, type Prop } from './anims';
import { add, angleOf, LEN, type Arm, type Leg, type P, type Pose, type View } from './pose';

export interface Part { d: string; fill: string; stroke?: string; sw?: number; opacity?: number }

const C = {
  skin: 'var(--fig-skin, #C98B62)', skinFar: 'var(--fig-skin-far, #9C6846)',
  kit: 'var(--fig-kit, #E5343D)', kitFar: 'var(--fig-kit-far, #A81F28)',
  short: 'var(--fig-short, #4B5468)', shoe: 'var(--fig-shoe, #F3F1EA)', shoeFar: 'var(--fig-shoe-far, #BEBBB2)',
  prop: 'var(--fig-prop, #6B7078)', hair: 'var(--fig-hair, #52321F)', shade: 'rgba(0,0,0,0.28)',
};

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();
const xy = (p: P) => `${f(p[0])} ${f(-p[1])}`;

/** Tapered capsule from a (radius r0) to b (radius r1). */
function cap(a: P, b: P, r0: number, r1: number): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  const ang = l < 1e-4 ? 0 : (Math.atan2(dy, dx) * 180) / Math.PI;
  const a1 = add(a, ang + 90, r0), b1 = add(b, ang + 90, r1), b2 = add(b, ang - 90, r1), a2 = add(a, ang - 90, r0);
  return `M${xy(a1)}L${xy(b1)}A${f(r1)} ${f(r1)} 0 0 1 ${xy(b2)}L${xy(a2)}A${f(r0)} ${f(r0)} 0 0 1 ${xy(a1)}Z`;
}
const circle = (c: P, r: number) => `M${f(c[0] - r)} ${f(-c[1])}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
const poly = (pts: P[]) => 'M' + pts.map(xy).join('L') + 'Z';
const rect = (x0: number, y0: number, x1: number, y1: number) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** Closed smooth curve through points. */
function blob(pts: P[]): string {
  const n = pts.length;
  let d = `M${xy(mix(pts[n - 1]!, pts[0]!, 0.5))}`;
  for (let i = 0; i < n; i++) d += `Q${xy(pts[i]!)} ${xy(mix(pts[i]!, pts[(i + 1) % n]!, 0.5))}`;
  return d + 'Z';
}

/** Point along the spine (0 hips .. 1 top of chest), offset toward the front (+) or back (-). */
function spine(p: Pose, k: number, off: number): P {
  const base = mix(p.hip, p.chest, k);
  const bulge = p.curve * Math.sin(Math.PI * Math.max(0, Math.min(1, k)));
  return add(base, angleOf(p.hip, p.chest) - 90, off - bulge);
}

function torso(p: Pose, view: View): string[] {
  if (view === 'side') {
    const shirt: [number, number, number][] = [[0.2, 0.093, 0.095], [0.45, 0.088, 0.09], [0.72, 0.138, 0.105], [0.93, 0.108, 0.108], [1.06, 0.045, 0.06]];
    const body = blob([
      ...shirt.map(([k, fr]) => spine(p, k, fr)),
      ...[...shirt].reverse().map(([k, , bk]) => spine(p, k, -bk)),
    ]);
    const hips = blob([spine(p, -0.12, 0.07), spine(p, 0.08, 0.11), spine(p, 0.3, 0.096), spine(p, 0.3, -0.094), spine(p, 0.06, -0.125), spine(p, -0.13, -0.085)]);
    return [hips, body];
  }
  const w = Math.max(0.35, Math.hypot(p.armR.s[0] - p.armL.s[0], p.armR.s[1] - p.armL.s[1]) / 0.37);
  const s = Math.min(1.15, w);
  const half: [number, number][] = [[0.2, 0.125], [0.45, 0.11], [0.75, 0.162], [0.95, 0.19], [1.07, 0.07]];
  const body = blob([...half.map(([k, h]) => spine(p, k, h * s)), ...[...half].reverse().map(([k, h]) => spine(p, k, -h * s))]);
  const hips = blob([spine(p, -0.1, 0.09 * s), spine(p, 0.08, 0.15 * s), spine(p, 0.3, 0.122 * s), spine(p, 0.3, -0.122 * s), spine(p, 0.08, -0.15 * s), spine(p, -0.1, -0.09 * s)]);
  return [hips, body];
}

function arm(a: Arm, far: boolean): Part[] {
  const skin = far ? C.skinFar : C.skin;
  const fa = angleOf(a.e, a.h);
  return [
    { d: cap(a.s, a.e, 0.066, 0.042), fill: skin, stroke: C.shade },
    { d: cap(a.e, a.h, 0.046, 0.027), fill: skin, stroke: C.shade },
    { d: cap(add(a.h, fa, 0.015), add(a.h, fa, 0.055), 0.034, 0.028), fill: skin, stroke: C.shade },
    { d: circle(a.s, 0.068), fill: skin },
  ];
}

function leg(l: Leg, far: boolean): Part[] {
  const skin = far ? C.skinFar : C.skin;
  const hem = mix(l.h, l.k, 0.58);
  const fa = angleOf(l.a, l.t);
  return [
    { d: cap(l.h, l.k, 0.088, 0.055), fill: skin, stroke: C.shade },
    { d: cap(l.k, mix(l.k, l.a, 0.36), 0.055, 0.063), fill: skin },
    { d: cap(mix(l.k, l.a, 0.36), l.a, 0.063, 0.031), fill: skin },
    { d: cap(l.h, hem, 0.093, 0.072), fill: C.short, stroke: C.shade },
    { d: cap(add(l.a, fa + 180, 0.025), l.t, 0.052, 0.034), fill: far ? C.shoeFar : C.shoe, stroke: C.shade },
  ];
}

function head(p: Pose, view: View): Part[] {
  const h = p.head, r = LEN.head, up = p.neckAngle;
  const at = (fwd: number, upw: number): P => add(add(h, up, upw), up - 90, fwd);
  const neck = { d: cap(spine(p, 0.94, 0), mix(spine(p, 0.94, 0), h, 0.75), 0.052, 0.047), fill: C.skin };
  const skull = { d: circle(h, r), fill: C.skin, stroke: C.shade };
  if (view === 'front') {
    return [
      neck, skull,
      { d: blob([at(-r * 1.08, -0.005), at(-r * 0.9, r * 1.0), at(0, r * 1.3), at(r * 0.9, r * 1.0), at(r * 1.08, -0.005), at(r * 0.55, r * 0.55), at(-r * 0.55, r * 0.55)]), fill: C.hair },
      { d: cap(at(-r * 0.96, r * 0.45), at(r * 0.96, r * 0.45), 0.014, 0.014), fill: C.kit },
      { d: circle(at(-0.036, -0.006), 0.012) + circle(at(0.036, -0.006), 0.012), fill: C.hair },
    ];
  }
  return [
    neck, skull,
    { d: blob([at(r * 0.75, r * 0.85), at(0, r * 1.33), at(-r * 1.05, r * 0.85), at(-r * 1.2, -r * 0.05), at(-r * 0.7, -r * 0.6), at(-r * 0.35, r * 0.15), at(r * 0.15, r * 0.55)]), fill: C.hair },
    { d: cap(at(r * 0.88, r * 0.47), at(-r * 0.92, r * 0.34), 0.014, 0.014), fill: C.kit },
    { d: circle(at(r * 0.55, 0), 0.013), fill: C.hair },
  ];
}

function propParts(pr: Prop, p: Pose): Part[] {
  const solid = (d: string, opacity?: number): Part => ({ d, fill: C.prop, opacity });
  switch (pr.k) {
    case 'wall': {
      const s = pr.side ?? 1;
      return [solid(rect(Math.min(pr.x, pr.x + s * 0.09), 0, Math.max(pr.x, pr.x + s * 0.09), 2.0), 0.55)];
    }
    case 'wallBack': return [solid(rect(pr.x0, 0, pr.x1, pr.h), 0.16)];
    case 'door': return [solid(rect(-pr.x - 0.08, 0, -pr.x, pr.h) + rect(pr.x, 0, pr.x + 0.08, pr.h) + rect(-pr.x - 0.08, pr.h, pr.x + 0.08, pr.h + 0.07), 0.8)];
    case 'chair': {
      const x1 = pr.x + pr.w;
      // a cushion to lean on: highest under the head, sloping down under the back
      if (pr.soft) return [solid(blob([[pr.x, 0], [pr.x, pr.h * 0.5], [pr.x, pr.h], [x1 - 0.1, pr.h], [x1, pr.h * 0.88], [x1 + pr.h * 0.78, 0.07], [x1 + pr.h * 0.84, 0], [x1, 0]]), 0.75)];
      let d = rect(pr.x, pr.h - 0.06, x1, pr.h) + rect(pr.x + 0.03, 0, pr.x + 0.075, pr.h - 0.06) + rect(x1 - 0.075, 0, x1 - 0.03, pr.h - 0.06);
      if (pr.back) { const bx = pr.back < 0 ? pr.x : x1 - 0.045; d += rect(bx, pr.h, bx + 0.045, pr.h + 0.45) + rect(bx - 0.01, pr.h + 0.32, bx + 0.055, pr.h + 0.47); }
      return [solid(d)];
    }
    case 'table': return [solid(rect(pr.x0, pr.h - 0.045, pr.x1, pr.h + 0.01) + rect(pr.x0 + 0.05, 0, pr.x0 + 0.1, pr.h - 0.04) + rect(pr.x1 - 0.1, 0, pr.x1 - 0.05, pr.h - 0.04))];
    case 'bar': return [
      solid(rect(pr.x0, 0, pr.x0 + 0.05, pr.y + 0.08) + rect(pr.x1 - 0.05, 0, pr.x1, pr.y + 0.08), 0.6),
      solid(cap([pr.x0, pr.y], [pr.x1, pr.y], 0.025, 0.025)),
    ];
    case 'post': return [
      solid(rect(pr.x - 0.02, 0, pr.x + 0.02, pr.y), 0.6),
      { d: circle([pr.x, pr.y], 0.035), fill: C.prop, stroke: C.shoe, sw: 0.008 },
    ];
    case 'rig': return [
      solid(rect(pr.x - 0.025, 0, pr.x + 0.025, pr.y + 0.03) + rect(pr.x, pr.y - 0.015, pr.to, pr.y + 0.015), 0.6),
      { d: circle([pr.to, pr.y], 0.035), fill: C.prop, stroke: C.shoe, sw: 0.008 },
    ];
    case 'backpack': {
      const h = p.armL.h;
      const c: P = [h[0], h[1] - 0.13];
      return [
        { d: cap([h[0] - 0.05, h[1] - 0.06], h, 0.014, 0.014) + cap([h[0] + 0.05, h[1] - 0.06], h, 0.014, 0.014), fill: C.short },
        { d: blob([[c[0] - 0.14, c[1] - 0.13], [c[0] - 0.14, c[1] + 0.1], [c[0], c[1] + 0.14], [c[0] + 0.14, c[1] + 0.1], [c[0] + 0.14, c[1] - 0.13]]), fill: C.prop, stroke: C.shade },
        { d: rect(c[0] - 0.08, c[1] - 0.09, c[0] + 0.08, c[1] - 0.005), fill: C.short, opacity: 0.45 },
      ];
    }
    case 'towel': {
      const h = p.armL.h, foot = mix(p.legL.a, p.legL.t, 0.6);
      return [{ d: cap(h, [foot[0], 0.015], 0.018, 0.018), fill: C.shoe, stroke: C.shade }];
    }
  }
}

/** Paint order: props, far limbs, torso, head, near limbs. The list length is constant per animation. */
export function parts(anim: AnimKey, p: Pose, accent?: string): Part[] {
  const a = ANIMS[anim];
  const [hips, body] = torso(p, a.view);
  const front = a.view === 'front';
  // Side view: nudge the far side so it reads as depth.
  const n: P = front ? [0, 0] : [0.035, 0.012];
  const sh = (q: P): P => [q[0] + n[0], q[1] + n[1]];
  const farArm: Arm = { s: sh(p.armR.s), e: sh(p.armR.e), h: sh(p.armR.h) };
  const farLeg: Leg = { h: sh(p.legR.h), k: sh(p.legR.k), a: sh(p.legR.a), t: sh(p.legR.t) };
  const props = a.props.flatMap((x) => propParts(x, p));
  const held = a.props.filter((x) => x.k === 'backpack' || x.k === 'towel').flatMap((x) => propParts(x, p)).length;
  const scenery = props.slice(0, props.length - held), carried = props.slice(props.length - held);
  const trunk: Part[] = [
    { d: hips!, fill: C.short, stroke: C.shade },
    { d: body!, fill: accent ?? C.kit, stroke: C.shade },
  ];
  const hd = head(p, a.view);
  const out: Part[] = front
    ? [...scenery, ...leg(p.legL, false), ...leg(p.legR, false), ...trunk, ...hd, ...arm(p.armL, false), ...arm(p.armR, false), ...carried]
    : [...scenery, ...arm(farArm, true), ...leg(farLeg, true), ...trunk, ...hd, ...leg(p.legL, false), ...arm(p.armL, false), ...carried];
  if (accent) for (const q of out) if (q.fill === C.kit) q.fill = accent;
  return out;
}

export interface Box { x: number; y: number; w: number; h: number }
const boxes = new Map<AnimKey, Box>();

/** viewBox that holds the whole loop plus props, with the floor always visible. */
export function viewBoxOf(anim: AnimKey): Box {
  const cached = boxes.get(anim);
  if (cached) return cached;
  let x0 = Infinity, x1 = -Infinity, y1 = 0;
  const see = (x: number, y: number, r: number) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (let i = 0; i < 40; i++) {
    const p = poseAt(anim, i / 40);
    see(p.head[0], p.head[1], 0.15);
    for (const q of [p.hip, p.chest]) see(q[0], q[1], 0.14);
    for (const a of [p.armL, p.armR]) for (const q of [a.s, a.e, a.h]) see(q[0], q[1], 0.09);
    for (const l of [p.legL, p.legR]) for (const q of [l.h, l.k, l.a, l.t]) see(q[0], q[1], 0.09);
  }
  for (const pr of ANIMS[anim].props) {
    if (pr.k === 'wall') { see(pr.x + (pr.side ?? 1) * 0.09, 0, 0); see(pr.x, 0, 0); }
    if (pr.k === 'wallBack') { see(pr.x0, pr.h, 0); see(pr.x1, 0, 0); }
    if (pr.k === 'door') { see(-pr.x - 0.08, pr.h + 0.07, 0); see(pr.x + 0.08, 0, 0); }
    if (pr.k === 'chair') { see(pr.x, pr.h + (pr.back ? 0.47 : 0), 0); see(pr.x + pr.w + (pr.soft ? pr.h * 0.84 : 0), 0, 0); }
    if (pr.k === 'table') { see(pr.x0, pr.h, 0); see(pr.x1, 0, 0); }
    if (pr.k === 'bar') { see(pr.x0, pr.y + 0.08, 0); see(pr.x1, 0, 0); }
    if (pr.k === 'rig') see(pr.x, pr.y + 0.03, 0.03);
  }
  const pad = 0.08, floor = 0.09;
  let w = x1 - x0 + pad * 2;
  const h = y1 + pad + floor;
  let x = x0 - pad;
  const min = Math.max(h * 0.8, 1.1);
  if (w < min) { x -= (min - w) / 2; w = min; }
  let top = -(y1 + pad), hh = h;
  // Very flat poses get head room so they do not render as a thin strip.
  if (w / hh > 1.9) { const nh = w / 1.9; top -= nh - hh; hh = nh; }
  const box = { x, y: top, w, h: hh };
  boxes.set(anim, box);
  return box;
}

export const floorParts = (b: Box): Part[] => [
  { d: rect(b.x, -0.028, b.x + b.w, 0), fill: C.prop, opacity: 0.55 },
];
