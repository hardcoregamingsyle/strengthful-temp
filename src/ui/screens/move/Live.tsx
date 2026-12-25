import { useState } from 'react';
import { Btn, fmtKm, fmtTime } from '../../components/kit';
import type { MotionLabel } from '../../../types';
import { pause, resume, stop, type Outing } from './session';
import { Scope } from './Scope';
import { HoldStop } from './HoldStop';

const NAME: Record<MotionLabel, string> = {
  walk: 'Walking', run: 'Running', cycle: 'Cycling', hike: 'Hiking', still: 'Still',
  vehicle: 'In a vehicle', shake: 'Phone shaking', unsure: 'Listening',
};
const at = (c: number) => `${Math.max(0, Math.min(100, ((c - 60) / 140) * 100))}%`;

export function Live({ o }: { o: Outing }) {
  const [dim, setDim] = useState(false);
  const l = o.live;
  const label: MotionLabel = l?.label ?? 'unsure';
  const rejected = !o.paused && (label === 'vehicle' || label === 'shake');
  const counting = !o.paused && (label === 'walk' || label === 'run' || label === 'cycle' || label === 'hike');
  const color = rejected ? 'var(--red)' : counting ? 'var(--tier)' : 'var(--steel)';
  const time = fmtTime(l?.activeSec ?? 0);
  const cadence = counting ? Math.round(l?.cadence ?? 0) : 0;
  const zone = cadence >= 130 ? 'Hard effort' : cadence >= 100 ? 'Brisk, this is the good zone' : cadence ? 'Pick it up to reach brisk' : 'Brisk starts at 100';

  if (dim) {
    return (
      <button type="button" className="mv-dim" onClick={() => setDim(false)} aria-label={`Moving time ${time}. Tap to wake`} autoFocus>
        <span className="cast num">{time}</span>
        <span className="small">{o.paused ? 'Paused. Tap to wake' : rejected ? 'Clock paused. Tap to wake' : 'Tap to wake'}</span>
      </button>
    );
  }

  return (
    <div className="mv-live">
      {o.sample && <p className="mv-sample">Sample data, played fast. Nothing here is saved.</p>}
      <header aria-live="polite">
        <h1 className="cast mv-label" style={{ color: rejected ? 'var(--red)' : 'var(--chalk)' }}>{o.paused ? 'Paused' : NAME[label]}</h1>
        <p className="mv-why">{o.paused ? 'Take your time. Resume when you are ready.' : l?.why ?? 'Listening for your rhythm.'}</p>
      </header>

      <Scope o={o} color={color} />

      <div>
        <div className="cast num mv-time" style={{ color: counting ? 'var(--chalk)' : 'var(--faint)' }}>{time}</div>
        <div className="dim small">{counting ? 'Moving time' : 'Moving time, clock stopped'}</div>
      </div>

      <dl className="mv-stats">
        <div><dt>Distance</dt><dd className="cast num">{fmtKm(l?.distanceM ?? 0)}</dd></div>
        {label !== 'cycle' && <div><dt>Steps</dt><dd className="cast num">{(l?.steps ?? 0).toLocaleString()}</dd></div>}
        {(label === 'hike' || (l?.climbM ?? 0) >= 3) && <div><dt>Climb</dt><dd className="cast num">{Math.round(l?.climbM ?? 0)} m</dd></div>}
      </dl>

      <div>
        <div className="row between">
          <span><b className="cast num" style={{ fontSize: 28 }}>{cadence || '0'}</b> <span className="dim small">{label === 'cycle' ? 'pedal strokes a minute' : 'steps a minute'}</span></span>
        </div>
        {label !== 'cycle' && (
          <>
            <div className="mv-cad" aria-hidden="true">
              <i style={{ left: at(100), width: `calc(${at(130)} - ${at(100)})`, background: 'var(--green)' }} />
              <i style={{ left: at(130), right: 0, background: 'var(--yellow)' }} />
              {cadence > 0 && <b style={{ left: at(cadence) }} />}
            </div>
            <div className="mv-marks tiny dim" aria-hidden="true"><span style={{ left: at(100) }}>100 brisk</span><span style={{ left: at(130) }}>130 hard</span></div>
            <p className="small">{zone}</p>
          </>
        )}
      </div>

      <div className="mv-controls">
        {!o.sample
          ? <Btn size="lg" kind={o.paused ? 'tier' : 'soft'} icon={o.paused ? 'play' : 'pause'} onClick={o.paused ? resume : pause}>{o.paused ? 'Resume' : 'Pause'}</Btn>
          : <span />}
        <HoldStop onDone={stop} />
        <Btn size="lg" kind="soft" onClick={() => setDim(true)}>Dim</Btn>
      </div>
    </div>
  );
}
