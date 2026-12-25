/** Asked once on Android before the first automatic recording: what it does, and why there is a notification. */
import { Btn, Sheet } from '../../components/kit';
import { useApp } from '../../../store/store';

export function AskSheet({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  // never over onboarding, the first test or a workout
  const calm = useApp((s) => !!s.profile && s.assessed && ['home', 'move', 'body', 'you'].includes(s.route.name));
  return (
    <Sheet open={calm} onClose={() => onAnswer(false)} title="Count walks by themselves?">
      <div className="stack" style={{ gap: 12 }}>
        <p>Keep your phone in a trouser pocket. Walks, hikes, jogs, runs and rides are noticed and counted, with no Start button.</p>
        <p>Android shows one quiet notification, so you always know when it is on. It will ask you to allow that next.</p>
        <p className="small dim">The movement readings stay on this phone. You can switch this off on the Move screen.</p>
        <Btn size="lg" block onClick={() => onAnswer(true)}>Turn it on</Btn>
        <Btn kind="bare" block onClick={() => onAnswer(false)}>Not now</Btn>
      </div>
    </Sheet>
  );
}
