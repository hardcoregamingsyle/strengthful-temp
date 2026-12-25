import { describe, expect, it } from 'vitest';
import type { AnimKey } from '../src/types';
import { EXERCISES } from '../src/data/exercises';
import { ANIMS, poseAt, type Contact } from '../src/ui/figure/anims';
import { parts, viewBoxOf } from '../src/ui/figure/draw';
import { angleOf, type P, type Pose } from '../src/ui/figure/pose';
import { MUSCLE_LABEL } from '../src/ui/figure/muscles';
import { MUSCLES } from '../src/types';

const keys = Object.keys(ANIMS) as AnimKey[];
const N = 40;
const contact = (p: Pose, c: Contact): P =>
  ({ handL: p.armL.h, handR: p.armR.h, footL: p.legL.a, footR: p.legR.a, toeL: p.legL.t, toeR: p.legR.t })[c];
const joints = (p: Pose): P[] => [
  p.hip, p.chest, p.head, p.armL.s, p.armL.e, p.armL.h, p.armR.s, p.armR.e, p.armR.h,
  p.legL.k, p.legL.a, p.legL.t, p.legR.k, p.legR.a, p.legR.t,
];
const turn = (a: P, b: P, c: P) => ((((angleOf(b, c) - angleOf(a, b)) % 360) + 540) % 360) - 180;

describe('figure', () => {
  it('covers every anim used by an exercise', () => {
    for (const e of EXERCISES) expect(ANIMS[e.anim], e.anim).toBeDefined();
    expect(keys.length).toBe(70);
    for (const m of MUSCLES) expect(MUSCLE_LABEL[m]).toBeTruthy();
  });

  it.each(keys)('%s: finite, loops, planted, above floor, natural joints', (k) => {
    const a = ANIMS[k];
    const poses = Array.from({ length: N }, (_, i) => poseAt(k, i / N));
    const problems: string[] = [];
    poses.forEach((p, i) => {
      for (const q of joints(p)) {
        if (!Number.isFinite(q[0]) || !Number.isFinite(q[1])) problems.push(`nan @${i}`);
        else if (q[1] < -0.03) problems.push(`below floor ${q[1].toFixed(2)} @${i}`);
      }
      for (const c of a.plant) {
        const d = Math.hypot(contact(p, c)[0] - contact(poses[0]!, c)[0], contact(p, c)[1] - contact(poses[0]!, c)[1]);
        if (d >= 0.03) problems.push(`${c} slides ${d.toFixed(3)} @${i}`);
      }
      // Side view: elbows only flex forward, knees only flex backward.
      if (a.view === 'side') {
        for (const [n, m] of [['armL', p.armL], ['armR', p.armR]] as const) {
          const t = turn(m.s, m.e, m.h);
          if (t < -8 && t > -172) problems.push(`${n} elbow ${t.toFixed(0)} @${i}`);
        }
        for (const [n, l] of [['legL', p.legL], ['legR', p.legR]] as const) {
          const t = turn(l.h, l.k, l.a);
          if (t > 8 && t < 172) problems.push(`${n} knee ${t.toFixed(0)} @${i}`);
        }
      }
    });
    expect(problems.slice(0, 5)).toEqual([]);
    const end = joints(poseAt(k, 1)), start = joints(poses[0]!);
    end.forEach((q, i) => expect(Math.hypot(q[0] - start[i]![0], q[1] - start[i]![1])).toBeLessThan(1e-6));
    const n = parts(k, poses[0]!).length;
    for (const p of poses) {
      const list = parts(k, p);
      expect(list.length).toBe(n);
      expect(list.every((x) => !x.d.includes('NaN'))).toBe(true);
    }
    expect(viewBoxOf(k).w).toBeGreaterThan(0);
  });
});
