import { useEffect, useRef, useState } from 'react';
import type { Effort, SessionStep, SetLog } from '../../types';
import { EXERCISES } from '../../data/exercises';
import { uid, useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, Choice, IconBtn, Segmented, Sheet, fmtTime, toast } from '../components/kit';
import HurtSheet, { tellCoach, type Hurt } from './workout/Hurt';
import { SPOT_NAME } from './onboarding/pain';
import { sfx, unlockAudio } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { hush } from '../fx/voice';
import { endLine } from '../fx/lines';
import { advice } from '../../vision/advice';
import { burst } from '../fx/particles';
import { Behind, Mega, Pad, useShot } from '../stage';
import CoachCamera from './workout/CoachCamera';
import TapCounter from './workout/TapCounter';
import Rest from './workout/Rest';
import { coachSay, repFeel, resetTracker, tracker, type SetResult } from './workout/feel';
import { WK_CSS } from './workout/style';
import { useRoom } from './workout/room';

type Mode = 'brief' | 'doing' | 'switch' | 'rate' | 'rest';
type Count = 'camera' | 'tap';
/* a new key: the old one was flipped to "count myself" just by closing the camera */
const KEY = 'strengthful-count';
const byId = (id: string) => EXERCISES.find((e) => e.id === id)!;
/** The two sides of a one-sided move as one set. It only counts as seen if the camera saw both. */
function bothSides(a: SetResult, b: SetResult): SetResult {
  const seen = a.source === 'camera' && b.source === 'camera';
  return {
    ...b, done: Math.min(a.done, b.done), source: seen ? 'camera' : a.source !== 'camera' ? a.source : b.source,
    cleanReps: seen ? Math.min(a.cleanReps ?? 0, b.cleanReps ?? 0) : null,
    form: !seen ? null : a.form === null || b.form === null ? b.form ?? a.form : Math.round((a.form + b.form) / 2),
    slowdown: Math.max(a.slowdown ?? 0, b.slowdown ?? 0),
    // the worse side decides what to work on
    fix: (b.form ?? 100) <= (a.form ?? 100) ? b.fix ?? a.fix : a.fix ?? b.fix,
    split: a.split || b.split,
  };
}
/** The same side done in two goes, with "It hurts" pressed in between. */
function joined(a: SetResult, b: SetResult, hold: boolean): SetResult {
  if (b.done <= 0) return { ...a, split: true };
  // a hold is one unbroken stretch: the longer one counts, the two are never added up
  if (hold) return { ...(b.done >= a.done ? b : a), split: true };
  const seen = a.source === 'camera' && b.source === 'camera';
  return {
    ...b, done: a.done + b.done, split: true, source: seen ? 'camera' : a.source !== 'camera' ? a.source : b.source,
    cleanReps: seen ? (a.cleanReps ?? 0) + (b.cleanReps ?? 0) : null,
    form: seen ? Math.round(((a.form ?? 0) * a.done + (b.form ?? 0) * b.done) / (a.done + b.done)) : null,
    slowdown: Math.max(a.slowdown ?? 0, b.slowdown ?? 0), fix: b.fix ?? a.fix,
  };
}
/**
 * A one-sided move left before the second side caught up. A log holds one number for both sides,
 * so half of what was done goes on each, and it never counts as a whole set the camera saw.
 */
function uneven(a: SetResult, b: SetResult | null): SetResult {
  if (b && b.done >= a.done) return bothSides(a, b);
  const other = b?.done ? b : null, seen = a.source === 'camera' && (!other || other.source === 'camera');
  return {
    ...a, done: Math.ceil((a.done + (other?.done ?? 0)) / 2), split: true, form: null,
    source: seen ? 'camera' : a.source !== 'camera' ? a.source : other!.source,
    cleanReps: seen ? Math.floor(((a.cleanReps ?? 0) + (other?.cleanReps ?? 0)) / 2) : null,
  };
}
const stepSec = (s: SessionStep) => (s.unit === 'sec' ? s.target : s.target * byId(s.exerciseId).secPerRep) * (byId(s.exerciseId).unilateral ? 2 : 1) + s.restSec + 8;

export default function Workout() {
  const active = useApp((s) => s.active);
  const calm = useApp((s) => s.settings.calm);
  const go = useApp((s) => s.go);
  const [mode, setMode] = useState<Mode>('brief');
  const [count, setCount] = useState<Count>(() => (localStorage.getItem(KEY) === 'tap' ? 'tap' : 'camera'));
  const [first, setFirst] = useState<SetResult | null>(null);
  const [result, setResult] = useState<SetResult | null>(null);
  const [rest, setRest] = useState({ sec: 0, xp: 0, extra: 0 });
  /* counting by hand for now, without changing the saved choice: one step, or the whole visit when the camera is blocked */
  const [byHand, setByHand] = useState<string | null>(null);
  /* one thing to do better, from the set just done */
  const [note, setNote] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'close' | 'swap' | 'hurt' | null>(null);
  /* what the side in hand had when "It hurts" was pressed */
  const partial = useRef<SetResult | null>(null);
  /* done before a stop that turned out to be nothing: still there to carry on from, or to finish with */
  const [kept, setKept] = useState<SetResult | null>(null);
  /* what the rest screen says after a pain, instead of a tip for next time */
  const [eased, setEased] = useState<string | null>(null);
  const logged = useRef('');

  const step = active?.plan.steps[active.index];
  const finished = !!active && !step;
  const move = step && byId(step.exerciseId);
  const [foot, y] = useRoom<HTMLElement>(mode, step?.id, count, byHand, sheet);
  const big = { fill: 0.9, style: { textIndent: '-.035em' }, top: 0.115, h: Math.max(0.12, Math.min(0.46, (y - 0.115) * 0.80)) };
  useShot(!move || mode === 'doing' || mode === 'rest' ? null : mode === 'rate' ? { pose: 'proud', rect: [0.05, 0.10, 0.95, y - 0.02], spin: true } : { pose: move.anim, muscles: move.muscles, spin: true, rect: [0.03, 0.105, 0.97, y - 0.02] });

  useEffect(() => { if (finished) useApp.getState().endSession(); }, [finished]);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, gone = false;
    const get = () => { void navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    const vis = () => { if (!document.hidden) get(); };
    get(); document.addEventListener('visibilitychange', vis);
    // the last set of a session is still being talked about while the rewards open
    return () => { gone = true; void lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', vis); if (useApp.getState().route.name !== 'rewards') hush(); };
  }, []);

  if (!active || !step) {
    return (
      <main className="screen full">
        <h1 className="cast h1">{finished ? 'Banking your work' : 'No session running'}</h1>
        {!finished && <p className="dim">Start one from home and it will show up here.</p>}
        <Btn size="lg" block style={{ marginTop: 'auto' }} onClick={() => go({ name: 'home' })}>Go home</Btn>
      </main>
    );
  }

  const ex = byId(step.exerciseId);
  const rated = step.block === 'main' || step.block === 'finisher';
  const canCamera = !!ex.camera;
  const hold = ex.mode === 'hold';
  /* reps carried on from a stop only need the rest of them; a hold is a fresh stretch */
  const goal = kept && !hold ? Math.max(1, step.target - kept.done) : step.target;
  const how: Count = canCamera && byHand !== step.id && byHand !== 'all' ? count : 'tap';
  const dare = active.dare && active.dare.exerciseId === ex.id ? { name: active.dare.from, score: active.dare.score } : undefined;
  const side = ex.unilateral ? (first ? 'Second side' : 'First side') : null;
  const setLabel = step.setCount > 1 ? `Set ${step.setIndex + 1} of ${step.setCount}` : step.block === 'warmup' ? 'Warm-up' : step.block === 'cooldown' ? 'Cool-down' : 'One set';
  const headline = [setLabel, side].filter(Boolean).join(', ');
  const timeLeft = active.plan.steps.slice(active.index).reduce((a, s) => a + stepSec(s), 0);
  const unit = step.unit === 'sec' ? 'seconds' : 'reps';

  const choose = (c: Count) => { setCount(c); setByHand(null); localStorage.setItem(KEY, c); };
  const start = () => { unlockAudio(); hush(); setNote(null); setEased(null); if (!first && !kept) resetTracker(active.combo); setMode('doing'); };

  // a swapped step keeps its id, so the move is part of the key
  const slot = `${active.startedAt}:${step.id}:${ex.id}:${active.index}`;

  /** the step is logged: on to the rest before the next one */
  const onward = (xp: number) => {
    setFirst(null); setResult(null); setKept(null);
    const now = useApp.getState().active;
    if (!now || !now.plan.steps[now.index]) { useApp.getState().endSession(); return; }
    setRest({ sec: step.restSec, xp, extra: 0 });
    setMode(step.restSec > 0 ? 'rest' : 'brief');
  };
  const short = (r: SetResult) => !!r.split && r.done < step.target;
  /* a rep set done in pieces has no single form score, which also keeps it out of a dare */
  const formOf = (r: SetResult) => (r.split && !hold ? null : r.form);

  const record = (r: SetResult, effort: Effort | null) => {
    const key = slot;
    if (logged.current === key) return;
    // broken off by "It hurts" and ended short: kept, but it teaches the coach nothing
    if (short(r)) { const got = bank(r); if (got !== null) onward(got); return; }
    logged.current = key;
    const log: SetLog = {
      id: uid(), t: Date.now(), exerciseId: ex.id, block: step.block, target: step.target, done: r.done, unit: step.unit,
      form: formOf(r), cleanReps: r.cleanReps, effort, source: r.source, fix: r.fix ?? null, predictedMax: step.predictedMax, features: step.features,
    };
    if (hold && rated && r.source === 'camera') repFeel({ n: r.done, target: null, quality: r.form ?? 80, clean: (r.form ?? 80) >= 70, quiet: true });
    const xp = game.setXp(log, calm ? 0 : tracker.combo);
    useApp.getState().recordSet(log, { xp, combo: tracker.combo, bestCombo: tracker.best, golden: tracker.golden });
    sfx('clank'); buzz('success'); burst('chalk', undefined, undefined, 1.5);
    onward(xp);
  };

  const sideDone = (r: SetResult) => {
    setKept(null);
    if (ex.unilateral && !first) { setFirst(r); setMode('switch'); sfx('set'); hush(); coachSay({ text: 'Switch sides', kind: 'info' }, true); return; }
    const both = first ? bothSides(first, r) : r;
    const tipNext = advice(ex, both.fix);
    setNote(tipNext); setEased(null);
    // a hold that reached its target was finished, not broken
    const over = r.over && !(hold && both.done >= step.target);
    if (both.source === 'camera') coachSay(endLine({ done: both.done, hold, over, advice: tipNext }), true);
    if (!rated || short(both)) { record(both, null); return; }
    setResult(both); setMode('rate'); sfx('set');
  };
  const onDone = (r: SetResult) => {
    const all = kept ? joined(kept, r, hold) : r;
    if (all.done <= 0) { toast('Nothing counted yet. Try again when ready'); setMode('brief'); return; }
    sideDone(all);
  };

  const reset = () => { setFirst(null); setResult(null); setKept(null); setMode('brief'); };
  /** Stops the set and asks what hurts. Nothing done so far is let go of. */
  const openHurt = (r: SetResult | null) => {
    hush();
    partial.current = mode !== 'doing' ? kept : kept && r ? joined(kept, r, hold) : r;
    if (mode === 'doing') setMode('brief');
    setSheet('hurt');
  };
  /** Everything done on this step and not yet logged, as one set. `side` is what the side in hand has. */
  const unlogged = (side: SetResult | null): SetResult | null =>
    result ?? (first ? uneven(first, side) : side && ex.unilateral ? uneven(side, null) : side);

  /**
   * Reps done before a pain are kept, at their own number: not a miss, no effort asked,
   * and the strength estimate never sees them (so not recordSet).
   */
  const bank = (r: SetResult | null): number | null => {
    if (!r || r.done <= 0 || logged.current === slot) return null;
    logged.current = slot;
    const log: SetLog = {
      id: uid(), t: Date.now(), exerciseId: ex.id, block: step.block, target: r.done, done: r.done, unit: step.unit,
      form: formOf(r), cleanReps: r.cleanReps, effort: null, source: r.source, fix: null, predictedMax: step.predictedMax, features: step.features,
    };
    const xp = game.setXp(log, 0);
    useApp.setState((s) => {
      if (!s.active) return {};
      const now = s.active.plan.steps[s.active.index];
      // still this move in this place: it is finished with. Taken out or swapped: whatever is there now comes next
      const same = now?.id === step.id && now.exerciseId === ex.id;
      return { active: { ...s.active, sets: [...s.active.sets, log], xp: s.active.xp + xp, index: s.active.index + (same ? 1 : 0) } };
    });
    sfx('clank');
    return xp;
  };

  /** The move just done, when the screen is resting after it: a pain now is about that one, not the next. */
  const last = mode === 'rest' && active.plan.steps[active.index - 1]?.exerciseId === active.sets.at(-1)?.exerciseId ? active.plan.steps[active.index - 1] : undefined;
  const tell = (h: Hurt) => {
    if (!last) { tellCoach(h); return; }
    // the plan is reworked from the move that hurt, then what was already done is put back in front
    const at = active.index, done = active.plan.steps.slice(0, at);
    useApp.setState((s) => (s.active ? { active: { ...s.active, index: at - 1 } } : {}));
    tellCoach(h);
    useApp.setState((s) => (s.active ? { active: { ...s.active, index: at, plan: { ...s.active.plan, steps: [...done, ...s.active.plan.steps.filter((x) => !done.some((d) => d.id === x.id))] } } } : {}));
  };

  /** null: the sheet was shut without picking anything */
  const hurt = (h: Hurt | null) => {
    setSheet(null);
    const side = partial.current;
    partial.current = null;
    // shut by mistake, or only a burn: nothing is logged and nothing ends. Carry on, or finish
    if (!h || h.what === 'burn') {
      if (side && side.done > 0 && mode !== 'rate') setKept(side);
      if (!h) return;
      if (mode === 'rest') { setEased('Burn is normal. Take longer, and stop if it stays.'); setRest((r) => ({ ...r, extra: r.extra + 30 })); }
      else toast('Burn is normal. Take a breath, then carry on or finish');
      return;
    }
    const left = () => useApp.getState().active?.plan.steps.map((s) => `${s.exerciseId}:${s.target}`).join() ?? '';
    const before = left();
    // the plan is reworked while it still points at this move, then what was done is banked
    tell(h);
    const reworked = left() !== before;
    const xp = bank(unlogged(side));
    setFirst(null); setResult(null); setKept(null); setNote(null);
    if (h.what === 'emergency' || h.end) {
      // the work is saved, but nothing is celebrated: straight home
      useApp.getState().endSession(); useApp.getState().go({ name: 'home' });
      toast(h.what === 'emergency' ? 'Tell someone near you now' : 'Saved. Rest it, and tell someone you trust');
      return;
    }
    const now = useApp.getState().active;
    if (!now || !now.plan.steps[now.index]) { useApp.getState().endSession(); return; }
    const line = h.what === 'sharp' || h.what === 'nerve' || h.level === 3
      ? `Moves that load your ${SPOT_NAME[h.spot].toLowerCase()} are eased or out for today. Stopping here is fine too.`
      : h.level === 1 ? 'Go slower from here. Stop if it gets worse.' : 'Easier from here. Stop if it climbs.';
    if (mode === 'rest') setEased(line);
    else if (xp !== null && step.restSec > 0) {
      setEased(line);
      setRest({ sec: step.restSec, xp, extra: 0 });
      setMode('rest');
    } else {
      setMode('brief');
      toast(reworked ? 'The rest of the session goes easier now' : line);
    }
  };

  /** Logs whatever this step has and has not been logged yet, so that leaving it loses nothing. */
  const keepWork = () => {
    if (result) { record(result, null); return true; }
    const got = bank(unlogged(kept));
    // the screen it was on (switch sides, a half done set) has nothing left to show
    if (got !== null) { setFirst(null); setKept(null); setMode('brief'); }
    return got !== null;
  };
  const stop = () => {
    setSheet(null);
    keepWork();
    // logging the last step has already ended it, and ending it twice would skip the rewards
    if (useApp.getState().active) useApp.getState().endSession();
  };
  const skip = () => { if (!keepWork()) { reset(); useApp.getState().skipStep(); } };
  const anyDone = active.sets.length > 0 || !!(kept || first || result);

  const swap = (reason: 'hard' | 'easy' | 'hurts' | 'gear') => {
    if (reason === 'hurts') { openHurt(result); return; }
    // part of this move is done: that is kept, and there is nothing left here to swap
    if (keepWork()) { setSheet(null); toast('Kept what you did'); return; }
    const before = step.exerciseId;
    useApp.getState().swapStep(reason);
    const now = useApp.getState().active;
    const changed = now?.plan.steps[now.index]?.exerciseId !== before;
    reset();
    setSheet(null);
    toast(changed ? 'Swapped' : 'No other option for that. Skip it if you need to');
  };

  if (mode === 'doing') {
    const k = `${step.id}-${active.index}-${first ? 2 : 1}`;
    const so = kept ? `${headline}. ${kept.done} done before` : headline;
    return how === 'camera'
      ? <CoachCamera key={k} exercise={ex} target={goal} headline={`${so}. Target ${goal} ${unit}`} ghost={kept ? undefined : dare} tip={step.tip} onDone={onDone} onCancel={() => setMode('brief')} onTap={(blocked) => setByHand(blocked ? 'all' : step.id)} onHurt={openHurt} />
      : <TapCounter key={k} exercise={ex} target={goal} headline={so} ghost={kept ? undefined : dare} timed={!rated} tip={step.tip} onDone={onDone} onCancel={() => setMode('brief')} onHurt={openHurt} />;
  }

  const guess: Effort = !result ? 2 : (result.slowdown ?? 0) > 0.35 || result.done < step.target ? 3 : result.source === 'camera' && (result.slowdown ?? 0) < 0.08 && result.done > step.target ? 1 : 2;

  return (
    <main className="poster full">
      <style>{WK_CSS}</style>
      <header className="row" style={{ gap: 8 }}>
        <IconBtn icon="x" label="End session" onClick={() => setSheet('close')} style={{ marginLeft: -12 }} />
        <div className="wk-segs" role="progressbar" aria-label="Session progress" aria-valuemin={0} aria-valuemax={active.plan.steps.length} aria-valuenow={active.index}>
          {active.plan.steps.map((s, i) => <i key={s.id} className={`${i < active.index ? 'done' : i === active.index ? 'now' : ''} ${s.block === 'warmup' || s.block === 'cooldown' ? 's' : ''}`} />)}
        </div>
        <span className="num h3" aria-label="Time left">{fmtTime(timeLeft)}</span>
        <IconBtn icon="swap" label="Swap this exercise" onClick={() => setSheet('swap')} style={{ marginRight: -12 }} />
      </header>

      {mode === 'rest' ? (
        <Rest seconds={rest.sec} extra={rest.extra} paused={sheet !== null} next={step} banked={rest.xp} calm={calm} note={eased ?? note} heading={eased ? 'Going easier' : undefined} onHurt={() => openHurt(null)} onDone={() => { setEased(null); setMode('brief'); }} />
      ) : mode === 'rate' && result ? (
        <>
          <Behind><Mega {...big}>{result.done}</Mega></Behind>
          <Pad />
          <section ref={foot} className="stack" style={{ gap: 11 }}>
            <p className="h3">{result.done} {unit} of {ex.name}{result.form !== null ? `, form ${result.form}` : ''}</p>
            {note && <div className="panel"><p className="h3">Next time</p><p className="small">{note}</p></div>}
            <h1 className="cast h1">How did that feel?</h1>
            {([[1, 'Easy, had lots left'], [2, 'Just right'], [3, 'Nearly failed']] as const).map(([v, t]) => (
              <Choice key={v} on={guess === v} title={t} onClick={() => record(result, v)} />
            ))}
            <Btn kind="soft" block onClick={() => openHurt(result)}>It hurts</Btn>
          </section>
        </>
      ) : mode === 'switch' ? (
        <>
          <Behind><Mega {...big}>{first?.done ?? 0}</Mega></Behind>
          <Pad />
          <section ref={foot} className="stack">
            <h1 className="cast h1 pop" style={{ transformOrigin: '0 100%' }}>Switch sides</h1>
            <p>{first?.done} {unit} on the first side. Match it on the other.</p>
            <Btn size="lg" block onClick={start}>Start second side</Btn>
            <Btn kind="soft" block onClick={() => openHurt(null)}>It hurts</Btn>
          </section>
        </>
      ) : (
        <>
          <Behind><Mega {...big}>{step.target}</Mega></Behind>
          <Pad />
          <section ref={foot} className="stack" style={{ gap: 14 }}>
            <div className="slidein" key={step.id}>
              <p className="h3">{step.target} {unit}{ex.unilateral ? ' each side' : ''}, {setLabel.toLowerCase()}</p>
              <h1 className="cast wk-name">{ex.name}</h1>
              {/* part way through, the how-to has been read: the room goes to what is already done */}
              {(dare || !kept) && <p className="small" style={{ marginTop: 8 }}>{dare ? `${dare.name} did ${dare.score}. ${canCamera ? 'A camera set with no stops can take it.' : 'Beat it with good form.'}` : `${ex.cues.join('. ')}.`}</p>}
              {step.tip && <p className="h3" style={{ marginTop: 8 }}>This set: {step.tip}</p>}
              {kept && <p className="h3" role="status" style={{ marginTop: 8 }}>{kept.done} {unit} done before you stopped.</p>}
            </div>
            {canCamera && <Segmented<Count> label="How to count" value={how} onChange={choose} options={[{ value: 'camera', label: 'Camera coach' }, { value: 'tap', label: 'Count myself' }]} />}
            {how === 'tap' && <p className="small">{canCamera ? `Not checked: you count it yourself, so it earns much less XP${dare ? ' and cannot take the dare' : ''}.` : 'Not checked: this move has no camera coach, so it earns less XP.'}</p>}
            <Btn size="lg" block onClick={start}>
              {kept ? (hold ? 'Go again' : 'Carry on') : how === 'camera' ? 'Start with camera' : hold ? 'Open timer' : 'Start set'}
            </Btn>
            {kept && <Btn kind="soft" block onClick={() => sideDone({ ...kept, split: true })}>Finish with {kept.done}</Btn>}
            {kept && dare && <Btn kind="bare" onClick={() => setKept(null)}>Start the set again for the dare</Btn>}
            {!rated && !kept && <Btn kind="bare" onClick={skip}>Skip this one</Btn>}
          </section>
        </>
      )}

      <Sheet open={sheet === 'close'} onClose={() => setSheet(null)} title="Done for now?">
        <p className="dim">{anyDone ? 'Everything you have finished counts.' : 'Nothing is logged yet. You can come back any time.'}</p>
        <Btn size="lg" block onClick={() => setSheet(null)}>Keep going</Btn>
        <Btn kind="soft" size="lg" block onClick={stop}>{anyDone ? 'Stop here and bank it' : 'Stop here'}</Btn>
      </Sheet>
      <Sheet open={sheet === 'swap'} onClose={() => setSheet(null)} title="Swap this one">
        <Choice title="Too hard" detail="Give me an easier version" onClick={() => swap('hard')} />
        <Choice title="Too easy" detail="Give me the next step up" onClick={() => swap('easy')} />
        <Choice title="Something hurts" detail="Stop this movement" onClick={() => swap('hurts')} />
        <Choice title="I don't have the gear" detail="Same work, different setup" onClick={() => swap('gear')} />
      </Sheet>
      {sheet === 'hurt' && <HurtSheet exercise={last ? byId(last.exerciseId) : ex} onPick={hurt} onClose={() => hurt(null)} />}
    </main>
  );
}
