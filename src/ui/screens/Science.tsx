import { useState } from 'react';
import { SCIENCE } from '../../data/science';
import type { ScienceCard } from '../../types';
import { useApp } from '../../store/store';
import { Chip, Toggle } from '../components/kit';
import { Hero } from '../components/Hero';
import { useShot } from '../stage';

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
  ['No paid boxes', 'Boxes are earned by training. Money cannot open one.'],
  ['No guilt messages', 'Miss a day and you get a way back, not a telling off.'],
  ['XP stops after a healthy dose', 'Past that point, more training earns nothing. Rest is part of getting strong.'],
];
export default function Science() {
  const go = useApp((s) => s.go);
  const calm = useApp((s) => s.settings.calm);
  const setSettings = useApp((s) => s.setSettings);
  const [topic, setTopic] = useState<Topic | 'all'>('all');
  const groups = TOPICS
    .filter((t) => topic === 'all' || t.id === topic)
    .map((t) => ({ ...t, cards: SCIENCE.filter((c) => c.topic === t.id) }))
    .filter((g) => g.cards.length > 0);
  useShot({ pose: 'thinker', yaw: -34, spin: true, rect: [0.03, 0.09, 0.97, 0.56] });
  return (
    <>
      <Hero title="Hooked" back={() => go({ name: 'you' })} h={82}>
        <h2 className="cast h1">Hooked, on purpose</h2>
        <p style={{ marginTop: 8 }}>These are the same mechanisms social apps use. Here they point at your own goal, and you can switch them off.</p>
      </Hero>
      <div className="after">
        <Toggle on={calm} onChange={(v) => setSettings({ calm: v })} title="Calm mode" detail="No boxes, combos or countdowns" />
        <section>
          <h2 className="cast h2">What we refuse to do</h2>
          <div className="lines">{REFUSE.map(([t, d]) => <div key={t} style={{ padding: '14px 0' }}><h3 className="h3">{t}</h3><p>{d}</p></div>)}</div>
        </section>
        <div className="row-x" role="group" aria-label="Filter by topic">
          <Chip on={topic === 'all'} onClick={() => setTopic('all')}>Everything</Chip>
          {TOPICS.map((t) => <Chip key={t.id} on={topic === t.id} onClick={() => setTopic(t.id)}>{t.label}</Chip>)}
        </div>
        {groups.map((g) => (
          <section key={g.id}>
            <h2 className="cast h1">{g.head}</h2>
            <div className="lines">{g.cards.map((c) => (
              <article key={c.id} className="stack" style={{ gap: 8, padding: '20px 0', overflowWrap: 'anywhere' }}>
                <h3 className="h3" style={{ fontSize: 20 }}>{c.title}</h3>
                <p>{c.mechanic}</p>
                <p className="small"><strong>What research found: </strong>{c.finding}</p>
                <a className="small" style={{ color: 'inherit', minHeight: 44, display: 'flex', alignItems: 'center', textUnderlineOffset: 3 }} href={c.url} target="_blank" rel="noreferrer noopener">{c.source}</a>
              </article>
            ))}</div>
          </section>
        ))}
      </div>
    </>
  );
}
