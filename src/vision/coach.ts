import type { CoachPhase, CoachState, Exercise, FormCoach, PoseFrame, RepEvent, SetSummary } from '../types';
import { specFor, type Body, type Fault, type Measure } from './detectors';
import { PoseFilter } from './filters';
import { createNeckCoach } from './neck';
import { clamp, dist, mid, SIDE_IDX, toPoints, type P, type Side } from './geometry';

const PRAISE = ['Nice one', 'Good shape', 'Clean reps', 'That was solid'];
const PART_KEYS = Object.keys(SIDE_IDX.l) as (keyof Side)[];

/** What counts as honest work. Times in ms unless said. */
export const RULES = {
  /** holds: out of position this long still counts, for a wobble or a tracking blink */
  slack: 300,
  /** holds: a longer break than this ends the stretch */
  grace: 1500,
  /** holds: with fewer counted seconds than this, a long break just starts again */
  keep: 3,
  /** holds: back in position this long before a break is over, so one lucky frame does not end a rest */
  back: 150,
  /** rep sets: this long with no movement is called out, and this long ends the set. Easing in and out of a rep
      adds up to a second, so these are a stand still of about 2 and 4 seconds */
  pause: 2700,
  stop: 4700,
};

interface Rep {
  start: number; peak: number; low: number; lowAt: number; min: number; max: number;
  drift: number; anchor: P | null; frames: number; faults: Map<string, number>;
  /** sit-to-stand: the rep that starts from the chair */
  seated?: boolean;
  /** negative pull-up: the rep that starts with the hands already up */
  fromTop?: boolean;
  /** when the body first got back near the start */
  backAt?: number;
  /** the smallest and largest smoothed depth seen */
  lo: number; hi: number;
  /** torso length at the start, and how far it has strayed: a big change is the person or the phone moving, not the body */
  T0: number; scaled: number;
  /** why this one cannot count, if it is not simply short */
  short?: string;
}

/** Once `target` is reached, stopping is finishing: a broken hold is not a fault and nobody is told to keep going. */
export function createCoach(ex: Exercise, target?: number | null): FormCoach {
  // a head lift is a few centimetres: it has its own way of measuring
  if (ex.camera?.detector === 'necklift') return createNeckCoach(ex, target);
  const spec = specFor(ex);
  const front = ex.camera?.view === 'front';
  const hold = ex.mode === 'hold';
  const det = ex.camera?.detector ?? 'squat';
  // push, pull and bridge moves must come nearly all the way back, or pumping at one end would count
  // a scap pull is tiny, so it has to come back further still
  const home = det === 'hang' ? 0.2 : ['pushup', 'pike', 'dip', 'row', 'pullup', 'bridge'].includes(det) ? 0.35 : 0.45;
  // the most movement a jumpy picture can be asked to show. A calf raise is a few centimetres, so noise alone can fill
  // most of its range: it gets no limit
  const most = det === 'calf' ? Infinity : 0.75;
  // a safety net: however jumpy the picture is, a set with no new rep for this long is over
  const longest = Math.max(15000, ex.secPerRep * 5000);
  // a negative pull-up means climbing back up between reps, so its pauses are allowed to be longer
  const climb = ex.id === 'negative-pullup' ? 3500 : 0;
  const filter = new PoseFilter();
  const listeners: ((r: RepEvent) => void)[] = [];

  let mem: Record<string, number> = {};
  let events: RepEvent[] = [];
  let lengths = { T: 0, L: 0, A: 0 };
  /* the last half second of raw lengths, so one bad picture cannot stretch the ruler */
  let recent: { t: number; T: number; L: number; A: number }[] = [];
  let smallSince: number | null = null, torso = 0;
  let side: 'l' | 'r' = 'l';
  let reps = 0, clean = 0, holdSec = 0, form = 100, depth = 0;
  let lastT = 0, seenAt = -1e9, offSince: number | null = null;
  let armed = false, rep: Rep | null = null;
  let topT = 0, topTravel = 0, topDepth = 0, topAnchor: P | null = null;
  let phase: CoachPhase = 'searching';
  let cue: string | null = null, cueKind: CoachState['cueKind'] = null, cueAt = -1e9;
  let badJoints: number[] = [], badUntil = 0;
  let holdFaults = new Map<string, number>();
  /* the current break in a hold */
  let badSince: number | null = null, goodSince: number | null = null, slack = RULES.slack;
  let mark = { sec: 0, form: 100 }, brokeOn: string | null = null, over = false;
  /* when a rep set last moved and last counted */
  let movedAt = 0, repAt = 0;
  /* depth with the jumpiness taken out, and how jumpy the picture is */
  let smooth: number | null = null, from = 0, shake = 0, d1: number | null = null, d2: number | null = null;

  const show = (t: number, text: string, kind: NonNullable<CoachState['cueKind']>) => { cue = text; cueKind = kind; cueAt = t; };
  const say = (t: number, text: string, kind: NonNullable<CoachState['cueKind']>) => {
    // praise yields to fixes, and nothing repeats faster than every 2.5 s
    if (t - cueAt >= 2500) show(t, text, kind);
  };

  function finish(t: number, r: Rep, travel: number) {
    const dur = t - r.start;
    if (dur < (spec.minRepMs ?? 450)) return;
    // hopping up into the hang is not a negative: the hips must end well below the top
    if (r.fromTop && spec.minTravel !== undefined && travel - r.min < spec.minTravel) return;
    // an honest try that fell short gets told why
    if (r.peak < 0.45 || (spec.minTravel !== undefined && r.max - r.min < spec.minTravel)) { if (r.peak >= 0.35) say(t, r.short ?? spec.short, 'fix'); return; }
    // a dip keeps the hands still; standing curls do not
    if (r.drift > (det === 'dip' ? 0.25 : 0.55)) return;
    // seen from the side the torso keeps its length, unless it was the distance that changed
    if (!front && r.scaled > 0.25) return;
    // a still body on a jumpy picture looks like little reps: on such a picture the smoothed move must be clearly real.
    // Usually three quarters of the range is proof enough: at a few pictures a second an honest rep bends so sharply that
    // it reads as jumpy itself, and the very top and bottom of a quick one fall between two pictures
    if (r.hi - r.lo < (shake < 0.045 ? 0.2 : Math.min(most, 0.4 + 1.5 * shake))) return;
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
    movedAt = repAt = t;
    if (ev.clean) clean++;
    events.push(ev);
    form = events.length === 1 ? quality : Math.round(form * 0.6 + quality * 0.4);
    if (faults.length) say(t, faults[0], 'fix');
    else if (reps % 3 === 1) say(t, PRAISE[Math.floor(reps / 3) % PRAISE.length], 'good');
    listeners.forEach((cb) => cb(ev));
  }

  /** How long this person's torso, leg and arm are on screen right now: the longest seen lately. */
  function ruler(t: number, T: number, L: number, A: number) {
    const dt = recent.length ? clamp((t - recent[recent.length - 1]!.t) / 1000, 0, 0.2) : 0;
    recent.push({ t, T, L, A });
    while (recent.length > 1 && t - recent[0]!.t > 500) recent.shift();
    const med = (k: 'T' | 'L' | 'A') => recent.map((x) => x[k]).sort((a, b) => a - b)[recent.length >> 1]!;
    const now = { T: med('T'), L: med('L'), A: med('A') };
    torso = now.T;
    // torso and legs both clearly smaller for a second: the person stepped back, so measure afresh
    const far = front ? 0.8 : 0.85;
    if (now.T < far * lengths.T && now.L < far * lengths.L) smallSince ??= t;
    else smallSince = null;
    if (!lengths.T || (smallSince !== null && t - smallSince > 1000)) {
      // whatever was half done on the old ruler is not a rep
      if (lengths.T) { rep = null; armed = false; }
      lengths = now; smallSince = null; return;
    }
    // quick to grow, slow to shrink: a limb pointing at the camera looks short for a moment
    const up = 1 - Math.exp(-dt * 5), down = 1 - Math.exp(-dt / 16);
    const track = (old: number, v: number) => old + (v - old) * (v > old ? up : down);
    lengths = { T: track(lengths.T, now.T), L: track(lengths.L, now.L), A: track(lengths.A, now.A) };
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
    ruler(f.t, T, L, A);
    if (lengths.T < 0.03) return { b: null, why: 'Come a bit closer' };
    const b: Body = { s, l, r, nose: pts[0], t: f.t, ...lengths };
    // Facing the camera shows wide shoulders; side view detectors need them stacked.
    const wide = !front && s.sh.y < s.hip.y - 0.7 * lengths.T && dist(l.sh, r.sh) > 0.55 * lengths.T;
    return { b, why: wide ? 'Turn sideways to the camera' : '' };
  }

  function paint(t: number, faults: Fault[]) {
    if (faults.length) { badJoints = faults[0].joints; badUntil = t + 600; }
    else if (t > badUntil) badJoints = [];
  }

  /** The break went on too long. A real stretch is banked as it stood, a tiny one starts again. */
  function endStretch(t: number) {
    if (mark.sec >= RULES.keep) {
      over = true; holdSec = mark.sec; form = mark.form; phase = 'paused';
      if (target && mark.sec >= target) show(t, 'Target done', 'good'); else show(t, 'Hold broken', 'fix');
    } else {
      holdSec = 0; form = 100; slack = RULES.slack; holdFaults = new Map(); badSince = null; brokeOn = null; phase = 'setup';
    }
  }

  /** One unbroken stretch. `m` is null when the body is not seen. */
  function stepHold(t: number, dt: number, m: Measure | null) {
    const faults = m?.faults ?? [];
    const good = !!m?.ok && !faults.length;
    if (m) paint(t, m.ok ? faults : []);
    if (good) goodSince ??= t;
    else goodSince = null;
    if (good && (badSince === null || t - goodSince! >= RULES.back)) {
      badSince = brokeOn = null;
      // the slack fills up again slowly, so flickering in and out of position earns next to nothing
      slack = Math.min(RULES.slack, slack + dt * 200);
      holdSec += dt; phase = 'holding';
    } else {
      if (badSince === null) { badSince = t; mark = { sec: holdSec, form }; }
      if (holdSec > 0 && slack > 0) { slack -= dt * 1000; holdSec += dt; phase = 'holding'; }
      else phase = holdSec > 0 ? 'paused' : 'setup';
      if (m?.ok && faults.length) brokeOn ??= faults[0].msg;
      if (holdSec > 0 && t - badSince > RULES.grace) { endStretch(t); return; }
    }
    if (m?.ok) form = Math.round(form + ((good ? 100 : 40) - form) * Math.min(1, dt));
    if (good) { if (holdSec > 5 && t - cueAt > 9000) say(t, 'Keep it there', 'good'); return; }
    if (t - badSince! <= 400 || (target && holdSec >= target)) return;
    if (m?.ok && faults.length) {
      say(t, faults[0].msg, 'fix');
      holdFaults.set(faults[0].msg, (holdFaults.get(faults[0].msg) ?? 0) + 1);
    } else if (holdSec > 0) say(t, 'Get back into position', 'fix');
    else if (m) say(t, setupHint(ex), 'setup');
  }

  function stepReps(t: number, dt: number, m: Measure) {
    if (!m.ok) {
      offSince ??= t;
      if (t - offSince > 700) { rep = null; armed = false; phase = 'setup'; say(t, setupHint(ex), 'setup'); }
      return;
    }
    offSince = null;
    depth = clamp(m.depth);
    smooth ??= from = depth;
    smooth += (depth - smooth) * Math.min(1, dt * 6);
    // a real move bends smoothly, noise zigzags
    if (d1 !== null && d2 !== null) shake += (Math.abs(m.depth - 2 * d1 + d2) - shake) * Math.min(1, dt * 2);
    d2 = d1; d1 = m.depth;
    // moving means going into a rep, or the smoothed depth going somewhere during one. Deep in a real rep a
    // smaller move counts, so a held bottom is not read as giving up. Bobbing about at the top does not count
    if (rep && Math.abs(smooth - from) > (rep.peak >= 0.45 ? 0.07 + 1.2 * shake : 0.15 + shake)) { from = smooth; movedAt = t; }
    const d = m.depth, travel = m.travel ?? 0;
    paint(t, rep ? (m.faults ?? []) : []);
    if (!rep) {
      // sit to stand starts seated: the first stand up counts
      // negative pull-ups start at the top the same way
      if (!armed && (ex.id === 'sit-to-stand' || ex.id === 'negative-pullup') && d > 0.8) {
        armed = true;
        rep = { start: t, peak: 1, low: 1, lowAt: 0, min: travel, max: travel, lo: smooth, hi: smooth, drift: 0, T0: torso, scaled: 0, anchor: null, frames: 1, faults: new Map(), seated: ex.id === 'sit-to-stand', fromTop: ex.id === 'negative-pullup' };
        if (rep.seated) phase = 'ready';
        return;
      }
      if (d < 0.3) armed = true;
      phase = armed ? 'ready' : 'setup';
      if (!armed) return;
      if (d < 0.15 || !topT) { topT = t; topTravel = travel; topAnchor = m.anchor ?? null; topDepth = smooth; }
      else { topTravel = d < 0.3 ? travel : topTravel; }
      if (d >= 0.3) {
        rep = { start: topT, peak: d, low: 1, lowAt: 0, min: Math.min(travel, topTravel), max: Math.max(travel, topTravel), lo: Math.min(smooth, clamp(topDepth)), hi: smooth, drift: 0, T0: torso, scaled: 0, anchor: topAnchor, frames: 0, faults: new Map() };
        phase = 'lowering';
        from = smooth; movedAt = t;
      }
      return;
    }
    rep.frames++;
    rep.peak = Math.max(rep.peak, d);
    rep.min = Math.min(rep.min, travel);
    rep.max = Math.max(rep.max, travel);
    rep.lo = Math.min(rep.lo, smooth);
    rep.hi = Math.max(rep.hi, smooth);
    if (m.anchor && rep.anchor) rep.drift = Math.max(rep.drift, dist(m.anchor, rep.anchor) / (lengths.T || 1));
    for (const f of m.faults ?? []) rep.faults.set(f.msg, (rep.faults.get(f.msg) ?? 0) + 1);
    rep.scaled = Math.max(rep.scaled, Math.abs(torso / (rep.T0 || 1) - 1));
    // the reason belongs to the deepest moment, not to the step on the way there
    if (d >= rep.peak) rep.short = m.short;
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
      rep = null; topT = t; topTravel = travel; topAnchor = m.anchor ?? null; topDepth = smooth; phase = 'ready';
      finish(t, r, travel);
    }
  }

  /** Once a rep is in, stopping is called out and then ends the set with what was done. */
  function stepPause(t: number) {
    if (!reps) return;
    const idle = t - movedAt;
    if (idle > RULES.stop + climb || t - repAt > longest) { over = true; phase = 'paused'; show(t, 'Set done', 'fix'); }
    else if (idle > RULES.pause + climb) {
      phase = 'paused';
      if (target && reps >= target) show(t, 'Target done', 'good'); else show(t, 'Keep going', 'fix');
    }
  }

  return {
    update(f: PoseFrame): CoachState {
      const t = f.t;
      const gap = lastT ? t - lastT : 0;
      const dt = clamp(gap / 1000, 0, 0.2);
      lastT = t;
      if (cue && t - cueAt > 2000) { cue = null; cueKind = null; }
      // no pictures for a while is a break too
      if (hold && !over && holdSec > 0 && gap > 2000) { if (badSince === null) mark = { sec: holdSec, form }; endStretch(t); }
      if (!over) {
        if (f.lm.length >= 33) {
          const { b, why } = body(f);
          if (b) {
            seenAt = t;
            const m = spec.measure(b, mem);
            if (why) m.ok = m.ok && (rep !== null || holdSec > 0);
            if (hold) stepHold(t, dt, m); else stepReps(t, dt, m);
            if (!m.ok && why) say(t, why, 'setup');
          } else {
            if (t - seenAt > 700) { phase = 'setup'; say(t, why, 'setup'); }
            if (hold) stepHold(t, dt, null);
          }
        } else {
          if (t - seenAt > 700) {
            phase = 'searching'; rep = null; armed = false; badJoints = [];
            say(t, "I can't see you yet", 'setup');
          }
          if (hold) stepHold(t, dt, null);
        }
        if (!hold) stepPause(t);
      }
      return { phase, reps, cleanReps: clean, holdSec, depth, form, cue, cueKind, badJoints, over };
    },
    onRep(cb) { listeners.push(cb); },
    reset() {
      filter.reset(); mem = {}; events = []; holdFaults = new Map(); lengths = { T: 0, L: 0, A: 0 };
      reps = clean = holdSec = depth = lastT = topT = topDepth = movedAt = repAt = from = shake = torso = 0; recent = []; smallSince = null; form = 100; seenAt = cueAt = -1e9;
      smooth = d1 = d2 = null;
      badSince = goodSince = offSince = brokeOn = null; slack = RULES.slack; over = false;
      armed = false; rep = null; phase = 'searching'; cue = cueKind = null; badJoints = [];
    },
    summary(): SetSummary {
      if (hold) {
        const top = [...holdFaults].sort((a, b) => b[1] - a[1])[0];
        const done = Math.floor(holdSec);
        const why = over && !(target && done >= target) ? brokeOn : null;
        return { done, cleanReps: done, form: holdSec ? form : 0, topFix: why ?? (top && form < 85 ? top[0] : null), slowdown: 0 };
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
  if (d === 'necklift') {
    return ex.id === 'neck-recline'
      ? 'Lean back on a cushion, hands on your tummy. Put the phone on a chair to your side, at head height.'
      : 'Lie on your back, no pillow, knees bent, hands on your tummy. Put the phone on the floor to your side, about 1 step away.';
  }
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
