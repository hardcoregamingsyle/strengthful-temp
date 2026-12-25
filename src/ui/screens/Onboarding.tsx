import { useEffect } from 'react';
import type { Equipment, Goal, Muscle, SoreSpot } from '../../types';
import { EX } from '../../data/exercises';
import { Btn, Chip, Choice, Slider, Stepper } from '../components/kit';
import { Behind, Mega, WORLD_ORDER, borrow } from '../stage';
import { useAuth } from '../../auth/auth';
import { sfx, unlockAudio } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { useDraft, type Draft } from './onboarding/draft';
import { Frame } from './onboarding/parts';
import { useTest } from './onboarding/TestStep';
import { Reveal } from './onboarding/Reveal';

const GOALS: [Goal, string][] = [['strength', 'Get stronger'], ['muscle', 'Build muscle'], ['posture', 'Stand taller'], ['stamina', 'Run longer'], ['energy', 'More energy']];
const GEAR: [Equipment, string][] = [['chair', 'Chair'], ['table', 'Table'], ['wall', 'Wall'], ['bar', 'Pull-up bar'], ['band', 'Resistance band'], ['dumbbell', 'Dumbbell'], ['backpack', 'Backpack']];
const SORE: [SoreSpot, string][] = [['knee', 'Knee'], ['shoulder', 'Shoulder'], ['wrist', 'Wrist'], ['elbow', 'Elbow'], ['lowerBack', 'Lower back'], ['neck', 'Neck'], ['ankle', 'Ankle']];
const EXPERIENCE = ['Never really trained', 'Tried it a few times', 'Train now and then', 'Train most weeks', 'Train hard every week'];
const ANCHORS = ['wake up', 'brush my teeth', 'get home', 'finish homework', 'finish work', 'have dinner'];
const WHYS = ['I want to feel strong', 'I want to look more athletic', 'I want to stand up straight', 'I want to be better at my sport', 'I want more energy', 'I want to prove I can'];

/** what the statue paints when a spot hurts, and the side it turns to show it */
const SPOT: Record<SoreSpot, [Muscle, number]> = { knee: ['quads', 20], shoulder: ['shoulders', 35], wrist: ['forearms', 25], elbow: ['forearms', 60], lowerBack: ['lowerBack', 160], neck: ['neck', 30], ankle: ['calves', 140] };

const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

const stepsFor = (d: Draft) => [
  'welcome', 'name', 'age', 'goals', 'gear', 'sore', 'pushups', 'squats', 'plank',
  ...(d.equipment.includes('bar') ? ['pullups', 'hang'] : []),
  'experience', 'jog', 'time', 'anchor', 'why', 'reveal',
];

const TESTS = {
  pushups: { key: 'pushups', ex: 'pushup', title: 'Now push-ups', sub: 'As many as you can with good form. Stop when it gets shaky.', start: 5, unit: 'reps' },
  squats: { key: 'squats', ex: 'squat', title: 'How many squats?', sub: 'In one go, sitting back and standing all the way up.', start: 15, unit: 'reps' },
  plank: { key: 'plankSec', ex: 'plank', title: 'How long can you plank?', sub: 'On your forearms, body in one straight line.', start: 30, unit: 'seconds' },
  pullups: { key: 'pullups', ex: 'pullup', title: 'Any pull-ups?', sub: 'From straight arms until your chin is over the bar. Zero is a fine start.', start: 0, unit: 'reps' },
  hang: { key: 'hangSec', ex: 'hang', title: 'How long can you hang?', sub: 'Just hold the bar with straight arms.', start: 15, unit: 'seconds' },
} as const;

type Nav = { d: Draft; set: (p: Partial<Draft>) => void; done: number; total: number; back?: () => void; next: () => void };

function Test({ id, d, set, next, done, total, back }: Nav & { id: keyof typeof TESTS }) {
  const t = TESTS[id];
  const kind = d.pushupKind;
  const exId = id === 'pushups' ? (kind === 'wall' ? 'pushup-wall' : kind === 'knee' ? 'pushup-knee' : 'pushup') : t.ex;
  const exercise = EX[exId];
  const test = useTest({ exercise, value: d[t.key], start: t.start, unit: t.unit, onSave: (v) => { set({ [t.key]: v }); next(); } });
  if (test.overlay) return test.overlay;

  if (id === 'pushups' && !kind) {
    return (
      <Frame done={done} total={total} back={back} title="Which push-up can you do?" sub="Pick the hardest one you can do at least once."
        footer={<Btn kind="bare" onClick={() => { set({ pushups: null }); next(); }}>Not sure</Btn>}>
        <div className="stack">
          <Choice title="Against a wall" detail="Standing, hands on the wall" onClick={() => set({ pushupKind: 'wall' })} />
          <Choice title="On my knees" detail="Knees down, chest to the floor" onClick={() => set({ pushupKind: 'knee' })} />
          <Choice title="Full push-up" detail="On your toes, chest to the floor" onClick={() => set({ pushupKind: 'full' })} />
        </div>
      </Frame>
    );
  }
  return (
    <Frame done={done} total={total} back={id === 'pushups' ? () => set({ pushupKind: null }) : back} title={id === 'pushups' ? exercise.name + 's' : t.title} sub={t.sub} footer={test.footer}
      scene={{ pose: exercise.anim, muscles: exercise.muscles, spin: true, rect: [0.04, 0.09, 0.96, test.body ? 0.42 : 0.55] }}>
      {test.body}
    </Frame>
  );
}

export default function Onboarding() {
  const [d, set] = useDraft();
  const status = useAuth((s) => s.status);
  const steps = stepsFor(d);
  const i = Math.max(0, steps.indexOf(d.step));
  const step = steps[i];
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  /* The opening shows the whole journey: clay, plaster, stone, bronze, steel, gold, one sweep after another. */
  useEffect(() => {
    if (step !== 'welcome') return;
    let n = 0; const t = setInterval(() => { n = (n + 1) % WORLD_ORDER.length; borrow(n ? WORLD_ORDER[n]! : null); }, 2700);
    return () => { clearInterval(t); borrow(null); };
  }, [step]);

  const next = () => { sfx('clank', i); buzz('medium'); set({ step: steps[i + 1] }); };
  const back = i > 0 ? () => set({ step: steps[i - 1] }) : undefined;
  // The bar never starts empty: two steps are already filled in.
  const total = steps.length + 1, done = i + 2;
  const nav: Nav = { d, set, next, back, done, total };
  const go = (label = 'Continue', disabled = false) => <Btn size="lg" block silent disabled={disabled} onClick={next}>{label}</Btn>;
  const frame = { done, total, back };

  switch (step) {
    case 'welcome':
      return (
        <Frame {...frame} scene={{ pose: 'flex', yaw: 12, spin: true, rect: [0.02, 0.10, 0.98, 0.64] }} title={<>You start as clay.<br />You end as gold.</>} sub="15 minutes a day, a coach that sees your form, a plan that bends to your day."
          footer={<>
            <Btn size="lg" block silent onClick={() => { unlockAudio(); next(); }}>Start</Btn>
            {status !== 'off' && <Btn kind="bare" onClick={() => useAuth.getState().ask(true)}>I already have an account</Btn>}
          </>}>
          <Behind><Mega top={0.12} h={0.46}>0</Mega></Behind>
        </Frame>
      );
    case 'name':
      return (
        <Frame {...frame} scene={{ pose: 'wave', yaw: 8, rect: [0.04, 0.09, 0.96, 0.60] }} title="What should I call you?" footer={go('Continue', !d.name.trim())}>
          <input className="field" aria-label="Your name" placeholder="Your name" autoFocus maxLength={30} autoComplete="given-name" enterKeyHint="next"
            value={d.name} onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && d.name.trim()) next(); }} />
        </Frame>
      );
    case 'age':
      return (
        <Frame {...frame} title={`How old are you, ${d.name.trim()}?`} sub="Your plan and your rest days depend on it." scene={{ pose: 'stand', rect: [0.04, 0.09, 0.96, d.age < 13 ? 0.38 : 0.50], spin: true }} footer={go('Continue', d.age < 13 && !d.guardian)}>
          <Stepper label="Age" value={d.age} min={8} max={95} unit="years" onChange={(age) => set({ age })} />
          {d.age < 13 && (
            <label className="panel ob-check slidein">
              <input type="checkbox" required checked={d.guardian} onChange={(e) => { sfx('tap'); buzz('light'); set({ guardian: e.target.checked }); }} />
              <span className="h3">My parent or guardian is setting this up with me</span>
            </label>
          )}
        </Frame>
      );
    case 'goals':
      return (
        <Frame {...frame} title="What do you want?" sub="Pick up to 3." footer={go('Continue', !d.goals.length)}>
          <div className="stack">
            {GOALS.map(([g, label]) => (
              <Choice key={g} title={label} on={d.goals.includes(g)} onClick={() => { if (d.goals.includes(g) || d.goals.length < 3) set({ goals: flip(d.goals, g) }); }} />
            ))}
          </div>
        </Frame>
      );
    case 'gear':
      return (
        <Frame {...frame} title="What is around you?" sub="Tap what you can use. Nothing at all is fine too, your body is enough." footer={go(d.equipment.length ? 'Continue' : 'Continue with just me')}>
          <div className="ob-chips">
            {GEAR.map(([e, label]) => <Chip key={e} on={d.equipment.includes(e)} onClick={() => set({ equipment: flip(d.equipment, e) })}>{label}</Chip>)}
          </div>
        </Frame>
      );
    case 'sore':
      return (
        <Frame {...frame} title="Does anything hurt?" sub="I will leave out moves that bother it." footer={go('Continue', !d.sore.length && !d.noPain)}
          scene={{ pose: d.noPain ? 'proud' : 'stand', yaw: d.sore.length ? SPOT[d.sore.at(-1)!][1] : 10, muscles: Object.fromEntries(d.sore.map((s) => [SPOT[s][0], 1])), rect: [0.04, 0.09, 0.96, 0.44], spin: true }}>
          <div className="ob-chips">
            <Chip on={d.noPain} onClick={() => set({ noPain: !d.noPain, sore: [] })}>Nothing hurts</Chip>
            {SORE.map(([s, label]) => <Chip key={s} on={d.sore.includes(s)} onClick={() => set({ sore: flip(d.sore, s), noPain: false })}>{label}</Chip>)}
          </div>
          <p className="small dim">If you have a heart condition or were told not to exercise, ask a doctor first.</p>
        </Frame>
      );
    case 'pushups': case 'squats': case 'plank': case 'pullups': case 'hang':
      return <Test key={step} id={step} {...nav} />;
    case 'experience':
      return (
        <Frame {...frame} title="Have you trained before?" footer={d.experience !== null ? go() : undefined}>
          <div className="stack">
            {EXPERIENCE.map((label, n) => (
              <Choice key={label} title={label} on={d.experience === n} onClick={() => { set({ experience: n as 0 | 1 | 2 | 3 | 4, step: steps[i + 1] }); buzz('medium'); }} />
            ))}
          </div>
        </Frame>
      );
    case 'jog':
      return (
        <Frame {...frame} scene={{ pose: d.jogMin > 0 ? 'run' : 'walk', yaw: 62, pitch: 4, speed: 1, rect: [0.04, 0.09, 0.96, 0.52] }} title="How long can you jog?" sub="An easy pace, without stopping. A guess is fine. Zero is fine." footer={go()}>
          <Stepper label="Jogging minutes" value={d.jogMin} max={120} unit="minutes" onChange={(jogMin) => set({ jogMin })} />
        </Frame>
      );
    case 'time': {
      const rest = 7 - d.days, week = d.minutes * d.days;
      return (
        <Frame {...frame} corner={false} title="How much time do you have?" footer={go()}>
          <div>
            <p><span className="cast num" style={{ fontSize: 118 }}>{d.minutes}</span> <span className="h3">minutes a day</span></p>
            <Slider label="Minutes a day" value={d.minutes} min={3} max={60} onChange={(minutes) => set({ minutes })} />
          </div>
          <div>
            <p><span className="cast num" style={{ fontSize: 118 }}>{d.days}</span> <span className="h3">days a week</span></p>
            <Slider label="Days a week" value={d.days} min={2} max={7} ticks={[2, 3, 4, 5, 6, 7]} onChange={(days) => set({ days })} />
          </div>
          <p aria-live="polite">
            That is {week} minutes a week, about {Math.round((week * 52) / 60)} hours of training in a year. {rest
              ? `Your ${rest} rest ${rest === 1 ? 'day is' : 'days are'} part of the plan: that is when muscle gets built.`
              : 'I will keep some days light, because rest is part of the plan.'}
          </p>
        </Frame>
      );
    }
    case 'anchor': {
      const anchor = d.ownAnchor.trim() || d.anchor;
      return (
        <Frame {...frame} title={anchor ? `After I ${anchor}, I train.` : 'After I ___, I train.'} sub="Naming the moment makes people far more likely to follow through." footer={go('Continue', !anchor)}>
          <div className="ob-chips">
            {ANCHORS.map((a) => <Chip key={a} on={!d.ownAnchor && d.anchor === a} onClick={() => set({ anchor: a, ownAnchor: '' })}>{a[0].toUpperCase() + a.slice(1)}</Chip>)}
          </div>
          <input className="field" aria-label="Your own moment, finishing the words After I" placeholder="Or your own words" maxLength={50}
            value={d.ownAnchor} onChange={(e) => set({ ownAnchor: e.target.value })} />
          <div>
            <p className="h3">Remind me at <span className="cast num" style={{ fontSize: 30, marginLeft: 6 }}>{clock(d.hour)}</span></p>
            <Slider label="Reminder hour" value={d.hour} min={0} max={23} onChange={(hour) => set({ hour })} />
          </div>
        </Frame>
      );
    }
    case 'why':
      return (
        <Frame {...frame} title="Why now?" sub="I will remind you of this on the hard days." footer={go('Show my start', !d.whys.length && !d.whyText.trim())}>
          <div className="ob-chips">
            {WHYS.map((w) => <Chip key={w} on={d.whys.includes(w)} onClick={() => set({ whys: flip(d.whys, w) })}>{w}</Chip>)}
          </div>
          <textarea className="field" aria-label="Why now, in your own words" placeholder="In your own words" rows={3} maxLength={200} style={{ paddingTop: 16, resize: 'none', borderRadius: 34 }}
            value={d.whyText} onChange={(e) => set({ whyText: e.target.value })} />
        </Frame>
      );
    default:
      return <Reveal draft={d} total={total} back={back!} />;
  }
}
