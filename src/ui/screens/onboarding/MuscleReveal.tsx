import { useEffect, useMemo, useState } from 'react';
import { MUSCLES, type Muscle, type MuscleScore } from '../../../types';
import { muscleScores } from '../../../engine';
import { useApp } from '../../../store/store';
import { Btn, Segmented } from '../../components/kit';
import { MUSCLE_LABEL } from '../../figure';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';
import { Frame } from './parts';

type What = 'strength' | 'stamina';
const GROUPS: [string, Muscle[]][] = [
  ['Arms and chest', ['chest', 'shoulders', 'triceps', 'biceps', 'forearms']],
  ['Back and neck', ['upperBack', 'lats', 'lowerBack', 'neck']],
  ['Middle', ['abs', 'obliques']],
  ['Legs', ['glutes', 'quads', 'hamstrings', 'calves']],
  ['Heart', ['heart']],
];
/** above this many points of uncertainty a number is still a guess */
const GUESS = 12;

const score = (v: number | undefined) => Math.round(Math.max(0, Math.min(100, v || 0)));

/** Paint runs from this person's lowest muscle to their highest, so the shape shows even when all numbers are small. */
function paint(s: Record<Muscle, MuscleScore>, what: What) {
  const on = MUSCLES.filter((m) => m !== 'heart'), v = on.map((m) => s[m]?.[what] || 0), lo = Math.min(...v), hi = Math.max(...v);
  if (hi <= 0) return undefined;
  return Object.fromEntries(on.map((m, i) => [m, hi - lo < 4 ? 0.7 : 0.08 + 0.92 * ((v[i]! - lo) / (hi - lo))]));
}

/** The two best, by name, out of the muscles that were really tested. null when there is nothing to tell them apart. */
function best(s: Record<Muscle, MuscleScore>, what: What) {
  const real = MUSCLES.filter((m) => (s[m]?.sd ?? 99) <= GUESS && !(m === 'heart' && what === 'strength'));
  const on = real.filter((m) => score(s[m][what]) > 0).sort((a, b) => s[b][what] - s[a][what]);
  if (on.length < 3 || score(s[on[0]!][what]) === score(s[on.at(-1)!][what])) return null;
  return `${MUSCLE_LABEL[on[0]!].toLowerCase()} and ${MUSCLE_LABEL[on[1]!].toLowerCase()}`;
}

/** The end of the muscle check: the statue wears your numbers, then every muscle is listed. */
export function MuscleReveal({ measured, onDone }: { measured: number; onDone: () => void }) {
  const brain = useApp((s) => s.brain)!, calm = useApp((s) => s.settings.calm);
  const scores = useMemo(() => muscleScores(brain, Date.now()), [brain]);
  const [what, setWhat] = useState<What>('strength');
  const top = best(scores, what);
  // bars share one scale that ends at this person's highest number, so the shape shows from the first day
  const full = Math.max(20, ...MUSCLES.flatMap((m) => [score(scores[m]?.strength), score(scores[m]?.stamina)]));
  const guesses = MUSCLES.filter((m) => (scores[m]?.sd ?? 0) > GUESS).length, allGuess = guesses === MUSCLES.length, mixed = guesses > 0 && !allGuess;

  useEffect(() => {
    sfx('level'); buzz('success'); window.scrollTo(0, 0);
    if (!calm) burst('chalk', innerWidth / 2, innerHeight * 0.34, 2);
  }, []);
  // this button sits outside the Frame, so it needs its own guard against the second half of a double tap
  const [deaf, setDeaf] = useState(true);
  useEffect(() => { const t = setTimeout(() => setDeaf(false), 350); return () => clearTimeout(t); }, []);

  return (
    <div className="mr">
      <style>{CSS}</style>
      <Frame done={1} total={1} head={<h1 className="cast" style={{ fontSize: 34 }}>This is you</h1>} big={what.toUpperCase()} scene={{ pose: 'proud', yaw: 14, spin: true, muscles: paint(scores, what) }}
        sub={top ? `${what === 'strength' ? 'Strongest right now' : 'Lasting longest'}: ${top}. Drag to turn.` : allGuess ? 'A first guess. It gets sharper as you train.' : 'Drag the statue to turn it.'}>
        <Segmented label="What the statue shows" value={what} onChange={setWhat} options={[{ value: 'strength', label: 'Strength' }, { value: 'stamina', label: 'Stamina' }]} />
      </Frame>

      <section className="after mr-list" aria-label="Every muscle">
        <div>
          <div className="row between" aria-hidden>
            <span className="cast h2">Strength</span><span className="cast h2">Stamina</span>
          </div>
          <div className="mr-key" aria-hidden><i className="mr-solid" /><i className="mr-ticks" /></div>
          <p className="small" style={{ marginTop: 10 }}>Numbers are out of 100. Strength is how hard a muscle can work. Stamina is how long it keeps going.</p>
        </div>
        {GROUPS.map(([name, list]) => (
          <div key={name}>
            <h2 className="h3 center" style={{ marginBottom: 6 }}>{name}</h2>
            <ul>
              {list.map((m) => {
                const a = score(scores[m]?.strength), b = score(scores[m]?.stamina), guess = mixed && (scores[m]?.sd ?? 0) > GUESS;
                return (
                  <li key={m} className={`mr-row ${guess ? 'guess' : ''}`} aria-label={`${MUSCLE_LABEL[m]}: strength ${a}, stamina ${b}${guess ? ', a first guess' : ''}`}>
                    <span className="mr-name" aria-hidden>{MUSCLE_LABEL[m]}</span>
                    <span className="cast num" aria-hidden>{a}</span>
                    <span className="mr-bar left" aria-hidden><i className="mr-solid" style={{ width: `${(a / full) * 100}%` }} /></span>
                    <span className="mr-spine" aria-hidden />
                    <span className="mr-bar" aria-hidden><i className="mr-ticks" style={{ width: `${(b / full) * 100}%` }} /></span>
                    <span className="cast num" aria-hidden style={{ textAlign: 'right' }}>{b}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <p className="small dim">{allGuess ? 'These are all first guesses. ' : mixed ? 'Faded rows are still a guess. ' : ''}{measured ? 'Every number gets sharper as you train.' : 'You skipped the moves. Do them any time from the You screen.'}</p>
      </section>

      <footer className="mr-go" style={deaf ? { pointerEvents: 'none' } : undefined}><Btn size="lg" block silent onClick={() => { sfx('go'); buzz('heavy'); if (!calm) burst('spark', innerWidth / 2, innerHeight - 60, 2); onDone(); }}>Start training</Btn></footer>
    </div>
  );
}

const CSS = `
.mr { --go: calc(var(--safe-b) + 94px); }
/* the column names and their key peek above the button: there is more below */
.mr > .poster.ob { min-height: calc(100dvh - var(--go) - 82px); padding-bottom: 18px; }
.after.mr-list { gap: 30px; padding-top: 28px; padding-bottom: calc(var(--go) + 28px); }
.mr-key { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; margin-top: 6px; }
.mr-key > i { height: 10px; }
.mr-solid { background: var(--ink); }
.mr-ticks { background: repeating-linear-gradient(90deg, var(--ink) 0 3px, transparent 3px 6px); }
.mr-row { display: grid; grid-template-columns: 46px 1fr 4px 1fr 46px; column-gap: 0; align-items: center; }
.mr-row > .cast { font-size: 34px; line-height: 1; }
.mr-row.guess { opacity: .55; }
.mr-name { grid-column: 1 / -1; justify-self: center; font-weight: 660; font-size: 15px; line-height: 1.2; padding: 7px 10px 2px; }
.mr-bar { display: flex; height: 22px; }
.mr-bar.left { justify-content: flex-end; }
.mr-bar > i { display: block; height: 100%; }
.mr-spine { align-self: center; height: 22px; background: var(--ink); }
.mr-go { position: fixed; left: 50%; bottom: 0; transform: translateX(-50%); width: 100%; max-width: 480px; z-index: 20; padding: 12px var(--pad) calc(var(--safe-b) + 14px); background: var(--lo); }
@media (max-height: 700px) { .mr { --go: calc(var(--safe-b) + 86px); } .mr .btn.lg { min-height: 60px; } }
`;
