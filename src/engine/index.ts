/** The on-device coach brain. */
export { K, abilityNow, fatigueNow, readiness } from './ability';
export { FEATURE_NAMES, defaultFeatures } from './net';
export type { FeatureInput } from './net';
export {
  initBrain, predictMax, applySet, applyMove, snapshot, nextUnlock, strengthScore, weeklySets, dayLoad,
} from './brain';
export { muscleScores, assessmentTests, applyTest, neckScore, neckMeasured } from './muscles';
export { neckChoices, neckRetestDue } from './neck';
export { painState, applyPain, type PainState } from './pain';
export { addPain } from './spots';
export { withScan } from './posture';
export { planSession, adaptMidSession, swapStep, moveAllowed, canJump } from './planner';
