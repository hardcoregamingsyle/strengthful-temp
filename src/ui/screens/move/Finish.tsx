import { Btn, Sleeve, fmtKm, fmtTime, plural } from '../../components/kit';
import { burst } from '../../fx/particles';
import { useApp } from '../../../store/store';
import { reset, type Outing } from './session';

const DID = { walk: 'Walk done', run: 'Run done', cycle: 'Ride done', hike: 'Hike done' };

function Gauge({ name, value, fill, text, color }: { name: string; value: string; fill: number; text: string; color?: string }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row between"><h3 className="h3">{name}</h3><b className="cast num" style={{ fontSize: 22 }}>{value}</b></div>
      <Sleeve value={fill} color={color} label={name} />
      <p className="small dim">{text}</p>
    </div>
  );
}

export function Finish({ o }: { o: Outing }) {
  const saveMove = useApp((s) => s.saveMove);
  const calm = useApp((s) => s.settings.calm);
  const { log, gait, sample } = o;
  const nothing = sample === 'car' || sample === 'bus' || sample === 'shake';

  const bank = () => {
    if (!log) return;
    if (!calm) burst('chalk', innerWidth / 2, innerHeight - 90, 1.4);
    reset();
    saveMove(log);
  };

  return (
    <div className="mv-live">
      {sample && <p className="mv-sample">Sample data. Nothing here is saved.</p>}
      <h1 className="cast mv-label">{log ? DID[log.kind] : nothing ? 'Nothing counted' : 'Too short to count'}</h1>
      {!log && (
        <p>{nothing
          ? 'That is the right answer. There was no body moving under its own power, so no time was added.'
          : 'We need about 20 seconds of steady movement. No harm done, start again whenever you like.'}</p>
      )}
      {log && (
        <>
          <div>
            <div className="cast num mv-time">{fmtTime(log.activeSec)}</div>
            <div className="dim small">Moving time</div>
          </div>
          <dl className="mv-stats">
            <div><dt>Distance</dt><dd className="cast num">{fmtKm(log.distanceM)}</dd></div>
            {log.kind !== 'cycle' && <div><dt>Steps</dt><dd className="cast num">{log.steps.toLocaleString()}</dd></div>}
            {log.climbM > 0 && <div><dt>Climb</dt><dd className="cast num">{log.climbM} m</dd></div>}
          </dl>
          {log.rejectedSec >= 5 && <p className="small dim">{plural(Math.round(log.rejectedSec), 'second')} looked like a vehicle or a shaken phone, so they were left out.</p>}
        </>
      )}
      {log && gait && log.kind !== 'cycle' && (
        <section className="stack" style={{ gap: 20 }} aria-label="How you moved">
          <h2 className="cast h2">How you moved</h2>
          <Gauge name="Left and right" value={`${gait.symmetry}%`} fill={gait.symmetry / 100} color={gait.symmetry >= 90 ? 'var(--green)' : 'var(--yellow)'}
            text={gait.symmetry >= 90 ? 'Your two sides are working very evenly.' : 'One side is a bit different. Phone position can cause this, so watch it over a few outings.'} />
          <Gauge name="Bounce" value={`${Math.round(gait.bounceCm)} cm`} fill={gait.bounceCm / 15} color="var(--steel)"
            text={gait.bounceCm > 10 ? 'A big bounce. Quicker, lighter steps can feel easier on your legs.' : 'A smooth, controlled bounce.'} />
          <Gauge name="Cadence" value={`${gait.cadence}`} fill={gait.cadence / 180} color={gait.cadence >= 130 ? 'var(--yellow)' : gait.cadence >= 100 ? 'var(--green)' : 'var(--steel)'}
            text={gait.cadence >= 130 ? 'Steps a minute. That is hard work.' : gait.cadence >= 100 ? 'Steps a minute. A brisk, useful pace.' : 'Steps a minute. An easy pace. 100 is brisk.'} />
          <Gauge name="Rhythm held" value={`${Math.round((1 - gait.fade) * 100)}%`} fill={1 - gait.fade} color={gait.fade > 0.05 ? 'var(--yellow)' : 'var(--green)'}
            text={gait.fade > 0.05 ? 'You slowed a little toward the end. That is normal and improves with practice.' : 'Steady from start to finish.'} />
        </section>
      )}
      <div className="mv-foot">
        {log && !sample
          ? <><Btn size="lg" block onClick={bank}>Bank it</Btn><Btn kind="bare" block onClick={reset}>Leave it out</Btn></>
          : <Btn size="lg" block onClick={reset}>{sample ? 'Close the sample' : 'Back'}</Btn>}
      </div>
    </div>
  );
}
