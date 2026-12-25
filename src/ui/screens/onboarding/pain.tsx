/** "Where does it hurt, and what is it like?" plus the posture list. Sign-up and the You screen share these. */
import type { Muscle, PainKind, PainNote, PostureIssue, SoreSpot } from '../../../types';
import { Chip, Segmented } from '../../components/kit';
import { buzz } from '../../fx/haptics';

export const SPOTS: [SoreSpot, string][] = [['neck', 'Neck'], ['shoulder', 'Shoulder'], ['upperBack', 'Upper back'], ['lowerBack', 'Lower back'], ['elbow', 'Elbow'], ['wrist', 'Wrist'], ['hip', 'Hip'], ['knee', 'Knee'], ['ankle', 'Ankle']];
export const SPOT_NAME = Object.fromEntries(SPOTS) as Record<SoreSpot, string>;

/** what the statue paints when a spot hurts, and the side it turns to show it */
export const SPOT_LOOK: Record<SoreSpot, [Muscle, number]> = {
  neck: ['neck', 30], shoulder: ['shoulders', 35], upperBack: ['upperBack', 165], lowerBack: ['lowerBack', 160], elbow: ['forearms', 60],
  wrist: ['forearms', 25], hip: ['glutes', 120], knee: ['quads', 20], ankle: ['calves', 140],
};

export interface PainAnswer { kind?: PainKind; level?: PainNote['level'] }

/* muscle soreness from a workout is not asked about here: it is not there before the first workout */
const KINDS: [PainKind, string][] = [['stiff', 'Stiff from sitting'], ['nagging', 'Same ache that keeps coming back'], ['sharp', 'Sharp or catching'], ['injury', 'I just hurt it'], ['nerve', 'Tingly or numb']];
export const KIND_NAME: Record<PainKind, string> = { burn: 'Sore from a workout', ...(Object.fromEntries(KINDS) as Record<Exclude<PainKind, 'burn'>, string>) };
export const LEVEL_NAME: Record<PainNote['level'], string> = { 1: 'A little', 2: 'Medium', 3: 'A lot' };

/** only a dull ache is asked "how much": the others are left alone however bad they are */
export const isDull = (k: PainKind) => k === 'burn' || k === 'stiff' || k === 'nagging';
export const answered = (a: PainAnswer | undefined): a is Required<PainAnswer> => !!a?.kind && !!a.level;

/** A new kind keeps "how much" only between two dull ones. */
const pick = (old: PainAnswer, kind: PainKind): PainAnswer =>
  ({ kind, level: !isDull(kind) ? 3 : old.kind && isDull(old.kind) ? old.level : undefined });

function warning(kind: PainKind, spot: SoreSpot): string | null {
  const back = spot === 'neck' || spot === 'upperBack' || spot === 'lowerBack';
  if (kind === 'injury') return `Heard a crack, or is it the wrong shape, numb, blue or cold? Call your emergency number.${back ? ' After a hard fall or a knock to the head, see a doctor first.' : ''} Rest it for 2 or 3 days.`;
  if (kind === 'nerve') return 'See a doctor about this. Both legs, numb between the legs, or new bladder or bowel trouble: call your emergency number now. A hand or leg that fell asleep and woke up again does not count.';
  if (kind === 'sharp') return 'I will leave out moves that load it. Still there in 2 weeks? See a doctor or physio.';
  if (kind === 'nagging') return `Going on for ${spot === 'shoulder' ? '2 weeks' : 'a few weeks'} or more? See a doctor or physio.`;
  return null;
}

export function PainPicker({ spot, value, onChange, onLevel }: {
  spot: SoreSpot; value: PainAnswer; onChange: (v: PainAnswer) => void; onLevel?: () => void;
}) {
  const note = value.kind ? warning(value.kind, spot) : null;
  return (
    <>
      <div className="pn-chips" role="group" aria-label="What it is like">
        {KINDS.map(([k, label]) => <Chip key={k} on={value.kind === k} onClick={() => onChange(pick(value, k))}>{label}</Chip>)}
      </div>
      {value.kind && isDull(value.kind) && (
        <div className="slidein">
          <p className="h3" style={{ marginBottom: 8 }}>How much?</p>
          <Segmented label="How much" value={value.level ?? 0} options={([1, 2, 3] as const).map((v) => ({ value: v, label: LEVEL_NAME[v] }))}
            onChange={(v) => { buzz('medium'); onChange({ ...value, level: v as PainNote['level'] }); onLevel?.(); }} />
        </div>
      )}
      {note && <p className="panel small slidein" role="status" key={value.kind}>{note}</p>}
      <style>{`.pn-chips{display:flex;flex-wrap:wrap;gap:9px}.pn-chips .chip{white-space:normal;text-align:left;line-height:1.15;padding-block:8px}`}</style>
    </>
  );
}

/** label, what the statue paints, and the side it turns to show it */
export const POSTURE: [PostureIssue, string, Muscle[], number][] = [
  ['headForward', 'Head pokes forward', ['neck'], 84],
  ['roundShoulders', 'Slouched shoulders', ['upperBack', 'shoulders'], 130],
  ['hipsTipped', 'Hips tip forward', ['glutes', 'abs'], 76],
  ['hipsUneven', 'Hips twisted or uneven', ['glutes', 'obliques'], 10],
  ['lowBack', 'Lower back aches or slumps', ['lowerBack'], 165],
];
