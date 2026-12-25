import type { Muscle, MuscleScore, Pattern } from '../../../types';
import { EXERCISES } from '../../../data/exercises';
import { halfLifeH } from '../../../engine/ability';
import { MUSCLE_LABEL } from '../../figure';
import { Sheet, Sleeve } from '../../components/kit';
import { Still } from '../../stage';
import { pts } from './common';

export function MuscleSheet({ muscle, score, ab, fatigue, onClose, onExercise }: {
  muscle: Muscle | null; score: MuscleScore | undefined; ab: Record<Pattern, number>; fatigue: Record<Muscle, number>; onClose: () => void; onExercise: (id: string) => void;
}) {
  if (!muscle) return null;
  const f = fatigue[muscle] ?? 0;
  const fresh = Math.round(100 - f);
  const hours = f > 25 ? halfLifeH(muscle) * Math.log2(f / 25) : 0;
  const when = !hours ? 'Ready to train now.'
    : `Ready again around ${new Date(Date.now() + hours * 3600000).toLocaleString(undefined, { weekday: 'long', hour: 'numeric' })}.`;
  const both = [['Strength', pts(score?.strength), 'var(--ink)'], ['Stamina', pts(score?.stamina), 'var(--pop)']] as const;
  const moves = EXERCISES.filter((e) => (e.muscles[muscle] ?? 0) >= 0.4 && e.level <= ab[e.pattern] + 12)
    .sort((a, b) => b.level - a.level).slice(0, 4);
  return (
    <Sheet open onClose={onClose} title={MUSCLE_LABEL[muscle]}>
      <div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
          {both.map(([label, v, colour]) => (
            <div key={label}>
              <p className="cast num" style={{ fontSize: 76, lineHeight: 0.85 }}>{v}</p>
              <p className="h3" style={{ margin: '6px 0 8px' }}>{label}</p>
              <Sleeve value={v / 100} color={colour} label={`${label}, ${v} out of 100`} />
            </div>
          ))}
        </div>
        <p className="small dim" style={{ marginTop: 12 }}>Out of 100. Strength is how much it can do at once. Stamina is how long it keeps going.{(score?.sd ?? 99) >= 12 ? ' These are first guesses that get sharper as you train.' : ''}</p>
      </div>
      <div>
        <p className="h3" style={{ marginBottom: 8 }}>{fresh}% fresh</p>
        <Sleeve value={fresh / 100} label="Freshness" />
        <p className="small dim" style={{ marginTop: 8 }}>{when}</p>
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
