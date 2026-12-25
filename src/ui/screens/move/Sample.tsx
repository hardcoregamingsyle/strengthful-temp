import { Btn, fmtKm, fmtTime } from '../../components/kit';
import { Behind, Mega, Pad, useShot } from '../../stage';
import type { ActivityKind } from '../../../types';
import { closeSample, stopSample, type Sample as State } from './session';
import { Scope } from './Scope';
import { useGap, within } from './gap';
import { NAME, isMoving, poseFor, speedFor } from './words';

const DID: Record<ActivityKind, string> = { walk: 'Walk counted', jog: 'Jog counted', run: 'Run counted', cycle: 'Ride counted', hike: 'Hike counted' };

export function Sample({ s }: { s: State }) {
  return s.done ? <Result s={s} /> : <Playing s={s} />;
}

function Playing({ s }: { s: State }) {
  const l = s.live, label = l?.label ?? 'unsure', moving = isMoving(label), refused = label === 'vehicle' || label === 'shake';
  const time = fmtTime(l?.activeSec ?? 0), cadence = Math.round(l?.cadence ?? 0);
  const gap = useGap('.mv-over', { top: 0.07, h: 0.42 });
  useShot({ pose: poseFor(label), yaw: refused ? 48 : 58, pitch: 3, speed: speedFor(label, cadence), rect: within(gap, 0, 0.99), spin: true });
  return (
    <div className="poster full">
      <Behind><Mega top={gap.top + 0.008} h={gap.h * 0.86} fill={0.9} style={{ opacity: moving ? 1 : 0.32, transition: 'opacity .4s' }}>{time}</Mega></Behind>
      <header className="row between small" style={{ minHeight: 30, fontWeight: 700 }}><span>Sample data, played fast</span>{!moving && <span className={`mv-flag ${refused ? 'bad' : ''}`}>Clock stopped</span>}</header>
      <Pad />
      <div aria-live="polite">
        <h1 className="cast h1">{NAME[label]}</h1>
        <p style={{ minHeight: '2.9em', marginTop: 6 }}>{l?.why ?? 'Give it a few steps.'}</p>
      </div>
      <Scope o={s} color={refused ? 'var(--pop)' : 'var(--ink)'} />
      <dl className="mv-stats">
        {label !== 'cycle' && <div><dd className="cast num">{(l?.steps ?? 0).toLocaleString()}</dd><dt>steps</dt></div>}
        {label !== 'cycle' && <div><dd className="cast num">{fmtKm(l?.distanceM ?? 0)}</dd><dt>about</dt></div>}
        <div><dd className="cast num">{moving ? cadence : 0}</dd><dt>{label === 'cycle' ? 'pedal turns a minute' : 'steps a minute'}</dt></div>
      </dl>
      <Btn size="lg" block kind="soft" onClick={stopSample}>Stop the sample</Btn>
    </div>
  );
}

function Result({ s }: { s: State }) {
  const { log, kind } = s, fooled = kind === 'car' || kind === 'bus' || kind === 'shake' || kind === 'fidget';
  const gap = useGap('.mv-over', { top: 0.05, h: 0.5 });
  useShot({ pose: log ? 'cheer' : 'rest', yaw: log ? 0 : 48, spin: true, rect: within(gap, 0.02, 0.985) });
  return (
    <div className="poster full">
      {log && <Behind><Mega top={gap.top + gap.h * 0.1} h={gap.h * 0.72} fill={0.9}>{fmtTime(log.activeSec)}</Mega></Behind>}
      <p className="small" style={{ fontWeight: 700 }}>Sample data. Nothing here is saved.</p>
      <Pad />
      <section className="stack">
        <h1 className="cast h1">{log ? DID[log.kind] : fooled ? 'Nothing counted' : 'Too short to count'}</h1>
        <p className="h3">{log ? (log.kind === 'cycle' ? 'Your legs turned the pedals, and that was enough to tell.' : `${log.steps.toLocaleString()} steps, about ${fmtKm(log.distanceM)}.`)
          : fooled ? 'That is the right answer. Nobody got anywhere on their own legs, so no time was added.' : 'It needs a bit more steady movement.'}</p>
        <Btn size="lg" block onClick={closeSample}>Close the sample</Btn>
      </section>
    </div>
  );
}
