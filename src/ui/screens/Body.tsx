import { useMemo, useState } from 'react';
import type { Muscle, Pattern } from '../../types';
import { MUSCLES, PATTERNS } from '../../types';
import { EXERCISES, PATTERN_LABEL, TIERS, tierOf } from '../../data/exercises';
import * as engine from '../../engine';
import { MUSCLE_LABEL } from '../figure';
import { Btn, Chip, Screen, Segmented, Sleeve, plural } from '../components/kit';
import { Hero } from '../components/Hero';
import { Behind, Mega, Still, useShot } from '../stage';
import { useRoom } from './workout/room';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { useApp, abilities } from '../../store/store';
import { pts, shortDate } from './body/common';
import { StrengthChart } from './body/StrengthChart';
import { MuscleSheet } from './body/MuscleSheet';
import { ExerciseSheet } from './body/ExerciseSheet';

/** Weekly hard sets worth aiming for. */
const TARGET: Record<Pattern, number> = { push: 10, pull: 10, legs: 10, core: 8, posture: 6, engine: 4 };
/** The side of the statue that shows a muscle best. */
const LOOK: Record<Muscle, number> = { chest: 18, shoulders: 42, triceps: 138, biceps: 32, forearms: 30, upperBack: 166, lats: 152, lowerBack: 172, neck: 28, abs: 8, obliques: 46, glutes: 148, quads: 22, hamstrings: 160, calves: 152, heart: 0 };
type Mode = 'strength' | 'stamina' | 'fatigue';
const ROW = { display: 'grid', gridTemplateColumns: '96px 1fr 1fr', alignItems: 'center', columnGap: 14 } as const;
/** How much colour each muscle takes, next to the best one. The floor of 40 stops a beginner being painted like a champion. */
const paint = (v: Record<Muscle, number>) => {
  const top = Math.max(40, ...MUSCLES.map((m) => v[m]));
  return Object.fromEntries(MUSCLES.map((m) => [m, v[m] > 0 ? Math.round((0.15 + 0.85 * (v[m] / top) ** 1.5) * 100) / 100 : 0]));
};

export default function Body() {
  const brain = useApp((s) => s.brain);
  const profile = useApp((s) => s.profile);
  const sessions = useApp((s) => s.sessions);
  const scans = useApp((s) => s.scans);
  const go = useApp((s) => s.go);
  const [mode, setMode] = useState<Mode>('strength');
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [open, setOpen] = useState<Muscle | null>(null);
  const [exercise, setExercise] = useState<string | null>(null);
  const now = useMemo(() => Date.now(), [brain]);
  const ab = useMemo(() => abilities(brain, now), [brain, now]);
  const fatigue = useMemo(() => (brain ? engine.fatigueNow(brain, now) : null), [brain, now]);
  const scores = useMemo(() => (brain ? engine.muscleScores(brain, now) : null), [brain, now]);
  const weekly = useMemo(() => engine.weeklySets(sessions, now), [sessions, now]);
  const bests = useMemo(() => {
    const m = new Map<string, { done: number; unit: string; t: number }>();
    for (const s of sessions) for (const set of s.sets) {
      if (set.done > (m.get(set.exerciseId)?.done ?? 0)) m.set(set.exerciseId, { done: set.done, unit: set.unit, t: set.t });
    }
    return EXERCISES.filter((e) => m.has(e.id) && e.role === 'ladder').sort((a, b) => b.level - a.level).slice(0, 5).map((e) => ({ e, ...m.get(e.id)! }));
  }, [sessions]);
  const tired = fatigue ? MUSCLES.filter((m) => fatigue[m] > 25).sort((a, b) => fatigue[b] - fatigue[a]) : [];
  const each = (f: (m: Muscle) => number) => Object.fromEntries(MUSCLES.map((m) => [m, f(m)])) as Record<Muscle, number>;
  const strength = each((m) => pts(scores?.[m]?.strength)), stamina = each((m) => pts(scores?.[m]?.stamina)), freshness = each((m) => pts(100 - (fatigue?.[m] ?? 0)));
  const shown = mode === 'strength' ? strength : mode === 'stamina' ? stamina : freshness;
  const [words, floor] = useRoom<HTMLElement>(muscle, mode);
  useShot({
    pose: muscle ? 'stand' : mode === 'strength' ? 'flex' : 'stand', spin: true, yaw: muscle ? LOOK[muscle] : mode === 'fatigue' && tired[0] ? LOOK[tired[0]] : 14, rect: [0.03, 0.09, 0.97, Math.max(0.34, floor - 0.012)],
    muscles: muscle ? { [muscle]: 1 } : mode !== 'fatigue' ? paint(shown) : Object.fromEntries(tired.map((m) => [m, Math.min(1, 0.35 + fatigue![m] / 90)])),
  });

  if (!brain || !profile || !fatigue) {
    return <Screen title="Your body"><p>Do the fitness check first and your statue appears here.</p><Btn onClick={() => go({ name: 'home' })}>Go home</Btn></Screen>;
  }
  const score = engine.strengthScore(brain, now), first = brain.history[0], gain = first ? score - (0.2 * (first.ability.push + first.ability.pull + first.ability.legs) + 0.18 * first.ability.core + 0.12 * first.ability.posture + 0.1 * first.ability.engine) : 0;
  const average = (v: Record<Muscle, number>) => Math.round(MUSCLES.reduce((n, m) => n + v[m], 0) / MUSCLES.length);
  const lasting = MUSCLES.reduce((a, m) => (stamina[m] > stamina[a] ? m : a));
  const headline = muscle ? MUSCLE_LABEL[muscle]
    : mode === 'strength' ? (gain >= 0.5 ? `+${gain.toFixed(1)} since day one` : 'This is your start')
      : mode === 'stamina' ? (stamina[lasting] ? `Lasts longest: ${MUSCLE_LABEL[lasting].toLowerCase()}` : 'Stamina starts here')
        : tired[0] ? `Still healing: ${MUSCLE_LABEL[tired[0]].toLowerCase()}` : 'Everything is fresh';
  const last = scans.at(-1);
  const pick = (m: Muscle) => { sfx('tick'); buzz('light'); setMuscle((x) => (x === m ? null : m)); };

  return (
    <>
      <Hero title="Your body" h={100} right={<button type="button" className="cast" style={{ fontSize: 30, minHeight: 48 }} onClick={() => go({ name: 'you' })}>{TIERS.find((t) => t.tier === tierOf(score))!.label}</button>}>
        <Behind><Mega top={0.105} h={0.36}>{muscle ? shown[muscle] : mode === 'strength' ? Math.round(score) : average(shown)}</Mega></Behind>
        <section ref={words} className="stack" style={{ gap: 16, paddingBottom: 'var(--nav)' }}>
          <div style={{ minHeight: 76 }} key={muscle ?? mode} className="slidein">
            <h2 className={`cast ${headline.length > 19 ? 'h2' : 'h1'}`}>{headline}</h2>
            <p className="row between" style={{ marginTop: 6 }}>{muscle
              ? <>{mode === 'fatigue' ? `${freshness[muscle]}% fresh` : `Strength ${strength[muscle]}, stamina ${stamina[muscle]}`}<Btn kind="bare" style={{ marginRight: -14, minHeight: 30, fontWeight: 760 }} onClick={() => setOpen(muscle)}>Details</Btn></>
              : mode === 'strength' ? 'Out of 100. More paint, more strength.' : mode === 'stamina' ? 'Out of 100. More paint, more stamina.' : 'Percent fresh. Painted muscles need rest.'}</p>
          </div>
          <div className="row-x" role="group" aria-label="Muscles">{MUSCLES.map((m) => <Chip key={m} on={muscle === m} onClick={() => pick(m)}>{MUSCLE_LABEL[m]}<b className="cast num" style={{ fontSize: 21 }}>{shown[m]}</b></Chip>)}</div>
          <Segmented<Mode> label="What the statue shows" value={mode} onChange={setMode} options={[{ value: 'strength', label: 'Strength' }, { value: 'stamina', label: 'Stamina' }, { value: 'fatigue', label: 'Recovery' }]} />
        </section>
      </Hero>

      <div className="after">
        <section>
          <h2 className="cast h2">Muscle by muscle</h2>
          <div className="small" aria-hidden style={{ ...ROW, margin: '14px 0 4px', fontWeight: 760 }}><span /><span>Strength</span><span>Stamina</span></div>
          <div className="lines">
            {MUSCLES.map((m) => (
              <button key={m} type="button" style={{ ...ROW, width: '100%', minHeight: 50 }} aria-label={`${MUSCLE_LABEL[m]}: strength ${strength[m]}, stamina ${stamina[m]}`} onClick={() => { sfx('tap'); setOpen(m); }}>
                <span style={{ fontWeight: 660 }}>{MUSCLE_LABEL[m]}</span>
                {([[strength[m], 'var(--ink)'], [stamina[m], 'var(--pop)']] as const).map(([v, colour], i) => (
                  <span key={i} className="row" style={{ gap: 8 }}>
                    <span className="cast num" style={{ fontSize: 24, width: 30 }}>{v}</span>
                    <span className="grow"><Sleeve thin value={v / 100} color={colour} /></span>
                  </span>
                ))}
              </button>
            ))}
          </div>
          <p className="small dim" style={{ marginTop: 10 }}>Out of 100. Tap a muscle for more.</p>
        </section>

        <section className="stack">
          <h2 className="cast h2">Strength over time</h2>
          <StrengthChart history={brain.history} />
        </section>

        <section>
          <h2 className="cast h2">Six climbs</h2>
          <div className="lines">
            {PATTERNS.map((p) => {
              const next = engine.nextUnlock(brain, p, profile.equipment, now), t = tierOf(ab[p]), e = next?.exercise ?? [...EXERCISES].reverse().find((x) => x.pattern === p)!;
              return (
                <button key={p} type="button" className="item" onClick={() => { sfx('tap'); go({ name: 'ladder', pattern: p }); }}>
                  <Still tier={t} shot={{ pose: e.anim, still: 0.5 }} w={92} h={92} />
                  <span className="grow">
                    <span className="row between"><span className="cast h2">{PATTERN_LABEL[p]}</span><span className="cast num h2">{Math.round(ab[p])}</span></span>
                    <span className="small" style={{ display: 'block', margin: '4px 0 8px' }}>{next ? `Next: ${next.exercise.name}` : 'Every move you have gear for is open'}</span>
                    <Sleeve thin value={next ? next.pct / 100 : 1} label={`Progress to next ${PATTERN_LABEL[p]} move`} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="stack">
          <h2 className="cast h2">Hard sets this week</h2>
          {PATTERNS.map((p) => (
            <div key={p} className="row">
              <span style={{ width: 78, fontWeight: 660 }}>{PATTERN_LABEL[p]}</span>
              <span className="grow"><Sleeve value={weekly[p] / TARGET[p]} label={`${PATTERN_LABEL[p]} sets this week`} /></span>
              <span className="cast num" style={{ fontSize: 24, width: 54, textAlign: 'right' }}>{Math.min(weekly[p], 99)}</span>
            </div>
          ))}
          <p className="small dim">A full bar is enough to grow on. More than that is a bonus.</p>
        </section>

        <section>
          <h2 className="cast h2">Personal bests</h2>
          {bests.length ? <div className="lines">{bests.map((b) => (
            <button key={b.e.id} type="button" className="item" onClick={() => setExercise(b.e.id)}>
              <span className="grow"><span className="h3" style={{ display: 'block' }}>{b.e.name}</span><span className="small dim">{shortDate(b.t)}</span></span>
              <span className="cast num" style={{ fontSize: 44 }}>{b.done}</span>
              <span className="small" style={{ width: 34 }}>{b.unit === 'sec' ? 'sec' : 'reps'}</span>
            </button>
          ))}</div> : <p style={{ marginTop: 8 }}>Your first set writes the first record.</p>}
        </section>

        <section className="stack">
          <h2 className="cast h2">{last ? `Posture ${last.score} of 100` : 'How do you stand?'}</h2>
          <p>{last ? `Scanned ${shortDate(last.t)}. Your head sits ${plural(Math.round(last.headForward), 'degree')} forward.` : 'Stand side on to your phone for a few seconds and see how your head and shoulders sit.'}</p>
          <Btn block onClick={() => go({ name: 'posture' })}>{last ? 'Scan again' : 'Scan my posture'}</Btn>
        </section>

        <p className="small dim">Strength usually shows in 2 to 4 weeks. Change you can see mostly takes 8 weeks or more. Everyone differs.</p>
      </div>
      <MuscleSheet muscle={open} score={open ? scores?.[open] : undefined} ab={ab} fatigue={fatigue} onClose={() => setOpen(null)} onExercise={(id) => { setOpen(null); setExercise(id); }} />
      <ExerciseSheet id={exercise} onClose={() => setExercise(null)} />
    </>
  );
}
