/**
 * Side view posture check. Heuristic from 2D points: it estimates how far the head and
 * shoulders sit forward. It is not a medical measurement.
 */
import type { PoseFrame, PostureScan } from '../types';
import { PoseFilter } from './filters';
import { clamp, dist, toPoints, SIDE_IDX, type P } from './geometry';

const HOLD_MS = 2000;

export function createPostureScanner() {
  const filter = new PoseFilter();
  let samples: { t: number; head: number; sh: number }[] = [];
  let prev: P | null = null;

  const no = (hint: string) => { samples = []; return { hint, progress: 0, scan: null }; };

  return {
    update(f: PoseFrame): { hint: string | null; progress: number; scan: PostureScan | null } {
      if (f.lm.length < 33) return no("I can't see you yet");
      const lm = filter.next(f), pts = toPoints(lm, f.aspect);
      const score = (k: 'l' | 'r') => lm[SIDE_IDX[k].ear].v + lm[SIDE_IDX[k].sh].v + lm[SIDE_IDX[k].hip].v;
      const k = score('l') >= score('r') ? 'l' : 'r';
      const ids = SIDE_IDX[k];
      if ([ids.ear, ids.sh, ids.hip].some((i) => lm[i].v < 0.5)) return no('Step back so I can see your head and hips');
      const ear = pts[ids.ear], sh = pts[ids.sh], hip = pts[ids.hip];
      const T = dist(sh, hip);
      if (dist(pts[11], pts[12]) > 0.4 * T) return no('Turn sideways to the camera');
      if (sh.y > hip.y - 0.8 * T) return no('Stand tall, side on to the camera');
      const moved = prev ? dist(prev, sh) / T : 0;
      prev = sh;
      if (moved > 0.05) return no('Hold still for a moment');
      const face = pts[0].x >= ear.x ? 1 : -1;
      const lean = (top: P, bottom: P) => (Math.atan2((top.x - bottom.x) * face, bottom.y - top.y) * 180) / Math.PI;
      samples.push({ t: f.t, head: lean(ear, sh), sh: lean(sh, hip) });
      const progress = clamp((f.t - samples[0].t) / HOLD_MS);
      if (progress < 1) return { hint: 'Hold still, looking straight ahead', progress, scan: null };
      const avg = (key: 'head' | 'sh') => samples.reduce((s, x) => s + x[key], 0) / samples.length;
      const headForward = Math.round(Math.max(0, avg('head')) * 10) / 10;
      const shoulderForward = Math.round(Math.max(0, avg('sh')) * 10) / 10;
      const value = Math.round(clamp(100 - Math.max(0, headForward - 8) * 2.5 - Math.max(0, shoulderForward - 4) * 4, 0, 100));
      return { hint: null, progress: 1, scan: { t: Date.now(), headForward, shoulderForward, shoulderTilt: null, score: value } };
    },
    reset() { samples = []; prev = null; filter.reset(); },
  };
}
