import { useApp } from '../../../store/store';
import type { Settings } from '../../../types';
import { Segmented, Toggle } from '../../components/kit';

type Breaks = NonNullable<Settings['sitBreaks']>;
const FIRST: Breaks = { everyMin: 45, fromHour: 9, toHour: 17 };
const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

function Hour({ label, value, from, to, onChange }: { label: string; value: number; from: number; to: number; onChange: (h: number) => void }) {
  return (
    <label className="stack grow" style={{ gap: 8, minWidth: 0 }}>
      <span className="h3">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
      </select>
    </label>
  );
}

/** "Get up and move", only between two hours of the day. The nudges stay between 7 in the morning and 9 at night. */
export default function SitBreaks() {
  const breaks = useApp((s) => s.settings.sitBreaks);
  const set = (sitBreaks: Breaks | null) => useApp.getState().setSettings({ sitBreaks });
  return (
    <section className="stack">
      <h2 className="cast h2">Sitting breaks</h2>
      <Toggle on={!!breaks} onChange={(on) => set(on ? FIRST : null)} title="Tell me to get up" detail="A nudge on your phone to move for 2 minutes" />
      {breaks && (
        <>
          <Segmented label="How often" value={breaks.everyMin} options={[30, 45, 60].map((v) => ({ value: v, label: `${v} min` }))} onChange={(everyMin) => set({ ...breaks, everyMin })} />
          <div className="row">
            <Hour label="From" value={breaks.fromHour} from={7} to={20} onChange={(fromHour) => set({ ...breaks, fromHour, toHour: Math.max(breaks.toHour, fromHour + 1) })} />
            <Hour label="Until" value={breaks.toHour} from={breaks.fromHour + 1} to={21} onChange={(toHour) => set({ ...breaks, toHour })} />
          </div>
          <p className="small dim">At most 5 a day. Worth a try if you sit a lot, but it is not a cure.</p>
        </>
      )}
    </section>
  );
}
