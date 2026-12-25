import { useMemo } from 'react';
import type { Exercise, SessionPlan, SessionStep } from '../../../types';
import { EXERCISES, ladder } from '../../../data/exercises';
import * as engine from '../../../engine';
import { DemoFigure, MUSCLE_LABEL } from '../../figure';
import { Btn, Sheet, plural } from '../../components/kit';
import { sfx } from '../../fx/sound';
import { useApp, uid, abilities } from '../../../store/store';
import { GEAR } from './common';

export function ExerciseSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const ex = EXERCISES.find((e) => e.id === id);
  return (
    <Sheet open={!!ex} onClose={onClose} title={ex?.name}>
      {ex && <Body ex={ex} />}
    </Sheet>
  );
}

function Body({ ex }: { ex: Exercise }) {
  const brain = useApp((s) => s.brain);
  const profile = useApp((s) => s.profile);
  const busy = useApp((s) => !!s.active);
  const startSession = useApp((s) => s.startSession);
  const go = useApp((s) => s.go);
  const now = useMemo(() => Date.now(), [ex.id]);
  if (!brain || !profile) return null;

  const ability = abilities(brain, now)[ex.pattern];
  const features = engine.defaultFeatures();
  const max = Math.round(engine.predictMax(brain, ex.id, now, features));
  const reach = ex.level <= ability + 12;
  const sore = (ex.avoidIf ?? []).some((s) => profile.sore.includes(s));
  const missing = ex.equipment.filter((q) => !profile.equipment.includes(q));
  const first = [...ladder(ex.pattern)].reverse().find((e) => e.level <= ability + 12 && e.id !== ex.id);
  const unit = ex.mode === 'hold' ? 'sec' : 'reps';
  const side = ex.unilateral ? ' each side' : '';
  const sets = max >= 3 ? 2 : 1;
  const target = Math.max(ex.mode === 'hold' ? 5 : 1, Math.round(max * 0.7));

  const start = () => {
    const steps: SessionStep[] = Array.from({ length: sets }, (_, i) => ({
      id: uid(), exerciseId: ex.id, block: 'main', target, unit, setIndex: i, setCount: sets,
      restSec: i < sets - 1 ? 60 : 0, predictedMax: max, features, reason: 'You picked this from the climb',
    }));
    const est = sets * (ex.mode === 'hold' ? target : target * ex.secPerRep) * (ex.unilateral ? 2 : 1) + (sets - 1) * 60 + 20;
    const plan: SessionPlan = {
      id: uid(), createdAt: Date.now(), title: ex.name, kind: 'micro', minutes: Math.max(1, Math.ceil(est / 60)), estSeconds: est,
      focus: [ex.pattern], steps, why: [`A short try at ${ex.name.toLowerCase()}.`, 'Stop when your form breaks.'],
    };
    sfx('clank');
    startSession(plan);
  };

  return (
    <>
      <div style={{ background: 'var(--floor)', borderRadius: 'var(--r)', height: 230, display: 'grid', placeItems: 'center', overflow: 'hidden', flex: 'none' }}>
        <DemoFigure anim={ex.anim} size={220} title={ex.name} />
      </div>
      <p>{ex.why}</p>
      <ul className="stack" style={{ gap: 6 }}>
        {ex.cues.map((c) => <li key={c} className="h3">{c}</li>)}
      </ul>
      <p className="small dim">Works your {Object.entries(ex.muscles).sort((a, b) => b[1]! - a[1]!).map(([m]) => MUSCLE_LABEL[m as keyof typeof MUSCLE_LABEL].toLowerCase()).join(', ')}.</p>
      <div className="row" style={{ alignItems: 'baseline' }}>
        <span className="cast num" style={{ fontSize: 48 }}>{max}</span>
        <span className="dim grow">{unit === 'sec' ? 'seconds' : max === 1 ? 'rep' : 'reps'}{side} is our guess for your best set right now</span>
      </div>
      {missing.length > 0 && <p className="small dim">You need {missing.map((q) => GEAR[q]).join(' and ')} for this one.</p>}
      {sore ? (
        <p className="panel" style={{ background: 'var(--floor-3)' }}>You told us a spot hurts that this move loads. Skip it for now and pick another.</p>
      ) : busy ? (
        <Btn block size="lg" onClick={() => go({ name: 'workout' })}>Finish your open workout</Btn>
      ) : reach ? (
        <Btn block size="lg" icon="play" onClick={start}>Try it now, {plural(sets, 'set')}</Btn>
      ) : (
        <p className="panel" style={{ background: 'var(--floor-3)' }}>
          <span className="h3" style={{ display: 'block' }}>Not yet. {first ? `Master ${first.name.toLowerCase()} first.` : 'Build the steps below first.'}</span>
          <span className="small dim">It opens up as you get stronger.</span>
        </p>
      )}
    </>
  );
}
