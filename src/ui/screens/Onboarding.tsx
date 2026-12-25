import { useEffect, useState } from 'react';
import type { AnimKey, Equipment, Gender, Goal, SoreSpot } from '../../types';
import { EX } from '../../data/exercises';
import { Btn, Chip, Choice, Slider, Stepper } from '../components/kit';
import { Icon } from '../components/icons';
import { WORLD_ORDER, borrow, type Shot } from '../stage';
import { useAuth } from '../../auth/auth';
import { sfx, unlockAudio } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { toProfile, useDraft, type Draft } from './onboarding/draft';
import { addPain } from '../../engine';
import { painDetail, permitted } from '../../engine/spots';
import { Frame } from './onboarding/parts';
import { useTest } from './onboarding/TestStep';
import type { Hurt } from './workout/Hurt';
import { HeightStep, WeightStep } from './onboarding/BodyStep';
import { Reveal } from './onboarding/Reveal';
import { POSTURE, PainPicker, SPOTS, SPOT_LOOK, SPOT_NAME, answered, isDull } from './onboarding/pain';

const GOALS: [Goal, string][] = [['strength', 'Get stronger'], ['muscle', 'Build muscle'], ['posture', 'Stand taller'], ['stamina', 'Run longer'], ['energy', 'More energy'], ['presence', 'Look intimidating']];
const GEAR: [Equipment, string][] = [['chair', 'Chair'], ['table', 'Table'], ['wall', 'Wall'], ['bar', 'Pull-up bar'], ['band', 'Resistance band'], ['dumbbell', 'Dumbbell'], ['backpack', 'Backpack']];
const GENDERS: [Gender, string][] = [['man', 'Man'], ['woman', 'Woman'], ['unsaid', 'Rather not say']];
const EXPERIENCE = ['Never really trained', 'Tried it a few times', 'Train now and then', 'Train most weeks', 'Train hard every week'];
const ANCHORS = ['wake up', 'brush my teeth', 'get home', 'finish homework', 'finish work', 'have dinner'];
/** finishes the words "I want to" */
const WHYS = ['feel strong', 'look more athletic', 'stand up straight', 'be better at my sport', 'have more energy', 'prove I can'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** the statue acts out the last thing you tapped */
const GOAL_POSE: Record<Goal, Shot> = {
  strength: { pose: 'flex', yaw: 12 }, muscle: { pose: 'flex', yaw: 24, muscles: { chest: 1, shoulders: 1, biceps: 1, abs: 1, quads: 1 } }, posture: { pose: 'proud', yaw: 30 },
  stamina: { pose: 'run', yaw: 62, pitch: 4, speed: 1 }, energy: { pose: 'squatJump', yaw: 40 }, presence: { pose: 'proud', yaw: 6, muscles: { shoulders: 1, neck: 0.8, lats: 1, upperBack: 1 } },
};
const GEAR_POSE: Record<Equipment, AnimKey> = { chair: 'dipChair', table: 'rowTable', wall: 'wallSit', bar: 'pullup', band: 'towelCurl', dumbbell: 'towelCurl', backpack: 'rowBackpack' };
const KINDS: AnimKey[] = ['pushupWall', 'pushupKnee', 'pushup'];

const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** A test is a best effort, so it is left out by the same pain rules as in the muscle check. */
function fine(d: Draft) {
  const now = Date.now(), pain = painDetail({ ...toProfile(d, now), sore: [] }, now);
  return (id: string) => permitted(EX[id]!, pain, d.equipment);
}
const PUSHUP = { wall: 'pushup-wall', knee: 'pushup-knee', full: 'pushup' } as const;

const TESTS = {
  pushups: { key: 'pushups', ex: 'pushup', title: 'Now push-ups', sub: 'As many as you can with good form. Stop when it gets shaky.', start: 5, unit: 'reps' },
  squats: { key: 'squats', ex: 'squat', title: 'How many squats?', sub: 'In one go, sitting back and standing all the way up.', start: 15, unit: 'reps' },
  plank: { key: 'plankSec', ex: 'plank', title: 'How long can you plank?', sub: 'On your forearms, body in one straight line.', start: 30, unit: 'seconds' },
  pullups: { key: 'pullups', ex: 'pullup', title: 'Any pull-ups?', sub: 'From straight arms until your chin is over the bar. Zero is a fine start.', start: 0, unit: 'reps' },
  hang: { key: 'hangSec', ex: 'hang', title: 'How long can you hang?', sub: 'Just hold the bar with straight arms.', start: 15, unit: 'seconds' },
} as const;

const stepsFor = (d: Draft) => {
  const ok = fine(d);
  // once "it hurts" has ended the testing, only the answers already given stay on the list
  const ask = (step: keyof typeof TESTS, ex: string) => (ok(ex) && (!d.noTests || d[TESTS[step].key] !== undefined) ? [step] : []);
  return [
    'welcome', 'name', 'gender', 'height', 'weight', 'goals', 'gear', 'sore', ...d.sore.map((s) => `pain:${s}`), 'doctor', 'posture',
    ...ask('pushups', 'pushup-wall'), ...ask('squats', 'squat'), ...ask('plank', 'plank'),
    ...(d.equipment.includes('bar') ? [...ask('pullups', 'pullup'), ...ask('hang', 'hang')] : []),
    'experience', 'jog', 'time', 'anchor', 'why', 'reveal',
  ];
};

/** "It hurts" during a test: the answers it changes, and the screen to be on afterwards. */
function hurtDraft(d: Draft, h: Exclude<Hurt, { what: 'burn' }>): Partial<Draft> {
  let change: Partial<Draft> = { noTests: true };
  if (h.what !== 'emergency') {
    // the same rule as everywhere else: a mild note never wipes out a serious one
    const now = Date.now(), old = d.pain[h.spot];
    const kept = addPain(answered(old) ? [{ spot: h.spot, ...old, t: now }] : [], { spot: h.spot, kind: h.what, level: h.level, t: now }).at(-1)!;
    change = {
      sore: d.sore.includes(h.spot) ? d.sore : [...d.sore, h.spot], noPain: false,
      pain: { ...d.pain, [h.spot]: { kind: kept.kind, level: kept.level } }, noTests: d.noTests || !!h.end,
    };
  }
  // a mild ache stays on this test; anything worse, or a test that is now off the list, moves on
  const was = stepsFor(d), now = stepsFor({ ...d, ...change });
  const mild = h.what !== 'emergency' && isDull(h.what) && h.level < 3;
  const step = mild && now.includes(d.step) ? d.step : was.slice(was.indexOf(d.step) + 1).find((s) => now.includes(s))!;
  return { ...change, step };
}

type Nav = { d: Draft; set: (p: Partial<Draft>) => void; done: number; total: number; back?: () => void; next: () => void };

function Test({ id, d, set, next, done, total, back }: Nav & { id: keyof typeof TESTS }) {
  // a push-up picked before a spot was marked as hurt is asked again
  const ok = fine(d), kind = d.pushupKind && ok(PUSHUP[d.pushupKind]) ? d.pushupKind : null;
  const [k, setK] = useState(1);
  useEffect(() => { if (id !== 'pushups' || kind) return; const t = setInterval(() => setK((n) => (n + 1) % 3), 2600); return () => clearInterval(t); }, [id, kind]);

  if (id === 'pushups' && !kind) {
    return (
      <Frame done={done} total={total} back={back} title={<>Which <span style={{ whiteSpace: 'nowrap' }}>push-up</span> can you do?</>} sub="Pick the hardest one you can do once." scene={{ pose: KINDS[k]!, spin: true }}
        footer={<Btn kind="bare" onClick={() => { set({ pushups: null }); next(); }}>Not sure</Btn>}>
        <div className="stack">
          <Choice title="Against a wall" detail="Standing, hands on the wall" onClick={() => set({ pushupKind: 'wall' })} />
          {ok('pushup-knee') && <Choice title="On my knees" detail="Knees down, chest to the floor" onClick={() => set({ pushupKind: 'knee' })} />}
          {ok('pushup') && <Choice title="Full push-up" detail="On your toes, chest to the floor" onClick={() => set({ pushupKind: 'full' })} />}
        </div>
      </Frame>
    );
  }
  const exId = id === 'pushups' ? PUSHUP[kind!] : TESTS[id].ex;
  // a new screen for each move, so nothing typed or counted for one is offered for another
  return <Ask key={exId} id={id} kind={kind} d={d} set={set} next={next} done={done} total={total} back={back} />;
}

function Ask({ id, kind, d, set, next, done, total, back }: Nav & { id: keyof typeof TESTS; kind: Draft['pushupKind'] }) {
  const t = TESTS[id];
  const exercise = EX[id === 'pushups' ? PUSHUP[kind!] : t.ex];
  const push = id === 'pushups';
  const test = useTest({
    exercise, value: push && d.pushupsFor && d.pushupsFor !== kind ? undefined : d[t.key], start: t.start, unit: t.unit,
    onSave: (v) => { set({ [t.key]: v, ...(push ? { pushupsFor: kind! } : {}) }); next(); },
    onHurt: (h) => { if (h.what !== 'burn') set(hurtDraft(d, h)); },
  });
  if (test.overlay) return test.overlay;
  return (
    <Frame done={done} total={total} back={push ? () => set({ pushupKind: null }) : back} title={push ? exercise.name + 's' : t.title} sub={t.sub} footer={test.footer} again={test.big !== undefined}
      big={test.big} scene={{ pose: exercise.anim, muscles: exercise.muscles, spin: true }}>
      {test.body}
    </Frame>
  );
}

export default function Onboarding() {
  const [d, set] = useDraft();
  const status = useAuth((s) => s.status);
  const steps = stepsFor(d);
  // nothing is asked before the tick, whatever step was saved
  const i = d.ok13 ? Math.max(0, steps.indexOf(d.step)) : 0;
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
        <Frame {...frame} big={0} scene={{ pose: 'flex', yaw: 12, spin: true }} title={<>You start as clay.<br />You end as gold.</>} sub="15 minutes a day, a coach that sees your form, a plan that bends to your day."
          footer={<>
            <button type="button" role="checkbox" aria-checked={d.ok13} className="choice ob-tick" onClick={() => { sfx('tap'); buzz('light'); set({ ok13: !d.ok13 }); }}>
              <i aria-hidden>{d.ok13 && <Icon name="check" size={20} />}</i>
              <span className="h3">I'm 13 or older, or a parent is with me</span>
            </button>
            <Btn size="lg" block silent disabled={!d.ok13} onClick={() => { unlockAudio(); next(); }}>Start</Btn>
            {status !== 'off' && <Btn kind="bare" onClick={() => useAuth.getState().ask(true)}>I already have an account</Btn>}
          </>} />
      );
    case 'name':
      return (
        <Frame {...frame} big={d.name.trim().toUpperCase()} scene={{ pose: d.name.trim().length > 1 ? 'flex' : 'wave', yaw: 8 }} title="What should I call you?" footer={go('Continue', !d.name.trim())}>
          <input className="field" aria-label="Your name" placeholder="Your name" autoFocus maxLength={30} autoComplete="given-name" enterKeyHint="next"
            value={d.name} onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && d.name.trim()) next(); }} />
        </Frame>
      );
    case 'gender':
      return (
        <Frame {...frame} title="Which one are you?" sub="It helps me shape your plan." scene={{ pose: 'stand', yaw: 16, spin: true }} footer={d.gender ? go() : undefined}>
          <div className="stack">
            {GENDERS.map(([g, label]) => (
              <Choice key={g} title={label} on={d.gender === g} onClick={() => { set({ gender: g, step: steps[i + 1] }); buzz('medium'); }} />
            ))}
          </div>
        </Frame>
      );
    case 'height':
      return <HeightStep key={step} d={d} set={set} next={next} frame={frame} />;
    case 'weight':
      return <WeightStep key={step} d={d} set={set} next={next} frame={frame} />;
    case 'goals':
      return (
        <Frame {...frame} title="What do you want?" sub="Pick up to 3." footer={go('Continue', !d.goals.length)} scene={{ spin: true, ...(d.goals.length ? GOAL_POSE[d.goals.at(-1)!] : { pose: 'stand', yaw: 16 } as Shot) }}>
          <div className="ob-grid">
            {GOALS.map(([g, label]) => (
              <Choice key={g} title={label} on={d.goals.includes(g)} onClick={() => { if (d.goals.includes(g) || d.goals.length < 3) set({ goals: flip(d.goals, g) }); }} />
            ))}
          </div>
        </Frame>
      );
    case 'gear':
      return (
        <Frame {...frame} title="What is around you?" sub="Tap what you can use. Nothing is fine too, your body is enough." footer={go(d.equipment.length ? 'Continue' : 'Continue with just me')} scene={{ pose: d.equipment.length ? GEAR_POSE[d.equipment.at(-1)!] : 'pushup', spin: true }}>
          <div className="ob-chips">
            {GEAR.map(([e, label]) => <Chip key={e} on={d.equipment.includes(e)} onClick={() => set({ equipment: flip(d.equipment, e) })}>{label}</Chip>)}
          </div>
        </Frame>
      );
    case 'sore':
      return (
        <Frame {...frame} title="Does anything hurt?" sub="Tap the spots. Next I ask what each one is like." footer={go('Continue', !d.sore.length && !d.noPain)}
          scene={{ pose: d.noPain ? 'proud' : 'stand', yaw: d.sore.length ? SPOT_LOOK[d.sore.at(-1)!][1] : 10, muscles: Object.fromEntries(d.sore.map((s) => [SPOT_LOOK[s][0], 1])), spin: true }}>
          <div className="ob-chips">
            <Chip on={d.noPain} onClick={() => set({ noPain: !d.noPain, sore: [] })}>Nothing hurts</Chip>
            {SPOTS.map(([s, label]) => <Chip key={s} on={d.sore.includes(s)} onClick={() => set({ sore: flip(d.sore, s), noPain: false })}>{label}</Chip>)}
          </div>
        </Frame>
      );
    case 'doctor':
      return (
        <Frame {...frame} title="Has a doctor told you to avoid any exercise?" sub="Surgery on your back or a joint counts too." scene={{ pose: 'stand', yaw: 16, spin: true }} footer={d.doctor !== null ? go() : undefined}>
          <div className="ob-grid">
            <Choice title="No" on={d.doctor === false} onClick={() => { set({ doctor: false, step: steps[i + 1] }); buzz('medium'); }} />
            <Choice title="Yes" on={d.doctor === true} onClick={() => set({ doctor: true })} />
          </div>
          <p className="small" role="status">{d.doctor ? 'Do what they told you, even if I suggest something else.' : 'Heart condition? Ask a doctor before you start.'}</p>
        </Frame>
      );
    case 'posture': {
      const last = POSTURE.find(([id]) => id === d.posture.at(-1));
      return (
        <Frame {...frame} tight title="Anything off about how you stand or sit?" sub="Tap all that fit. A camera cannot see a twisted pelvis, so your word counts."
          footer={go('Continue', !d.posture.length && !d.noPosture)}
          scene={{ pose: d.noPosture ? 'proud' : 'stand', yaw: last?.[3] ?? 40, muscles: Object.fromEntries(POSTURE.filter(([id]) => d.posture.includes(id)).flatMap(([, , m]) => m.map((x) => [x, 1]))), spin: true }}>
          <div className="ob-chips">
            <Chip on={d.noPosture} onClick={() => set({ noPosture: !d.noPosture, posture: [] })}>Nothing</Chip>
            {POSTURE.map(([id, label]) => <Chip key={id} on={d.posture.includes(id)} onClick={() => set({ posture: flip(d.posture, id), noPosture: false })}>{label}</Chip>)}
          </div>
        </Frame>
      );
    }
    case 'pushups': case 'squats': case 'plank': case 'pullups': case 'hang':
      return <Test key={step} id={step} {...nav} />;
    case 'experience':
      return (
        <Frame {...frame} tight title="Have you trained before?" footer={d.experience !== null ? go() : undefined} scene={{ pose: 'thinker', yaw: -30, spin: true }}>
          <div className="stack">
            {EXPERIENCE.map((label, n) => (
              <Choice key={label} title={label} on={d.experience === n} onClick={() => { set({ experience: n as 0 | 1 | 2 | 3 | 4, step: steps[i + 1] }); buzz('medium'); }} />
            ))}
          </div>
        </Frame>
      );
    case 'jog':
      return (
        <Frame {...frame} scene={{ pose: d.jogMin > 0 ? 'run' : 'walk', yaw: 62, pitch: 4, speed: 1 }} big={d.jogMin} title="How long can you jog?" sub="An easy pace, without stopping. A guess is fine. Zero is fine." footer={go()}>
          <div className="ob-dial"><Stepper label="Jogging minutes" value={d.jogMin} max={120} unit={d.jogMin === 1 ? 'minute' : 'minutes'} onChange={(jogMin) => set({ jogMin })} /></div>
        </Frame>
      );
    case 'time': {
      const rest = 7 - d.days, week = d.minutes * d.days;
      return (
        <Frame {...frame} big={d.minutes} scene={{ pose: 'squat', spin: true, muscles: { quads: 1, glutes: 1 } }} title="How much time do you have?" footer={go()}>
          <div>
            <p className="h3">{d.minutes} minutes a day</p>
            <Slider label="Minutes a day" value={d.minutes} min={3} max={60} onChange={(minutes) => set({ minutes })} />
          </div>
          <div className="ob-days" role="radiogroup" aria-label="Days a week">
            {[2, 3, 4, 5, 6, 7].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={d.days === n} aria-label={`${n} days a week`} className="chip num" onClick={() => { sfx('tick'); buzz('light'); set({ days: n }); }}>{n}</button>
            ))}
          </div>
          <p className="small" aria-live="polite">
            {d.days} days a week is about {Math.round((week * 52) / 60)} hours of training in a year. {rest ? 'On rest days your muscle gets built.' : 'I will keep some days light.'}
          </p>
        </Frame>
      );
    }
    case 'anchor': {
      const anchor = d.ownAnchor.trim() || d.anchor;
      return (
        <Frame {...frame} tight title={anchor ? `After I ${anchor}, I train.` : 'After I ..., I train.'} sub="Pick the moment and you are far more likely to do it." footer={go('Continue', !anchor)} scene={{ pose: anchor ? 'proud' : 'thinker', yaw: anchor ? 14 : -30, spin: true }}>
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
        <Frame {...frame} tight title="Why now? I want to" sub="I will remind you of this on the hard days." footer={go('Show my start', !d.whys.length && !d.whyText.trim())} scene={{ pose: d.whys.length ? 'flex' : 'thinker', yaw: d.whys.length ? 10 : -30, spin: true }}>
          <div className="ob-chips">
            {WHYS.map((w) => { const full = `I want to ${w}`; return <Chip key={w} on={d.whys.includes(full)} onClick={() => set({ whys: flip(d.whys, full) })}>{cap(w)}</Chip>; })}
          </div>
          <textarea className="field" aria-label="Why now, in your own words" placeholder="Or in your own words" rows={2} maxLength={200} style={{ paddingTop: 15, resize: 'none', borderRadius: 34 }}
            value={d.whyText} onChange={(e) => set({ whyText: e.target.value })} />
        </Frame>
      );
    case 'reveal':
      return <Reveal draft={d} asked={steps} total={total} back={back!} />;
    default: {
      // one screen for each spot that was tapped
      const spot = step!.slice('pain:'.length) as SoreSpot, value = d.pain[spot] ?? {};
      return (
        <Frame key={step} {...frame} tight title={`Your ${SPOT_NAME[spot].toLowerCase()}. What is it like?`}
          footer={go('Continue', !answered(value))} scene={{ pose: 'stand', yaw: SPOT_LOOK[spot][1], muscles: { [SPOT_LOOK[spot][0]]: 1 }, spin: true }}>
          <PainPicker spot={spot} value={value} onChange={(v) => set({ pain: { ...d.pain, [spot]: v } })}
            /* picking "how much" is the last tap, so it moves on by itself */
            onLevel={value.kind && isDull(value.kind) ? next : undefined} />
        </Frame>
      );
    }
  }
}
