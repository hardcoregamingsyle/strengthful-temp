import { useEffect, useRef, useState } from 'react';
import type { Exercise } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, IconBtn } from '../../components/kit';
import { Behind, Mega, useShot } from '../../stage';
import { sfx, unlockAudio } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { hush } from '../../fx/voice';
import { holdLine, startLine } from '../../fx/lines';
import { burst } from '../../fx/particles';
import { coachSay, repFeel, tracker, type SetResult } from './feel';
import { WK_CSS } from './style';
import { Flood, useRoom } from './room';

/** The person's own count, for when the camera cannot check it. No clock starts until they press Start. */
export default function TapCounter({ exercise, target, onDone, onCancel, onHurt, headline, ghost, timed, tip }: {
  exercise: Exercise; target: number; onDone: (r: SetResult) => void; onCancel: () => void; headline?: string;
  /** "It hurts": gets what was done so far */
  onHurt: (r: SetResult) => void;
  ghost?: { name: string; score: number };
  /** warm-up and cool-down: the clock of a hold stops at the target */
  timed?: boolean;
  tip?: string;
}) {
  const calm = useApp((s) => s.settings.calm);
  const hold = exercise.mode === 'hold';
  const [n, setN] = useState(0);
  const [startAt, setStartAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [at, setAt] = useState({ x: 0, y: 0 });
  const [foot, y] = useRoom<HTMLDivElement>();
  const plate = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const done = useRef(false);

  const lead = startAt ? Math.max(0, Math.ceil((startAt - now) / 1000)) : 0;
  const ran = startAt ? Math.max(0, Math.floor((now - startAt) / 1000)) : 0;
  const sec = timed ? Math.min(target, ran) : ran;
  const value = hold ? sec : n;
  const hit = value >= target;
  /* neck work stops with strength to spare */
  const soft = exercise.role === 'neck';

  const left = target - value, near = value > 0 && left > 0 && left < 4;
  /* the number owns the top half so it can be read from across the room, the statue works below it */
  /* on a short phone the number starts lower, or it sits on the words at the top */
  const top = Math.max(0.115, 100 / innerHeight), room = y - top, tall = room * (hit ? 0.66 : near ? 0.62 - left * 0.012 : 0.57);
  useShot({ pose: exercise.anim, muscles: exercise.muscles, rect: [0.05, top + room * 0.52, 0.95, y - 0.008], beat: hold || timed ? undefined : n });

  const finish = (to = onDone) => {
    if (done.current) return;
    done.current = true;
    to({ done: value, form: null, cleanReps: null, source: hold ? 'timer' : 'tap' });
  };

  const tapRep = (x = innerWidth / 2, yy = innerHeight * 0.4) => {
    const t = Date.now();
    if (t - last.current < 400) return;
    last.current = t;
    const box = plate.current!.offsetParent!.getBoundingClientRect(); plate.current!.style.left = `${x - box.left}px`; plate.current!.style.top = `${yy - box.top}px`; setAt({ x: x - box.left, y: yy - box.top });
    unlockAudio();
    const next = n + 1;
    setN(next);
    repFeel({ n: next, target, quality: 80, clean: true, el: plate.current, checked: false });
    if (next === target) { sfx('set'); buzz('success'); burst('chalk', x, yy, 2); } else if (target - next > 0 && target - next < 3) buzz('heavy');
  };

  useEffect(() => {
    if (startAt === null || (timed && sec >= target)) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [startAt, timed && sec >= target]);

  useEffect(() => { if (!hold) coachSay(startLine(exercise, tip), true); }, []);

  useEffect(() => {
    if (startAt === null) return;
    if (lead > 0) { sfx('count'); if (lead < 3) coachSay({ text: String(lead), kind: 'chat' }, true); return; }
    if (sec === 0) { sfx('go'); buzz('heavy'); return; }
    if (sec === target) { sfx('set'); buzz('success'); burst('chalk'); }
    else sfx('tick');
    coachSay(timed && sec === target ? { text: 'Time. Press done', kind: 'info' } : soft && sec === target ? { text: 'Target. That is enough', kind: 'info' } : holdLine(sec - 1, sec, target), true);
  }, [lead, sec]);

  // leaving in the middle stops the talking; a finished set may still be told how it went
  useEffect(() => () => { if (!done.current) hush(); }, []);

  return (
    <div className="wk-full wk-pad" role="group" aria-label={exercise.name}>
      <style>{WK_CSS}</style>
      <Behind>
        <Flood p={lead ? 0 : value / target} slow={hold} />
        <Mega key={`${lead}-${value}`} top={top} h={tall} fill={0.92} style={{ textIndent: '-.035em', animation: `${lead || near || hit ? 'wkslam .5s' : 'wkland .34s'} cubic-bezier(.2, 1.5, .4, 1) both`, opacity: hold && startAt === null ? 0.4 : 1 }}>{lead || value || (hold ? target : 0)}</Mega>
      </Behind>
      {!calm && !hold && n > 0 && <i key={`f${n}`} className="wk-flash" style={{ background: 'var(--big)', opacity: n === target ? 0.9 : near ? 0.34 : 0.1 }} />}
      <div className="row between" style={{ position: 'relative', zIndex: 2 }}>
        <div className="grow"><h1 className="cast h2">{exercise.name}</h1>{headline && <div className="small">{headline}</div>}<div className="small">Not checked by camera</div></div>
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
          {ghost && <p className="h3">{ghost.name} did {ghost.score}{exercise.camera ? '. Only a camera set can take it' : value > ghost.score ? '. You passed it' : ''}</p>}
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <p key={hit ? 'h' : near ? `n${left}` : 'c'} className={`cast h1 grow ${near || hit ? 'pop' : 'slidein'}`} style={{ transformOrigin: '0 100%' }}>
              {lead ? 'Get into position' : hit ? (value > target ? `${value - target} extra` : timed ? 'Time is up' : soft ? 'Target. That is enough' : hold ? 'Target. Hold longer?' : 'Target. Two more?') : hold ? (startAt ? (near ? 'Almost there' : exercise.cues[0]) : 'Press start when ready') : n === 0 ? 'Tap anywhere, once per rep' : left === 1 ? 'Last one' : `${left} to go`}
            </p>
            {!hold && n > 0 && <IconBtn icon="minus" label="Take one rep off" onClick={() => setN(n - 1)} style={{ pointerEvents: 'auto', background: 'var(--wash)' }} />}
          </div>
        </div>
        <div className="row">
          <Btn kind="soft" size="lg" onClick={() => finish(onHurt)}>It hurts</Btn>
          {hold ? (startAt === null
            ? <Btn size="lg" block onClick={() => { unlockAudio(); coachSay(startLine(exercise, tip), true); setNow(Date.now()); setStartAt(Date.now() + 3000); }}>Start timer</Btn>
            : <Btn size="lg" block onClick={() => (lead ? setStartAt(null) : finish())}>{lead ? 'Cancel' : timed && hit ? 'Done' : 'Stop'}</Btn>)
            : <Btn key={hit ? 'b' : 'd'} className={hit ? 'pop' : ''} kind={hit ? undefined : 'soft'} size="lg" block disabled={n === 0} onClick={() => finish()}>{hit ? 'Bank it' : 'Done'}</Btn>}
        </div>
      </div>
    </div>
  );
}
