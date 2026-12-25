/** "It hurts", in the middle of a set: what kind of pain, then where, and how much only for a dull ache. */
import { useState } from 'react';
import type { Exercise, Muscle, PainKind, PainNote, SoreSpot } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, Chip, Choice, Segmented, Sheet } from '../../components/kit';
import { buzz } from '../../fx/haptics';
import { SPOTS } from '../onboarding/pain';

export type Hurt =
  /** ordinary burn: eases that muscle for a day or two, removes nothing */
  | { what: 'burn'; spot: SoreSpot }
  /** chest, dizzy, breathing: there is no spot to save, the session just ends */
  | { what: 'emergency' }
  | { what: Exclude<PainKind, 'burn'>; spot: SoreSpot; level: PainNote['level']; end?: boolean };

const BY_MUSCLE: Record<Muscle, SoreSpot> = {
  neck: 'neck', chest: 'shoulder', shoulders: 'shoulder', lats: 'shoulder', triceps: 'elbow', biceps: 'elbow', forearms: 'wrist', upperBack: 'upperBack',
  lowerBack: 'lowerBack', abs: 'lowerBack', obliques: 'lowerBack', glutes: 'hip', quads: 'knee', hamstrings: 'knee', calves: 'ankle', heart: 'knee',
};

/** The most likely sore place for this move, offered first. */
export function spotFor(ex: Exercise): SoreSpot {
  const main = (Object.entries(ex.muscles) as [Muscle, number][]).sort((a, b) => b[1] - a[1])[0]?.[0];
  const own = main ? BY_MUSCLE[main] : undefined;
  return own && ex.avoidIf?.includes(own) ? own : ex.avoidIf?.[0] ?? own ?? 'lowerBack';
}

/** Saves the report, which also reworks what is left of a lesson. A chest pain is not an ache. */
export function tellCoach(h: Hurt) {
  if (h.what !== 'emergency') useApp.getState().reportPain({ spot: h.spot, kind: h.what, level: h.what === 'burn' ? 1 : h.level });
}

type Screen = 'what' | 'ache' | 'sharp' | 'injury' | 'nerve' | 'emergency';
const TITLE: Record<Screen, string> = {
  what: 'What is it?', ache: 'Dull ache', sharp: 'Sharp or catching', injury: 'Stop there', nerve: 'Stop that move', emergency: 'Tell someone near you now',
};

export default function HurtSheet({ exercise, onPick, onClose }: { exercise: Exercise; onPick: (h: Hurt) => void; onClose: () => void }) {
  const [screen, setScreen] = useState<Screen>('what');
  const [spot, setSpot] = useState<SoreSpot>(() => spotFor(exercise));
  const [dull, setDull] = useState<'stiff' | 'nagging'>('stiff');
  const open = (s: Screen) => { buzz('light'); setScreen(s); };
  // once the chest was mentioned there is no carrying on, however the sheet is shut
  const close = () => (screen === 'emergency' ? onPick({ what: 'emergency' }) : screen === 'what' ? onClose() : setScreen('what'));

  const where = (
    <div>
      <p className="h3" style={{ marginBottom: 8 }}>Where?</p>
      <div className="row wrap" role="group" aria-label="Where it hurts" style={{ gap: 8 }}>
        {SPOTS.map(([id, label]) => <Chip key={id} on={spot === id} onClick={() => setSpot(id)}>{label}</Chip>)}
      </div>
    </div>
  );

  return (
    <Sheet open onClose={close} title={TITLE[screen]}>
      {screen === 'what' && (
        <div className="stack" style={{ gap: 8 }}>
          <Choice title="Muscle burn" detail="Hot and tired. Eases when you stop" onClick={() => onPick({ what: 'burn', spot: spotFor(exercise) })} />
          <Choice title="Dull ache" detail="Stiff, or an old nag" onClick={() => open('ache')} />
          <Choice title="Sharp or catching" detail="A stab, or something catches" onClick={() => open('sharp')} />
          <Choice title="Popped, twisted or knocked" detail="Something just happened" onClick={() => open('injury')} />
          <Choice title="Numb, tingly or shooting" detail="Pins and needles, or pain that runs" onClick={() => open('nerve')} />
          <Choice title="Chest, dizzy or can't breathe" detail="Or you feel faint" onClick={() => open('emergency')} />
        </div>
      )}

      {screen === 'ache' && (
        <>
          {where}
          <Segmented label="What it is like" value={dull} onChange={setDull} options={[{ value: 'stiff', label: 'Stiff from sitting' }, { value: 'nagging', label: 'Keeps coming back' }]} />
          {dull === 'nagging' && <p className="small">Going on for {spot === 'shoulder' ? '2 weeks' : 'a few weeks'} or more? See a doctor or a physio.</p>}
          <div>
            <p className="h3" style={{ marginBottom: 8 }}>How much?</p>
            <div className="row" style={{ gap: 8 }}>
              {([[1, 'A little'], [2, 'Medium'], [3, 'A lot']] as const).map(([level, label]) => (
                <Btn key={level} kind="soft" size="lg" block style={{ padding: '0 6px', fontSize: 18 }} onClick={() => onPick({ what: dull, spot, level })}>{label}</Btn>
              ))}
            </div>
          </div>
        </>
      )}

      {screen === 'sharp' && (
        <>
          {where}
          <p>No more of this today. I will also leave out other moves that load that spot.</p>
          <p className="small">Still there in 2 weeks? See a doctor or a physio.</p>
          <Btn size="lg" block onClick={() => onPick({ what: 'sharp', spot, level: 3 })}>Stop this move</Btn>
        </>
      )}

      {screen === 'injury' && (
        <>
          {where}
          <div className="panel stack" style={{ gap: 8 }}>
            <p className="h3">Call your emergency number if you heard a crack, or it is the wrong shape, numb, blue or cold.</p>
            <p className="small">The same after a hit to the head or a hard fall. Cannot put weight on it, or it swells badly? Get it seen today.</p>
            <p className="small">Tell a doctor or someone you trust, and rest it.</p>
          </div>
          <Btn size="lg" block onClick={() => onPick({ what: 'injury', spot, level: 3, end: true })}>End the session</Btn>
        </>
      )}

      {screen === 'nerve' && (
        <>
          {where}
          <div className="panel stack" style={{ gap: 8 }}>
            <p className="h3">A doctor needs to check numb, tingling or shooting pain.</p>
            <p className="small">Both legs, numb between the legs, or new bladder or bowel trouble: call your emergency number now.</p>
          </div>
          <Btn size="lg" block onClick={() => onPick({ what: 'nerve', spot, level: 3 })}>Carry on without it</Btn>
          <Btn kind="soft" size="lg" block onClick={() => onPick({ what: 'nerve', spot, level: 3, end: true })}>End the session</Btn>
        </>
      )}

      {screen === 'emergency' && (
        <>
          <p className="h3">Chest pain, fainting, or trouble breathing: call your emergency number.</p>
          <p>Do not exercise again until a doctor says it is all right.</p>
          <Btn size="lg" block onClick={() => onPick({ what: 'emergency' })}>End the session</Btn>
        </>
      )}
    </Sheet>
  );
}
