import { useState } from 'react';
import { SCIENCE } from '../../data/science';
import type { ScienceCard } from '../../types';
import { useApp } from '../../store/store';
import { Chip, Screen, Toggle } from '../components/kit';

type Topic = ScienceCard['topic'];
const TOPICS: { id: Topic; label: string; head: string }[] = [
  { id: 'habit', label: 'Habit', head: 'Coming back' },
  { id: 'reward', label: 'Reward', head: 'Surprises and wins' },
  { id: 'social', label: 'People', head: 'Other people' },
  { id: 'training', label: 'Training', head: 'Getting stronger' },
  { id: 'safety', label: 'Safety', head: 'Keeping you safe' },
];
const REFUSE: [string, string][] = [
  ['No fake people', 'Your race is against your own past weeks, or a friend who really sent you a dare.'],
  ['No paid chests', 'Chests are earned by training. Money cannot open one.'],
  ['No guilt messages', 'Miss a day and you get a way back, not a telling off.'],
  ['XP stops after a healthy dose', 'Past that point, more training earns nothing. Rest is part of getting strong.'],
];
const CSS = `
.sc-filter{display:flex;gap:8px;flex-wrap:wrap}
.sc-item{display:flex;flex-direction:column;gap:8px;padding:18px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}
.sc-found{border-left:4px solid var(--blue);padding-left:12px;color:var(--chalk)}
.sc-link{display:inline-flex;align-items:center;min-height:44px;color:var(--dim);font-size:14px;text-decoration:underline;text-underline-offset:3px}
.sc-no{display:flex;gap:14px;align-items:flex-start}
.sc-no>i{flex:none;width:22px;height:22px;margin-top:1px;border-radius:50%;border:6px solid var(--red)}
`;

export default function Science() {
  const go = useApp((s) => s.go);
  const calm = useApp((s) => s.settings.calm);
  const setSettings = useApp((s) => s.setSettings);
  const [topic, setTopic] = useState<Topic | 'all'>('all');
  const groups = TOPICS
    .filter((t) => topic === 'all' || t.id === topic)
    .map((t) => ({ ...t, cards: SCIENCE.filter((c) => c.topic === t.id) }))
    .filter((g) => g.cards.length > 0);
  return (
    <Screen title="Hooked, on purpose" back={() => go({ name: 'you' })}>
      <style>{CSS}</style>
      <p>These are the same mechanisms social apps use, here they are pointed at your own goal. You can switch them off with calm mode.</p>
      <div className="panel">
        <Toggle on={calm} onChange={(v) => setSettings({ calm: v })} title="Calm mode" detail="No chests, combos or countdowns" />
      </div>
      <section className="stack">
        <h2 className="cast h2">What we refuse to do</h2>
        {REFUSE.map(([t, d]) => (
          <div key={t} className="sc-no">
            <i aria-hidden />
            <div className="grow"><h3 className="h3">{t}</h3><p className="small dim">{d}</p></div>
          </div>
        ))}
      </section>
      <div className="sc-filter" role="group" aria-label="Filter by topic">
        <Chip on={topic === 'all'} onClick={() => setTopic('all')}>Everything</Chip>
        {TOPICS.map((t) => <Chip key={t.id} on={topic === t.id} onClick={() => setTopic(t.id)}>{t.label}</Chip>)}
      </div>
      {groups.length === 0 && <p className="dim">Nothing here yet.</p>}
      {groups.map((g) => (
        <section key={g.id}>
          <h2 className="cast h2" style={{ marginBottom: 12 }}>{g.head}</h2>
          {g.cards.map((c) => (
            <article key={c.id} className="sc-item">
              <h3 className="h3">{c.title}</h3>
              <p><strong>In the app: </strong>{c.mechanic}</p>
              <p className="sc-found small"><strong>Research found: </strong>{c.finding}</p>
              <a className="sc-link" href={c.url} target="_blank" rel="noreferrer noopener">{c.source}</a>
            </article>
          ))}
        </section>
      ))}
    </Screen>
  );
}
