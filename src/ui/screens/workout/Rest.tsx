import { useEffect, useRef, useState } from 'react';
import type { SessionStep } from '../../../types';
import { EXERCISES } from '../../../data/exercises';
import { Btn } from '../../components/kit';
import { Behind, Mega, Pad, useShot } from '../../stage';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { say } from '../../fx/voice';

export default function Rest({ seconds, next, banked, calm, onDone }: { seconds: number; next: SessionStep; banked: number; calm: boolean; onDone: () => void }) {
  const [end, setEnd] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);
  const over = useRef(false);
  const ex = EXERCISES.find((e) => e.id === next.exerciseId)!;

  useShot({ pose: ex.anim, muscles: ex.muscles, rect: [0.03, 0.10, 0.97, 0.62], spin: true });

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
      {!calm && <Behind><Mega top={0.115} h={0.40} style={{ opacity: 0.92 }}>{left}</Mega></Behind>}
      {banked > 0 && <p className="cast h2 pop" style={{ alignSelf: 'flex-start', background: 'var(--ink)', color: 'var(--on)', borderRadius: 99, padding: '9px 18px 10px', marginTop: 8 }}>+{banked} XP</p>}
      <Pad />
      <section className="stack">
        <div>
          <p className="h3">{calm ? 'Take your time. ' : 'Breathe. '}Next, {next.target} {next.unit === 'sec' ? 'seconds' : 'reps'}{ex.unilateral ? ' each side' : ''}</p>
          <h1 className="cast wk-name">{ex.name}</h1>
        </div>
        <div className="row">
          {!calm && <Btn kind="soft" size="lg" onClick={() => { setEnd((e) => e + 15000); setLeft((l) => l + 15); }}>+15 s</Btn>}
          <Btn size="lg" block onClick={onDone}>{calm ? 'Ready' : 'Skip rest'}</Btn>
        </div>
      </section>
    </>
  );
}
