import { useMemo, useState } from 'react';
import { useApp } from '../../../store/store';
import * as game from '../../../game';
import type { Achievement } from '../../../types';
import { Btn, Plate } from '../../components/kit';
import { Icon } from '../../components/icons';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';

const ratio = (a: Achievement) => a.progress / a.goal;
const count = (a: Achievement) => `${Math.floor(a.progress).toLocaleString()} of ${a.goal.toLocaleString()}`;

function Row({ a }: { a: Achievement }) {
  const calm = useApp((s) => s.settings.calm);
  const done = a.at !== null;
  return (
    <li>
      <button type="button" className="yu-ach" onClick={(e) => {
        if (!done) { sfx('tick'); buzz('light'); return; }
        sfx('clank'); buzz('medium');
        const r = e.currentTarget.getBoundingClientRect();
        if (!calm) burst('chalk', r.left + 32, r.top + r.height / 2, 0.7);
      }}>
        <Plate value={ratio(a)} size={64} color={done ? 'var(--green)' : 'var(--chalk)'} label={done ? 'Earned' : count(a)}>
          {done ? <Icon name="check" size={24} strokeWidth={3} /> : <span className="num tiny" style={{ fontWeight: 750 }}>{Math.floor(ratio(a) * 100)}%</span>}
        </Plate>
        <span className="grow">
          <span className="h3" style={{ display: 'block' }}>{a.title}</span>
          <span className="small dim" style={{ display: 'block' }}>{a.detail}</span>
          <span className="tiny num" style={{ display: 'block', marginTop: 2 }}>{done ? `Earned ${new Date(a.at!).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : count(a)}</span>
        </span>
      </button>
    </li>
  );
}

export default function Achievements() {
  const g = useApp((s) => s.game);
  const sessions = useApp((s) => s.sessions);
  const moves = useApp((s) => s.moves);
  const [all, setAll] = useState(false);
  const list = useMemo(() => game.achievementList(g, sessions, moves), [g, sessions, moves]);
  const open = useMemo(() => list.filter((a) => a.at === null).sort((a, b) => ratio(b) - ratio(a)), [list]);
  const earned = useMemo(() => list.filter((a) => a.at !== null).sort((a, b) => b.at! - a.at!), [list]);
  return (
    <section className="stack">
      <div className="row between">
        <h2 className="cast h2">{open.length ? 'Next plates' : 'Every plate earned'}</h2>
        <span className="small dim num">{earned.length} of {list.length} earned</span>
      </div>
      <ul className="stack">
        {(all ? [...open, ...earned] : open.slice(0, 3)).map((a) => <Row key={a.id} a={a} />)}
      </ul>
      <Btn kind="soft" size="sm" block aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : 'See all'}</Btn>
    </section>
  );
}
