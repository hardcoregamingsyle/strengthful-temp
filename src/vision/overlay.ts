/** The chalk drawing over the camera: only what is clearly seen, steady, and red only where something needs fixing. */
import type { CameraView, CoachState, PoseFrame } from '../types';

const CHALK = 'rgba(243, 241, 234, .76)', RED = '#E5343D';
type Pt = [number, number];
interface Memory { t: number; at: (Pt | null)[]; on: boolean[]; near: 'l' | 'r' }
const memory = new WeakMap<CanvasRenderingContext2D, Memory>();

/** shoulder, elbow, wrist, hip, knee, ankle */
const SIDE = { l: [11, 13, 15, 23, 25, 27], r: [12, 14, 16, 24, 26, 28] };
const BONES: [number, number][] = [[0, 1], [1, 2], [3, 4], [4, 5]];

export function drawSkeleton(
  ctx: CanvasRenderingContext2D, frame: PoseFrame, state: CoachState,
  o: { width: number; height: number; mirror: boolean; cover?: boolean; view?: CameraView },
): void {
  ctx.clearRect(0, 0, o.width, o.height);
  const lm = frame.lm;
  if (lm.length < 33) { memory.delete(ctx); return; }
  const last = memory.get(ctx);
  const dt = last ? frame.t - last.t : 0;
  const fresh = !last || dt <= 0 || dt > 400;
  const m: Memory = fresh ? { t: frame.t, at: [], on: [], near: last?.near ?? 'l' } : last;
  m.t = frame.t;
  memory.set(ctx, m);

  // steady between frames; a big jump is a new position, not noise
  const ease = fresh ? 1 : 1 - Math.exp(-dt / 55);
  for (let i = 0; i < 33; i++) {
    const l = lm[i]!, was = m.at[i];
    m.at[i] = !was || fresh || Math.hypot(l.x - was[0], l.y - was[1]) > 0.08 ? [l.x, l.y] : [was[0] + (l.x - was[0]) * ease, was[1] + (l.y - was[1]) * ease];
    // two thresholds, so a doubtful point does not blink on and off
    m.on[i] = l.v >= (m.on[i] && !fresh ? 0.45 : 0.62);
  }

  const side = o.view === 'side';
  if (side) {
    const score = (k: 'l' | 'r') => SIDE[k].reduce((s, i) => s + lm[i]!.v, 0);
    const other = m.near === 'l' ? 'r' : 'l';
    if (score(other) > score(m.near) + (fresh ? 0 : 0.4)) m.near = other;
  }

  // video size inside the canvas; cover = same crop as object-fit: cover
  let w = o.width, h = o.height;
  if (o.cover) {
    const wide = o.width / o.height > frame.aspect;
    w = wide ? o.width : o.height * frame.aspect;
    h = wide ? o.width / frame.aspect : o.height;
  }
  const ox = (o.width - w) / 2, oy = (o.height - h) / 2;
  const px = (p: Pt): Pt => { const x = ox + p[0] * w; return [o.mirror ? o.width - x : x, oy + p[1] * h]; };
  const at = (i: number) => px(m.at[i]!);
  const mid = (a: number, b: number): Pt => { const p = at(a), q = at(b); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
  const on = (...i: number[]) => i.every((j) => m.on[j]);

  // faults come for both sides; show them on the side that is drawn, and feet as ankles
  const bad = new Set<number>();
  for (let i of state.badJoints) {
    if (i >= 29) i = i % 2 ? 27 : 28;
    if (side && i >= 11) i = m.near === 'l' ? i - ((i + 1) % 2) : i + (i % 2);
    bad.add(i);
  }

  const size = Math.max(3, Math.min(o.width, o.height) * 0.0085);
  const line = (p: Pt, q: Pt, red: boolean, width = size) => {
    ctx.strokeStyle = red ? RED : CHALK;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineTo(...q);
    ctx.stroke();
  };
  const dot = (p: Pt, red: boolean) => {
    ctx.fillStyle = red ? RED : CHALK;
    ctx.beginPath();
    ctx.arc(...p, size * (red ? 1.9 : 0.9), 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.save();
  ctx.lineCap = 'round';
  const shown = side ? [SIDE[m.near]] : [SIDE.l, SIDE.r];
  for (const ids of shown) for (const [a, b] of BONES) {
    const i = ids[a]!, j = ids[b]!;
    if (on(i, j)) line(at(i), at(j), bad.has(i) && bad.has(j));
  }

  // torso: one line from the side, shoulders, spine and hips from the front
  let top: Pt | null = null, base: Pt | null = null;
  if (side) {
    const [sh, , , hip] = SIDE[m.near] as [number, number, number, number];
    if (on(sh)) top = at(sh);
    if (on(hip)) base = at(hip);
    if (top && base) line(top, base, bad.has(sh) && bad.has(hip));
  } else {
    if (on(11, 12)) { line(at(11), at(12), bad.has(11) && bad.has(12)); top = mid(11, 12); }
    if (on(23, 24)) { line(at(23), at(24), bad.has(23) && bad.has(24)); base = mid(23, 24); }
    if (top && base) line(top, base, false);
  }
  for (const ids of shown) for (const i of ids) if (on(i)) dot(at(i), bad.has(i));

  // the head is one plain circle
  const ears = side ? [m.near === 'l' ? 7 : 8] : [7, 8];
  const head = on(...ears) ? (ears.length > 1 ? mid(7, 8) : at(ears[0]!)) : on(0) ? at(0) : null;
  if (head && top) {
    const torso = base ? Math.hypot(top[0] - base[0], top[1] - base[1]) : size * 14;
    ctx.strokeStyle = bad.has(0) ? RED : CHALK;
    ctx.lineWidth = size * 0.8;
    ctx.beginPath();
    ctx.arc(...head, Math.max(size * 2, Math.min(torso * 0.22, Math.min(o.width, o.height) * 0.09)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
