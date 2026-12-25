import { useMemo } from 'react';
import AccountRow from '../../auth/AccountRow';
import { TIERS, tierOf } from '../../data/exercises';
import * as engine from '../../engine';
import { useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, Screen, Sleeve } from '../components/kit';
import { Hero } from '../components/Hero';
import { Behind, Words, useShot } from '../stage';
import { Icon } from '../components/icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import Achievements from './you/Achievements';
import SettingsBlock from './you/Settings';
import About from './you/About';
import Aches from './you/Aches';
import DataZone from './you/DataZone';
import { clearAssess } from './onboarding/assessSave';

const CSS = `
.yu-chips{display:flex;flex-wrap:wrap;gap:8px}
.yu-file{position:relative;cursor:pointer}
.yu-file input{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}
.yu-file:focus-within{outline:3px solid var(--ink);outline-offset:3px}
.yu-danger{background:var(--pop);color:var(--pop-on)}
`;

function Link({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" className="item" onClick={() => { sfx('tap'); buzz('light'); onClick(); }}>
      <span className="grow"><span className="cast h2" style={{ display: 'block' }}>{title}</span><span className="small" style={{ display: 'block', marginTop: 3 }}>{detail}</span></span>
      <Icon name="next" size={22} />
    </button>
  );
}

export default function You() {
  const profile = useApp((s) => s.profile), brain = useApp((s) => s.brain), g = useApp((s) => s.game), incoming = useApp((s) => s.incoming), go = useApp((s) => s.go);
  const lv = game.levelInfo(g.xp), title = game.ITEMS.find((i) => i.id === g.equipped.title)?.value;
  const score = useMemo(() => (brain ? Math.round(engine.strengthScore(brain, Date.now())) : 0), [brain]);
  const rank = TIERS.find((t) => t.tier === tierOf(score))!, after = TIERS[TIERS.indexOf(rank) + 1];
  useShot({ pose: 'proud', focus: 'bust', yaw: 24, spin: true, rect: [0.10, 0.13, 0.90, 0.56] });
  if (!profile) return (
    <Screen title="You"><style>{CSS}</style>
      <p>Set up your plan and your profile shows up here.</p>
      <Btn size="lg" block onClick={() => go({ name: 'home' })}>Get started</Btn>
      <AccountRow /><DataZone />
    </Screen>
  );
  return (
    <>
      <style>{CSS}</style>
      <Hero title={title ?? 'You'} h={56} right={<span className="cast num" style={{ fontSize: 30 }}>Level {lv.level}</span>}>
        <Behind><Words top={0.12} h={0.36}>{rank.label}</Words></Behind>
      </Hero>
      <div className="after">
        <section className="stack" style={{ gap: 12 }}>
          <h2 className="cast h1">{profile.name.trim() || 'You'}, {score} of 100</h2>
          <Sleeve value={after ? (score - rank.from) / (after.from - rank.from) : 1} label="Progress to the next material" />
          <p>{after ? `${after.from - score} more and your statue turns to ${after.label.toLowerCase()}.` : 'Solid gold. There is nothing above this.'}</p>
        </section>
        {profile.reason.trim() && <figure style={{ margin: 0 }}><figcaption className="small">You started because</figcaption><blockquote className="cast" style={{ margin: '6px 0 0', fontSize: 44, overflowWrap: 'anywhere' }}>{profile.reason.trim()}</blockquote></figure>}
        <Achievements />
        <nav aria-label="More" className="lines">
          <Link title="Muscle check" detail="Do the getting to know you moves again" onClick={() => { clearAssess(); useApp.setState({ assessed: false }); }} />
          <Link title="Shop" detail={`${g.chalk.toLocaleString()} chalk to spend`} onClick={() => go({ name: 'shop' })} />
          <Link title="Dare a friend" detail={incoming ? 'A dare is waiting for you' : 'Send your best set as a challenge'} onClick={() => go({ name: 'dare' })} />
          <Link title="Hooked, on purpose" detail="Every trick this app uses, and the research" onClick={() => go({ name: 'science' })} />
        </nav>
        <AccountRow />
        <About profile={profile} />
        <Aches profile={profile} />
        <SettingsBlock profile={profile} />
        <DataZone />
      </div>
    </>
  );
}
