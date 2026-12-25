import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Btn, Chip, Plate, Screen, Toggle, fmtKm, fmtTime } from '../components/kit';
import { Icon, type IconName } from '../components/icons';
import { burst } from '../fx/particles';
import { useApp } from '../../store/store';
import type { ActivityKind } from '../../types';
import type { SimKind } from '../../motion';
import { reset, start, startSample, useOuting } from './move/session';
import { Live } from './move/Live';
import { Finish } from './move/Finish';
import { CSS } from './move/style';

const KIND: Record<ActivityKind, { name: string; icon: IconName }> = {
  walk: { name: 'Walk', icon: 'walk' }, run: { name: 'Run', icon: 'run' }, cycle: { name: 'Ride', icon: 'bike' }, hike: { name: 'Hike', icon: 'hike' },
};
const SAMPLES: [SimKind, string][] = [['walk', 'Walk'], ['run', 'Run'], ['cycle', 'Cycle'], ['car', 'Car'], ['bus', 'Bus'], ['shake', 'Shaking phone']];
const WEEK_GOAL = 150;
const readGps = () => { try { return localStorage.getItem('sf-gps') !== '0'; } catch { return true; } };

export default function Move() {
  const moves = useApp((s) => s.moves);
  const heightCm = useApp((s) => s.profile?.heightCm ?? null);
  const calm = useApp((s) => s.settings.calm);
  const o = useOuting();
  const [gps, setGps] = useState(readGps);
  const desktop = useMemo(() => matchMedia('(hover: hover) and (pointer: fine)').matches, []);

  const { today, week, recent } = useMemo(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const day = d.getTime();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
    const mins = (from: number) => Math.round(moves.filter((m) => m.startedAt >= from).reduce((a, m) => a + m.activeSec, 0) / 60);
    return { today: mins(day), week: mins(d.getTime()), recent: [...moves].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5) };
  }, [moves]);

  const toggleGps = (v: boolean) => { setGps(v); try { localStorage.setItem('sf-gps', v ? '1' : '0'); } catch { /* private mode */ } };
  const go = (e: React.MouseEvent) => {
    if (!calm) burst('chalk', e.clientX || innerWidth / 2, e.clientY || innerHeight / 2);
    void start({ heightCm, gps });
  };

  const problem = o.phase === 'denied' || o.phase === 'nosensor';
  const over = o.phase === 'live' || o.phase === 'done';

  return (
    <Screen title="Move">
      <style>{CSS}</style>

      <div className="mv-week">
        <Plate value={week / WEEK_GOAL} size={176} label={`${today} active minutes today, ${week} this week`}>
          <div><div className="cast num" style={{ fontSize: 44 }}>{today}</div><div className="tiny dim">min today</div></div>
        </Plate>
        <div className="grow">
          <div className="cast num" style={{ fontSize: 40 }}>{week}</div>
          <div className="h3">minutes this week</div>
          <p className="small dim" style={{ marginTop: 6 }}>{week >= WEEK_GOAL ? 'The plate is full. Anything more is a bonus.' : `A full plate is ${WEEK_GOAL}. Every short walk goes on it.`}</p>
        </div>
      </div>

      <div className="stack">
        {problem && (
          <div className="panel stack" role="alert">
            <h2 className="cast h2">{o.phase === 'denied' ? 'Motion access is off' : 'No motion sensor here'}</h2>
            <p>{o.phase === 'denied'
              ? 'The tracker feels your steps through the motion sensor. Allow motion access for this site in your browser settings, then press Start again.'
              : 'This device is not sending any movement readings. Open Strengthful on your phone to track. You can still try it with sample data below.'}</p>
            <Btn kind="soft" size="sm" onClick={reset}>Got it</Btn>
          </div>
        )}
        <Btn size="lg" block icon="play" disabled={o.phase === 'starting'} onClick={go} style={{ minHeight: 76, fontSize: 24 }}>
          {o.phase === 'starting' ? 'Feeling for the sensor' : 'Start'}
        </Btn>
        <p>Put the phone in a pocket or strap it to your arm, then walk, run, ride or hike. The app reads the rhythm of your body, so sitting in a car does not count.</p>
        <p className="small dim">The screen can dim. In the browser, tracking runs only while this app stays open, so do not close it or lock the phone.</p>
        <Toggle on={gps} onChange={toggleGps} title="Use GPS" detail={gps ? 'Better distance, plus climb on hikes' : 'Off. Distance is estimated from your steps'} />
      </div>

      {(desktop || o.phase === 'nosensor') && (
        <section className="stack" aria-label="Sample data">
          <h2 className="cast h2">See it with sample data</h2>
          <p className="small dim">Made-up sensor readings, played fast. Try the car and see the clock refuse it. Nothing is saved.</p>
          <div className="row wrap" style={{ gap: 8 }}>
            {SAMPLES.map(([k, name]) => <Chip key={k} onClick={() => startSample(k, heightCm)}>{name}</Chip>)}
          </div>
        </section>
      )}

      <section aria-label="Recent outings">
        <h2 className="cast h2" style={{ marginBottom: 10 }}>Recent outings</h2>
        {recent.length === 0 && <p className="dim">None yet. Ten minutes around the block is a fine first one.</p>}
        <ul>
          {recent.map((m) => (
            <li key={m.id} className="mv-out">
              <Icon name={KIND[m.kind].icon} size={28} />
              <span className="grow">
                <span className="h3" style={{ display: 'block' }}>{KIND[m.kind].name}</span>
                <span className="small dim">{new Date(m.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              </span>
              <span style={{ textAlign: 'right' }}>
                <span className="cast num" style={{ display: 'block', fontSize: 22 }}>{fmtTime(m.activeSec)}</span>
                <span className="small dim">{fmtKm(m.distanceM)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {over && createPortal(
        <div className="mv-over" role="dialog" aria-modal="true" aria-label="Outing">
          {o.phase === 'live' ? <Live o={o} /> : <Finish o={o} />}
        </div>,
        document.querySelector('.app') ?? document.body,
      )}
    </Screen>
  );
}
