import { useMemo } from 'react';
import AccountRow from '../../auth/AccountRow';
import { useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, Plate, Screen, Sleeve, plural } from '../components/kit';
import { Icon, type IconName } from '../components/icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import Achievements from './you/Achievements';
import SettingsBlock from './you/Settings';
import DataZone from './you/DataZone';

const CSS = `
.yu-head{display:flex;align-items:center;gap:16px;flex-wrap:wrap;overflow-wrap:anywhere}
.yu-reason{border-left:8px solid var(--tier);padding:4px 0 4px 16px;overflow-wrap:anywhere}
.yu-ach{width:100%;display:flex;align-items:center;gap:14px;min-height:72px;border-radius:16px}
.yu-ach:active{transform:scale(.985)}
.yu-link{width:100%;display:flex;align-items:center;gap:14px;min-height:64px;padding:10px 0;border-bottom:1px solid var(--line)}
.yu-link:active{transform:translateX(4px)}
.yu-chips{display:flex;flex-wrap:wrap;gap:8px}
.yu-file{position:relative;cursor:pointer}
.yu-file input{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}
.yu-file:focus-within{outline:3px solid var(--chalk);outline-offset:3px}
.yu-danger{background:var(--red);color:#fff;box-shadow:0 5px 0 #9c1c24}
`;

function Link({ icon, title, detail, onClick }: { icon: IconName; title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" className="yu-link" onClick={() => { sfx('tap'); buzz('light'); onClick(); }}>
      <Icon name={icon} size={28} />
      <span className="grow"><span className="h3" style={{ display: 'block' }}>{title}</span><span className="small dim" style={{ display: 'block' }}>{detail}</span></span>
      <Icon name="next" size={20} style={{ color: 'var(--faint)' }} />
    </button>
  );
}

export default function You() {
  const profile = useApp((s) => s.profile);
  const g = useApp((s) => s.game);
  const incoming = useApp((s) => !!s.incoming);
  const go = useApp((s) => s.go);
  const lv = useMemo(() => game.levelInfo(g.xp), [g.xp]);
  const title = game.ITEMS.find((i) => i.id === g.equipped.title)?.name;

  if (!profile) return (
    <Screen title="You">
      <style>{CSS}</style>
      <p>Set up your plan and your profile shows up here.</p>
      <Btn size="lg" block onClick={() => go({ name: 'home' })}>Get started</Btn>
      <AccountRow />
      <DataZone />
    </Screen>
  );

  return (
    <Screen>
      <style>{CSS}</style>
      <header className="stack">
        <div className="yu-head">
          <Plate value={lv.pct} size={112} label={`Level ${lv.level}`}>
            <span><span className="cast num" style={{ fontSize: 34, display: 'block' }}>{lv.level}</span><span className="tiny dim">level</span></span>
          </Plate>
          <div className="grow" style={{ minWidth: 190 }}>
            <h1 className="cast h1">{profile.name.trim() || 'You'}</h1>
            {title && <p className="h3" style={{ marginTop: 6 }}>{title}</p>}
            <p className="small dim" style={{ marginTop: 4 }}>Best streak {plural(g.streak.best, 'day')}</p>
          </div>
        </div>
        <Sleeve value={lv.pct} thin label="Progress to the next level" />
        <p className="small dim num">{(lv.need - lv.into).toLocaleString()} XP to level {lv.level + 1}</p>
      </header>

      {profile.reason.trim() && (
        <figure className="yu-reason" style={{ margin: 0 }}>
          <figcaption className="small dim">Why you started, in your words</figcaption>
          <blockquote className="cast h2" style={{ margin: '8px 0 0', lineHeight: 1.15 }}>{profile.reason.trim()}</blockquote>
        </figure>
      )}

      <Achievements />

      <nav aria-label="More">
        <Link icon="chalk" title="Shop" detail={`${g.chalk.toLocaleString()} chalk to spend`} onClick={() => go({ name: 'shop' })} />
        <Link icon="flag" title="Dare a friend" detail={incoming ? 'A dare is waiting for you' : 'Send your best set as a challenge'} onClick={() => go({ name: 'dare' })} />
        <Link icon="info" title="How this app gets you hooked, on purpose" detail="Every trick, with the research" onClick={() => go({ name: 'science' })} />
      </nav>

      <AccountRow />
      <SettingsBlock profile={profile} />
      <DataZone />
    </Screen>
  );
}
