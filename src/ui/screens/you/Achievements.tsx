import { useMemo, useState } from 'react';
import { useApp } from '../../../store/store';
import * as game from '../../../game';
import type { Achievement } from '../../../types';
import { Btn, Sleeve } from '../../components/kit';

const ratio = (a: Achievement) => a.progress / a.goal;
const count = (a: Achievement) => `${Math.floor(a.progress).toLocaleString()} of ${a.goal.toLocaleString()}`;

function Row({ a }: { a: Achievement }) {
  const done = a.at !== null;
  return (
    <li className="row" style={{ padding: '14px 0' }}>
      <span className="grow stack" style={{ gap: 7 }}>
        <span><span className="h3" style={{ display: 'block' }}>{a.title}</span><span className="small dim">{a.detail}</span></span>
        {!done && <Sleeve thin value={ratio(a)} label={count(a)} />}
      </span>
      <span className="cast num" style={{ fontSize: 28, minWidth: 64, textAlign: 'right' }}>{done ? new Date(a.at!).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : `${Math.floor(ratio(a) * 100)}%`}</span>
    </li>
  );
}

export default function Achievements() {
  const g = useApp((s) => s.game), sessions = useApp((s) => s.sessions), moves = useApp((s) => s.moves);
  const [all, setAll] = useState(false);
  const list = useMemo(() => game.achievementList(g, sessions, moves), [g, sessions, moves]);
  const open = useMemo(() => list.filter((a) => a.at === null).sort((a, b) => ratio(b) - ratio(a)), [list]);
  const earned = useMemo(() => list.filter((a) => a.at !== null).sort((a, b) => b.at! - a.at!), [list]);
  return (
    <section>
      <h2 className="cast h2">{open.length ? `${earned.length} of ${list.length} goals reached` : 'Every goal reached'}</h2>
      <ul className="lines">{(all ? [...open, ...earned] : open.slice(0, 3)).map((a) => <Row key={a.id} a={a} />)}</ul>
      <Btn kind="soft" block style={{ marginTop: 10 }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : `See all ${list.length}`}</Btn>
    </section>
  );
}
