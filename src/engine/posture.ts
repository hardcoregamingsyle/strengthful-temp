/**
 * What someone says about how they stand (and what the side scan sees) quietly adds moves to lessons.
 * Exercise can help the muscles; nothing here claims to move bones.
 */
import { DAY, dayKey } from './ability';
import type { PostureIssue, PostureScan, Profile, SessionLog } from '../types';

export interface PostureDose {
  /** 2 to 3 days a week, inside the lesson */
  strength: string[];
  /** a gentle one for most days, at the end */
  daily: string[];
  /** optional comfort, at the end */
  stretch: string[];
}

export const POSTURE_PLAN: Record<PostureIssue, PostureDose> = {
  headForward: { strength: ['prone-y', 'wall-angel', 'row-table', 'row-backpack'], daily: ['chin-tuck'], stretch: ['thoracic-ext'] },
  roundShoulders: { strength: ['prone-pulldown', 'wall-angel', 'row-backpack', 'scap-pull', 'prone-y', 'row-table', 'swimmers'], daily: ['open-book'], stretch: ['chest-stretch'] },
  hipsTipped: { strength: ['bridge', 'dead-bug', 'plank', 'bridge-single', 'hinge'], daily: [], stretch: ['hip-flexor'] },
  // equal work on both sides: one-sided moves are done side by side, never more on one
  hipsUneven: { strength: ['side-plank', 'bridge-single', 'split-squat', 'lunge', 'dead-bug', 'bird-dog'], daily: [], stretch: [] },
  lowBack: { strength: ['bird-dog', 'dead-bug', 'bridge', 'side-plank', 'hinge'], daily: ['cat-cow', 'march'], stretch: [] },
};

/** The scan counts for two months, from the same angle the Posture screen calls "forward". */
const SCAN_FRESH = 60 * DAY, HEAD_FORWARD = 8;

/** The profile with what the latest side scan saw added. */
export function withScan(profile: Profile, scans: PostureScan[], now: number): Profile {
  const last = scans.reduce<PostureScan | null>((a, s) => (!a || s.t > a.t ? s : a), null);
  if (!last || !(now - last.t < SCAN_FRESH) || !(last.headForward > HEAD_FORWARD) || profile.posture?.includes('headForward')) return profile;
  return { ...profile, posture: [...(profile.posture ?? []), 'headForward'] };
}

/** How many of the last 7 days (before today) had one of these moves. */
export function daysWith(sessions: SessionLog[], ids: string[], now: number): number {
  const today = dayKey(now);
  const days = new Set<string>();
  for (const s of sessions) {
    if (!(now - s.startedAt < 7 * DAY) || dayKey(s.startedAt) === today) continue;
    if (s.sets.some((x) => x.done > 0 && ids.includes(x.exerciseId))) days.add(dayKey(s.startedAt));
  }
  return days.size;
}
