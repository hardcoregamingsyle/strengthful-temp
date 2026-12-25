import { useEffect, useRef, useState } from 'react';
import type { SessionStep } from '../../../types';
import { EXERCISES } from '../../../data/exercises';
import { Btn, Plate } from '../../components/kit';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { say } from '../../fx/voice';
import { DemoFigure } from '../../figure';

export default function Rest({ seconds, next, banked, calm, onDone }: { seconds: number; next: SessionStep; banked: number; calm: boolean; onDone: () => void }) {
  const [total, setTotal] = useState(seconds);
  const [end, setEnd] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);
  const over = useRef(false);
  const ex = EXERCISES.find((e) => e.id === next.exerciseId)!;

  useEffect(() => {
    if (calm) return;
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 200);
    return () => clearInterval(t);
  }, [end, calm]);

  useEffect(() => {
    if (calm || over.current) return;
    if (left === 0) { over.current = true; sfx('go'); buzz('heavy'); onDone(); }
    else if (left <= 3) sfx('count');
    else if (left === 10) say(`Ten seconds. ${ex.name} next`);
  }, [left]);

  return (
    <>
      <div className="row between">
        <h1 className="cast h1">{calm ? 'Take your time' : 'Breathe'}</h1>
        {banked > 0 && <span className="cast h2 pop" style={{ color: 'var(--tier)' }}>+{banked} XP</span>}
      </div>
      {!calm && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Plate value={left / total} size={220} label={`${left} seconds of rest left`}><span className="cast num" style={{ fontSize: 72 }}>{left}</span></Plate>
        </div>
      )}
      <div className="panel row" style={{ flex: 1, minHeight: 140 }}>
        <div className="grow">
          <div className="small dim">Next up</div>
          <div className="cast h2" style={{ overflowWrap: 'anywhere' }}>{ex.name}</div>
          <div className="h3 num" style={{ marginTop: 6 }}>{next.target} {next.unit === 'sec' ? 'seconds' : 'reps'}{ex.unilateral ? ' each side' : ''}</div>
        </div>
        <div style={{ width: 130, height: 130, flex: 'none' }}><DemoFigure anim={ex.anim} size={130} /></div>
      </div>
      <div className="row" style={{ marginTop: 'auto' }}>
        {!calm && <Btn kind="soft" size="lg" onClick={() => { setEnd((e) => e + 15000); setTotal((t) => t + 15); setLeft((l) => l + 15); }}>+15 s</Btn>}
        <Btn size="lg" block onClick={onDone}>{calm ? 'Ready' : 'Skip rest'}</Btn>
      </div>
    </>
  );
}
