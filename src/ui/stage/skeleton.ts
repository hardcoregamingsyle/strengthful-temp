/**
 * The athlete's bones in the pose they are sculpted in (arms 45 degrees down). Metres, y up, +z is the front.
 * Side "L" is +x. Shared by scripts/sculpt.ts, which bakes the mesh, and rig.ts, which moves it.
 */
import type { Muscle } from '../../types';
export type V3 = [number, number, number];

const SIDE_BONES = ['clav', 'arm', 'fore', 'twist', 'hand', 'fing', 'tip', 'thigh', 'shin', 'foot', 'toe'] as const;
export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', ...SIDE_BONES.map((b) => b + 'L'), ...SIDE_BONES.map((b) => b + 'R')];
export const NB = BONES.length;
export const B = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, clav: 5, arm: 6, fore: 7, twist: 8, hand: 9, fing: 10, tip: 11, thigh: 12, shin: 13, foot: 14, toe: 15 };
/** Add to a left bone's index to get the right one. */
export const RIGHT = SIDE_BONES.length;

export const J = {
  hip: [0, 0.915, 0], lumbar: [0, 1.02, -0.012], thorax: [0, 1.19, -0.018], neck: [0, 1.435, -0.02], skull: [0, 1.545, -0.002],
  clav: [0.025, 1.40, 0.0], shoulder: [0.185, 1.395, -0.005], elbow: [0.397, 1.183, -0.005], wrist: [0.5859, 0.9941, 0.0325],
  thigh: [0.095, 0.915, 0], knee: [0.112, 0.486, 0.008], ankle: [0.128, 0.068, -0.012], toe: [0.134, 0.018, 0.093],
} satisfies Record<string, V3>;
/** Unit vectors of the sculpted arm: forearm direction, palm normal, thumb side. */
export const FORE: V3 = [0.6998, -0.6998, 0.1389];
export const PALM: V3 = [-0.7071, -0.7071, 0];
export const at = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
export const KNUCKLE = at(J.wrist, FORE, 0.092), FINGER2 = at(J.wrist, FORE, 0.134);
export const LEN = { upper: 0.3, fore: 0.27, thigh: 0.43, shin: 0.42 };

export const MUSCLE_ID: Record<Muscle, number> = {
  chest: 1, shoulders: 2, triceps: 3, biceps: 4, forearms: 5, upperBack: 6, lats: 7, lowerBack: 8, neck: 9,
  abs: 10, obliques: 11, glutes: 12, quads: 13, hamstrings: 14, calves: 15, heart: 0,
};
