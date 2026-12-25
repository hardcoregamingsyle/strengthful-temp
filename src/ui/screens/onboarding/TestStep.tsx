import { useState } from 'react';
import type { Exercise } from '../../../types';
import { Btn, Stepper } from '../../components/kit';
import CoachCamera from '../workout/CoachCamera';

/** One fitness test: count with the camera, type a number you know, or leave it out. */
export function useTest({ exercise, value, start, unit, onSave, skip = 'Not sure' }: {
  exercise: Exercise; value: number | null | undefined; start: number; unit: string; onSave: (v: number | null) => void; skip?: string;
}) {
  const [camera, setCamera] = useState(false);
  const [typing, setTyping] = useState(value != null);
  const [counted, setCounted] = useState(false);
  const [n, setN] = useState(value ?? start);

  const overlay = camera ? (
    <CoachCamera exercise={exercise} target={null} onCancel={() => setCamera(false)}
      onDone={(r) => { setCamera(false); setN(Math.round(r.done)); setCounted(true); setTyping(true); }} />
  ) : null;

  const body = typing ? (
    <div className="stack">
      {counted && <p className="h3" role="status">Counted. Fix the number if it is off.</p>}
      <div className="ob-dial"><Stepper label={exercise.name} value={n} onChange={setN} max={600} step={unit === 'seconds' ? 5 : 1} unit={n === 1 ? unit.slice(0, -1) : unit} /></div>
    </div>
  ) : null;

  const footer = (
    <>
      {typing
        ? <Btn size="lg" block onClick={() => onSave(n)}>Save {n} {unit === 'seconds' ? 'seconds' : n === 1 ? 'rep' : 'reps'}</Btn>
        : <>
          {exercise.camera && <Btn size="lg" block onClick={() => setCamera(true)}>Count me with the camera</Btn>}
          <Btn kind="soft" block onClick={() => setTyping(true)}>I know my number</Btn>
        </>}
      <div className="row between">
        {typing && exercise.camera ? <Btn kind="bare" onClick={() => setCamera(true)}>Use the camera</Btn> : <span />}
        <Btn kind="bare" onClick={() => onSave(null)}>{skip}</Btn>
      </div>
    </>
  );
  return { overlay, body, footer, big: typing ? n : undefined };
}
