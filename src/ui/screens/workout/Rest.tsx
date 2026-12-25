import { useEffect, useRef, useState } from 'react';
import type { SessionStep } from '../../../types';
import { EXERCISES } from '../../../data/exercises';
import { Btn } from '../../components/kit';
import { Behind, Mega, Pad, useShot } from '../../stage';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { coachSay } from './feel';
import { Flood, useRoom } from './room';

export default function Rest({ seconds, next, banked, calm, onDone, note, heading = 'Next time', onHurt, paused, extra = 0 }: {
  seconds: number; next: SessionStep; banked: number; calm: boolean; onDone: () => void; note?: string | null; heading?: string;
  onHurt: () => void;
  /** a sheet is open over the rest: the clock waits */
  paused?: boolean;
  /** seconds added from outside, as a running total */
  extra?: number;
}) {
  const [end, setEnd] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);
  const over = useRef(false);
  const ex = EXERCISES.find((e) => e.id === next.exerciseId)!;

  const [foot, y] = useRoom<HTMLElement>(), [total, setTotal] = useState(seconds), top = 0.165, room = y - top;
  useShot({ pose: ex.anim, muscles: ex.muscles, rect: calm ? [0.03, 0.12, 0.97, y - 0.015] : [0.05, top + room * 0.5, 0.95, y - 0.01], spin: true });

  const add = (s: number) => { setEnd((e) => e + s * 1000); setLeft((l) => l + s); setTotal((t) => t + s); };
  const added = useRef(extra);
  useEffect(() => {
    if (calm || paused) return;
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 200);
    return () => clearInterval(t);
  }, [end, calm, paused]);
  // carry on from the same number after a pause, then take on any seconds added meanwhile
  useEffect(() => { if (!paused) setEnd(Date.now() + left * 1000); }, [paused]);
  useEffect(() => { if (extra > added.current) add(extra - added.current); added.current = extra; }, [extra]);

  useEffect(() => {
    if (calm || over.current) return;
    if (left === 0) { over.current = true; sfx('go'); buzz('heavy'); onDone(); }
    else if (left <= 3) sfx('count');
    else if (left === 10) coachSay({ text: `Ten seconds. ${ex.name} next`, kind: 'info' });
  }, [left]);

  return (
    <>
      {!calm && <Behind><Flood p={left / total} slow /><Mega key={left <= 3 ? left : 'r'} top={top} h={room * 0.56} fill={0.92} style={left <= 3 ? { textIndent: '-.035em', animation: 'wkslam .5s cubic-bezier(.2, 1.5, .4, 1) both' } : { textIndent: '-.035em' }}>{left}</Mega></Behind>}
      {banked > 0 && <p className="cast h2 pop" style={{ alignSelf: 'flex-start', background: 'var(--ink)', color: 'var(--on)', borderRadius: 99, padding: '9px 18px 10px', marginTop: 8 }}>+{banked} XP</p>}
      <Pad />
      <section ref={foot} className="stack">
        {note && <div className="panel" role="status"><p className="h3">{heading}</p><p className="small">{note}</p></div>}
        <div>
          <p className="h3">{calm ? 'Take your time. ' : 'Breathe. '}Next, {next.target} {next.unit === 'sec' ? 'seconds' : 'reps'}{ex.unilateral ? ' each side' : ''}</p>
          <h1 className="cast wk-name">{ex.name}</h1>
        </div>
        <div className="row">
          {!calm && <Btn kind="soft" size="lg" onClick={() => { add(15); buzz('light'); }}>+15 s</Btn>}
          <Btn size="lg" block onClick={onDone}>{calm ? 'Ready' : 'Skip rest'}</Btn>
        </div>
        {/* on its own line: three large buttons do not fit side by side on a small phone */}
        <Btn kind="soft" block onClick={onHurt}>It hurts</Btn>
      </section>
    </>
  );
}
