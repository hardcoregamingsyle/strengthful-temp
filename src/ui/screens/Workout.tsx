import { useEffect, useRef, useState } from 'react';
import type { Effort, SessionStep, SetLog } from '../../types';
import { EXERCISES } from '../../data/exercises';
import { uid, useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, Choice, IconBtn, Segmented, Sheet, fmtTime, toast } from '../components/kit';
import { sfx, unlockAudio } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { say, hush } from '../fx/voice';
import { burst } from '../fx/particles';
import { DemoFigure } from '../figure';
import CoachCamera from './workout/CoachCamera';
import TapCounter from './workout/TapCounter';
import Rest from './workout/Rest';
import { repFeel, resetTracker, tracker, type SetResult } from './workout/feel';
import { WK_CSS } from './workout/style';

type Mode = 'brief' | 'doing' | 'switch' | 'rate' | 'rest';
type Count = 'camera' | 'tap';
const KEY = 'strengthful-count-mode';
const byId = (id: string) => EXERCISES.find((e) => e.id === id)!;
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
  const [sheet, setSheet] = useState<'close' | 'swap' | 'hurt' | null>(null);
  const logged = useRef('');

  const step = active?.plan.steps[active.index];
  const finished = !!active && !step;

  useEffect(() => { if (finished) useApp.getState().endSession(); }, [finished]);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, gone = false;
    const get = () => { void navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    const vis = () => { if (!document.hidden) get(); };
    get(); document.addEventListener('visibilitychange', vis);
    return () => { gone = true; void lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', vis); hush(); };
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
  const canCamera = rated && !!ex.camera;
  const how: Count = canCamera ? count : 'tap';
  const dare = active.dare && active.dare.exerciseId === ex.id ? { name: active.dare.from, score: active.dare.score } : undefined;
  const side = ex.unilateral ? (first ? 'Second side' : 'First side') : null;
  const setLabel = step.setCount > 1 ? `Set ${step.setIndex + 1} of ${step.setCount}` : step.block === 'warmup' ? 'Warm-up' : step.block === 'cooldown' ? 'Cool-down' : 'One set';
  const headline = [setLabel, side].filter(Boolean).join(', ');
  const timeLeft = active.plan.steps.slice(active.index).reduce((a, s) => a + stepSec(s), 0);
  const unit = step.unit === 'sec' ? 'seconds' : 'reps';

  const choose = (c: Count) => { setCount(c); localStorage.setItem(KEY, c); };
  const start = () => { unlockAudio(); if (!first) resetTracker(active.combo); setMode('doing'); };

  const record = (r: SetResult, effort: Effort | null) => {
    const key = `${active.startedAt}:${step.id}:${active.index}`;
    if (logged.current === key) return;
    logged.current = key;
    const log: SetLog = {
      id: uid(), t: Date.now(), exerciseId: ex.id, block: step.block, target: step.target, done: r.done, unit: step.unit,
      form: r.form, cleanReps: r.cleanReps, effort, source: r.source, predictedMax: step.predictedMax, features: step.features,
    };
    if (ex.mode === 'hold' && rated) repFeel({ n: r.done, target: null, quality: r.form ?? 80, clean: (r.form ?? 80) >= 70 });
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
    if (ex.unilateral && !first) { setFirst(r); setMode('switch'); sfx('set'); say('Switch sides', { force: true }); return; }
    const both: SetResult = first ? {
      ...r, done: Math.min(first.done, r.done),
      cleanReps: first.cleanReps === null || r.cleanReps === null ? null : Math.min(first.cleanReps, r.cleanReps),
      form: first.form === null || r.form === null ? r.form ?? first.form : Math.round((first.form + r.form) / 2),
      slowdown: Math.max(first.slowdown ?? 0, r.slowdown ?? 0),
    } : r;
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
      ? <CoachCamera key={k} exercise={ex} target={step.target} headline={`${headline}. Target ${step.target} ${unit}`} ghost={dare} onDone={onDone} onCancel={() => { choose('tap'); setMode('brief'); }} />
      : <TapCounter key={k} exercise={ex} target={step.target} headline={headline} ghost={dare} timed={!rated} onDone={onDone} onCancel={() => setMode('brief')} />;
  }

  const guess: Effort = !result ? 2 : (result.slowdown ?? 0) > 0.35 || result.done < step.target ? 3 : result.source === 'camera' && (result.slowdown ?? 0) < 0.08 && result.done > step.target ? 1 : 2;

  return (
    <main className="screen full" style={{ gap: 14, height: '100dvh', overflow: 'auto' }}>
      <style>{WK_CSS}</style>
      <header className="row" style={{ gap: 8 }}>
        <IconBtn icon="x" label="End session" onClick={() => setSheet('close')} style={{ marginLeft: -10 }} />
        <div className="wk-segs" role="progressbar" aria-label="Session progress" aria-valuemin={0} aria-valuemax={active.plan.steps.length} aria-valuenow={active.index}>
          {active.plan.steps.map((s, i) => <i key={s.id} className={`${i < active.index ? 'done' : i === active.index ? 'now' : ''} ${s.block === 'warmup' || s.block === 'cooldown' ? 's' : ''}`} />)}
        </div>
        <span className="num small" style={{ fontWeight: 700 }} aria-label="Time left">{fmtTime(timeLeft)}</span>
        <IconBtn icon="swap" label="Swap this exercise" onClick={() => setSheet('swap')} style={{ marginRight: -10 }} />
      </header>

      {mode === 'rest' ? (
        <Rest seconds={rest.sec} next={step} banked={rest.xp} calm={calm} onDone={() => setMode('brief')} />
      ) : mode === 'rate' && result ? (
        <>
          <div style={{ marginTop: 'auto' }}>
            <div className="cast num" style={{ fontSize: 120, lineHeight: 0.9, color: 'var(--tier)' }}>{result.done}</div>
            <div className="h3">{unit} of {ex.name}{result.form !== null ? `, form ${result.form}` : ''}</div>
          </div>
          <h1 className="cast h1" style={{ marginTop: 'auto' }}>How did that feel?</h1>
          <div className="stack">
            {([[1, 'Easy, had lots left'], [2, 'Just right'], [3, 'Nearly failed']] as const).map(([v, t]) => (
              <Choice key={v} on={guess === v} title={t} onClick={() => record(result, v)} />
            ))}
          </div>
        </>
      ) : mode === 'switch' ? (
        <>
          <h1 className="cast wk-name" style={{ marginTop: 'auto' }}>Switch sides</h1>
          <p className="dim">{first?.done} {unit} on the first side. Match it on the other.</p>
          <div className="wk-fig"><DemoFigure anim={ex.anim} /></div>
          <Btn size="lg" block onClick={start}>Start second side</Btn>
        </>
      ) : (
        <>
          <div className="slidein" key={step.id}>
            <h1 className="cast wk-name">{ex.name}</h1>
            <div className="row between wrap" style={{ marginTop: 8 }}>
              <div><span className="cast num wk-mid" style={{ color: 'var(--tier)' }}>{step.target}</span> <span className="h3">{unit}{ex.unilateral ? ' each side' : ''}</span></div>
              <span className="h3 dim">{setLabel}</span>
            </div>
            <p className="small dim">{dare ? `${dare.name} did ${dare.score}. Beat it with good form.` : step.reason}</p>
          </div>
          <div className="wk-fig"><DemoFigure anim={ex.anim} title={`${ex.name} demonstration`} /></div>
          <ul className="stack" style={{ gap: 4 }}>{ex.cues.map((c) => <li key={c} className="h3">{c}</li>)}</ul>
          {canCamera && <Segmented<Count> label="How to count" value={count} onChange={choose} options={[{ value: 'camera', label: 'Camera coach' }, { value: 'tap', label: 'Count myself' }]} />}
          <Btn size="lg" block icon={how === 'camera' ? 'camera' : 'play'} onClick={start}>
            {how === 'camera' ? 'Start with camera' : !rated && ex.mode === 'hold' ? 'Start timer' : ex.mode === 'hold' ? 'Start hold' : 'Start set'}
          </Btn>
          {!rated && <Btn kind="bare" onClick={() => useApp.getState().skipStep()}>Skip this one</Btn>}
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
