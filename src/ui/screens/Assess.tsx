/** "Getting to know you": the muscle-by-muscle check after sign-up. STUB. */
import { useApp } from '../../store/store';

export default function Assess() {
  return <button type="button" onClick={() => useApp.getState().finishAssessment()}>Skip for now</button>;
}
