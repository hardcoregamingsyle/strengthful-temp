import { Btn, Sleeve, fmtKm, fmtTime, plural } from '../../components/kit';
import { Behind, Mega, Pad, useShot } from '../../stage';
import { burst } from '../../fx/particles';
import { useApp } from '../../../store/store';
import { reset, type Outing } from './session';
import { useGap, within } from './gap';

const DID = { walk: 'Walk done', jog: 'Jog done', run: 'Run done', cycle: 'Ride done', hike: 'Hike done' };

function Gauge({ name, value, fill, text }: { name: string; value: string; fill: number; text: string }) {
  return (
    <div className="stack" style={{ gap: 8, padding: '16px 0' }}>
      <div className="row between"><h3 className="h3">{name}</h3><b className="cast num" style={{ fontSize: 34 }}>{value}</b></div>
      <Sleeve value={fill} label={name} />
      <p className="small dim">{text}</p>
    </div>
  );
}

export function Finish({ o }: { o: Outing }) {
  const saveMove = useApp((s) => s.saveMove), calm = useApp((s) => s.settings.calm);
  const { log, gait, sample } = o, nothing = sample === 'car' || sample === 'bus' || sample === 'shake';
  const bank = () => { if (!log) return; if (!calm) burst('chalk', innerWidth / 2, innerHeight - 90, 1.4); reset(); saveMove(log); };
  const gap = useGap('.mv-over', { top: 0.05, h: 0.5 });
  useShot({ pose: log ? 'cheer' : 'rest', yaw: log ? 0 : 48, spin: true, rect: within(gap, 0.02, 0.985) });
  return (
    <>
      <div className="poster full">
        {log && <Behind><Mega top={gap.top + gap.h * 0.1} h={gap.h * 0.72} fill={0.9}>{fmtTime(log.activeSec)}</Mega></Behind>}
        {sample && <p className="small" style={{ fontWeight: 700 }}>Sample data. Nothing here is saved.</p>}
        <Pad />
        <section className="stack">
          <h1 className="cast h1">{log ? DID[log.kind] : nothing ? 'Nothing counted' : 'Too short to count'}</h1>
          <p className="h3">{log ? [fmtKm(log.distanceM), log.kind !== 'cycle' && `${log.steps.toLocaleString()} steps`, log.climbM > 0 && `${log.climbM} m up`].filter(Boolean).join(', ')
            : nothing ? 'That is the right answer. No body moved under its own power, so no time was added.' : 'It needs about 20 seconds of steady movement. Start again whenever you like.'}</p>
          {log && log.rejectedSec >= 5 && <p className="small">{plural(Math.round(log.rejectedSec), 'second')} looked like a vehicle or a shaken phone, so they were left out.</p>}
          {log && !sample ? <><Btn size="lg" block onClick={bank}>Bank it</Btn><Btn kind="bare" block onClick={reset}>Leave it out</Btn></>
            : <Btn size="lg" block onClick={reset}>{sample ? 'Close the sample' : 'Back'}</Btn>}
        </section>
      </div>
      {log && gait && log.kind !== 'cycle' && (
        <section className="after" style={{ gap: 0, paddingBottom: 'calc(var(--safe-b) + 40px)' }} aria-label="How you moved">
          <h2 className="cast h2">How you moved</h2>
          <div className="lines">
            <Gauge name="Left and right" value={`${gait.symmetry}%`} fill={gait.symmetry / 100} text={gait.symmetry >= 90 ? 'Your two sides are working very evenly.' : 'One side is a bit different. Phone position can cause this, so watch it over a few outings.'} />
            <Gauge name="Bounce" value={`${Math.round(gait.bounceCm)} cm`} fill={gait.bounceCm / 15} text={gait.bounceCm > 10 ? 'A big bounce. Quicker, lighter steps can feel easier on your legs.' : 'A smooth, controlled bounce.'} />
            <Gauge name="Steps a minute" value={`${gait.cadence}`} fill={gait.cadence / 180} text={gait.cadence >= 130 ? 'That is hard work.' : gait.cadence >= 100 ? 'A brisk, useful pace.' : 'An easy pace. 100 is brisk.'} />
            <Gauge name="Rhythm held" value={`${Math.round((1 - gait.fade) * 100)}%`} fill={1 - gait.fade} text={gait.fade > 0.05 ? 'You slowed a little toward the end. That is normal and improves with practice.' : 'Steady from start to finish.'} />
          </div>
        </section>
      )}
    </>
  );
}
