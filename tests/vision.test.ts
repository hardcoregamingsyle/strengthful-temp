import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { EXERCISES, EX } from '../src/data/exercises';
import { advice, createCoach, createPostureScanner, drawSkeleton, setupHint, synthFrames, type SynthOpts } from '../src/vision';
import { cueLine, endLine, heard, holdLine, repLine, startLine } from '../src/ui/fx/lines';
import { hush, pickVoice, say, speak } from '../src/ui/fx/voice';
import type { Detector, Exercise, PoseFrame, RepEvent } from '../src/types';

const PICK: Record<Detector, string> = {
  pushup: 'pushup', pike: 'pike', dip: 'dip', pullup: 'pullup', row: 'row-table', hang: 'hang', squat: 'squat', lunge: 'lunge',
  hinge: 'hinge', bridge: 'bridge', calf: 'calf-raise', situp: 'crunch', legraise: 'leg-raise', plank: 'plank', sideplank: 'side-plank',
  hollow: 'hollow', wallsit: 'wall-sit', superman: 'superman', jack: 'jacks', highknee: 'high-knees', climber: 'climbers',
  burpee: 'burpee', wallangel: 'wall-angel', birddog: 'bird-dog', necklift: 'neck-lift',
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
        // a head lift has its own slow pace, set by the coach
        if (moving(d) || d === 'necklift') delete opts.repMs;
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

/* ------------------------------------------------------------------ the voice, the advice and the drawing */

describe('what the coach says', () => {
  const squat = EX.squat!;
  it('starts a set with the tip, or the first cue without one', () => {
    expect(startLine(squat, 'Lower for three seconds').text).toBe('Squat. Lower for three seconds');
    for (const tip of [undefined, '', '   ']) expect(startLine(squat, tip).text).toBe(`Squat. ${squat.cues[0]}`);
  });
  it('counts every rep and says when two and one are left', () => {
    expect([1, 7, 8, 9, 10, 11].map((n) => repLine({ n, target: 10 }).text)).toEqual(['1', '7', '8. Two more', '9. Last one', '10. That is the target', '11']);
    expect(repLine({ n: 4, target: null }).text).toBe('4');
    expect(repLine({ n: 1, target: 2 }).text).toBe('1');
  });
  it('puts a fix ahead of the count, without repeating one habit on every rep', () => {
    expect(repLine({ n: 3, target: 10, fix: 'Go lower' })).toEqual({ text: 'Go lower', kind: 'fix' });
    const said = { text: 'Go lower', n: 3 };
    expect(repLine({ n: 4, target: 10, fix: 'Go lower', said }).text).toBe('4');
    expect(repLine({ n: 6, target: 10, fix: 'Go lower', said }).kind).toBe('fix');
    expect(repLine({ n: 4, target: 10, fix: 'Chest up', said }).text).toBe('Chest up');
    // a new set starts its numbers again, so the old memory must not silence it
    expect(repLine({ n: 1, target: 10, fix: 'Go lower', said: { text: 'Go lower', n: 9 } }).kind).toBe('fix');
  });
  it('calls halfway and the last ten seconds of a hold once each, even when seconds are skipped', () => {
    const calls = (target: number, step: number) => { const out: string[] = []; for (let s = step; s <= target + 6; s += step) { const l = holdLine(s - step, s, target); if (l) out.push(l.text); } return out; };
    for (const step of [1, 2, 3]) {
      expect(calls(30, step)).toEqual(['Halfway', 'Ten seconds left', 'Target. Hold longer if you can']);
      expect(calls(20, step)).toEqual(['Halfway. Ten seconds left', 'Target. Hold longer if you can']);
    }
    expect(calls(5, 1)).toEqual(['Target. Hold longer if you can']);
    expect(holdLine(9, 9, 20)).toBeNull();
    expect(holdLine(1, 2, null)).toBeNull();
  });
  it('speaks warnings and fixes, and keeps praise quiet', () => {
    expect(cueLine('Keep going', 'fix')!.kind).toBe('fix');
    expect(cueLine('Turn sideways to the camera', 'setup')!.kind).toBe('fix');
    expect(cueLine('Nice one', 'good')).toBeNull();
    expect(cueLine(null, null)).toBeNull();
  });
  it('ends a set with what happened and one thing to improve', () => {
    expect(endLine({ done: 12, hold: true, over: true, advice: 'Keep your hips level.' }).text).toBe('Hold broken at 12 seconds. Keep your hips level.');
    expect(endLine({ done: 1, hold: false, over: true })).toEqual({ text: 'Set done, 1 rep.', kind: 'fix' });
    expect(endLine({ done: 10, hold: false }).text).toBe('Nice work');
    expect(endLine({ done: 10, hold: false, advice: 'Go a bit deeper.' })).toEqual({ text: 'Go a bit deeper.', kind: 'fix' });
  });
  it('honours voice off, and says only fixes when calm', () => {
    const all = [startLine(squat), repLine({ n: 1, target: 5 }), repLine({ n: 1, target: 5, fix: 'Go lower' }), holdLine(4, 5, 10)!, cueLine('Keep going', 'fix')!];
    expect(all.map((l) => heard(l, { voice: false, calm: false })).filter(Boolean)).toEqual([]);
    expect(all.map((l) => heard(l, { voice: true, calm: true })).filter(Boolean).map((l) => l!.text)).toEqual(['Go lower', 'Keep going']);
    expect(all.every((l) => heard(l, { voice: true, calm: false }))).toBe(true);
  });
});

describe('the voice itself', () => {
  const v = (lang: string, localService: boolean, name = '') => ({ lang, localService, name });
  it('only picks a voice that runs on the device', () => {
    expect(pickVoice([v('en-US', false, 'Google US English'), v('hi-IN', true), v('en-GB', true), v('en_US', true)], true)).toBe(3);
    expect(pickVoice([v('en-US', false), v('fr-FR', true)], true)).toBeNull();
    expect(pickVoice([v('en-US', false)], false)).toBeUndefined();
    expect(pickVoice([], true)).toBeUndefined();
  });
  it('never talks over a fix', () => {
    const spoken: { text: string; end?: () => void }[] = [];
    vi.stubGlobal('window', { speechSynthesis: { speak: (u: { text: string; onend?: () => void }) => spoken.push({ text: u.text, end: u.onend }), cancel: () => {}, getVoices: () => [] } });
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
    hush();
    speak(repLine({ n: 1, target: 9 }));
    speak(repLine({ n: 2, target: 9, fix: 'Go lower' }));
    speak(repLine({ n: 3, target: 9 }));
    speak({ text: '3', kind: 'chat' }, { force: true });
    say('Ten seconds', { force: true });
    expect(spoken.map((s) => s.text)).toEqual(['1', 'Go lower']);
    spoken.at(-1)!.end!();
    speak(repLine({ n: 4, target: 9 }));
    expect(spoken.at(-1)!.text).toBe('4');
    vi.unstubAllGlobals();
  });
});

describe('advice', () => {
  it('has its own words for every fault the camera can find', () => {
    const src = readFileSync(new URL('../src/vision/detectors.ts', import.meta.url), 'utf8');
    const faults = [...new Set([...src.matchAll(/'([A-Z][^']{3,})'/g)].map((m) => m[1]!))];
    expect(faults.length).toBeGreaterThan(30);
    // the head lift coach keeps its own list (neck.ts)
    const head = ['Keep your chin tucked', 'Only your head lifts', 'Hands off your head', 'A bit lower'];
    for (const ex of EXERCISES.filter((e) => e.camera)) for (const f of [...faults, ...head, 'Lock your arms out', 'Slow down']) {
      const a = advice(ex, f)!;
      expect(a, f).not.toMatch(/^Work on this/);
      expect(a.split(/(?<=\.)\s+/).length, a).toBeLessThanOrEqual(2);
      expect(a, a).not.toMatch(/weight loss|lose weight|bmi|\bfat\b|calorie/i);
    }
    expect(advice(EX.squat!, null)).toBeNull();
    expect(advice(EX.squat!, 'Something new')).toBe('Work on this next time: something new.');
    expect(advice(EX.pushup!, 'Go lower')).not.toBe(advice(EX.squat!, 'Go lower'));
  });
});

describe('the drawing over the camera', () => {
  type Seg = { a: number[]; b: number[]; style: string };
  function canvas() {
    const segs: Seg[] = [], dots: { at: number[]; style: string }[] = [], rings: { at: number[]; style: string }[] = [];
    let from = [0, 0], to: number[] | null = null, arc: number[] = [];
    const ctx = {
      strokeStyle: '', fillStyle: '', lineWidth: 0, lineCap: '',
      clearRect() { segs.length = dots.length = rings.length = 0; }, save() {}, restore() {}, beginPath() { to = null; },
      moveTo(x: number, y: number) { from = [x, y]; }, lineTo(x: number, y: number) { to = [x, y]; },
      arc(x: number, y: number) { arc = [x, y]; },
      stroke() { if (to) segs.push({ a: from, b: to, style: this.strokeStyle }); else rings.push({ at: arc, style: this.strokeStyle }); },
      fill() { dots.push({ at: arc, style: this.fillStyle }); },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, segs, dots, rings };
  }
  const size = { width: 640, height: 480, mirror: false };
  const state = (badJoints: number[] = []) => ({ ...createCoach(EX.squat!).update({ t: 1, lm: [], aspect: 4 / 3 }), badJoints });
  const spot = (f: PoseFrame, i: number) => [f.lm[i]!.x * 640, f.lm[i]!.y * 480];
  const near = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!) < 1.5;
  const frame = () => synthFrames('squat', { reps: 1 })[40]!;

  it('from the side: the near side only, one torso line, a head circle, no feet', () => {
    const c = canvas(), f = frame();
    drawSkeleton(c.ctx, f, state(), { ...size, view: 'side' });
    expect(c.segs).toHaveLength(5);
    for (const i of [12, 14, 16, 24, 26, 28, 29, 30, 31, 32]) for (const s of c.segs) expect(near(s.a, spot(f, i)) && near(s.b, spot(f, i)), String(i)).toBe(false);
    for (const i of [29, 31]) expect(c.segs.some((s) => near(s.a, spot(f, i)) || near(s.b, spot(f, i)))).toBe(false);
    expect(c.dots).toHaveLength(6);
    expect(c.rings).toHaveLength(1);
    expect(c.dots.some((d) => near(d.at, spot(f, 0)))).toBe(false);
  });
  it('hides what it is not sure of', () => {
    const c = canvas(), f = frame();
    f.lm[15] = { ...f.lm[15]!, v: 0.3 };
    drawSkeleton(c.ctx, f, state(), { ...size, view: 'side' });
    expect([c.segs.length, c.dots.length]).toEqual([4, 5]);
  });
  it('is red only where the fault is, on the side you can see', () => {
    const c = canvas();
    drawSkeleton(c.ctx, frame(), state([24, 23]), { ...size, view: 'side' });
    expect(c.dots.filter((d) => d.style === '#E5343D')).toHaveLength(1);
    expect(c.segs.filter((s) => s.style === '#E5343D')).toHaveLength(0);
    const knees = canvas();
    drawSkeleton(knees.ctx, synthFrames('squat', { reps: 1, variant: 'cossack' })[10]!, state([29, 30]), { ...size, view: 'front' });
    expect(knees.dots.filter((d) => d.style === '#E5343D')).toHaveLength(2);
  });
  it('steadies a shiver but follows a jump at once', () => {
    const c = canvas(), f = frame();
    const moved = (dx: number, t: number): PoseFrame => ({ ...f, t, lm: f.lm.map((l) => ({ ...l, x: l.x + dx })) });
    const hip = () => c.dots[3]!.at[0]!;
    drawSkeleton(c.ctx, moved(0, 1000), state(), { ...size, view: 'side' });
    const start = hip();
    drawSkeleton(c.ctx, moved(0.01, 1033), state(), { ...size, view: 'side' });
    expect(hip() - start).toBeGreaterThan(1);
    expect(hip() - start).toBeLessThan(5);
    drawSkeleton(c.ctx, moved(0.3, 1066), state(), { ...size, view: 'side' });
    expect(hip() - start).toBeCloseTo(0.3 * 640, 0);
  });
});
