import { useState } from 'react';
import { Btn, fmtKm, fmtTime, plural } from '../../components/kit';
import { Behind, Mega, Pad, useShot } from '../../stage';
import type { MotionLabel } from '../../../types';
import { pause, resume, stop, type Outing } from './session';
import { Scope } from './Scope';
import { HoldStop } from './HoldStop';
import { useGap, within } from './gap';

const NAME: Record<MotionLabel, string> = {
  walk: 'Walking', jog: 'Jogging', run: 'Running', cycle: 'Cycling', hike: 'Hiking', still: 'Standing still',
  vehicle: 'Nice try. That is a car', shake: 'Nice try. That is shaking', unsure: 'Finding your rhythm',
};

export function Live({ o }: { o: Outing }) {
  const [dim, setDim] = useState(false);
  const l = o.live, label: MotionLabel = l?.label ?? 'unsure';
  const rejected = !o.paused && (label === 'vehicle' || label === 'shake'), counting = !o.paused && (label === 'walk' || label === 'run' || label === 'cycle' || label === 'hike');
  const time = fmtTime(l?.activeSec ?? 0), cadence = counting ? Math.round(l?.cadence ?? 0) : 0, run = label === 'run' || label === 'cycle';
  const gap = useGap('.mv-over', { top: 0.07, h: 0.42 });
  useShot({ pose: rejected ? 'rest' : counting ? (run ? 'run' : 'walk') : 'stand', yaw: rejected ? 48 : 58, pitch: 3, speed: cadence ? Math.max(0.6, Math.min(1.5, cadence / (run ? 165 : 110))) : 1, rect: within(gap, 0, 0.99), spin: true, hidden: dim });

  if (dim) return (
    <button type="button" className="mv-dim" onClick={() => setDim(false)} aria-label={`Moving time ${time}. Tap to wake`} autoFocus>
      <span className="cast num">{time}</span><span className="small">{o.paused ? 'Paused. Tap to wake' : rejected ? 'Clock stopped. Tap to wake' : 'Tap to wake'}</span>
    </button>
  );
  return (
    <div className="poster full">
      <Behind><Mega top={gap.top + 0.008} h={gap.h * 0.86} fill={0.9} style={{ opacity: counting ? 1 : 0.32, transition: 'opacity .4s' }}>{time}</Mega></Behind>
      <header className="row between small" style={{ minHeight: 30, fontWeight: 700 }}><span>{o.sample ? 'Sample data, played fast' : 'Moving time'}</span>{!counting && <span className={`mv-flag ${rejected ? 'bad' : ''}`}>{o.paused ? 'Paused' : 'Clock stopped'}</span>}</header>
      <Pad />
      <div aria-live="polite">
        <h1 className="cast h1">{o.paused ? 'Paused' : NAME[label]}</h1>
        <p style={{ minHeight: '1.45em', marginTop: 6 }}>{o.paused ? 'Take your time. Carry on when you are ready.' : l?.why ?? 'Give it a few steps.'}</p>
      </div>
      <Scope o={o} color={rejected ? 'var(--pop)' : 'var(--ink)'} />
      <dl className="mv-stats">
        <div><dd className="cast num">{fmtKm(l?.distanceM ?? 0)}</dd><dt>far</dt></div>
        {label !== 'cycle' && <div><dd className="cast num">{(l?.steps ?? 0).toLocaleString()}</dd><dt>steps</dt></div>}
        <div><dd className="cast num">{cadence}</dd><dt>{label === 'cycle' ? 'strokes a minute' : cadence >= 130 ? 'a minute, hard' : cadence >= 100 ? 'a minute, brisk' : 'a minute'}</dt></div>
        {(label === 'hike' || (l?.climbM ?? 0) >= 3) && <div><dd className="cast num">{Math.round(l?.climbM ?? 0)}</dd><dt>{plural(2, 'metre').slice(2)} up</dt></div>}
      </dl>
      <div className="mv-controls">
        {!o.sample ? <Btn size="lg" kind={o.paused ? 'tier' : 'soft'} onClick={o.paused ? resume : pause}>{o.paused ? 'Resume' : 'Pause'}</Btn> : <span />}
        <HoldStop onDone={() => void stop()} />
        <Btn size="lg" kind="soft" onClick={() => setDim(true)}>Dim</Btn>
      </div>
    </div>
  );
}
