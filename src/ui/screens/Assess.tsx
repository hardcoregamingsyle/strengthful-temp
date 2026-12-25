/** "Getting to know you": the muscle-by-muscle check after sign-up. App shows it until finishAssessment. */
import { useEffect, useMemo, useState } from 'react';
import type { Exercise, Muscle } from '../../types';
import * as engine from '../../engine';
import { useApp } from '../../store/store';
import { Btn } from '../components/kit';
import { MUSCLE_LABEL } from '../figure';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { Frame } from './onboarding/parts';
import { useTest } from './onboarding/TestStep';
import { MuscleReveal } from './onboarding/MuscleReveal';
import { clearAssess, loadAssess, saveAssess, type AssessSave } from './onboarding/assessSave';

const PROGRESS = 'Muscle check progress';

/** "chest, triceps and shoulders": the muscles a move says the most about */
function shows(e: Exercise) {
  const names = (Object.entries(e.muscles) as [Muscle, number][]).sort((a, b) => b[1] - a[1]).filter(([, v], i) => i === 0 || v >= 0.3).slice(0, 3).map(([m]) => MUSCLE_LABEL[m].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'body';
}

function Move({ exercise, value, done, total, back, onAnswer }: {
  exercise: Exercise; value: number | null | undefined; done: number; total: number; back: () => void; onAnswer: (v: number | null) => void;
}) {
  const hold = exercise.mode === 'hold';
  const test = useTest({ exercise, value, start: exercise.base ?? (hold ? 20 : 8), unit: hold ? 'seconds' : 'reps', skip: 'Skip this one', onSave: onAnswer });
  if (test.overlay) return test.overlay;
  return (
    <Frame done={done} total={total} back={back} label={PROGRESS} title={exercise.name} footer={test.footer} big={test.big} scene={{ pose: exercise.anim, muscles: exercise.muscles, spin: true }}
      sub={`${hold ? 'Hold it as long as you can with good form.' : 'As many good ones as you can.'}${exercise.unilateral ? ' Count one side.' : ''}`}>
      {test.body ?? <p className="small dim">Shows me your {shows(exercise)}. Stop if anything hurts.</p>}
    </Frame>
  );
}

export default function Assess() {
  const profile = useApp((s) => s.profile)!;
  const tests = useMemo(() => engine.assessmentTests(profile), [profile.createdAt]);
  const [s, setS] = useState<AssessSave>(() => loadAssess(profile.createdAt));
  useEffect(() => saveAssess(s), [s]);
  // the move list can be shorter than when the place was saved, or empty
  const phase = s.phase === 'test' && s.at >= tests.length ? 'reveal' : s.phase;
  const move = phase === 'test' ? tests[s.at] : undefined;
  useEffect(() => { window.scrollTo(0, 0); }, [phase, s.at]);

  const finish = () => { clearAssess(); useApp.getState().finishAssessment(); };
  // the bar never starts empty, and never starts full
  const n = tests.length, total = Math.max(2, n + 1);

  const start = () => {
    const b = useApp.getState().brain;
    sfx('clank'); buzz('medium');
    setS({ ...s, at: 0, phase: n ? 'test' : 'reveal', base: s.base ?? (b ? { ability: b.ability, muscles: b.muscles } : undefined) });
  };

  const answer = (id: string, v: number | null) => {
    const before = s.done[id], { brain, recordTest } = useApp.getState();
    // "skip" on a move that already has a number keeps the number
    const done = { ...s.done, [id]: v ?? before ?? null };
    // the same number again changes nothing. A different one starts over from before the check and replays every answer
    if (v !== null && v !== before) {
      if (before == null || !s.base || !brain) recordTest(id, v);
      else {
        useApp.setState({ brain: { ...brain, ...s.base } });
        for (const t of tests) { const x = done[t.id]; if (x != null) recordTest(t.id, x); }
      }
    }
    if (v === null) { sfx('tick'); buzz('light'); }
    else { sfx('set'); buzz('success'); }
    setS({ ...s, done, at: s.at + 1, phase: s.at + 1 < tests.length ? 'test' : 'reveal' });
  };

  if (move) {
    return <Move key={move.id} exercise={move} value={s.done[move.id]} done={s.at + 1} total={total}
      back={() => setS(s.at > 0 ? { ...s, at: s.at - 1 } : { ...s, phase: 'intro' })} onAnswer={(v) => answer(move.id, v)} />;
  }
  if (phase === 'reveal') return <MuscleReveal measured={Object.values(s.done).filter((v) => v !== null).length} onDone={finish} />;

  return (
    <Frame done={1} total={total} label={PROGRESS} title="Let me get to know you" big={n || undefined} scene={{ pose: 'wave', yaw: 8, spin: true }}
      sub={n ? `${n === 1 ? 'One quick move shows' : `${n} quick moves show`} me how strong your muscles are, and how long they last.` : 'See how strong each muscle is, and how long it lasts.'}
      footer={<>
        <Btn size="lg" block silent onClick={start}>{n ? "Let's go" : 'Show my muscles'}</Btn>
        <Btn kind="bare" onClick={finish}>Skip for now</Btn>
      </>}>
      {n > 0 && <p className="small dim">Count with the camera or type a number you know. Skip any move you like.</p>}
    </Frame>
  );
}
