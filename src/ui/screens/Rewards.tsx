import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { TIERS } from '../../data/exercises';
import { useApp, type RewardReel } from '../../store/store';
import { Btn, plural } from '../components/kit';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { Big, DareResult, Hook, REWARD_CSS, Streak, Work, amount, exName, moments, pick } from './rewards/Beats';
import { Chest } from './rewards/Chest';

/** How long a beat stays before the next one, like a story. A tap is always faster. */
const STAY = 7000;
type Beat = { key: string; node: ReactNode; wait?: boolean };

export default function Rewards() {
  const reel = useApp((s) => s.reel);
  const go = useApp((s) => s.go);
  useEffect(() => { if (!reel) go({ name: 'home' }); }, [reel, go]);
  return reel ? <Reel reel={reel} /> : null;
}

function Reel({ reel }: { reel: RewardReel }) {
  const go = useApp((s) => s.go);
  const profile = useApp((s) => s.profile);
  const calm = useApp((s) => s.settings.calm);
  // Decided once, so the box stays on screen after the last one is opened.
  const [hasChest] = useState(() => useApp.getState().game.chests.length > 0);
  const [i, setI] = useState(0);

  const step = () => { setI((n) => n + 1); sfx('whoosh'); buzz('light'); };
  const beats = useMemo<Beat[]>(() => {
    const list: Beat[] = [];
    if (reel.dare) list.push({ key: 'dare', node: <DareResult dare={reel.dare} reel={reel} /> });
    list.push({ key: 'work', node: <Work reel={reel} /> });
    if (profile) list.push({ key: 'streak', node: <Streak reel={reel} /> });
    moments(reel).forEach((m, n) => list.push({ key: `big${n}`, node: <Big m={m} /> }));
    if (hasChest) list.push({ key: 'chest', node: <Chest onDone={step} doneLabel="Keep going" />, wait: true });
    list.push({ key: 'hook', node: <Hook />, wait: true });
    return list;
  }, [reel, hasChest]);

  const beat = beats[Math.min(i, beats.length - 1)]!;
  const last = beat.key === 'hook';
  const next = useCallback(() => { setI((n) => Math.min(beats.length - 1, n + 1)); sfx('whoosh'); buzz('light'); }, [beats.length]);

  useEffect(() => {
    if (calm || beat.wait || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setTimeout(next, STAY);
    return () => clearTimeout(t);
  }, [i, calm, beat.wait, next]);

  const canDare = pick(reel, 'record').length > 0 || !!reel.session?.sets.some((s) => s.source === 'camera' && s.done > 0);
  const done = () => go({ name: 'home' });
  const actions = (
    <div className="stack" style={{ gap: 6 }}>
      <Btn size="lg" block onClick={done}>Done</Btn>
      {canDare && <Btn kind="bare" block onClick={() => go({ name: 'dare' })}>Dare a friend</Btn>}
    </div>
  );

  if (calm) return (
    <main className="screen full">
      <Work reel={reel} calm />
      <CalmList reel={reel} />
      <Hook calm />
      <div style={{ marginTop: 'auto' }}>{actions}</div>
    </main>
  );

  return (
    <main className="poster full" onClick={(e) => { if (!last && beat.key !== 'chest' && !(e.target as HTMLElement).closest('button, a')) next(); }}>
      <style>{REWARD_CSS}</style>
      <header className="row" style={{ minHeight: 48 }}>
        <div className="grow" style={{ display: 'flex', gap: 5 }} aria-label={`Step ${i + 1} of ${beats.length}`} role="img">
          {beats.map((b, n) => <span key={b.key} className="rw-bar">{n <= i && <i className={n === i && !b.wait ? 'run' : ''} style={n === i ? { animationDuration: `${STAY}ms` } : undefined} />}</span>)}
        </div>
        <Btn kind="bare" style={{ marginRight: -14 }} onClick={() => (last ? done() : setI(beats.length - 1))}>Skip</Btn>
      </header>
      <section key={beat.key} className="stack grow" style={{ minHeight: 0, gap: 0 }}>{beat.node}</section>
      <div style={{ paddingTop: beat.key === 'chest' ? 0 : 20 }}>
        {last ? actions : beat.key !== 'chest' && <Btn size="lg" block silent onClick={next}>Next</Btn>}
      </div>
    </main>
  );
}

function CalmList({ reel }: { reel: RewardReel }) {
  const days = useApp((s) => s.game.streak.current);
  const lines = [
    ...(days ? [`${plural(days, 'day')} in a row. Rest days count as part of the plan.`] : []),
    ...moments(reel).flatMap((m) =>
      m.kind === 'level' ? [`You reached level ${m.level}.`]
        : m.kind === 'tier' ? [`A new material: ${TIERS.find((t) => t.tier === m.tier)!.label.toLowerCase()}.`]
        : m.kind === 'unlock' ? m.ids.map((id) => `New move: ${exName(id)}.`)
        : m.kind === 'record' ? m.list.map((r) => `Best yet on ${exName(r.exerciseId)}: ${amount(r.exerciseId, r.value)}.`)
        : m.lines.map((l) => `${l.title}. ${l.detail}.`)),
  ];
  return <ul className="stack">{lines.map((l) => <li key={l}>{l}</li>)}</ul>;
}
