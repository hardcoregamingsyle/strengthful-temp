import { useEffect, useRef, useState } from 'react';
import type { Exercise } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, IconBtn, Plate } from '../../components/kit';
import { sfx, unlockAudio } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { say, hush } from '../../fx/voice';
import { burst } from '../../fx/particles';
import { DemoFigure } from '../../figure';
import { heat, repFeel, tracker, type SetResult } from './feel';
import { WK_CSS } from './style';

export default function TapCounter({ exercise, target, onDone, onCancel, headline, ghost, timed }: {
  exercise: Exercise; target: number; onDone: (r: SetResult) => void; onCancel: () => void; headline?: string;
  ghost?: { name: string; score: number };
  /** warm-up and cool-down: a hold stops itself at the target */
  timed?: boolean;
}) {
  const calm = useApp((s) => s.settings.calm);
  const hold = exercise.mode === 'hold';
  const [n, setN] = useState(0);
  const [golden, setGolden] = useState(0);
  const [startAt, setStartAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const plate = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const done = useRef(false);

  const lead = startAt ? Math.max(0, Math.ceil((startAt - now) / 1000)) : 0;
  const sec = startAt ? Math.max(0, Math.floor((now - startAt) / 1000)) : 0;
  const value = hold ? sec : n;
  const hit = value >= target;

  const finish = (v = value) => {
    if (done.current) return;
    done.current = true;
    onDone({ done: v, form: null, cleanReps: null, source: hold ? 'timer' : 'tap' });
  };

  const tapRep = () => {
    const t = Date.now();
    if (t - last.current < 400) return;
    last.current = t;
    unlockAudio();
    const next = n + 1;
    setN(next);
    const before = tracker.golden;
    repFeel({ n: next, target, quality: 80, clean: true, el: plate.current });
    if (tracker.golden > before) setGolden(next);
    if (next === target) { sfx('set'); buzz('success'); }
  };

  useEffect(() => {
    if (startAt === null) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [startAt]);

  useEffect(() => {
    if (startAt === null) return;
    if (lead > 0) { sfx('count'); say(String(lead), { force: true }); return; }
    if (sec === 0) { sfx('go'); buzz('heavy'); say('Go', { force: true }); return; }
    if (sec === target) {
      sfx('set'); buzz('success'); burst('chalk');
      say(timed ? 'Done' : 'Target. Hold longer if you can', { force: true });
      if (timed) finish(sec);
    } else if (target - sec > 0 && target - sec <= 3) { sfx('tick'); say(['Almost', 'Stay with it', 'Hold on'][target - sec - 1]!, { force: true }); }
    else sfx('tick');
  }, [lead, sec]);

  useEffect(() => () => { hush(); }, []);

  const face = (
    <>
      <span ref={plate} className="wk-plate">
        <Plate value={value / target} size={Math.min(300, innerWidth - 60)}>
          <span>
            <span key={value + lead * 1000} className={`cast num bump`} style={{ display: 'block', fontSize: 104, color: golden && golden === value ? 'var(--yellow)' : undefined }}>{lead || value}</span>
            <span className="dim" style={{ fontWeight: 650 }}>{lead ? 'get set' : `of ${target}${hold ? ' seconds' : ''}`}</span>
          </span>
        </Plate>
      </span>
      <span style={{ minHeight: 56, display: 'block' }} aria-live="polite">
        <span className="cast h2" style={{ display: 'block', color: golden && golden === value ? 'var(--yellow)' : undefined }}>
          {golden && golden === value ? 'Golden rep' : hit ? (hold ? 'Target. Keep going if you can' : 'Target hit. 2 more?') : hold ? (startAt ? exercise.cues[0] : 'Get into position') : n === 0 ? 'Tap anywhere for each rep' : exercise.cues[n % 3]}
        </span>
        {!calm && !hold && tracker.combo >= 2 && n > 0 && <span className="h3" style={{ display: 'block', color: heat(tracker.combo) }}>{tracker.combo} in a row</span>}
        {ghost && <span className="h3" style={{ display: 'block' }}>{value > ghost.score ? `You passed ${ghost.name}` : `${ghost.name} did ${ghost.score}`}</span>}
      </span>
    </>
  );

  return (
    <div className="wk-full wk-pad" role="group" aria-label={exercise.name}>
      <style>{WK_CSS}</style>
      <div className="row">
        <div style={{ width: 64, height: 64, flex: 'none' }}><DemoFigure anim={exercise.anim} size={64} /></div>
        <div className="grow"><h1 className="cast h2">{exercise.name}</h1>{headline && <div className="small dim">{headline}</div>}</div>
        <IconBtn icon="x" label="Leave set" onClick={onCancel} />
      </div>
      {hold ? <div className="wk-tap">{face}</div>
        : <button type="button" className="wk-tap" onPointerDown={tapRep} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tapRep(); } }} aria-label={`Count one rep. ${n} of ${target}`}>{face}</button>}
      <div className="row">
        {hold ? (startAt === null
          ? <Btn size="lg" block icon="play" onClick={() => { unlockAudio(); setNow(Date.now()); setStartAt(Date.now() + 3000); }}>Start timer</Btn>
          : <Btn size="lg" block onClick={() => (lead ? setStartAt(null) : finish())}>{lead ? 'Cancel' : 'Stop'}</Btn>)
          : <>
            <Btn kind="soft" size="lg" aria-label="Take one rep off" disabled={n === 0} onClick={() => setN(n - 1)} icon="minus" />
            <Btn size="lg" block kind={hit ? 'tier' : 'soft'} disabled={n === 0} onClick={() => finish()}>{hit ? 'Bank it' : 'Done'}</Btn>
          </>}
      </div>
    </div>
  );
}
