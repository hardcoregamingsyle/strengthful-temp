import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Btn, Chip, Sleeve, Toggle, fmtKm, fmtTime } from '../components/kit';
import { Behind, Mega, Pad, Still, useShot } from '../stage';
import { useApp } from '../../store/store';
import type { ActivityKind } from '../../types';
import type { SimKind } from '../../motion';
import { setAuto, useAuto, type Auto } from './move/auto';
import { startSample, useSample } from './move/session';
import { Sample } from './move/Sample';
import { Scope } from './move/Scope';
import { CSS } from './move/style';
import { FIT, useGap, within } from './move/gap';
import { NAME, isMoving, poseFor, speedFor } from './move/words';

const KIND: Record<ActivityKind, string> = { walk: 'Walk', jog: 'Jog', run: 'Run', cycle: 'Ride', hike: 'Hike' };
const SAMPLES: [SimKind, string][] = [['walk', 'Walk'], ['jog', 'Jog'], ['run', 'Run'], ['cycle', 'Cycle'], ['car', 'Car'], ['bus', 'Bus'], ['fidget', 'Fidgeting leg'], ['shake', 'Shaking phone']];
const WEEK_GOAL = 150;

/** What the top of the screen says, and the one button it may need. */
function say(a: Auto, today: number, native: boolean): { title: string; text: string; button?: string } {
  if (a.status === 'ask') return { title: 'Let it notice by itself?', text: native ? 'Walks, hikes, jogs, runs and rides count with no Start button. Android shows one quiet notification, so you always know when it is on.' : 'Walks, jogs, runs and rides count with no Start button. Your phone will ask to share its motion readings.', button: 'Turn it on' };
  if (a.status === 'off') return { title: 'Automatic tracking is off', text: 'Nothing is being counted. Turn it on and walks and rides count by themselves.', button: 'Turn it on' };
  if (a.status === 'unavailable') return { title: 'No motion sensor here', text: 'Open Strengthful on your phone to count walks and rides. You can still try it with sample data below.' };
  if (a.status === 'blocked') return { title: native ? 'Tracking could not start' : 'Motion access is off', text: native ? 'Your phone would not let it run just now. Try again.' : 'Allow motion access in your browser settings, then try again.', button: 'Try again' };
  const l = a.live?.label;
  if (l && l !== 'still' && l !== 'unsure') return { title: NAME[l], text: a.live!.why };
  if (l) return { title: NAME[l], text: 'It is watching. Start moving whenever you like.' };
  return {
    title: today >= 20 ? 'Strong legs, strong heart' : today > 0 ? 'Good start. Got ten more?' : 'Just move. It notices.',
    text: 'Keep your phone in a trouser pocket and walk, jog, run or ride. There is no Start button.',
  };
}

export default function Move() {
  const moves = useApp((s) => s.moves);
  const heightCm = useApp((s) => s.profile?.heightCm ?? null);
  const auto = useAuto();
  const sample = useSample();
  const native = Capacitor.isNativePlatform();
  const desktop = useMemo(() => matchMedia('(hover: hover) and (pointer: fine)').matches, []);
  const { today, week, recent } = useMemo(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const day = d.getTime();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
    const mins = (from: number) => Math.round(moves.filter((m) => m.startedAt >= from).reduce((a, m) => a + m.activeSec, 0) / 60);
    return { today: mins(day), week: mins(d.getTime()), recent: [...moves].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5) };
  }, [moves]);
  const over = sample.kind !== null;
  const label = auto.status === 'on' ? auto.live?.label : undefined, moving = !!label && isMoving(label);
  const top = say(auto, today, native);
  // while you move, the giant number is this outing's clock and the statue moves with you
  const big = moving ? fmtTime(auto.live!.activeSec) : today || week || 'GO';
  const gap = useGap('.mv-home', { top: 0.09, h: 0.47 });
  useShot({ pose: label ? poseFor(label) : 'walk', yaw: 58, pitch: 3, spin: true, speed: label ? speedFor(label, Math.round(auto.live!.cadence)) : 1, rect: within(gap, 0, 0.99) });

  return (
    <>
      <style>{CSS + FIT}</style>
      <main className="poster fit mv-home">
        <Behind>{!over && <Mega top={gap.top + 0.015} h={gap.h * 0.84}>{big}</Mega>}</Behind>
        <header className="topline"><h1 className="cast" style={{ fontSize: 30 }}>Move</h1><span className="cast num" style={{ fontSize: 30 }}>{moving ? 'this time out' : today ? 'minutes today' : week ? 'minutes this week' : 'Fresh week'}</span></header>
        <Pad />
        <section className="stack" style={{ gap: 14 }}>
          <div aria-live="polite">
            <h2 className="cast h1">{top.title}</h2>
            <p style={{ marginTop: 8 }}>{top.text}</p>
          </div>
          {auto.status === 'on' && auto.live && <Scope o={auto} color={label === 'vehicle' || label === 'shake' ? 'var(--pop)' : 'var(--ink)'} />}
          {auto.catching && <p className="small" style={{ fontWeight: 700 }}>Catching up on what you did while the app was closed.</p>}
          {top.button && <Btn size="lg" block onClick={() => void setAuto(true)}>{top.button}</Btn>}
        </section>
      </main>

      <div className="after">
        <section>
          {auto.status !== 'unavailable' && <Toggle on={auto.status === 'on'} onChange={(v) => void setAuto(v)} title="Notice movement by itself"
            detail={auto.status !== 'on' ? 'Off. Nothing is recorded' : native ? 'On, with the screen off too. It shows one quiet notification' : 'On while this page is open. The installed app also counts with the screen off'} />}
          {native && auto.status === 'on' && !auto.notifications && <p className="small dim" style={{ marginTop: 10 }}>Notifications are off for this app, so you will not see that one. Counting still works.</p>}
          {native && auto.status === 'on' && !auto.barometer && <p className="small dim" style={{ marginTop: 10 }}>This phone cannot feel height, so hill walks count as walks.</p>}
        </section>
        <section className="stack">
          <h2 className="cast h2">{week >= WEEK_GOAL ? `${week} minutes. Your heart got its week` : week ? `${week} of ${WEEK_GOAL} minutes this week` : `${WEEK_GOAL} minutes makes a strong week`}</h2>
          <Sleeve value={week / WEEK_GOAL} label="Active minutes this week" />
          <p className="small dim">That is what health guidelines ask for. Every short walk fills the bar.</p>
        </section>
        <section>
          <h2 className="cast h2">Recent outings</h2>
          {recent.length === 0 && <p style={{ marginTop: 8 }}>None yet. Anything from one minute of steady movement shows up here.</p>}
          <ul className="lines">
            {recent.map((m) => (
              <li key={m.id} className="item">
                <Still shot={{ pose: m.kind === 'walk' || m.kind === 'hike' ? 'walk' : 'run', yaw: 62, still: 0.3 }} w={64} />
                <span className="grow"><span className="h3" style={{ display: 'block' }}>{KIND[m.kind]}</span><span className="small dim">{new Date(m.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, {new Date(m.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}{m.distanceM > 0 && `, ${fmtKm(m.distanceM)}`}{m.kind === 'hike' && m.climbM > 0 && `, ${m.climbM}\u00a0m\u00a0up`}</span></span>
                <span className="cast num" style={{ fontSize: 32 }}>{fmtTime(m.activeSec)}</span>
              </li>
            ))}
          </ul>
        </section>
        {(desktop || auto.status === 'unavailable') && (
          <section className="stack" aria-label="Sample data">
            <h2 className="cast h2">Try to fool it</h2>
            <p>Made-up sensor readings, played fast. Try the car and watch the clock refuse it. Nothing is saved.</p>
            <div className="row wrap" style={{ gap: 8 }}>{SAMPLES.map(([k, name]) => <Chip key={k} onClick={() => startSample(k, heightCm)}>{name}</Chip>)}</div>
          </section>
        )}
      </div>

      {over && createPortal(<div className="mv-over" role="dialog" aria-modal="true" aria-label="Sample"><Sample s={sample} /></div>, document.querySelector('.app') ?? document.body)}
    </>
  );
}
