import { useEffect, useMemo, useState } from 'react';
import { PATTERNS, type Pattern } from '../../../types';
import { initBrain, nextUnlock, strengthScore } from '../../../engine';
import { PATTERN_LABEL } from '../../../data/exercises';
import { abilities, useApp } from '../../../store/store';
import { Btn, CountUp, Sleeve } from '../../components/kit';
import Barbell from '../../components/Barbell';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';
import { say } from '../../fx/voice';
import { clearDraft, toAssessment, toProfile, type Draft } from './draft';
import { Frame } from './parts';


export function Reveal({ draft, total, back }: { draft: Draft; total: number; back: () => void }) {
  const finish = useApp((s) => s.finishOnboarding);
  const calm = useApp((s) => s.settings.calm);
  const made = useMemo(() => {
    const now = Date.now();
    const profile = toProfile(draft, now), assessment = toAssessment(draft);
    const brain = initBrain(profile, assessment, now);
    // The closest first win among the strength patterns this person has the gear for.
    const next = (['push', 'legs', 'core', 'pull'] as Pattern[])
      .map((p) => nextUnlock(brain, p, profile.equipment.filter(Boolean), now))
      .filter((u) => u !== null && !u.exercise.avoidIf?.some((s) => profile.sore.includes(s)))
      .sort((a, b) => (a!.need - a!.have) - (b!.need - b!.have))[0] ?? null;
    return { profile, assessment, brain, next, ability: abilities(brain, now), score: Math.round(strengthScore(brain, now)) };
  }, [draft]);

  // The bar loads itself plate by plate; this marks the moment the last one lands.
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setDone(true); sfx('level'); buzz('success'); say(`You start at ${made.score}.`);
      if (!calm) burst('chalk', innerWidth / 2, innerHeight * 0.42, 2);
    }, 2300);
    return () => clearTimeout(t);
  }, [calm, made.score]);

  const u = made.next;
  // No history yet, so this is a rough first guess: about a quarter point a day at 5 days a week.
  const eta = u ? u.etaDays ?? Math.max(5, Math.round((u.need - u.have) / (0.05 * made.profile.daysPerWeek))) : 0;

  return (
    <Frame done={total} total={total} back={back}
      footer={<Btn size="lg" block silent onClick={() => {
        sfx('go'); buzz('heavy'); if (!calm) burst('spark', innerWidth / 2, innerHeight - 80, 2);
        clearDraft(); finish(made.profile, made.assessment);
      }}>Save my start</Btn>}>
      <div>
        <h1 className="cast h2">{made.profile.name ? `${made.profile.name}, you start at` : 'You start at'}</h1>
        <div className="row" style={{ alignItems: 'baseline' }}>
          <CountUp value={made.score} ms={2200} className="cast ob-score" />
          <span className="h3 dim">MAX is 100</span>
        </div>
      </div>
      <Barbell ability={made.ability} score={made.score} animate />
      <p className="small dim" aria-live="polite">{done ? 'Six plates, one for each way you move. Every session makes them bigger.' : 'Loading your bar'}</p>
      {u && (
        <section className="panel stack">
          <h2 className="h3">First unlock: {u.exercise.name}</h2>
          <Sleeve value={u.pct / 100} label={`Progress to ${u.exercise.name}`} />
          <p className="small dim">About {eta} days away if you keep your {made.profile.daysPerWeek} a week. It is a rough guess and gets sharper as you train.</p>
        </section>
      )}
    </Frame>
  );
}
