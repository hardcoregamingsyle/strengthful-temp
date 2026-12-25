import type { Muscle, Pattern } from '../../../types';
import { EXERCISES } from '../../../data/exercises';
import { halfLifeH } from '../../../engine/ability';
import { MUSCLE_LABEL } from '../../figure';
import { Sheet, Sleeve } from '../../components/kit';
import { Still } from '../../stage';
import { muscleAbility } from './common';

export function MuscleSheet({ muscle, ab, fatigue, onClose, onExercise }: {
  muscle: Muscle | null; ab: Record<Pattern, number>; fatigue: Record<Muscle, number>; onClose: () => void; onExercise: (id: string) => void;
}) {
  if (!muscle) return null;
  const f = fatigue[muscle] ?? 0;
  const fresh = Math.round(100 - f);
  const hours = f > 25 ? halfLifeH(muscle) * Math.log2(f / 25) : 0;
  const when = !hours ? 'Ready to train now.'
    : `Ready again around ${new Date(Date.now() + hours * 3600000).toLocaleString(undefined, { weekday: 'long', hour: 'numeric' })}.`;
  const level = muscleAbility(muscle, ab);
  const moves = EXERCISES.filter((e) => (e.muscles[muscle] ?? 0) >= 0.4 && e.level <= ab[e.pattern] + 12)
    .sort((a, b) => b.level - a.level).slice(0, 4);
  return (
    <Sheet open onClose={onClose} title={MUSCLE_LABEL[muscle]}>
      <div>
        <p className="h3" style={{ marginBottom: 8 }}>{fresh}% fresh</p>
        <Sleeve value={fresh / 100} label="Freshness" />
        <p className="small dim" style={{ marginTop: 8 }}>{when} Strength here is {Math.round(level)} out of 100.</p>
      </div>
      <div>
        <p className="h3">What trains it</p>
        {moves.map((e) => (
          <button key={e.id} type="button" className="item" onClick={() => onExercise(e.id)}>
            <Still shot={{ pose: e.anim, still: 0.5, muscles: { [muscle]: 1 } }} w={76} /><span className="grow cast h2">{e.name}</span>
          </button>
        ))}
        {!moves.length && <p className="small dim">Your warm-ups cover this one for now.</p>}
      </div>
    </Sheet>
  );
}
