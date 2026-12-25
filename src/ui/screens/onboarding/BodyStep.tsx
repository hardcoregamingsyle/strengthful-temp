import type { ReactNode } from 'react';
import { Btn, Segmented, Slider } from '../../components/kit';
import type { Draft } from './draft';
import { Frame } from './parts';
import { HEIGHT, WEIGHT, feet, fromInches, fromLb, startHeight, startWeight, toInches, toLb } from './units';

type Step = { d: Draft; set: (p: Partial<Draft>) => void; next: () => void; frame: { done: number; total: number; back?: () => void } };

/** The ruler only prints plain numbers, so the foot marks are drawn here. Its first tick is 3 ft. */
const FEET_CSS = `
.ob-feet .ticks > i:nth-child(12n+1)::before { height: 24px; width: 3px; left: 4px; background: var(--ink); }
.ob-feet .ticks > i:nth-child(12n+1)::after { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); font-size: 14px; font-weight: 700; white-space: nowrap; }
.ob-feet .ticks > i:nth-child(1)::after { content: '3 ft'; } .ob-feet .ticks > i:nth-child(13)::after { content: '4 ft'; }
.ob-feet .ticks > i:nth-child(25)::after { content: '5 ft'; } .ob-feet .ticks > i:nth-child(37)::after { content: '6 ft'; }
.ob-feet .ticks > i:nth-child(49)::after { content: '7 ft'; }
`;

export function HeightStep({ d, set, next, frame }: Step) {
  const cm = d.heightCm ?? startHeight(d.age), ft = d.heightUnit === 'ft', [f, i] = feet(cm);
  return (
    <Frame {...frame} title="How tall are you?" sub="It tells me how far each of your steps takes you." scene={{ pose: 'stand', yaw: 10, spin: true }}
      /* feet and inches stand on either side of the statue, or it would hide the second number */
      big={ft ? `${f}′\u2003\u2003\u2003${i}″` : cm}
      footer={<Btn size="lg" block silent onClick={() => { set({ heightCm: cm }); next(); }}>I am {ft ? `${f} ft ${i} in` : `${cm} cm`}</Btn>}>
      <style>{FEET_CSS}</style>
      <Segmented label="Height unit" value={d.heightUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'ft', label: 'ft and in' }]} onChange={(heightUnit) => set({ heightUnit })} />
      {/* a new ruler for each unit, so the old scroll position cannot write into the new one */}
      <div key={d.heightUnit} className={ft ? 'ob-feet' : undefined}>
        <Slider label={ft ? 'Height in inches' : 'Height in cm'} value={ft ? toInches(cm) : cm} min={HEIGHT[d.heightUnit][0]} max={HEIGHT[d.heightUnit][1]} ticks={ft ? [] : undefined}
          onChange={(v) => set({ heightCm: ft ? fromInches(v) : v })} />
      </div>
    </Frame>
  );
}

/** Weight stays small on screen: it is a fact for the maths, never a headline. */
export function WeightStep({ d, set, next, frame }: Step): ReactNode {
  const kg = d.weightKg ?? startWeight(d.age), lb = d.weightUnit === 'lb', shown = lb ? toLb(kg) : Math.round(kg), unit = d.weightUnit;
  return (
    <Frame {...frame} title="How much do you weigh?" sub="Your own body is the weight you lift here. You can skip this." scene={{ pose: 'squat', yaw: 52, spin: true }}
      footer={<>
        <Btn size="lg" block silent onClick={() => { set({ weightKg: kg }); next(); }}>Save {shown} {unit}</Btn>
        <Btn kind="bare" onClick={() => { set({ weightKg: null }); next(); }}>Skip</Btn>
      </>}>
      <div className="row between">
        <p aria-live="polite"><span className="cast num" style={{ fontSize: 54, lineHeight: .8 }}>{shown}</span> <span className="h3">{unit}</span></p>
        <div style={{ width: 144, flex: 'none' }}>
          <Segmented label="Weight unit" value={unit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} onChange={(weightUnit) => set({ weightUnit })} />
        </div>
      </div>
      <div key={unit}>
        <Slider label={lb ? 'Weight in pounds' : 'Weight in kg'} value={shown} min={WEIGHT[unit][0]} max={WEIGHT[unit][1]} onChange={(v) => set({ weightKg: lb ? fromLb(v) : v })} />
      </div>
    </Frame>
  );
}
