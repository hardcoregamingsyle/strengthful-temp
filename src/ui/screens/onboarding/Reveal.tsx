import { useEffect, useMemo, useState } from 'react';
import { PATTERNS, type Pattern } from '../../../types';
import { initBrain, nextUnlock, strengthScore } from '../../../engine';
import { useApp } from '../../../store/store';
import { Btn, Sleeve } from '../../components/kit';
import { Behind, Mega } from '../../stage';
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
    return { profile, assessment, brain, next, score: Math.round(strengthScore(brain, now)) };
  }, [draft]);

  // The number climbs behind the statue, then it lands.
  const [done, setDone] = useState(false), [n, setN] = useState(0);
  useEffect(() => { const t0 = performance.now(); let id = 0; const f = (t: number) => { const k = Math.min(1, (t - t0) / 2200); setN(Math.round(made.score * (1 - (1 - k) ** 3))); if (k < 1) id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, [made.score]);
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
    <Frame done={total} total={total} back={back} scene={{ pose: done ? 'proud' : 'stand', rect: [0.04, 0.09, 0.96, 0.56], spin: true }}
      title={`${made.profile.name ? `${made.profile.name}, you` : 'You'} start at ${done ? made.score : '...'}`}
      footer={<Btn size="lg" block silent onClick={() => {
        sfx('go'); buzz('heavy'); if (!calm) burst('spark', innerWidth / 2, innerHeight - 80, 2);
        clearDraft(); finish(made.profile, made.assessment);
      }}>Save my start</Btn>}>
      <Behind><Mega top={0.115} h={0.40}>{n}</Mega></Behind>
      <p aria-live="polite">{done ? 'MAX is 100. This statue is you: every session carves it a little sharper.' : 'Measuring you up'}</p>
      {u && (
        <div className="stack" style={{ gap: 8, marginTop: 4 }}>
          <p className="h3">First unlock: {u.exercise.name}, about {eta} days away</p>
          <Sleeve value={u.pct / 100} label={`Progress to ${u.exercise.name}`} />
          <p className="small">A rough guess. It gets sharper as you train.</p>
        </div>
      )}
    </Frame>
  );
}
