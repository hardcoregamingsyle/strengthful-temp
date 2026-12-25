/** The on-device coach brain. */
export { K, abilityNow, fatigueNow, readiness } from './ability';
export { FEATURE_NAMES, defaultFeatures } from './net';
export type { FeatureInput } from './net';
export {
  initBrain, predictMax, applySet, applyMove, snapshot, nextUnlock, strengthScore, weeklySets, dayLoad,
} from './brain';
export { muscleScores, assessmentTests, applyTest } from './muscles';
export { painState, applyPain, type PainState } from './pain';
export { planSession, adaptMidSession, swapStep } from './planner';
