import type { CoachState, PoseFrame } from '../types';

const CHALK = '#F3F1EA', RED = '#E5343D';
const LIMBS: [number, number][] = [
  [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];
const TORSO: [number, number][] = [[11, 12], [12, 24], [24, 23], [23, 11]];
const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export function drawSkeleton(
  ctx: CanvasRenderingContext2D, frame: PoseFrame, state: CoachState,
  o: { width: number; height: number; mirror: boolean; cover?: boolean },
): void {
  ctx.clearRect(0, 0, o.width, o.height);
  if (frame.lm.length < 33) return;
  // video size inside the canvas; cover = same crop as object-fit: cover
  let w = o.width, h = o.height;
  if (o.cover) {
    const wide = o.width / o.height > frame.aspect;
    w = wide ? o.width : o.height * frame.aspect;
    h = wide ? o.width / frame.aspect : o.height;
  }
  const ox = (o.width - w) / 2, oy = (o.height - h) / 2;
  const at = (i: number): [number, number] => {
    const x = ox + frame.lm[i].x * w;
    return [o.mirror ? o.width - x : x, oy + frame.lm[i].y * h];
  };
  const seen = (i: number) => frame.lm[i].v >= 0.5;
  const bad = new Set(state.badJoints);
  const size = Math.max(4, Math.min(o.width, o.height) * 0.018);
  const line = (a: number, b: number, width: number) => {
    if (!seen(a) || !seen(b)) return;
    ctx.strokeStyle = bad.has(a) || bad.has(b) ? RED : CHALK;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...at(a));
    ctx.lineTo(...at(b));
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [a, b] of TORSO) line(a, b, size * 0.5);
  for (const [a, b] of LIMBS) line(a, b, size);
  for (const i of JOINTS) {
    if (!seen(i)) continue;
    ctx.fillStyle = bad.has(i) ? RED : CHALK;
    ctx.beginPath();
    ctx.arc(...at(i), size * (i === 0 ? 1.4 : 0.85), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
