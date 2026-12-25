import { useEffect, useRef, useState } from 'react';
import type { Effort, SessionStep, SetLog } from '../../types';
import { EXERCISES } from '../../data/exercises';
import { uid, useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, Choice, IconBtn, Segmented, Sheet, fmtTime, toast } from '../components/kit';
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
  const [rest, setRest] = useState({ sec: 0, xp: 0 });
  /* counting by hand for now, without changing the saved choice: one step, or the whole visit when the camera is blocked */
  const [byHand, setByHand] = useState<string | null>(null);
  /* one thing to do better, from the set just done */
  const [note, setNote] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'close' | 'swap' | 'hurt' | null>(null);
  const logged = useRef('');

  const step = active?.plan.steps[active.index];
  const finished = !!active && !step;
  const move = step && byId(step.exerciseId);
  const [foot, y] = useRoom<HTMLElement>(mode, step?.id, count, byHand, sheet);
  const big = { fill: 0.9, style: { textIndent: '-.035em' }, top: 0.115, h: Math.max(0.2, Math.min(0.46, (y - 0.115) * 0.80)) };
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
  const how: Count = canCamera && byHand !== step.id && byHand !== 'all' ? count : 'tap';
  const dare = active.dare && active.dare.exerciseId === ex.id ? { name: active.dare.from, score: active.dare.score } : undefined;
  const side = ex.unilateral ? (first ? 'Second side' : 'First side') : null;
  const setLabel = step.setCount > 1 ? `Set ${step.setIndex + 1} of ${step.setCount}` : step.block === 'warmup' ? 'Warm-up' : step.block === 'cooldown' ? 'Cool-down' : 'One set';
  const headline = [setLabel, side].filter(Boolean).join(', ');
  const timeLeft = active.plan.steps.slice(active.index).reduce((a, s) => a + stepSec(s), 0);
  const unit = step.unit === 'sec' ? 'seconds' : 'reps';

  const choose = (c: Count) => { setCount(c); setByHand(null); localStorage.setItem(KEY, c); };
  const start = () => { unlockAudio(); hush(); setNote(null); if (!first) resetTracker(active.combo); setMode('doing'); };

  const record = (r: SetResult, effort: Effort | null) => {
    const key = `${active.startedAt}:${step.id}:${active.index}`;
    if (logged.current === key) return;
    logged.current = key;
    const log: SetLog = {
      id: uid(), t: Date.now(), exerciseId: ex.id, block: step.block, target: step.target, done: r.done, unit: step.unit,
      form: r.form, cleanReps: r.cleanReps, effort, source: r.source, fix: r.fix ?? null, predictedMax: step.predictedMax, features: step.features,
    };
    if (ex.mode === 'hold' && rated && r.source === 'camera') repFeel({ n: r.done, target: null, quality: r.form ?? 80, clean: (r.form ?? 80) >= 70, quiet: true });
    const xp = game.setXp(log, calm ? 0 : tracker.combo);
    useApp.getState().recordSet(log, { xp, combo: tracker.combo, bestCombo: tracker.best, golden: tracker.golden });
    sfx('clank'); buzz('success'); burst('chalk', undefined, undefined, 1.5);
    setFirst(null); setResult(null);
    const now = useApp.getState().active;
    if (!now || !now.plan.steps[now.index]) { useApp.getState().endSession(); return; }
    setRest({ sec: step.restSec, xp });
    setMode(step.restSec > 0 ? 'rest' : 'brief');
  };

  const onDone = (r: SetResult) => {
    if (r.done <= 0) { toast('Nothing counted yet. Try again when ready'); setMode('brief'); return; }
    if (ex.unilateral && !first) { setFirst(r); setMode('switch'); sfx('set'); hush(); coachSay({ text: 'Switch sides', kind: 'info' }, true); return; }
    const both = first ? bothSides(first, r) : r;
    const tipNext = advice(ex, both.fix);
    setNote(tipNext);
    // a hold that reached its target was finished, not broken
    const over = r.over && !(ex.mode === 'hold' && both.done >= step.target);
    if (both.source === 'camera') coachSay(endLine({ done: both.done, hold: ex.mode === 'hold', over, advice: tipNext }), true);
    if (!rated) { record(both, null); return; }
    setResult(both); setMode('rate'); sfx('set');
  };

  const reset = () => { setFirst(null); setResult(null); setMode('brief'); };
  const stop = () => { setSheet(null); useApp.getState().endSession(); };
  const swap = (reason: 'hard' | 'easy' | 'hurts' | 'gear') => {
    const before = step.exerciseId;
    useApp.getState().swapStep(reason);
    const now = useApp.getState().active;
    const changed = now?.plan.steps[now.index]?.exerciseId !== before;
    reset();
    if (reason === 'hurts') { if (!changed) useApp.getState().skipStep(); setSheet('hurt'); return; }
    setSheet(null);
    toast(changed ? 'Swapped' : 'No other option for that. Skip it if you need to');
  };

  if (mode === 'doing') {
    const k = `${step.id}-${active.index}-${first ? 2 : 1}`;
    return how === 'camera'
      ? <CoachCamera key={k} exercise={ex} target={step.target} headline={`${headline}. Target ${step.target} ${unit}`} ghost={dare} tip={step.tip} onDone={onDone} onCancel={() => setMode('brief')} onTap={(blocked) => setByHand(blocked ? 'all' : step.id)} />
      : <TapCounter key={k} exercise={ex} target={step.target} headline={headline} ghost={dare} timed={!rated} tip={step.tip} onDone={onDone} onCancel={() => setMode('brief')} />;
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
        <Rest seconds={rest.sec} next={step} banked={rest.xp} calm={calm} note={note} onDone={() => setMode('brief')} />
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
              <p className="small" style={{ marginTop: 8 }}>{dare ? `${dare.name} did ${dare.score}. Beat it with good form.` : `${ex.cues.join('. ')}.`}</p>
              {step.tip && <p className="h3" style={{ marginTop: 8 }}>This set: {step.tip}</p>}
            </div>
            {canCamera && <Segmented<Count> label="How to count" value={how} onChange={choose} options={[{ value: 'camera', label: 'Camera coach' }, { value: 'tap', label: 'Count myself' }]} />}
            {how === 'tap' && <p className="small">{canCamera ? 'Not checked: you count it yourself, so it earns much less XP.' : 'Not checked: this move has no camera coach, so it earns less XP.'}</p>}
            <Btn size="lg" block onClick={start}>
              {how === 'camera' ? 'Start with camera' : ex.mode === 'hold' ? 'Open timer' : 'Start set'}
            </Btn>
            {!rated && <Btn kind="bare" onClick={() => { reset(); useApp.getState().skipStep(); }}>Skip this one</Btn>}
          </section>
        </>
      )}

      <Sheet open={sheet === 'close'} onClose={() => setSheet(null)} title="Done for now?">
        <p className="dim">{active.sets.length ? 'Everything you have finished counts.' : 'Nothing is logged yet. You can come back any time.'}</p>
        <Btn size="lg" block onClick={() => setSheet(null)}>Keep going</Btn>
        <Btn kind="soft" size="lg" block onClick={stop}>{active.sets.length ? 'Stop here and bank it' : 'Stop here'}</Btn>
      </Sheet>
      <Sheet open={sheet === 'swap'} onClose={() => setSheet(null)} title="Swap this one">
        <Choice title="Too hard" detail="Give me an easier version" onClick={() => swap('hard')} />
        <Choice title="Too easy" detail="Give me the next step up" onClick={() => swap('easy')} />
        <Choice title="Something hurts" detail="Stop this movement" onClick={() => swap('hurts')} />
        <Choice title="I don't have the gear" detail="Same work, different setup" onClick={() => swap('gear')} />
      </Sheet>
      <Sheet open={sheet === 'hurt'} onClose={() => setSheet(null)} title="Stop that movement now">
        <p>If the pain stays, talk to a doctor or a parent before training it again.</p>
        <p className="dim">The session has moved to something gentler. Stopping for today is a good call too.</p>
        <Btn size="lg" block onClick={() => setSheet(null)}>Carry on gently</Btn>
        <Btn kind="soft" size="lg" block onClick={stop}>Stop for today</Btn>
      </Sheet>
    </main>
  );
}
