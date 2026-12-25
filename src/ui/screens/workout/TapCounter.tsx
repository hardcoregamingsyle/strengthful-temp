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
import { Flood, useRoom } from './room';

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
  /* a hold counts you in by itself: one tap on the screen before is enough */
  const [startAt, setStartAt] = useState<number | null>(() => (hold ? Date.now() + 3000 : null));
  const [now, setNow] = useState(Date.now());
  const [at, setAt] = useState({ x: 0, y: 0 });
  const [foot, y] = useRoom<HTMLDivElement>();
  const plate = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const done = useRef(false);

  const lead = startAt ? Math.max(0, Math.ceil((startAt - now) / 1000)) : 0;
  const sec = startAt ? Math.max(0, Math.floor((now - startAt) / 1000)) : 0;
  const value = hold ? sec : n;
  const hit = value >= target;

  const left = target - value, near = value > 0 && left > 0 && left < 4;
  /* the number owns the top half so it can be read from across the room, the statue works below it */
  const top = 0.115, room = y - top, tall = room * (hit ? 0.66 : near ? 0.62 - left * 0.012 : 0.57);
  useShot({ pose: exercise.anim, muscles: exercise.muscles, rect: [0.05, top + room * 0.52, 0.95, y - 0.008], beat: hold || timed ? undefined : n });

  const finish = (v = value) => {
    if (done.current) return;
    done.current = true;
    onDone({ done: v, form: null, cleanReps: null, source: hold ? 'timer' : 'tap' });
  };

  const tapRep = (x = innerWidth / 2, yy = innerHeight * 0.4) => {
    const t = Date.now();
    if (t - last.current < 400) return;
    last.current = t;
    const box = plate.current!.offsetParent!.getBoundingClientRect(); plate.current!.style.left = `${x - box.left}px`; plate.current!.style.top = `${yy - box.top}px`; setAt({ x: x - box.left, y: yy - box.top });
    unlockAudio();
    const next = n + 1;
    setN(next);
    const before = tracker.golden;
    repFeel({ n: next, target, quality: 80, clean: true, el: plate.current });
    if (tracker.golden > before) setGolden(next);
    if (next === target) { sfx('set'); buzz('success'); burst('chalk', x, yy, 2); } else if (target - next > 0 && target - next < 3) buzz('heavy');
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
      <Behind>
        <Flood p={lead ? 0 : value / target} slow={hold} />
        <Mega key={`${lead}-${value}`} top={top} h={tall} fill={0.92} style={{ textIndent: '-.035em', animation: `${lead || near || hit ? 'wkslam .5s' : 'wkland .34s'} cubic-bezier(.2, 1.5, .4, 1) both`, opacity: hold && startAt === null ? 0.4 : 1 }}>{lead || value || (hold ? target : 0)}</Mega>
      </Behind>
      {!calm && !hold && n > 0 && <i key={`f${n}`} className="wk-flash" style={{ background: gold ? '#FFD23F' : 'var(--big)', opacity: gold ? 0.85 : n === target ? 0.9 : near ? 0.34 : 0.1 }} />}
      <div className="row between" style={{ position: 'relative', zIndex: 2 }}>
        <div className="grow"><h1 className="cast h2">{exercise.name}</h1>{headline && <div className="small">{headline}</div>}</div>
        <IconBtn icon="x" label="Leave set" onClick={onCancel} />
      </div>
      {hold ? <div className="wk-tap" /> : (
        <button type="button" className="wk-tap" onPointerDown={(e) => tapRep(e.clientX, e.clientY)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tapRep(); } }} aria-label={`Count one rep. ${n} of ${target}`}>
          <span ref={plate} className="wk-spot" />
          {n === 0 ? <i className="wk-hint" /> : <i key={n} className="wk-ring" style={{ left: at.x, top: at.y, width: hit ? 620 : near ? 440 : 240, height: hit ? 620 : near ? 440 : 240 }} />}
        </button>
      )}
      <div ref={foot} className="stack" style={{ position: 'relative', zIndex: 2, gap: 16 }}>
        <div style={{ minHeight: 78, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', pointerEvents: 'none' }} aria-live="polite">
          {ghost && <p className="h3">{value > ghost.score ? `You passed ${ghost.name}` : `${ghost.name} did ${ghost.score}`}</p>}
          {!calm && !hold && tracker.combo >= 2 && n > 0 && <p key={tracker.combo} className="h3 bump" style={{ transformOrigin: '0 100%' }}>{tracker.combo} in a row</p>}
          <p key={gold ? 'g' : hit ? 'h' : near ? `n${left}` : 'c'} className={`cast h1 ${near || hit || gold ? 'pop' : 'slidein'}`} style={{ transformOrigin: '0 100%' }}>
            {lead ? 'Get into position' : gold ? 'Golden rep' : hit ? (value > target ? `${value - target} extra` : timed ? 'That will do' : hold ? 'Target. Hold longer?' : 'Target. Two more?') : hold ? (startAt ? (near ? 'Almost there' : exercise.cues[0]) : 'Ready when you are') : n === 0 ? 'Tap anywhere, once per rep' : left === 1 ? 'Last one' : `${left} to go`}
          </p>
        </div>
        <div className="row">
          {hold ? (startAt === null
            ? <Btn size="lg" block onClick={() => { unlockAudio(); setNow(Date.now()); setStartAt(Date.now() + 3000); }}>Start timer</Btn>
            : <Btn size="lg" block onClick={() => (lead ? setStartAt(null) : finish())}>{lead ? 'Cancel' : 'Stop'}</Btn>)
            : <>
              <Btn kind="soft" size="lg" aria-label="Take one rep off" disabled={n === 0} onClick={() => setN(n - 1)} icon="minus" />
              <Btn key={hit ? 'b' : 'd'} className={hit ? 'pop' : ''} kind={hit ? undefined : 'soft'} size="lg" block disabled={n === 0} onClick={() => finish()}>{hit ? 'Bank it' : 'Done'}</Btn>
            </>}
        </div>
      </div>
    </div>
  );
}
