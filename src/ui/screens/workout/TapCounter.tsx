import { useEffect, useRef, useState } from 'react';
import type { Exercise } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, IconBtn } from '../../components/kit';
import { Behind, Mega, useShot } from '../../stage';
import { sfx, unlockAudio } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { say, hush } from '../../fx/voice';
import { burst } from '../../fx/particles';
import { repFeel, tracker, type SetResult } from './feel';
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

  useShot({ pose: exercise.anim, muscles: exercise.muscles, rect: [0.03, 0.10, 0.97, 0.70], beat: hold || timed ? undefined : n });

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

  const gold = golden > 0 && golden === value;
  return (
    <div className="wk-full wk-pad" role="group" aria-label={exercise.name}>
      <style>{WK_CSS}</style>
      <Behind><Mega top={0.115} h={0.46} fill={0.98} style={{ color: gold ? 'var(--pop)' : undefined, opacity: hold && startAt === null ? 0.35 : 1 }}>{lead || value || (hold ? target : 0)}</Mega></Behind>
      <div className="row between" style={{ position: 'relative', zIndex: 2 }}>
        <div className="grow"><h1 className="cast h2">{exercise.name}</h1>{headline && <div className="small">{headline}</div>}</div>
        <IconBtn icon="x" label="Leave set" onClick={onCancel} />
      </div>
      {hold ? <div className="wk-tap" /> : (
        <button type="button" className="wk-tap" onPointerDown={tapRep} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tapRep(); } }} aria-label={`Count one rep. ${n} of ${target}`}><span ref={plate} className="wk-spot" /></button>
      )}
      <div className="stack" style={{ position: 'relative', zIndex: 2, gap: 16 }}>
        <div style={{ minHeight: 92, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', pointerEvents: 'none' }} aria-live="polite">
          {ghost && <p className="h3">{value > ghost.score ? `You passed ${ghost.name}` : `${ghost.name} did ${ghost.score}`}</p>}
          {!calm && !hold && tracker.combo >= 2 && n > 0 && <p key={tracker.combo} className="h3 bump" style={{ transformOrigin: '0 100%' }}>{tracker.combo} in a row</p>}
          <p key={gold ? 'g' : hit ? 'h' : 'c'} className="cast h1 slidein">
            {lead ? 'Get set' : gold ? 'Golden rep' : hit ? (hold ? 'Target. Hold longer?' : 'Target hit. 2 more?') : hold ? (startAt ? exercise.cues[0] : 'Get into position') : n === 0 ? 'Tap anywhere for each rep' : `${target - n} to go`}
          </p>
        </div>
        <div className="row">
          {hold ? (startAt === null
            ? <Btn size="lg" block onClick={() => { unlockAudio(); setNow(Date.now()); setStartAt(Date.now() + 3000); }}>Start timer</Btn>
            : <Btn size="lg" block onClick={() => (lead ? setStartAt(null) : finish())}>{lead ? 'Cancel' : 'Stop'}</Btn>)
            : <>
              <Btn kind="soft" size="lg" aria-label="Take one rep off" disabled={n === 0} onClick={() => setN(n - 1)} icon="minus" />
              <Btn size="lg" block disabled={n === 0} onClick={() => finish()}>{hit ? 'Bank it' : 'Done'}</Btn>
            </>}
        </div>
      </div>
    </div>
  );
}
