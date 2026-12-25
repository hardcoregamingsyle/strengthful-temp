import { useState } from 'react';
import { useApp } from '../../../store/store';
import type { Equipment, Profile, Settings as S, SoreSpot } from '../../../types';
import { Chip, Segmented, Toggle } from '../../components/kit';

const GEAR: [Equipment, string][] = [['bar', 'Pull-up bar'], ['chair', 'Chair'], ['wall', 'Wall'], ['table', 'Sturdy table'], ['band', 'Band'], ['dumbbell', 'Dumbbell'], ['backpack', 'Backpack']];
const SORE: [SoreSpot, string][] = [['knee', 'Knee'], ['shoulder', 'Shoulder'], ['wrist', 'Wrist'], ['elbow', 'Elbow'], ['lowerBack', 'Lower back'], ['neck', 'Neck'], ['ankle', 'Ankle']];
const SWITCHES: [keyof S, string, string][] = [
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

function Height({ profile }: { profile: Profile }) {
  const updateProfile = useApp((s) => s.updateProfile);
  const [v, setV] = useState(profile.heightCm ? String(profile.heightCm) : '');
  const n = Number(v);
  const bad = v !== '' && !(n >= 90 && n <= 250);
  return (
    <label className="stack">
      <span className="h3">Height in cm</span>
      <input className="field num" inputMode="numeric" value={v} placeholder="For step length"
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 3);
          setV(t);
          if (t === '') updateProfile({ heightCm: null });
          else if (+t >= 90 && +t <= 250) updateProfile({ heightCm: +t });
        }} />
      <span className="small dim">{bad ? 'Enter a height between 90 and 250.' : 'Used to work out how far each step takes you.'}</span>
    </label>
  );
}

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
        <div className="stack">
          <span className="h3">Sore spots</span>
          <div className="yu-chips">{SORE.map(([id, l]) => <Chip key={id} on={profile.sore.includes(id)} onClick={() => updateProfile({ sore: toggle(profile.sore, id) })}>{l}</Chip>)}</div>
          <span className="small dim">Moves that load these are left out. If pain stays, ask a doctor.</span>
        </div>
        <Height profile={profile} />
      </section>
      <section className="stack">
        <h2 className="cast h2">Feel</h2>
        {SWITCHES.map(([k, t, d]) => <Toggle key={k} on={!!settings[k]} onChange={(v) => setSettings({ [k]: v })} title={t} detail={d} />)}
      </section>
    </>
  );
}
