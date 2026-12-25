/** "Getting to know you": the muscle-by-muscle check after sign-up. App shows it until finishAssessment. */
import { useEffect, useMemo, useState } from 'react';
import type { Exercise, Muscle, PostureScan } from '../../types';
import * as engine from '../../engine';
import { painDetail, permitted } from '../../engine/spots';
import { EX } from '../../data/exercises';
import { useApp } from '../../store/store';
import { Btn, toast } from '../components/kit';
import { MUSCLE_LABEL } from '../figure';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { Frame } from './onboarding/parts';
import { useTest } from './onboarding/TestStep';
import type { Hurt } from './workout/Hurt';
import { MuscleReveal } from './onboarding/MuscleReveal';
import { clearAssess, loadAssess, saveAssess, type AssessSave } from './onboarding/assessSave';
import { ScanCamera } from './Posture';

const PROGRESS = 'Muscle check progress';
const NECK = 'neck-test';

/** "chest, triceps and shoulders": the muscles a move says the most about */
function shows(e: Exercise) {
  const names = (Object.entries(e.muscles) as [Muscle, number][]).sort((a, b) => b[1] - a[1]).filter(([, v], i) => i === 0 || v >= 0.3).slice(0, 3).map(([m]) => MUSCLE_LABEL[m].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'body';
}

function Move({ exercise, value, checked, done, total, back, onAnswer, onHurt }: {
  exercise: Exercise; value: number | null | undefined; checked?: boolean; done: number; total: number; back: () => void; onAnswer: (v: number | null, checked: boolean) => void;
  onHurt: (h: Hurt) => void;
}) {
  const hold = exercise.mode === 'hold', neck = exercise.id === NECK;
  // a typed neck hold starts low, and nobody holds it past two minutes
  const test = useTest({ exercise, value, checked, start: neck ? 10 : exercise.base ?? (hold ? 20 : 8), max: neck ? 120 : undefined, unit: hold ? 'seconds' : 'reps', skip: 'Skip this one', onSave: onAnswer, onHurt });
  if (test.overlay) return test.overlay;
  return (
    <Frame done={done} total={total} back={back} label={PROGRESS} title={exercise.name} footer={test.footer} big={test.big} again={test.big !== undefined} scene={{ pose: exercise.anim, muscles: exercise.muscles, spin: true }}
      sub={neck ? 'Lie on your back, knees bent, hands on your tummy, no pillow.'
        : `${hold ? 'Hold it as long as you can with good form.' : 'As many good ones as you can.'}${exercise.unilateral ? ' Count one side.' : ''}`}>
      {test.body ?? (neck ? (
        <>
          <p>Tuck your chin, lift your head two fingers off the floor and hold. One real try.</p>
          <p className="small dim">Stop if your chin pokes up, your head drops or anything hurts. For the camera: phone on the floor, turned sideways, seeing you from the side.</p>
        </>
      ) : <p className="small dim">Shows me your {shows(exercise)}. Stop if anything hurts.</p>)}
    </Frame>
  );
}

/** Asked right before the head-lift. Stiffness from sitting is not on the list: it is no reason to leave a neck out. */
const NECK_STOPS = [
  'A fall, crash, whiplash or knock to the head lately',
  'Neck surgery or a broken neck, ever',
  'Sharp pain or a fresh injury in your neck',
  'Tingling, numbness or a weak arm or hand',
  'Dizzy or faint when you move your neck',
  'A doctor said: loose neck joints, weak bones, a stroke, or do not lie flat',
];

function NeckQuestions({ done, total, back, onAnswer }: { done: number; total: number; back: () => void; onAnswer: (clear: boolean) => void }) {
  return (
    <Frame tight done={done} total={total} back={back} label={PROGRESS} title="First, your neck" sub="A stiff neck from sitting is fine. Does any of these fit you?"
      scene={{ pose: 'stand', yaw: 40, muscles: { neck: 1 }, spin: true }}
      footer={<>
        <Btn size="lg" block onClick={() => onAnswer(true)}>None of these</Btn>
        <Btn kind="soft" block onClick={() => onAnswer(false)}>Yes, one does</Btn>
      </>}>
      <style>{`.as-stops{display:flex;flex-direction:column}.as-stops li{padding:9px 0;font-weight:640;line-height:1.25}.as-stops li+li{border-top:2px solid var(--line)}`}</style>
      <ul className="as-stops small">{NECK_STOPS.map((t) => <li key={t}>{t}</li>)}</ul>
    </Frame>
  );
}

/** What the camera can see of how someone stands. Offered once, after the moves. */
function PostureOffer({ total, back, onDone }: { total: number; back: () => void; onDone: () => void }) {
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<PostureScan | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [scanning]);
  if (scanning) return <ScanCamera onStop={() => setScanning(false)} onScan={(r) => { setScan(r); setScanning(false); }} />;
  const deg = Math.round(scan?.headForward ?? 0);
  return (
    <Frame done={total - 1} total={total} back={back} label={PROGRESS} big={scan ? scan.score : undefined} scene={{ pose: 'stand', yaw: 84, spin: true }}
      title={!scan ? 'Shall I look at how you stand?' : deg <= 8 ? 'Your head sits nicely over your shoulders' : `Your head sits ${deg} degrees forward`}
      sub={!scan ? 'From the side I can see how far your head pokes forward. I cannot see slouched shoulders or your hips.' : 'This is your mark. Scan again any time from the Body screen.'}
      footer={scan ? <Btn size="lg" block onClick={onDone}>Continue</Btn> : (
        <>
          <Btn size="lg" block onClick={() => setScanning(true)}>Scan me</Btn>
          <Btn kind="bare" onClick={onDone}>Skip the scan</Btn>
        </>
      )}>
      {!scan && <p className="small dim">Lean the phone upright at hip height, step back and turn sideways.</p>}
    </Frame>
  );
}

export default function Assess() {
  const profile = useApp((s) => s.profile)!;
  const [s, setS] = useState<AssessSave>(() => loadAssess(profile.createdAt));
  useEffect(() => saveAssess(s), [s]);
  // The list is fixed once the check has started, so the saved place still means the same move after a reload.
  // The head-lift is on it whatever was answered before: the questions right before it decide, every time.
  const tests = useMemo(() => s.ids?.flatMap((id) => (EX[id] ? [EX[id]!] : [])) ?? engine.assessmentTests({ ...profile, neckClear: true }), [s.ids, profile.createdAt]);
  // What hurts can change after that ("it hurts" during a move): what it now rules out is stepped over.
  const pain = painDetail(profile, Date.now());
  const open = (e: Exercise) => (e.id === NECK ? !pain.avoid.has('neck') : permitted(e, pain, profile.equipment));
  let at = s.at, last = tests.length - 1;
  while (at < tests.length && !open(tests[at]!)) at++;
  while (last >= 0 && !open(tests[last]!)) last--;
  // the move list can be shorter than when the place was saved, or empty
  const phase = s.phase === 'test' && at >= tests.length ? 'posture' : s.phase;
  const move = phase === 'test' ? tests[at] : undefined;
  const asking = move?.id === NECK && !(s.neckAsked && profile.neckClear);
  useEffect(() => { window.scrollTo(0, 0); }, [phase, at, asking]);

  const finish = () => { clearAssess(); useApp.getState().finishAssessment(); };
  // the bar never starts empty, and never starts full
  const n = tests.length, total = n + 2;
  const onward = (to: number): Pick<AssessSave, 'at' | 'phase'> => ({ at: to, phase: to < tests.length ? 'test' : 'posture' });
  const previous = () => {
    let to = at - 1;
    while (to >= 0 && !open(tests[to]!)) to--;
    setS(to >= 0 ? { ...s, at: to, phase: 'test' } : { ...s, phase: 'intro' });
  };

  const start = () => {
    const b = useApp.getState().brain;
    sfx('clank'); buzz('medium');
    setS({ ...s, neckAsked: false, ...onward(0), ids: s.ids ?? tests.map((t) => t.id), base: s.base ?? (b ? { ability: b.ability, muscles: b.muscles } : undefined) });
  };

  const answer = (id: string, v: number | null, checked: boolean) => {
    const before = s.done[id], was = !!s.checked?.[id], { brain, recordTest } = useApp.getState();
    // "skip" on a move that already has a number keeps the number
    const done = { ...s.done, [id]: v ?? before ?? null };
    const flags = v === null ? s.checked : { ...s.checked, [id]: checked };
    // the same answer again changes nothing. A different one starts over from before the check and replays every answer
    if (v !== null && (v !== before || checked !== was)) {
      if (before == null || !s.base || !brain) recordTest(id, v, checked);
      else {
        useApp.setState({ brain: { ...brain, ...s.base } });
        for (const t of tests) { const x = done[t.id]; if (x != null) recordTest(t.id, x, !!flags?.[t.id]); }
      }
    }
    if (v === null) { sfx('tick'); buzz('light'); }
    else { sfx('set'); buzz('success'); }
    setS({ ...s, done, checked: flags, ...onward(at + 1) });
  };

  /* "It hurts" from the camera. A burn or a mild ache stays on the move; anything worse leaves it. */
  const hurt = (id: string, h: Hurt) => {
    if (h.what === 'burn') return;
    if (h.what !== 'emergency') useApp.getState().reportPain({ spot: h.spot, kind: h.what, level: h.level });
    // a neck that hurt during its own check takes the neck moves off until it has been asked about again
    if (id === NECK && h.what !== 'stiff' && h.what !== 'nagging') useApp.getState().updateProfile({ neckClear: false });
    if (h.what === 'emergency' || h.end) setS({ ...s, phase: 'reveal' });
    else if (h.what === 'sharp' || h.what === 'nerve' || h.level >= 3) setS({ ...s, done: { ...s.done, [id]: s.done[id] ?? null }, ...onward(at + 1) });
  };

  const neckAnswer = (clear: boolean) => {
    useApp.getState().updateProfile({ neckClear: clear });
    buzz('medium');
    if (!clear) toast('No neck moves for now. Ask a doctor first.');
    setS({ ...s, neckAsked: true, ...(clear ? {} : { done: { ...s.done, [NECK]: s.done[NECK] ?? null }, ...onward(at + 1) }) });
  };

  if (asking) return <NeckQuestions done={at + 1} total={total} back={previous} onAnswer={neckAnswer} />;
  if (move) {
    return <Move key={move.id} exercise={move} value={s.done[move.id]} checked={s.checked?.[move.id]} done={at + 1} total={total}
      // back from the head-lift goes to its questions, not past them
      back={move.id === NECK ? () => setS({ ...s, neckAsked: false }) : previous} onAnswer={(v, checked) => answer(move.id, v, checked)}
      onHurt={(h) => hurt(move.id, h)} />;
  }
  if (phase === 'posture') {
    return <PostureOffer total={total} back={() => setS(last >= 0 ? { ...s, at: last, phase: 'test' } : { ...s, phase: 'intro' })} onDone={() => setS({ ...s, phase: 'reveal' })} />;
  }
  if (phase === 'reveal') return <MuscleReveal measured={Object.values(s.done).filter((v) => v !== null).length} onDone={finish} />;

  return (
    <Frame done={1} total={total} label={PROGRESS} title="Let me get to know you" big={n || undefined} scene={{ pose: 'wave', yaw: 8, spin: true }}
      sub={n ? `${n === 1 ? 'One quick move shows' : `${n} quick moves show`} me how strong your muscles are, and how long they last.` : 'See how strong each muscle is, and how long it lasts.'}
      footer={<>
        <Btn size="lg" block silent onClick={start}>{n ? "Let's go" : 'Show my muscles'}</Btn>
        <Btn kind="bare" onClick={finish}>Skip for now</Btn>
      </>}>
      {n > 0 && <p className="small dim">Count with the camera or type a number you know. Skip any move you like.</p>}
    </Frame>
  );
}
