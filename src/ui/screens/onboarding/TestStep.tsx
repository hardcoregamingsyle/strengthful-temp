import { useState } from 'react';
import type { Exercise } from '../../../types';
import { Btn, Stepper } from '../../components/kit';
import CoachCamera from '../workout/CoachCamera';
import HurtSheet, { type Hurt } from '../workout/Hurt';

/**
 * One fitness test: count with the camera, type a number you know, or leave it out.
 * `checked` is true only when the camera counted and the number was not raised by hand afterwards.
 * "It hurts" is handled here: left to itself the camera would only write it into a finished profile,
 * which there is none of during sign-up, and the list of tests would never hear of it.
 */
export function useTest({ exercise, value, checked = false, start, unit, max = 600, onSave, onHurt, skip = 'Not sure' }: {
  exercise: Exercise; value: number | null | undefined; checked?: boolean; start: number; unit: string; max?: number;
  onSave: (v: number | null, checked: boolean) => void; onHurt: (h: Hurt) => void; skip?: string;
}) {
  const [camera, setCamera] = useState(false);
  const [hurting, setHurting] = useState(false);
  const [typing, setTyping] = useState(value != null);
  /* what the camera counted; a saved checked number is what it counted last time */
  const [seen, setSeen] = useState(checked && value != null ? value : null);
  const [n, setN] = useState(value ?? start);

  const overlay = camera ? (
    <CoachCamera exercise={exercise} target={null} onCancel={() => setCamera(false)}
      headline={unit === 'seconds' ? 'Hold as long as you can' : undefined}
      onHurt={() => { setCamera(false); setHurting(true); }}
      onDone={(r) => { const got = Math.round(r.done); setCamera(false); setN(got); setSeen(got); setTyping(true); }} />
  ) : hurting ? (
    <HurtSheet exercise={exercise} onClose={() => setHurting(false)} onPick={(h) => { setHurting(false); onHurt(h); }} />
  ) : null;

  const body = typing ? (
    <div className="stack">
      {seen !== null && <p className="h3" role="status">{n > seen ? `The camera counted ${seen}. A higher number counts as your word.` : 'Counted. Fix the number if it is off.'}</p>}
      <div className="ob-dial"><Stepper label={exercise.name} value={n} onChange={setN} max={max} step={unit === 'seconds' ? 5 : 1} unit={n === 1 ? unit.slice(0, -1) : unit} /></div>
    </div>
  ) : null;

  const footer = (
    <>
      {typing
        ? <Btn size="lg" block onClick={() => onSave(n, seen !== null && n <= seen)}>Save {n} {unit === 'seconds' ? 'seconds' : n === 1 ? 'rep' : 'reps'}</Btn>
        : <>
          {exercise.camera && <Btn size="lg" block onClick={() => setCamera(true)}>Count with the camera</Btn>}
          <Btn kind="soft" block onClick={() => setTyping(true)}>I know my number</Btn>
        </>}
      <div className="row between">
        {typing && exercise.camera ? <Btn kind="bare" onClick={() => setCamera(true)}>Use the camera</Btn> : <span />}
        <Btn kind="bare" onClick={() => onSave(null, false)}>{skip}</Btn>
      </div>
    </>
  );
  return { overlay, body, footer, big: typing ? n : undefined };
}
