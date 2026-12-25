import { useApp } from '../../../store/store';
import type { Gender, Profile } from '../../../types';
import { Chip } from '../../components/kit';
import { HEIGHT, WEIGHT, feet, fromInches, fromLb, localUnits, toInches, toLb } from '../onboarding/units';

const GENDERS: [Gender, string][] = [['man', 'Man'], ['woman', 'Woman'], ['unsaid', 'Rather not say']];
const inches = (cm: number) => `${feet(cm)[0]} ft ${feet(cm)[1]} in`;
const range = ([from, to]: readonly [number, number]) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** A list to pick from, so nothing half typed can ever be saved. Stored metric, listed in the units of this phone. */
function Pick({ label, value, list, show, onChange, note }: {
  label: string; value: number | null; list: number[]; show: (v: number) => string; onChange: (v: number | null) => void; note: string;
}) {
  // a number saved in the other unit is not on the list: it keeps its own line
  const all = value === null || list.includes(value) ? list : [...list, value].sort((a, b) => a - b);
  return (
    <label className="stack">
      <span className="h3">{label}</span>
      <select className="field num" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">Not set</option>
        {all.map((v) => <option key={v} value={v}>{show(v)}</option>)}
      </select>
      <span className="small dim">{note}</span>
    </label>
  );
}

export default function About({ profile }: { profile: Profile }) {
  const updateProfile = useApp((s) => s.updateProfile);
  const units = localUnits(navigator.language), ft = units.heightUnit === 'ft', lb = units.weightUnit === 'lb';
  return (
    <section className="stack" style={{ gap: 20 }}>
      <h2 className="cast h2">About you</h2>
      <div className="stack">
        <span className="h3">You are</span>
        <div className="yu-chips">{GENDERS.map(([g, l]) => <Chip key={g} on={(profile.gender ?? 'unsaid') === g} onClick={() => updateProfile({ gender: g })}>{l}</Chip>)}</div>
      </div>
      <Pick label="Height" value={profile.heightCm} note="Used to work out how far each step takes you."
        list={ft ? range(HEIGHT.ft).map(fromInches) : range(HEIGHT.cm)} show={(cm) => (ft ? `${inches(cm)} (${cm} cm)` : `${cm} cm (${inches(cm)})`)}
        onChange={(heightCm) => updateProfile({ heightCm })} />
      <Pick label="Weight" value={profile.weightKg} note="Your own body is the weight you lift here."
        list={lb ? range(WEIGHT.lb).map(fromLb) : range(WEIGHT.kg)} show={(kg) => (lb ? `${toLb(kg)} lb` : `${Math.round(kg)} kg`)}
        onChange={(weightKg) => updateProfile({ weightKg })} />
    </section>
  );
}
