/**
 * The head lifts, seen from the side, lying down or leaning back. The whole move is a few centimetres, so it has
 * its own coach: the torso line and the resting head are measured first, then a small practice lift, and only
 * after that does anything count. Lengths are in torso lengths (shoulder to hip). Everything is decided on a
 * second of video, never on one picture. Hand-set heuristics on 2D points, not a trained classifier.
 */
import type { CoachPhase, CoachState, Exercise, FormCoach, PoseFrame, RepEvent, SetSummary } from '../types';
import { clamp, dist, LM, mid, type P } from './geometry';

export type NeckState = CoachState & {
  /** too shaky or too unclear to judge a lift of a few centimetres: nothing is counted as seen */
  unreadable?: boolean;
};

export const NECK = {
  /** head down before the practice lift, ms. The first `settle` of it is not measured */
  rest: 6000, settle: 2000,
  /** how much video one decision is made on, ms */
  window: 1000,
  /** noise at rest above this is too much to judge the lift */
  wobble: 0.01,
  /** the smallest practice lift that can be told apart from noise, and the highest one wanted */
  lift: 0.025, high: 0.1,
  /** the nose and the ear each have to go up this much: a nod moves one of them only */
  each: 0.015,
  /** shoulder or hip movement that means more than the head moved */
  moved: 0.05,
  /** degrees the face turns towards the feet when the chin is tucked, and how far back ends a hold */
  tuck: 8, poke: 12,
  /** how much of that has to be the chin itself: lifting the head turns the face too, tucked or not. Low, because
      the pose model reads this to a few degrees only */
  chin: 1.5,
  /** nose to ear changing in length by this share means the head turned, which moves them without lifting it */
  turned: 0.16,
  /** no usable practice lift by then: give up, ms */
  giveUp: 45000,
  /** longest hold that is counted, s */
  cap: 120,
  /** rep sets: this long with the head down is called out, then ends the set, ms */
  nudge: 10000, idle: 20000,
};

interface Raw { t: number; nose: P; ear: P; sh: P; hip: P; hands: boolean; wide: number }
interface Base { nose: P; ear: P; head: P; sh: P; hip: P; u: P; n: P; T: number; level: number; theta: number; face: number; neck: number }
/** what one second of video says, measured against the resting body */
interface View { rise: number; nose: number; ear: number; tuck: number; tucked: boolean; turned: boolean; still: boolean; hands: boolean }

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const medianP = (a: P[]): P => ({ x: median(a.map((p) => p.x)), y: median(a.map((p) => p.y)) });
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y;
const deg = (r: number) => (r * 180) / Math.PI;

/** The shape of the body in one second of video. `u` runs from hip to shoulder, `n` at right angles to it, upwards. */
function shape(rows: Raw[]) {
  const nose = medianP(rows.map((r) => r.nose)), ear = medianP(rows.map((r) => r.ear));
  const sh = medianP(rows.map((r) => r.sh)), hip = medianP(rows.map((r) => r.hip));
  const T = dist(sh, hip) || 1e-6, u = { x: (sh.x - hip.x) / T, y: (sh.y - hip.y) / T };
  const n = u.x > 0 ? { x: u.y, y: -u.x } : { x: -u.y, y: u.x };
  const face = sub(nose, ear);
  return {
    nose, ear, head: mid(nose, ear), sh, hip, u, n, T,
    level: deg(Math.atan2(Math.abs(u.y), Math.abs(u.x))),
    /* 0 with the face to the ceiling, more as the chin comes in */
    theta: deg(Math.atan2(-dot(face, u), dot(face, n))),
    /* picture by picture: two points medianed apart would read longer or shorter while the head is moving */
    face: median(rows.map((r) => dist(r.nose, r.ear))) / T,
    /* how far the ear has swung up about the shoulder: the part of a turned face that the lift itself explains */
    neck: deg(Math.atan2(dot(sub(ear, sh), n), dot(sub(ear, sh), u))),
  };
}

export function createNeckCoach(ex: Exercise, target?: number | null): FormCoach {
  const hold = ex.mode === 'hold', recline = ex.id === 'neck-recline', test = ex.id === 'neck-test';
  const soft = recline ? 'cushion' : 'floor';
  const listeners: ((r: RepEvent) => void)[] = [];

  let buf: Raw[] = [], rows: Raw[] = [], side: 'l' | 'r' = 'l';
  let stage: 'rest' | 'practice' | 'down' | 'work' | 'over' | 'unreadable' = 'rest';
  let base: Base | null = null, peak = 0, floor = NECK.lift;
  let lastT = 0, seenAt = -1e9, firstLying: number | null = null, since: number | null = null, shaky = 0, redos = 0;
  /* one timer per thing that has to go on for a while: cleared when it stops */
  let timers: Record<string, number | undefined> = {};
  let lifts: number[] = [], chin: number[] = [], chin0: number | null = null;
  let recent: Record<string, { t: number; on: boolean }[]> = {};
  let holding = false, holdSec = 0, form = 100, depth = 0;
  let events: RepEvent[] = [], clean = 0, repState: 'down' | 'top' = 'down', liftAt: number | null = null, movedAt = 0;
  let tucks = 0, looks = 0, reached = false, high = false, untucked = false;
  let phase: CoachPhase = 'searching', cue: string | null = null, cueKind: CoachState['cueKind'] = null, cueAt = -1e9;
  let why: string | null = null, told = false, badJoints: number[] = [];

  /** `now` is for instructions and the end of things; corrections wait their turn */
  const say = (t: number, text: string, kind: NonNullable<CoachState['cueKind']> = 'setup', now = false) => {
    if (text === cue) { cueAt = t; return; }
    if (!now && cue && t - cueAt < 2500) return;
    cue = text; cueKind = kind; cueAt = t;
  };
  /** true once `on` has been true for `ms` without a break */
  const lasted = (key: string, on: boolean, t: number, ms: number) => {
    if (!on) { timers[key] = undefined; return false; }
    timers[key] ??= t;
    return t - timers[key]! >= ms;
  };
  /** true when `on` was true most of the last `ms`: one shaky picture does not start the wait again */
  const mostly = (key: string, on: boolean, t: number, ms: number) => {
    const seen = (recent[key] ??= []);
    // it has to start on a yes
    if (seen.length || on) seen.push({ t, on });
    while (seen.length && (!seen[0]!.on || t - seen[0]!.t > ms + 100)) seen.shift();
    return on && seen.length > 1 && t - seen[0]!.t >= ms && seen.filter((x) => x.on).length >= 0.8 * seen.length;
  };
  const since1 = (key: string) => recent[key]?.[0]?.t;
  const restart = (t: number, text: string) => {
    // a resting picture that was once good earns the full wait again, but not for ever
    if (base) {
      firstLying = null;
      if (++redos > 3) { unreadable(t, 'I cannot get a still start'); return; }
    }
    stage = 'rest'; since = null; rows = []; base = null; timers = {}; recent = {}; lifts = [];
    say(t, text, 'setup', true);
  };
  const unreadable = (t: number, why1 = 'I cannot see this well enough') => { stage = 'unreadable'; phase = 'paused'; say(t, why1, 'fix', true); };

  function read(f: PoseFrame): Raw | null {
    if (f.lm.length < 33) return null;
    const at = (i: number): P => ({ x: f.lm[i]!.x * f.aspect, y: f.lm[i]!.y });
    const ids = (k: 'l' | 'r') => (k === 'l' ? [LM.lEar, LM.lSh, LM.lHip] : [LM.rEar, LM.rSh, LM.rHip]);
    const score = (k: 'l' | 'r') => ids(k).reduce((s, i) => s + f.lm[i]!.v, 0);
    const other = side === 'l' ? 'r' : 'l';
    if (score(other) > score(side) + 0.6) side = other;
    const [ear, sh, hip] = ids(side) as [number, number, number];
    if ([LM.nose, ear, sh, hip].some((i) => f.lm[i]!.v < 0.4)) return null;
    const e = at(ear), T = dist(at(sh), at(hip));
    const s = at(sh), h = at(hip);
    // hands behind the head hide the wrists, so the elbows are watched too: up by the ears, past the shoulders
    const hands = [LM.lWr, LM.rWr].some((i) => f.lm[i]!.v >= 0.6 && dist(at(i), e) < 0.55 * T)
      || [LM.lEl, LM.rEl].some((i) => f.lm[i]!.v >= 0.6 && dist(at(i), e) < 0.6 * T && dot(sub(at(i), s), sub(s, h)) > 0.1 * T * T);
    const wide = Math.min(f.lm[LM.lSh]!.v, f.lm[LM.rSh]!.v) >= 0.5 ? dist(at(LM.lSh), at(LM.rSh)) / (T || 1) : 0;
    return { t: f.t, nose: at(LM.nose), ear: e, sh: s, hip: h, hands, wide };
  }

  /** Why this is not a body lying (or leaning) side on, or null when it is. */
  function wrong(s: ReturnType<typeof shape>): string | null {
    if (s.T < 0.09) return 'Move the phone a bit closer';
    if (recline ? s.level < 25 || s.level > 65 : s.level > 22) return recline ? 'Lean back on a cushion, side on' : 'Lie down, side on to the camera';
    if (median(buf.map((r) => r.wide)) > 0.6) return 'Turn side on to the camera';
    if (s.theta < -60 || s.theta > 75) return 'Lie on your back';
    return null;
  }

  function look(b: Base): View {
    const s = shape(buf);
    const up = (p: P, from: P) => dot(sub(p, from), b.n) / b.T;
    const shrug = Math.max(0, up(s.sh, b.sh));
    const tuck = s.theta - b.theta;
    return {
      rise: up(s.head, b.head) - shrug, nose: up(s.nose, b.nose) - shrug, ear: up(s.ear, b.ear) - shrug,
      tuck, tucked: tuck >= NECK.tuck && tuck - (s.neck - b.neck) >= NECK.chin,
      turned: Math.abs(s.face / (b.face || 1e-6) - 1) > NECK.turned,
      still: Math.max(dist(s.sh, b.sh), dist(s.hip, b.hip)) / b.T <= NECK.moved && Math.abs(s.level - b.level) <= 10,
      hands: buf.filter((r) => r.hands).length > buf.length / 2,
    };
  }

  /* -------------------------------------------------------------- measuring the resting body */

  function resting(t: number, r: Raw) {
    const s = shape(buf), bad = wrong(s);
    if (bad) { since = null; rows = []; phase = 'setup'; say(t, bad); return; }
    phase = 'ready';
    since ??= t;
    firstLying ??= t;
    if (t - firstLying > NECK.giveUp) { unreadable(t); return; }
    // the line that started the set is heard out first
    if (t - since > 3000) say(t, 'Rest your head. Lie still');
    if (t - since >= NECK.settle) rows.push(r);
    if (t - since < NECK.rest) return;
    if (rows.length < 30) { since = null; rows = []; return; }
    const b = shape(rows);
    const heights = rows.map((x) => dot(sub(mid(x.nose, x.ear), b.head), b.n) / b.T);
    const seconds = new Map<number, Raw[]>();
    rows.forEach((x) => { const k = Math.floor((x.t - rows[0]!.t) / 1000); seconds.set(k, [...(seconds.get(k) ?? []), x]); });
    const full = [...seconds.values()].filter((x) => x.length >= 5);
    const each = full.map((x) => median(x.map((y) => dot(sub(mid(y.nose, y.ear), b.head), b.n) / b.T)));
    const drift = Math.max(...full.map((x) => dist(shape(x).sh, b.sh) / b.T));
    if (drift > NECK.moved || Math.max(...each) - Math.min(...each) > 0.045) { restart(t, 'Lie still with your head down'); return; }
    // two kinds of noise: a slow wander between seconds, and a shiver from picture to picture
    const mean = each.reduce((a, v) => a + v, 0) / each.length;
    const wander = Math.sqrt(each.reduce((a, v) => a + (v - mean) ** 2, 0) / each.length);
    const shiver = median(heights.slice(1).map((v, i) => Math.abs(v - heights[i]!))) * 1.05;
    const wobble = Math.max(wander, (1.25 * shiver) / Math.sqrt(rows.length / 4));
    if (wobble > NECK.wobble) { if (++shaky >= 2) unreadable(t); else restart(t, 'Lie still with your head down'); return; }
    base = b;
    floor = Math.max(NECK.lift, 4 * wobble);
    stage = 'practice'; since = t; timers = {};
    say(t, 'Practice. Tuck your chin, lift a little, hold', 'setup', true);
  }

  /** A small lift that shows how this person, this phone and this room look when the head is really up. */
  function practice(t: number, v: View) {
    phase = 'ready';
    depth = clamp(v.rise / 0.06);
    if (lasted('bumped', !v.still, t, 2500)) { restart(t, 'Lie still with your head down'); return; }
    if (lasted('sunk', v.rise < -0.03, t, 1500)) { restart(t, 'Rest your head all the way down'); return; }
    // still turned after a while: the resting head was measured looking somewhere else
    if (lasted('turned', v.turned, t, 3000)) { restart(t, recline ? 'Look straight ahead and lie still' : 'Look straight up and lie still'); return; }
    const up = v.rise >= floor && v.nose >= NECK.each && v.ear >= NECK.each && v.still && !v.hands && !v.turned;
    if (v.hands && v.rise >= floor) say(t, 'Hands off your head', 'fix');
    else if (!v.still) say(t, 'Only your head lifts', 'fix');
    else if (v.turned && v.rise >= floor) say(t, 'Do not turn your head', 'fix');
    else if (v.rise > NECK.high) say(t, 'A bit lower', 'fix');
    else if (lasted('untucked', up && !v.tucked, t, 1200)) { untucked = true; say(t, 'Tuck your chin first', 'fix'); }
    const good = up && v.tucked && v.rise <= NECK.high;
    const done = mostly('lifted', good, t, 1500);
    if (good) lifts.push(v.rise); else if (!recent.lifted?.length) lifts = [];
    if (done) {
      peak = median(lifts.slice(lifts.length >> 1));
      stage = 'down'; since = t; timers = {}; recent = {};
      say(t, 'Good. Head down', 'setup', true);
      return;
    }
    // the resting picture was good enough to get here, so say what was missing, not that the camera is blind
    if (t - since! > NECK.giveUp) unreadable(t, untucked ? 'I did not see your chin tuck' : 'I did not see a lift');
    else if (t - since! > 15000) say(t, `Lift your head just off the ${soft}`);
  }

  function down(t: number, v: View) {
    phase = 'ready'; depth = clamp(v.rise / peak);
    if (lasted('down', v.rise < Math.max(0.4 * peak, 0.012), t, 800)) {
      stage = 'work'; timers = {}; movedAt = t;
      say(t, !hold ? 'Tuck, lift, hold two, lower slowly' : test ? 'Now tuck, lift and hold. Stop if it hurts' : 'Now tuck, lift and hold', 'setup', true);
    } else if (t - since! > 15000) restart(t, 'Lie still with your head down');
    else if (t - since! > 6000) say(t, 'Head down first');
  }

  /* -------------------------------------------------------------- counting */

  const startAt = () => Math.max(0.6 * peak, floor * 0.8);
  const endAt = () => Math.max(0.5 * peak, 0.018);

  function endHold(t: number, reason: string | null) {
    holding = false; timers = {}; recent = {}; chin = []; chin0 = null;
    // a start that did not last is not a score, so it simply starts again
    if (holdSec < 3) { holdSec = 0; form = 100; say(t, reason ?? 'Tuck and lift again', 'fix', true); return; }
    stage = 'over'; phase = 'paused'; why = reason;
    say(t, reason ?? 'Head down. Well done', reason ? 'fix' : 'good', true);
  }

  function holdStep(t: number, dt: number, v: View | null) {
    depth = v ? clamp(v.rise / peak) : 0;
    if (!holding) {
      phase = 'ready';
      if (!v) return;
      const up = v.rise >= startAt() && v.nose >= NECK.each && v.ear >= NECK.each && v.still && !v.hands && !v.turned && v.rise <= NECK.high;
      if (v.hands && v.rise >= startAt()) say(t, 'Hands off your head', 'fix');
      else if (!v.still) say(t, 'Only your head lifts', 'fix');
      else if (v.turned && v.rise >= startAt()) say(t, 'Do not turn your head', 'fix');
      else if (v.rise > NECK.high) say(t, 'A bit lower', 'fix');
      else if (lasted('untucked', up && !v.tucked, t, 1200)) say(t, 'Tuck your chin first', 'fix');
      if (mostly('start', up && v.tucked, t, 1000)) {
        holding = true; holdSec = (t - since1('start')!) / 1000; phase = 'holding'; timers = {}; recent = {}; timers.began = t;
      }
      return;
    }
    if (v && t - timers.began! < 2000) { chin.push(v.tuck); chin0 = median(chin); }
    // the seconds already held are real; nothing after the hands arrive is
    if (v && v.hands && v.rise >= endAt()) { endHold(t, 'Hands off your head'); return; }
    if (lasted('poke', !!v && chin0 !== null && v.tuck < chin0 - NECK.poke && v.rise >= endAt(), t, 1000)) { endHold(t, 'Keep your chin tucked'); return; }
    const tooHigh = !!v && v.still && v.rise > NECK.high;
    const good = !!v && v.still && !v.turned && !tooHigh && v.rise >= endAt();
    badJoints = v && !v.still ? [11, 12] : tooHigh || v?.turned ? [7, 8] : [];
    form = Math.round(form + ((good ? 100 : 60) - form) * Math.min(1, dt / 2));
    if (good) {
      timers.bad = undefined; timers.why = undefined; phase = 'holding';
      holdSec = Math.min(NECK.cap, holdSec + dt);
      if (holdSec >= NECK.cap) { endHold(t, null); return; }
      if (target && holdSec >= target && !told) { told = true; say(t, 'Target. Head down and rest', 'setup', true); }
      return;
    }
    phase = 'paused';
    // too high stops the clock but is not the end: the head only has to come down a little
    if (tooHigh) { timers.bad = undefined; say(t, 'A bit lower', 'fix'); return; }
    // only with the head up: coming down, the pose model reads the face a touch long or short for a moment
    const wrongWay = !v ? null : !v.still ? 'Only your head lifts' : v.turned && v.rise >= endAt() ? 'Do not turn your head' : null;
    if (wrongWay) say(t, wrongWay, 'fix');
    if (lasted('bad', true, t, 1500)) endHold(t, wrongWay);
  }

  function count(t: number, dur: number) {
    const faults: string[] = [];
    if (dur < 4000) faults.push('Slow down');
    if (high) faults.push('A bit lower');
    const quality = 100 - (dur < 4000 ? 35 : 0) - (high ? 25 : 0);
    const ev: RepEvent = { index: events.length + 1, quality, clean: !faults.length, rom: 1, durationMs: dur, faults };
    events.push(ev);
    if (ev.clean) clean++;
    form = events.length === 1 ? quality : Math.round(form * 0.6 + quality * 0.4);
    if (faults.length) say(t, faults[0]!, 'fix', true);
    listeners.forEach((cb) => cb(ev));
  }

  function repStep(t: number, v: View | null) {
    depth = v ? clamp(v.rise / peak) : 0;
    if (events.length && repState === 'down' && liftAt === null) {
      if (t - movedAt > NECK.idle) { stage = 'over'; phase = 'paused'; say(t, 'Set done', 'fix', true); return; }
      if (t - movedAt > NECK.nudge && !(target && events.length >= target)) say(t, 'Keep going', 'fix');
    }
    if (!v) return;
    // the same line as "head down" before the set, or a head resting a little higher would never count as down
    const lowNow = v.rise < 0.4 * peak;
    // and one that still does not must not leave the set hanging with nothing said
    if (liftAt !== null && !lowNow && t - liftAt > 8000) {
      if (t - liftAt > 8000 + NECK.idle) { stage = 'over'; phase = 'paused'; say(t, 'Set done', 'fix', true); return; }
      say(t, 'Rest your head all the way down', 'fix');
    }
    // whatever else moves with the head, or hands helping it, spoils that lift
    const spoiled = lasted('spoil', liftAt !== null && (!v.still || (v.hands && !lowNow)), t, 500);
    badJoints = v.still ? [] : [11, 12];
    if (spoiled) {
      say(t, v.still ? 'Hands off your head' : 'Only your head lifts', 'fix', true);
      liftAt = null; repState = 'down'; reached = false; timers = { wait: t }; recent = {}; movedAt = t;
      return;
    }
    // after a spoiled lift the head has to go down before the next one
    if (timers.wait !== undefined) { if (lowNow) timers.wait = undefined; phase = 'setup'; return; }

    if (repState === 'down') {
      if (lowNow) {
        phase = 'ready';
        if (liftAt !== null && lasted('gave', true, t, 500)) {
          if (reached) say(t, looks && tucks / looks < 0.6 ? 'Tuck your chin first' : 'Hold the top for two seconds', 'fix', true);
          liftAt = null; reached = false; high = false; looks = tucks = 0; recent = {};
        }
        return;
      }
      timers.gave = undefined;
      if (liftAt === null) { liftAt = t; looks = tucks = 0; reached = false; high = false; }
      movedAt = t; phase = 'lowering';
      const top = v.rise >= startAt() && v.nose >= NECK.each && v.ear >= NECK.each && v.still && !v.hands && !v.turned;
      if (v.turned) say(t, 'Do not turn your head', 'fix');
      else if (v.rise > NECK.high) { high = true; say(t, 'A bit lower', 'fix'); }
      if (top) { reached = true; looks++; if (v.tucked) tucks++; }
      if (lasted('untucked', top && !v.tucked, t, 1200)) say(t, 'Tuck your chin first', 'fix');
      if (mostly('top', top, t, 1500) && tucks / looks >= 0.6) { repState = 'top'; phase = 'bottom'; recent = {}; }
      return;
    }
    movedAt = t;
    if (v.rise > NECK.high) { high = true; say(t, 'A bit lower', 'fix'); }
    phase = lowNow ? 'rising' : 'bottom';
    if (!lasted('landed', lowNow, t, 500)) return;
    const dur = timers.landed! - liftAt!;
    repState = 'down'; liftAt = null; timers = {}; reached = false;
    count(t, dur);
    phase = 'ready';
  }

  /** Between reps the head settles a little differently each time: the resting height follows it, slowly and only a little. */
  function settle(dt: number, v: View) {
    if (!base || Math.abs(v.rise) > 0.2 * peak || !v.still || v.turned) return;
    const k = v.rise * base.T * Math.min(1, dt / 5);
    for (const p of [base.head, base.nose, base.ear]) { p.x += base.n.x * k; p.y += base.n.y * k; }
  }

  return {
    update(f: PoseFrame): CoachState {
      const t = f.t, gap = lastT ? t - lastT : 0, dt = clamp(gap / 1000, 0, 0.2);
      lastT = t;
      if (cue && t - cueAt > 4000 && stage !== 'unreadable') { cue = null; cueKind = null; }
      if (stage !== 'over' && stage !== 'unreadable') {
        // no pictures for a while: a hold that was running is over
        if (holding && gap > 2000) endHold(t, null);
        const r = read(f);
        if (r) { buf.push(r); seenAt = t; }
        while (buf.length && t - buf[0]!.t > NECK.window) buf.shift();
        const lost = t - seenAt > 700;
        if (lost) {
          phase = f.lm.length ? 'setup' : 'searching';
          say(t, f.lm.length ? 'I need to see your head, shoulder and hip' : "I can't see you yet");
          if (stage === 'rest') { since = null; rows = []; }
        }
        const view = !lost && base && buf.length >= 5 ? look(base) : null;
        if (stage === 'work') { if (hold) holdStep(t, dt, view); else repStep(t, view); }
        else if (!lost && r && buf.length >= 5) {
          if (stage === 'rest') resting(t, r);
          else if (stage === 'practice') practice(t, view!);
          else down(t, view!);
        }
        if (view && (stage === 'work' || stage === 'down') && !holding && liftAt === null) settle(dt, view);
      }
      return {
        phase, reps: events.length, cleanReps: clean, holdSec, depth, form, cue, cueKind, badJoints,
        over: stage === 'over', unreadable: stage === 'unreadable',
      } as NeckState;
    },
    onRep(cb) { listeners.push(cb); },
    reset() {
      buf = []; rows = []; stage = 'rest'; base = null; peak = 0; floor = NECK.lift; lastT = 0; seenAt = -1e9;
      firstLying = since = null; shaky = redos = 0; timers = {}; recent = {}; lifts = []; chin = []; chin0 = null; holding = false;
      holdSec = 0; form = 100; depth = 0; events = []; clean = 0; repState = 'down'; liftAt = null; movedAt = 0;
      tucks = looks = 0; reached = high = untucked = false; phase = 'searching'; cue = cueKind = null; cueAt = -1e9; why = null; told = false; badJoints = [];
    },
    summary(): SetSummary {
      if (hold) {
        const done = Math.floor(holdSec);
        return { done, cleanReps: done, form: done ? form : 0, topFix: target && done >= target && why !== 'Keep your chin tucked' ? null : why, slowdown: 0 };
      }
      const n = events.length, seen = new Map<string, number>();
      events.forEach((e) => e.faults.forEach((m) => seen.set(m, (seen.get(m) ?? 0) + 1)));
      const top = [...seen].sort((a, b) => b[1] - a[1])[0];
      return { done: n, cleanReps: clean, form: n ? Math.round(events.reduce((s, e) => s + e.quality, 0) / n) : 0, topFix: top && top[1] >= n * 0.25 ? top[0] : null, slowdown: 0 };
    },
  };
}
