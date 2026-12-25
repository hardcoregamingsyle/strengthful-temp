import { useMemo, useState } from 'react';
import type { Muscle, Pattern } from '../../types';
import { MUSCLES, PATTERNS } from '../../types';
import { EXERCISES, PATTERN_LABEL, TIERS, tierOf } from '../../data/exercises';
import * as engine from '../../engine';
import { BodyMap, muscleColour } from '../figure';
import { Btn, Screen, Segmented, Sleeve, TIER_COLOR, TIER_INK } from '../components/kit';
import { Icon } from '../components/icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { useApp, abilities } from '../../store/store';
import { muscleAbility, shortDate } from './body/common';
import { StrengthChart } from './body/StrengthChart';
import { MuscleSheet } from './body/MuscleSheet';
import { ExerciseSheet } from './body/ExerciseSheet';

/** Weekly hard sets worth aiming for. */
const TARGET: Record<Pattern, number> = { push: 10, pull: 10, legs: 10, core: 8, posture: 6, engine: 4 };

export default function Body() {
  const brain = useApp((s) => s.brain);
  const profile = useApp((s) => s.profile);
  const sessions = useApp((s) => s.sessions);
  const scans = useApp((s) => s.scans);
  const go = useApp((s) => s.go);
  const [mode, setMode] = useState<'strength' | 'fatigue'>('strength');
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [exercise, setExercise] = useState<string | null>(null);
  const now = useMemo(() => Date.now(), [brain]);
  const ab = useMemo(() => abilities(brain, now), [brain, now]);
  const fatigue = useMemo(() => (brain ? engine.fatigueNow(brain, now) : null), [brain, now]);
  const weekly = useMemo(() => engine.weeklySets(sessions, now), [sessions, now]);
  const bests = useMemo(() => {
    const m = new Map<string, { done: number; unit: string; t: number }>();
    for (const s of sessions) for (const set of s.sets) {
      if (set.done > (m.get(set.exerciseId)?.done ?? 0)) m.set(set.exerciseId, { done: set.done, unit: set.unit, t: set.t });
    }
    return EXERCISES.filter((e) => m.has(e.id) && e.role === 'ladder').sort((a, b) => b.level - a.level).slice(0, 6).map((e) => ({ e, ...m.get(e.id)! }));
  }, [sessions]);

  if (!brain || !profile || !fatigue) {
    return <Screen title="Your body"><p className="dim">Do the fitness check first and your map appears here.</p><Btn onClick={() => go({ name: 'home' })}>Go home</Btn></Screen>;
  }

  const values = Object.fromEntries(MUSCLES.map((m) => [m, mode === 'strength' ? Math.sqrt(muscleAbility(m, ab) / 100) : fatigue[m] / 100]));
  const pick = (m: Muscle) => { sfx('tap'); buzz('light'); setMuscle(m); };
  const last = scans.at(-1);

  return (
    <Screen title="Your body">
      <style>{`.bd-row{width:100%;min-height:64px;padding:10px 0;border-bottom:1px solid var(--line)}.bd-row:active{transform:scale(.99)}
      .bd-badge{min-width:46px;height:46px;border-radius:50%;display:grid;place-items:center;flex:none;box-shadow:inset 0 0 0 5px rgb(0 0 0/.22)}`}</style>

      <section className="stack">
        <Segmented label="What the map shows" value={mode} onChange={setMode} options={[{ value: 'strength', label: 'Strength' }, { value: 'fatigue', label: 'Recovery' }]} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <BodyMap view="front" mode={mode} values={values} onPick={pick} />
          <BodyMap view="back" mode={mode} values={values} onPick={pick} />
        </div>
        <div className="row tiny dim" style={{ justifyContent: 'space-between' }}>
          <span>{mode === 'strength' ? 'Just starting' : 'Fresh'}</span>
          <span aria-hidden style={{ flex: 1, display: 'flex', gap: 3 }}>
            {[0, 0.25, 0.5, 0.75, 1].map((v) => <i key={v} style={{ flex: 1, height: 8, borderRadius: 4, background: muscleColour(v, mode) }} />)}
          </span>
          <span>{mode === 'strength' ? 'Max' : 'Tired'}</span>
        </div>
        <p className="small dim">Tap a muscle to see how it is doing.</p>
      </section>

      <section className="stack">
        <h2 className="cast h2">Strength over time</h2>
        <StrengthChart history={brain.history} />
      </section>

      <section>
        <h2 className="cast h2">Six climbs</h2>
        {PATTERNS.map((p) => {
          const tier = tierOf(ab[p]);
          const next = engine.nextUnlock(brain, p, profile.equipment, now);
          return (
            <button key={p} type="button" className="bd-row" style={{ display: 'block' }} onClick={() => { sfx('tap'); go({ name: 'ladder', pattern: p }); }}>
              <span className="row">
                <span className="bd-badge cast num" style={{ background: TIER_COLOR[tier], color: TIER_INK[tier], fontSize: 19 }}>{Math.round(ab[p])}</span>
                <span className="grow">
                  <span className="h3" style={{ display: 'block' }}>{PATTERN_LABEL[p]}, {TIERS.find((t) => t.tier === tier)?.label.toLowerCase()}</span>
                  <span className="small dim" style={{ display: 'block', marginBottom: 6 }}>{next ? `Next: ${next.exercise.name}` : 'Every move you have gear for is open'}</span>
                  <Sleeve thin value={next ? next.pct / 100 : 1} color={TIER_COLOR[tier]} label={`Progress to next ${PATTERN_LABEL[p]} move`} />
                </span>
                <Icon name="next" size={18} />
              </span>
            </button>
          );
        })}
      </section>

      <section className="stack">
        <h2 className="cast h2">Sets this week</h2>
        {PATTERNS.map((p) => (
          <div key={p}>
            <div className="row between small"><span>{PATTERN_LABEL[p]}</span><span className="num dim">{weekly[p]} of {TARGET[p]}</span></div>
            <Sleeve thin value={weekly[p] / TARGET[p]} color={weekly[p] >= TARGET[p] ? 'var(--green)' : 'var(--steel)'} label={`${PATTERN_LABEL[p]} sets this week`} />
          </div>
        ))}
        <p className="tiny dim">Counts hard sets from the last seven days. Green means enough to grow on.</p>
      </section>

      <section>
        <h2 className="cast h2">Personal bests</h2>
        {bests.length ? bests.map((b) => (
          <button key={b.e.id} type="button" className="bd-row row" onClick={() => setExercise(b.e.id)}>
            <span className="grow"><span className="h3" style={{ display: 'block' }}>{b.e.name}</span><span className="tiny dim">{shortDate(b.t)}</span></span>
            <span className="cast num" style={{ fontSize: 30 }}>{b.done}</span>
            <span className="small dim" style={{ width: 34 }}>{b.unit === 'sec' ? 'sec' : 'reps'}</span>
          </button>
        )) : <p className="dim" style={{ marginTop: 8 }}>Your first set writes the first record.</p>}
      </section>

      <section className="panel stack">
        <h2 className="cast h2">Posture</h2>
        {last ? (
          <p><span className="cast num" style={{ fontSize: 40 }}>{last.score}</span> <span className="dim">out of 100 on {shortDate(last.t)}. Head {Math.round(last.headForward)} degrees forward.</span></p>
        ) : <p className="dim">Stand side on to your phone for a few seconds and see how your head and shoulders sit.</p>}
        <Btn block icon="camera" onClick={() => go({ name: 'posture' })}>{last ? 'Scan again' : 'Scan my posture'}</Btn>
      </section>

      <p className="small dim">Strength usually shows in 2 to 4 weeks. Change you can see mostly takes 8 weeks or more. Everyone differs.</p>

      <MuscleSheet muscle={muscle} ab={ab} fatigue={fatigue} onClose={() => setMuscle(null)} onExercise={(id) => { setMuscle(null); setExercise(id); }} />
      <ExerciseSheet id={exercise} onClose={() => setExercise(null)} />
    </Screen>
  );
}
