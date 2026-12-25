import { useState } from 'react';
import { useApp } from '../../../store/store';
import type { Profile, SoreSpot } from '../../../types';
import { Btn, Chip, Sheet, Toggle, toast } from '../../components/kit';
import { KIND_NAME, LEVEL_NAME, POSTURE, PainPicker, SPOTS, SPOT_NAME, answered, isDull, type PainAnswer } from '../onboarding/pain';

/** What hurts, and how you stand. Both change what the plan does. */
export default function Aches({ profile }: { profile: Profile }) {
  const updateProfile = useApp((s) => s.updateProfile);
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<SoreSpot | null>(null);
  const [answer, setAnswer] = useState<PainAnswer>({});
  const pain = profile.pain ?? [], posture = profile.posture ?? [];
  // spots from older saves have no kind: they are simply left alone
  const rows = [
    ...pain.map((p) => ({ spot: p.spot, detail: isDull(p.kind) ? `${KIND_NAME[p.kind]}, ${LEVEL_NAME[p.level].toLowerCase()}` : KIND_NAME[p.kind], nerve: p.kind === 'nerve' })),
    ...profile.sore.filter((s) => !pain.some((p) => p.spot === s)).map((s) => ({ spot: s, detail: 'Left alone', nerve: false })),
  ];
  const gone = (s: SoreSpot) => { useApp.getState().clearPain(s); updateProfile({ sore: profile.sore.filter((x) => x !== s) }); };
  const close = () => { setOpen(false); setSpot(null); setAnswer({}); };
  const save = () => {
    if (!spot || !answered(answer)) return;
    updateProfile({ sore: profile.sore.filter((x) => x !== spot) });
    // the store also reworks what is left of a lesson that is under way
    useApp.getState().reportPain({ spot, kind: answer.kind, level: answer.level });
    // a serious note is not wiped by a milder one, so say so instead of looking as if it saved
    const kept = useApp.getState().profile?.pain?.find((p) => p.spot === spot);
    if (kept && kept.kind !== answer.kind) toast(`Still listed: ${KIND_NAME[kept.kind]}. ${kept.kind === 'nerve' ? 'It stays until a doctor clears it.' : "If that has passed, tap It's gone first."}`);
    close();
  };

  return (
    <>
      <section className="stack">
        <h2 className="cast h2">Aches and pains</h2>
        {rows.length ? (
          <ul className="lines">
            {rows.map((r) => (
              <li key={r.spot} className="row" style={{ padding: '12px 0' }}>
                <span className="grow"><span className="h3" style={{ display: 'block' }}>{SPOT_NAME[r.spot]}</span><span className="small dim">{r.detail}</span></span>
                {/* tingling is not something that just wears off */}
                <Btn kind="soft" size="sm" aria-label={`${SPOT_NAME[r.spot]}: ${r.nerve ? 'a doctor cleared it' : "it's gone"}`} onClick={() => gone(r.spot)}>{r.nerve ? 'Doctor cleared it' : "It's gone"}</Btn>
              </li>
            ))}
          </ul>
        ) : <p>Nothing on the list.</p>}
        <Btn kind="soft" block onClick={() => setOpen(true)}>Something hurts</Btn>
        {profile.neckClear === false && <p className="small">Neck moves are off. Do the muscle check again if that has changed.</p>}
        <Toggle on={!!profile.doctorSaid} onChange={(doctorSaid) => updateProfile({ doctorSaid })} title="Doctor's advice" detail="A doctor told me to avoid some exercise" />
      </section>

      <section className="stack">
        <h2 className="cast h2">How you stand</h2>
        <div className="yu-chips">
          {POSTURE.map(([id, l]) => <Chip key={id} on={posture.includes(id)} onClick={() => updateProfile({ posture: posture.includes(id) ? posture.filter((x) => x !== id) : [...posture, id] })}>{l}</Chip>)}
        </div>
        <span className="small dim">A camera cannot see a twisted pelvis, so your word counts.</span>
      </section>

      <Sheet open={open} onClose={close} title="What hurts?">
        <div className="yu-chips">
          {SPOTS.map(([s, l]) => <Chip key={s} on={spot === s} onClick={() => { setSpot(s); setAnswer({}); }}>{l}</Chip>)}
        </div>
        {spot && <PainPicker spot={spot} value={answer} onChange={setAnswer} />}
        <Btn size="lg" block disabled={!spot || !answered(answer)} onClick={save}>Save</Btn>
      </Sheet>
    </>
  );
}
