import { describe, expect, it } from 'vitest';
import { EXERCISES, EX } from '../src/data/exercises';
import { createCoach, createPostureScanner, setupHint, synthFrames, type SynthOpts } from '../src/vision';
import type { Detector, Exercise, RepEvent } from '../src/types';

const PICK: Record<Detector, string> = {
  pushup: 'pushup', pike: 'pike', dip: 'dip', pullup: 'pullup', row: 'row-table', hang: 'hang', squat: 'squat', lunge: 'lunge',
  hinge: 'hinge', bridge: 'bridge', calf: 'calf-raise', situp: 'crunch', legraise: 'leg-raise', plank: 'plank', sideplank: 'side-plank',
  hollow: 'hollow', wallsit: 'wall-sit', superman: 'superman', jack: 'jacks', highknee: 'high-knees', climber: 'climbers',
  burpee: 'burpee', wallangel: 'wall-angel', birddog: 'bird-dog',
};
const DETECTORS = Object.keys(PICK) as Detector[];

function run(ex: Exercise, o: SynthOpts) {
  const coach = createCoach(ex);
  const events: RepEvent[] = [];
  coach.onRep((r) => events.push(r));
  let cues = 0, last: string | null = null, lastAt = -1e9, minGap = 1e9;
  for (const f of synthFrames(ex.camera!.detector, { variant: ex.id, ...o })) {
    const s = coach.update(f);
    if (s.cue && s.cue !== last) { cues++; minGap = Math.min(minGap, f.t - lastAt); lastAt = f.t; }
    last = s.cue;
  }
  return { sum: coach.summary(), events, cues, minGap };
}

const PERTURB: Record<string, SynthOpts> = {
  clean: {}, n004: { noise: 0.004 }, n010: { noise: 0.01 }, tiltP: { tilt: 10 }, tiltM: { tilt: -10 }, drop10: { dropout: 0.1 },
  mirror: { mirror: true }, s06: { scale: 0.6 }, s12: { scale: 1.2 }, fast: { repMs: 1400 }, slow: { repMs: 4500 },
};
const moving = (d: Detector) => d === 'highknee' || d === 'climber';

describe('counting', () => {
  const table: Record<string, Record<string, number>> = {};
  const bad: string[] = [];
  for (const d of DETECTORS) {
    it(d, () => {
      const ex = EX[PICK[d]];
      table[d] = {};
      for (const [name, p] of Object.entries(PERTURB)) {
        const opts = { ...p };
        if (moving(d)) delete opts.repMs;
        if (d === 'burpee' && name === 'fast') opts.repMs = 2000;
        const { sum } = run(ex, { ...(ex.mode === 'hold' ? { seconds: 10 } : { reps: 5 }), ...opts });
        table[d][name] = sum.done;
        const exact = name === 'clean' || name === 'n004';
        const [want, tol] = ex.mode === 'hold' ? [moving(d) ? 8 : 10, moving(d) ? 2 : 1] : [5, exact ? 0 : 1];
        if (Math.abs(sum.done - want) > tol) bad.push(`${d}/${name}: ${sum.done} want ${want}`);
      }
    });
  }
  it('table', () => {
    console.log('detector   ' + Object.keys(PERTURB).join(' '));
    for (const [d, row] of Object.entries(table)) console.log(d.padEnd(11) + Object.entries(row).map(([k, v]) => String(v).padStart(k.length)).join(' '));
    expect(bad).toEqual([]);
  });
});

describe('every camera exercise', () => {
  it('counts its own synthetic movement', () => {
    const out: string[] = [];
    for (const ex of EXERCISES.filter((e) => e.camera)) {
      const { sum } = run(ex, ex.mode === 'hold' ? { seconds: 10 } : { reps: 5 });
      if (sum.done < (ex.mode === 'hold' ? 6 : 5)) out.push(`${ex.id}:${sum.done}`);
      expect(setupHint(ex).length).toBeGreaterThan(20);
    }
    console.log('short on their own synth:', out.join(' ') || 'none');
    expect(out).toEqual([]);
  }, 30000);
});

describe('faults', () => {
  const cases: [string, SynthOpts, string][] = [
    ['pushup', { fault: 'sag' }, 'Hips are sagging'], ['pushup', { fault: 'high' }, 'Hips too high'],
    ['pushup', { fault: 'shallow' }, 'Go lower'], ['pushup', { fault: 'lockout' }, 'Lock your arms out'],
    ['pushup', { fault: 'fast' }, 'Slow down'], ['squat', { fault: 'shallow' }, 'Go lower'], ['squat', { fault: 'chest' }, 'Chest up'],
    ['squat', { fault: 'heels' }, 'Keep heels down'], ['pullup', { fault: 'chin' }, 'Chin over the bar'],
    ['pullup', { fault: 'swing' }, 'Stop swinging'], ['hinge', { fault: 'back' }, 'Straighten your back'],
    ['plank', { fault: 'sag' }, 'Hips are sagging'], ['wall-sit', { fault: 'high' }, 'Go lower'],
  ];
  for (const [id, o, fix] of cases) {
    it(`${id} ${o.fault}`, () => {
      const good = run(EX[id], {}), r = run(EX[id], o);
      console.log(`${id} ${o.fault}: done ${r.sum.done} form ${good.sum.form}->${r.sum.form} fix "${r.sum.topFix}"`);
      if (EX[id].mode === 'hold') { expect(r.sum.done).toBeLessThan(good.sum.done); return; }
      expect(r.sum.topFix).toBe(fix);
      expect(r.sum.form).toBeLessThan(good.sum.form);
    });
  }
  it('cues are spaced', () => { expect(run(EX.pushup, { fault: 'sag', reps: 8 }).minGap).toBeGreaterThanOrEqual(2500); });
  it('tiny wobbles are ignored', () => { expect(run(EX.pushup, { rom: 0.3 }).sum.done).toBe(0); });
});

describe('cheating', () => {
  for (const id of ['pushup', 'squat', 'pullup', 'pushup-knee', 'pushup-incline']) {
    it(id, () => {
      for (const noise of [0, 0.006]) expect(run(EX[id], { cheat: true, noise }).sum.done).toBe(0);
    });
  }
});

describe('posture and empty', () => {
  it('scans a standing side view', () => {
    const sc = createPostureScanner();
    let scan = null;
    for (const f of synthFrames('hinge', { rom: 0, seconds: 4, reps: 2 })) scan = sc.update(f).scan ?? scan;
    console.log('posture', scan);
    expect(scan).not.toBeNull();
  });
  it('searching when nobody', () => {
    const c = createCoach(EX.squat);
    expect(c.update({ t: 1000, lm: [], aspect: 1.33 }).phase).toBe('searching');
  });
});
