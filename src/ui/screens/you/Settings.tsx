import { useApp } from '../../../store/store';
import type { Equipment, Profile, Settings as S } from '../../../types';
import { Chip, Segmented, Toggle } from '../../components/kit';
import SitBreaks from './SitBreaks';

const GEAR: [Equipment, string][] = [['bar', 'Pull-up bar'], ['chair', 'Chair'], ['wall', 'Wall'], ['table', 'Sturdy table'], ['band', 'Band'], ['dumbbell', 'Dumbbell'], ['backpack', 'Backpack']];
const SWITCHES: [Exclude<keyof S, 'sitBreaks'>, string, string][] = [
  ['sound', 'Sound', 'Clanks, ticks and chimes'],
  ['voice', 'Voice coach', 'Counts reps and calls out fixes'],
  ['haptics', 'Vibration', 'A buzz you can feel on each rep'],
  ['reminders', 'Reminders', 'One nudge at your chosen hour'],
  ['quiet', 'Quiet mode', 'No jumping or stomping'],
  ['calm', 'Calm mode', 'No boxes, combos or countdowns'],
  ['top', 'Training top', 'Your statue wears a shirt'],
];
const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const withValue = (list: number[], v: number) => (list.includes(v) ? list : [...list, v].sort((a, b) => a - b));

export default function SettingsBlock({ profile }: { profile: Profile }) {
  const settings = useApp((s) => s.settings);
  const { updateProfile, setSettings, setPrefs, open } = useApp.getState();
  /** Reminder texts depend on these, so reschedule after a change. */
  const resync = (p: Partial<Profile>) => { updateProfile(p); open(); };
  return (
    <>
      <section className="stack" style={{ gap: 20 }}>
        <h2 className="cast h2">Your plan</h2>
        <div className="stack">
          <span className="h3">Minutes a day</span>
          <Segmented label="Minutes a day" value={profile.minutes} options={withValue([5, 10, 15, 20, 30], profile.minutes).map((v) => ({ value: v, label: v }))}
            onChange={(v) => { updateProfile({ minutes: v }); setPrefs({ minutes: v }); }} />
        </div>
        <div className="stack">
          <span className="h3">Days a week</span>
          <Segmented label="Days a week" value={profile.daysPerWeek} options={[2, 3, 4, 5, 6, 7].map((v) => ({ value: v, label: v }))}
            onChange={(v) => resync({ daysPerWeek: v })} />
        </div>
        <label className="stack">
          <span className="h3">After I</span>
          <input className="field" value={profile.anchor} maxLength={60} placeholder="brush my teeth"
            onChange={(e) => updateProfile({ anchor: e.target.value })} onBlur={() => open()} />
          <span className="small dim">Tie training to something you already do.</span>
        </label>
        <label className="stack">
          <span className="h3">Reminder time</span>
          <select className="field" value={profile.remindHour} onChange={(e) => resync({ remindHour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
          </select>
        </label>
        <div className="stack">
          <span className="h3">Gear you have</span>
          <div className="yu-chips">{GEAR.map(([id, l]) => <Chip key={id} on={profile.equipment.includes(id)} onClick={() => updateProfile({ equipment: toggle(profile.equipment, id) })}>{l}</Chip>)}</div>
        </div>
      </section>
      <SitBreaks />
      <section className="stack">
        <h2 className="cast h2">Feel</h2>
        {SWITCHES.map(([k, t, d]) => <Toggle key={k} on={!!settings[k]} onChange={(v) => setSettings({ [k]: v })} title={t} detail={d} />)}
      </section>
    </>
  );
}
