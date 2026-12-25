import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Btn, Chip, Sheet, Sleeve, Toggle, fmtKm, fmtTime } from '../components/kit';
import { Behind, Mega, Pad, Still, useShot } from '../stage';
import { useApp } from '../../store/store';
import type { ActivityKind } from '../../types';
import type { SimKind } from '../../motion';
import { reset, start, startSample, useOuting } from './move/session';
import { Live } from './move/Live';
import { Finish } from './move/Finish';
import { CSS } from './move/style';
import { FIT, useGap, within } from './move/gap';

const KIND: Record<ActivityKind, string> = { walk: 'Walk', jog: 'Jog', run: 'Run', cycle: 'Ride', hike: 'Hike' };
const SAMPLES: [SimKind, string][] = [['walk', 'Walk'], ['run', 'Run'], ['cycle', 'Cycle'], ['car', 'Car'], ['bus', 'Bus'], ['shake', 'Shaking phone']];
const WEEK_GOAL = 150;
const readGps = () => { try { return localStorage.getItem('sf-gps') !== '0'; } catch { return true; } };

export default function Move() {
  const moves = useApp((s) => s.moves);
  const heightCm = useApp((s) => s.profile?.heightCm ?? null);
  const o = useOuting();
  const [gps, setGps] = useState(readGps);
  const native = Capacitor.isNativePlatform();
  const desktop = useMemo(() => matchMedia('(hover: hover) and (pointer: fine)').matches, []);
  const { today, week, recent } = useMemo(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const day = d.getTime();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
    const mins = (from: number) => Math.round(moves.filter((m) => m.startedAt >= from).reduce((a, m) => a + m.activeSec, 0) / 60);
    return { today: mins(day), week: mins(d.getTime()), recent: [...moves].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5) };
  }, [moves]);
  const toggleGps = (v: boolean) => { setGps(v); try { localStorage.setItem('sf-gps', v ? '1' : '0'); } catch { /* private mode */ } };
  const over = o.phase === 'live' || o.phase === 'done', problem = o.phase === 'denied' || o.phase === 'nosensor';
  const gap = useGap('.mv-home', { top: 0.09, h: 0.47 }), big = today || week || 'GO';
  useShot({ pose: 'walk', yaw: 58, pitch: 3, spin: true, rect: within(gap, 0, 0.99) });

  return (
    <>
      <style>{CSS + FIT}</style>
      <main className="poster fit mv-home">
        <Behind>{!over && <Mega top={gap.top + 0.015} h={gap.h * 0.84}>{big}</Mega>}</Behind>
        <header className="topline"><h1 className="cast" style={{ fontSize: 30 }}>Move</h1><span className="cast num" style={{ fontSize: 30 }}>{today ? 'minutes today' : week ? 'minutes this week' : 'Fresh week'}</span></header>
        <Pad />
        <section className="stack" style={{ gap: 14 }}>
          <h2 className="cast h1">{today >= 20 ? 'Strong legs, strong heart. Go again?' : today > 0 ? 'Good start. Got ten more?' : 'Put the phone in your pocket and go'}</h2>
          <p>Walk, run, ride or hike. It feels your body&rsquo;s own rhythm, so a car ride counts for nothing.</p>
          <Btn size="lg" block aria-busy={o.phase === 'starting'} onClick={() => void start({ heightCm, gps })}>{o.phase === 'starting' ? 'Finding your rhythm sensor' : 'Start'}</Btn>
        </section>
      </main>

      <div className="after">
        <section className="stack">
          <h2 className="cast h2">{week >= WEEK_GOAL ? `${week} minutes. Your heart got its week` : week ? `${week} of ${WEEK_GOAL} minutes this week` : `${WEEK_GOAL} minutes makes a strong week`}</h2>
          <Sleeve value={week / WEEK_GOAL} label="Active minutes this week" />
          <p className="small dim">That is what health guidelines ask for. Every short walk fills the bar.</p>
        </section>
        <section>
          <Toggle on={gps} onChange={toggleGps} title="Use GPS" detail={gps ? 'Better distance, plus climb on hikes' : 'Off. Distance is estimated from your steps'} />
          {!native && <p className="small dim" style={{ marginTop: 10 }}>In the browser, tracking runs only while this page stays open. The installed app keeps going with the screen off.</p>}
        </section>
        <section>
          <h2 className="cast h2">Recent outings</h2>
          {recent.length === 0 && <p style={{ marginTop: 8 }}>None yet. Ten minutes around the block is a fine first one.</p>}
          <ul className="lines">
            {recent.map((m) => (
              <li key={m.id} className="item">
                <Still shot={{ pose: m.kind === 'run' || m.kind === 'cycle' ? 'run' : 'walk', yaw: 62, still: 0.3 }} w={64} />
                <span className="grow"><span className="h3" style={{ display: 'block' }}>{KIND[m.kind]}</span><span className="small dim">{new Date(m.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, {fmtKm(m.distanceM)}</span></span>
                <span className="cast num" style={{ fontSize: 32 }}>{fmtTime(m.activeSec)}</span>
              </li>
            ))}
          </ul>
        </section>
        {(desktop || o.phase === 'nosensor') && (
          <section className="stack" aria-label="Sample data">
            <h2 className="cast h2">Try to fool it</h2>
            <p>Made-up sensor readings, played fast. Try the car and watch the clock refuse it. Nothing is saved.</p>
            <div className="row wrap" style={{ gap: 8 }}>{SAMPLES.map(([k, name]) => <Chip key={k} onClick={() => startSample(k, heightCm)}>{name}</Chip>)}</div>
          </section>
        )}
      </div>

      <Sheet open={problem} onClose={reset} title={o.phase === 'denied' ? 'Motion access is off' : 'No motion sensor here'}>
        <p>{o.phase === 'denied'
          ? 'The tracker feels your steps through the motion sensor. Allow motion access in your settings, then press Start again.'
          : 'This device is not sending any movement readings. Open Strengthful on your phone to track. You can still try it with sample data further down.'}</p>
        <Btn block size="lg" onClick={reset}>Got it</Btn>
      </Sheet>
      {over && createPortal(<div className="mv-over" role="dialog" aria-modal="true" aria-label="Outing">{o.phase === 'live' ? <Live o={o} /> : <Finish o={o} />}</div>, document.querySelector('.app') ?? document.body)}
    </>
  );
}
