import type { CoachPhase, CoachState, Exercise, FormCoach, PoseFrame, RepEvent, SetSummary } from '../types';
import { specFor, type Body, type Fault, type Measure } from './detectors';
import { PoseFilter } from './filters';
import { clamp, dist, mid, SIDE_IDX, toPoints, type P, type Side } from './geometry';

const PRAISE = ['Nice one', 'Good shape', 'Clean reps', 'That was solid'];
const PART_KEYS = Object.keys(SIDE_IDX.l) as (keyof Side)[];

interface Rep {
  start: number; peak: number; low: number; lowAt: number; min: number; max: number;
  drift: number; anchor: P | null; frames: number; faults: Map<string, number>;
  /** sit-to-stand: the rep that starts from the chair */
  seated?: boolean;
  /** negative pull-up: the rep that starts with the hands already up */
  fromTop?: boolean;
  /** when the body first got back near the start */
  backAt?: number;
}

export function createCoach(ex: Exercise): FormCoach {
  const spec = specFor(ex);
  const front = ex.camera?.view === 'front';
  const hold = ex.mode === 'hold';
  const det = ex.camera?.detector ?? 'squat';
  // push, pull and bridge moves must come nearly all the way back, or pumping at one end would count
  // a scap pull is tiny, so it has to come back further still
  const home = det === 'hang' ? 0.2 : ['pushup', 'pike', 'dip', 'row', 'pullup', 'bridge'].includes(det) ? 0.35 : 0.45;
  const filter = new PoseFilter();
  const listeners: ((r: RepEvent) => void)[] = [];

  let mem: Record<string, number> = {};
  let events: RepEvent[] = [];
  let lengths = { T: 0, L: 0, A: 0 };
  let side: 'l' | 'r' = 'l';
  let reps = 0, clean = 0, holdSec = 0, form = 100, depth = 0;
  let lastT = 0, seenAt = -1e9, badSince: number | null = null, offSince: number | null = null;
  let armed = false, rep: Rep | null = null;
  let topT = 0, topTravel = 0, topAnchor: P | null = null;
  let phase: CoachPhase = 'searching';
  let cue: string | null = null, cueKind: CoachState['cueKind'] = null, cueAt = -1e9;
  let badJoints: number[] = [], badUntil = 0;
  let holdFaults = new Map<string, number>();

  const say = (t: number, text: string, kind: NonNullable<CoachState['cueKind']>) => {
    // praise yields to fixes, and nothing repeats faster than every 2.5 s
    if (t - cueAt < 2500) return;
    cue = text; cueKind = kind; cueAt = t;
  };

  function finish(t: number, r: Rep, travel: number) {
    const dur = t - r.start;
    if (dur < (spec.minRepMs ?? 450)) return;
    // hopping up into the hang is not a negative: the hips must end well below the top
    if (r.fromTop && spec.minTravel !== undefined && travel - r.min < spec.minTravel) return;
    // an honest try that fell short gets told why
    if (r.peak < 0.45 || (spec.minTravel !== undefined && r.max - r.min < spec.minTravel)) { if (r.peak >= 0.35) say(t, spec.short, 'fix'); return; }
    // a dip keeps the hands still; standing curls do not
    if (r.drift > (det === 'dip' ? 0.25 : 0.55)) return;
    const rom = clamp(r.peak);
    const align = [...r.faults].filter(([, n]) => n / r.frames > 0.25).map(([m]) => m);
    const locked = !spec.lockout || r.low <= 0.14;
    const fast = dur < (spec.minRepMs ?? 1150);
    const faults: string[] = [];
    if (rom < 0.9) faults.push(spec.short);
    faults.push(...align.filter((m) => !faults.includes(m)));
    if (!locked) faults.push(spec.lockout!);
    if (fast) faults.push('Slow down');
    const quality = Math.round(45 * rom + (align.length || (det === 'pullup' && rom < 0.85) ? 0 : 35) + (fast ? 0 : 10) + (locked ? 10 : 0));
    const ev: RepEvent = { index: ++reps, quality, clean: quality >= 70 && rom >= 0.85, rom, durationMs: dur, faults };
    if (ev.clean) clean++;
    events.push(ev);
    form = events.length === 1 ? quality : Math.round(form * 0.6 + quality * 0.4);
    if (faults.length) say(t, faults[0], 'fix');
    else if (reps % 3 === 1) say(t, PRAISE[Math.floor(reps / 3) % PRAISE.length], 'good');
    listeners.forEach((cb) => cb(ev));
  }

  function body(f: PoseFrame): { b: Body | null; why: string } {
    const lm = filter.next(f);
    const pts = toPoints(lm, f.aspect);
    const pick = (k: 'l' | 'r') => Object.fromEntries(PART_KEYS.map((p) => [p, pts[SIDE_IDX[k][p]]])) as unknown as Side;
    const vis = (k: 'l' | 'r', p: keyof Side) => lm[SIDE_IDX[k][p]].v;
    const score = (k: 'l' | 'r') => spec.need.reduce((s, p) => s + vis(k, p), 0);
    const other = side === 'l' ? 'r' : 'l';
    if (ex.id === 'pushup-onearm') {
      // the working arm is the one whose hand is lower, not the one seen best
      const y = (k: 'l' | 'r', p: keyof Side) => pts[SIDE_IDX[k][p]].y;
      if (y(other, 'wr') > y(side, 'wr') + 0.2 * dist(pts[SIDE_IDX[side].sh], pts[SIDE_IDX[side].hip])) {
        // whatever the other arm started is not a rep
        side = other; rep = null; armed = false;
      }
    } else if (score(other) > score(side) + 0.6) side = other;
    // one-arm chin-up: only the hand on the bar matters
    const grip: 'l' | 'r' | null = ex.id === 'chinup-onearm' ? (pts[SIDE_IDX.l.wr].y <= pts[SIDE_IDX.r.wr].y ? 'l' : 'r') : null;
    const missing = spec.need.filter((p) => (grip && (p === 'wr' || p === 'el') ? vis(grip, p) : front ? Math.min(vis('l', p), vis('r', p)) : vis(side, p)) < 0.4);
    if (missing.length) {
      const feet = missing.some((p) => p === 'an' || p === 'toe');
      return { b: null, why: feet ? 'Step back so I can see your feet' : 'Step back so I can see all of you' };
    }
    const l = pick('l'), r = pick('r');
    const s = front ? (Object.fromEntries(PART_KEYS.map((p) => [p, mid(l[p], r[p])])) as unknown as Side) : side === 'l' ? l : r;
    if (grip) { const g = grip === 'l' ? l : r; s.wr = { x: s.wr.x, y: g.wr.y }; s.el = g.el; }
    const T = dist(s.sh, s.hip), L = dist(s.hip, s.kn) + dist(s.kn, s.an), A = dist(s.sh, s.el) + dist(s.el, s.wr);
    const track = (old: number, v: number) => (!old ? v : v > old ? old + (v - old) * 0.15 : old + (v - old) * 0.002);
    lengths = { T: track(lengths.T, T), L: track(lengths.L, L), A: track(lengths.A, A) };
    if (lengths.T < 0.03) return { b: null, why: 'Come a bit closer' };
    const b: Body = { s, l, r, nose: pts[0], ...lengths };
    // Facing the camera shows wide shoulders; side view detectors need them stacked.
    const wide = !front && s.sh.y < s.hip.y - 0.7 * lengths.T && dist(l.sh, r.sh) > 0.55 * lengths.T;
    return { b, why: wide ? 'Turn sideways to the camera' : '' };
  }

  function paint(t: number, faults: Fault[]) {
    if (faults.length) { badJoints = faults[0].joints; badUntil = t + 600; }
    else if (t > badUntil) badJoints = [];
  }

  function stepHold(t: number, dt: number, m: Measure) {
    const faults = m.faults ?? [];
    const good = m.ok && !faults.length;
    paint(t, m.ok ? faults : []);
    if (good) badSince = null;
    else badSince ??= t;
    const counting = good || (holdSec > 0 && badSince !== null && t - badSince <= 400);
    if (counting) { holdSec += dt; phase = 'holding'; }
    else phase = holdSec > 0 ? 'paused' : 'setup';
    if (m.ok) form = Math.round(form + ((good ? 100 : 40) - form) * Math.min(1, dt));
    if (!good && m.ok && t - (badSince ?? t) > 400) {
      say(t, faults[0].msg, 'fix');
      holdFaults.set(faults[0].msg, (holdFaults.get(faults[0].msg) ?? 0) + 1);
    } else if (!m.ok) say(t, setupHint(ex), 'setup');
    else if (holdSec > 5 && t - cueAt > 9000) say(t, 'Keep it there', 'good');
  }

  function stepReps(t: number, m: Measure) {
    if (!m.ok) {
      offSince ??= t;
      if (t - offSince > 700) { rep = null; armed = false; phase = 'setup'; say(t, setupHint(ex), 'setup'); }
      return;
    }
    offSince = null;
    depth = clamp(m.depth);
    const d = m.depth, travel = m.travel ?? 0;
    paint(t, rep ? (m.faults ?? []) : []);
    if (!rep) {
      // sit to stand starts seated: the first stand up counts
      // negative pull-ups start at the top the same way
      if (!armed && (ex.id === 'sit-to-stand' || ex.id === 'negative-pullup') && d > 0.8) {
        armed = true;
        rep = { start: t, peak: 1, low: 1, lowAt: 0, min: travel, max: travel, drift: 0, anchor: null, frames: 1, faults: new Map(), seated: ex.id === 'sit-to-stand', fromTop: ex.id === 'negative-pullup' };
        if (rep.seated) phase = 'ready';
        return;
      }
      if (d < 0.3) armed = true;
      phase = armed ? 'ready' : 'setup';
      if (!armed) return;
      if (d < 0.15 || !topT) { topT = t; topTravel = travel; topAnchor = m.anchor ?? null; }
      else { topTravel = d < 0.3 ? travel : topTravel; }
      if (d >= 0.3) {
        rep = { start: topT, peak: d, low: 1, lowAt: 0, min: Math.min(travel, topTravel), max: Math.max(travel, topTravel), drift: 0, anchor: topAnchor, frames: 0, faults: new Map() };
        phase = 'lowering';
      }
      return;
    }
    rep.frames++;
    rep.peak = Math.max(rep.peak, d);
    rep.min = Math.min(rep.min, travel);
    rep.max = Math.max(rep.max, travel);
    if (m.anchor && rep.anchor) rep.drift = Math.max(rep.drift, dist(m.anchor, rep.anchor) / (lengths.T || 1));
    for (const f of m.faults ?? []) rep.faults.set(f.msg, (rep.faults.get(f.msg) ?? 0) + 1);
    const returning = d < rep.peak - 0.15;
    phase = returning ? 'rising' : d > 0.8 ? (rep.seated ? 'ready' : 'bottom') : 'lowering';
    if (!returning) {
      // turned back down after stopping short of the start
      if (rep.low >= home && rep.low < 0.45 && d > rep.low + 0.18) say(t, spec.lockout ?? spec.short, 'fix');
      rep.low = 1; rep.lowAt = 0; rep.backAt = 0; return;
    }
    if (d < home && !rep.backAt) rep.backAt = t;
    if (d < rep.low) rep.low = d;
    if (d < 0.2 && !rep.lowAt) rep.lowAt = t;
    const back = (rep.low < 0.2 && (d < 0.07 || d > rep.low + 0.1 || t - rep.lowAt > 350)) || (rep.low < home && d > rep.low + 0.18)
      || (home < 0.45 && rep.low < home && !!rep.backAt && t - rep.backAt > 1000);
    // a lunge is over only when the hips are half way up again: stepping back lifts a foot and fools the knees
    if (back && (det !== 'lunge' || travel > (rep.min + rep.max) / 2)) {
      const r = rep;
      rep = null; topT = t; topTravel = travel; topAnchor = m.anchor ?? null; phase = 'ready';
      finish(t, r, travel);
    }
  }

  return {
    update(f: PoseFrame): CoachState {
      const t = f.t;
      const dt = lastT ? clamp((t - lastT) / 1000, 0, 0.2) : 0;
      lastT = t;
      if (cue && t - cueAt > 2000) { cue = null; cueKind = null; }
      if (f.lm.length >= 33) {
        const { b, why } = body(f);
        if (b) {
          seenAt = t;
          const m = spec.measure(b, mem);
          if (why) m.ok = m.ok && (rep !== null || holdSec > 0);
          if (hold) stepHold(t, dt, m); else stepReps(t, m);
          if (!m.ok && why) say(t, why, 'setup');
        } else if (t - seenAt > 700) {
          phase = 'setup'; say(t, why, 'setup');
        }
      } else if (t - seenAt > 700) {
        phase = 'searching'; rep = null; armed = false; badJoints = [];
        say(t, "I can't see you yet", 'setup');
      }
      return { phase, reps, cleanReps: clean, holdSec, depth, form, cue, cueKind, badJoints };
    },
    onRep(cb) { listeners.push(cb); },
    reset() {
      filter.reset(); mem = {}; events = []; holdFaults = new Map(); lengths = { T: 0, L: 0, A: 0 };
      reps = clean = holdSec = depth = lastT = topT = 0; form = 100; seenAt = cueAt = -1e9;
      badSince = offSince = null; armed = false; rep = null; phase = 'searching'; cue = cueKind = null; badJoints = [];
    },
    summary(): SetSummary {
      if (hold) {
        const top = [...holdFaults].sort((a, b) => b[1] - a[1])[0];
        const done = Math.floor(holdSec);
        return { done, cleanReps: done, form: holdSec ? form : 0, topFix: top && form < 85 ? top[0] : null, slowdown: 0 };
      }
      const n = events.length;
      const counts = new Map<string, number>();
      events.forEach((e) => e.faults.forEach((m) => counts.set(m, (counts.get(m) ?? 0) + 1)));
      const top = [...counts].sort((a, b) => b[1] - a[1])[0];
      const avg = (a: RepEvent[]) => a.reduce((s, e) => s + e.durationMs, 0) / a.length;
      return {
        done: reps, cleanReps: clean,
        form: n ? Math.round(events.reduce((s, e) => s + e.quality, 0) / n) : 0,
        topFix: top && top[1] >= n * 0.25 ? top[0] : null,
        slowdown: n >= 4 ? clamp(1 - avg(events.slice(0, 2)) / avg(events.slice(-2))) : 0,
      };
    },
  };
}

/** One sentence on where to put the phone. */
export function setupHint(ex: Exercise): string {
  if (!ex.camera) return 'No camera needed for this one.';
  const d = ex.camera.detector;
  if (ex.camera.view === 'front') {
    return d === 'pullup' || d === 'hang'
      ? 'Stand the phone facing the bar, far enough back to see your hands and hips.'
      : 'Stand the phone at hip height, facing you, about 3 steps away.';
  }
  const low = ['pushup', 'pike', 'plank', 'sideplank', 'hollow', 'superman', 'situp', 'legraise', 'bridge', 'climber', 'birddog', 'row'];
  return low.includes(d)
    ? 'Put the phone on the floor to your side, about 2 steps away, so your whole body fits.'
    : 'Stand the phone at hip height to your side, about 3 steps away, so your head and feet fit.';
}
