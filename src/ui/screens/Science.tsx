import { useState } from 'react';
import { SCIENCE } from '../../data/science';
import type { ScienceCard } from '../../types';
import { useApp } from '../../store/store';
import { Chip, Toggle } from '../components/kit';
import { Hero } from '../components/Hero';
import { Behind, Words, useShot } from '../stage';
import { FIT, useGap, within } from './move/gap';

const CSS = FIT + `
.sc summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 14px; min-height: 64px; padding: 12px 0; }
.sc summary::-webkit-details-marker { display: none; }
.sc summary i { flex: none; position: relative; width: 34px; height: 34px; border-radius: 50%; background: var(--wash); transition: transform .3s var(--ease); }
.sc summary i::before, .sc summary i::after { content: ''; position: absolute; left: 10px; top: 16px; width: 14px; height: 2.5px; border-radius: 2px; background: var(--ink); }
.sc summary i::after { transform: rotate(90deg); }
.sc[open] summary i { transform: rotate(45deg); }
.sc[open] > div { animation: slidein .35s var(--ease); }`;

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
  const gap = useGap('.sc-fit', { top: 0.09, h: 0.44 });
  useShot({ pose: 'thinker', yaw: -34, spin: true, rect: within(gap, 0.12, 0.985) });
  return (
    <div className="fit sc-fit" style={{ '--fit': '84dvh' } as React.CSSProperties}>
      <style>{CSS}</style>
      <Hero title="The science" back={() => go({ name: 'you' })} h={84}>
        <Behind><Words top={gap.top + 0.01} h={gap.h * 0.72}>Why</Words></Behind>
        <h2 className="cast h1">Hooked, on purpose</h2>
        <p style={{ marginTop: 8 }}>The same tricks social apps use, pointed at your own goal. You can switch them off.</p>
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
            <h2 className="cast h1" style={{ marginBottom: 6 }}>{g.head}</h2>
            <div className="lines">{g.cards.map((c) => (
              <details key={c.id} className="sc" name="science" style={{ overflowWrap: 'anywhere' }}>
                <summary><h3 className="h3 grow" style={{ fontSize: 19 }}>{c.title}</h3><i aria-hidden /></summary>
                <div className="stack" style={{ gap: 8, paddingBottom: 12 }}>
                <p>{c.mechanic}</p>
                <p className="small"><strong>What research found: </strong>{c.finding}</p>
                <a className="small" style={{ color: 'inherit', minHeight: 44, display: 'flex', alignItems: 'center', textUnderlineOffset: 3 }} href={c.url} target="_blank" rel="noreferrer noopener">{c.source}</a>
                </div>
              </details>
            ))}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
