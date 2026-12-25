import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp, type RewardReel } from '../../store/store';
import { Btn, plural } from '../components/kit';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { Big, DareResult, Hook, Stats, Streak, Work, amount, exName, moments, pick } from './rewards/Beats';
import { CHEST_CSS, Chest } from './rewards/Chest';
import { REWARD_CSS } from './rewards/css';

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
  // Decided once, so the chest beat stays on screen after its last box is opened.
  const [hasChest] = useState(() => useApp.getState().game.chests.length > 0);
  const [i, setI] = useState(0);

  const beats = useMemo<Beat[]>(() => {
    const list: Beat[] = [];
    if (reel.dare) list.push({ key: 'dare', node: <DareResult dare={reel.dare} reel={reel} /> });
    list.push({ key: 'work', node: <Work reel={reel} /> });
    if (profile) list.push({ key: 'streak', node: <Streak reel={reel} profile={profile} /> });
    moments(reel).forEach((m, n) => list.push({ key: `big${n}`, node: <Big m={m} /> }));
    if (hasChest) list.push({ key: 'chest', node: <Chest />, wait: true });
    list.push({ key: 'hook', node: <Hook />, wait: true });
    return list;
  }, [reel, hasChest]);

  const beat = beats[Math.min(i, beats.length - 1)]!;
  const last = beat.key === 'hook';
  const next = useCallback(() => { setI((n) => Math.min(beats.length - 1, n + 1)); sfx('whoosh'); buzz('light'); }, [beats.length]);

  useEffect(() => {
    if (calm || beat.wait || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setTimeout(next, 2900);
    return () => clearTimeout(t);
  }, [i, calm, beat.wait, next]);
  useEffect(() => { window.scrollTo(0, 0); }, [i]);

  const canDare = pick(reel, 'record').length > 0 || !!reel.session?.sets.some((s) => s.source === 'camera' && s.done > 0);
  const done = () => go({ name: 'home' });
  const actions = (
    <>
      <Btn size="lg" block onClick={done}>Done</Btn>
      {canDare && <Btn kind="soft" block icon="share" onClick={() => go({ name: 'dare' })}>Dare a friend</Btn>}
    </>
  );

  if (calm) return (
    <main className="screen full rw">
      <style>{REWARD_CSS}</style>
      <Work reel={reel} calm />
      <CalmList reel={reel} />
      <Hook />
      <div className="rw-foot">{actions}</div>
    </main>
  );

  return (
    <main className="screen full rw" onClick={(e) => { if (!last && !(e.target as HTMLElement).closest('button, a, .rw-chest')) next(); }}>
      <style>{REWARD_CSS + CHEST_CSS}</style>
      <header className="rw-top">
        <div className="rw-ticks" aria-label={`Step ${i + 1} of ${beats.length}`} role="img">
          {beats.map((b, n) => <i key={b.key} className={n <= i ? 'on' : ''} />)}
        </div>
        <Btn kind="bare" onClick={() => (last ? done() : setI(beats.length - 1))}>Skip</Btn>
      </header>
      <section key={beat.key} className="rw-beat slidein">{beat.node}</section>
      <div className="rw-foot">
        {last ? actions : beat.key === 'chest'
          ? <Btn kind="bare" block onClick={next}>Keep going</Btn>
          : <Btn size="lg" block silent onClick={next}>Next</Btn>}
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
        : m.kind === 'tier' ? [`A new plate colour: ${m.tier}.`]
        : m.kind === 'unlock' ? m.ids.map((id) => `New move: ${exName(id)}.`)
        : m.kind === 'record' ? m.list.map((r) => `Best yet on ${exName(r.exerciseId)}: ${amount(r.exerciseId, r.value)}.`)
        : m.lines.map((l) => `${l.title}. ${l.detail}.`)),
  ];
  return <ul className="stack">{lines.map((l) => <li key={l}>{l}</li>)}</ul>;
}
