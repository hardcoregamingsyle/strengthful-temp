import { useEffect, useState } from 'react';
import type { Assessment, Equipment, Gender, Goal, PostureIssue, Profile, SoreSpot } from '../../../types';
import { answered, type PainAnswer } from './pain';
import { localUnits, type LengthUnit, type MassUnit } from './units';

/** Answers so far. A test value of undefined = not answered yet, null = "not sure". */
export interface Draft {
  step: string;
  name: string;
  /** "I'm 13 or older, or a parent is with me": needed to start, never saved in the profile */
  ok13: boolean;
  gender: Gender | null;
  /** metric whatever the ruler showed; null = not answered (weight: or skipped) */
  heightCm: number | null;
  weightKg: number | null;
  heightUnit: LengthUnit;
  weightUnit: MassUnit;
  goals: Goal[];
  equipment: Equipment[];
  /** spots tapped, and what each is like */
  sore: SoreSpot[];
  noPain: boolean;
  pain: Partial<Record<SoreSpot, PainAnswer>>;
  doctor: boolean | null;
  posture: PostureIssue[];
  noPosture: boolean;
  pushupKind: Assessment['pushupKind'] | null;
  pushups?: number | null;
  /** which push-up `pushups` is about: a number for one is not offered for another */
  pushupsFor?: Assessment['pushupKind'];
  /** "it hurts" ended the testing: no more moves are asked for */
  noTests?: boolean;
  squats?: number | null;
  plankSec?: number | null;
  pullups?: number | null;
  hangSec?: number | null;
  experience: Assessment['experience'] | null;
  jogMin: number;
  minutes: number;
  days: number;
  anchor: string;
  ownAnchor: string;
  hour: number;
  whys: string[];
  whyText: string;
}

const KEY = 'strengthful-onboarding';
const EMPTY: Draft = {
  step: 'welcome', name: '', ok13: false, gender: null, heightCm: null, weightKg: null, ...localUnits(typeof navigator === 'undefined' ? '' : navigator.language), goals: [], equipment: ['wall'], sore: [], noPain: false, pain: {}, doctor: null, posture: [], noPosture: false,
  pushupKind: null, experience: null, jogMin: 5, minutes: 15, days: 5, anchor: '', ownAnchor: '', hour: 18, whys: [], whyText: '',
};

function load(): Draft {
  try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') }; } catch { return EMPTY; }
}

export function useDraft() {
  const [d, setD] = useState<Draft>(load);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ } }, [d]);
  const set = (p: Partial<Draft>) => setD((o) => ({ ...o, ...p }));
  return [d, set] as const;
}

export const clearDraft = () => { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

export function toProfile(d: Draft, now: number): Profile {
  const pain = d.sore.flatMap((spot) => { const a = d.pain[spot]; return answered(a) ? [{ spot, kind: a.kind, level: a.level, t: now }] : []; });
  return {
    name: d.name.trim(), gender: d.gender ?? 'unsaid', heightCm: d.heightCm, weightKg: d.weightKg, goals: d.goals, equipment: d.equipment,
    // a spot nobody described is simply left alone
    sore: d.sore.filter((s) => !answered(d.pain[s])), pain, posture: d.posture, doctorSaid: d.doctor === true,
    minutes: d.minutes, daysPerWeek: d.days, anchor: d.ownAnchor.trim() || d.anchor || 'get home', remindHour: d.hour,
    reason: [...d.whys, d.whyText.trim()].filter(Boolean).join('. '), createdAt: now,
  };
}

/** `asked` = the steps that were on the list: an answer to a test that has since been taken off it is dropped. */
export function toAssessment(d: Draft, asked: string[]): Assessment {
  const got = (k: 'pushups' | 'squats' | 'plankSec' | 'pullups' | 'hangSec', step: string) => (asked.includes(step) ? d[k] ?? null : null);
  return {
    pushups: got('pushups', 'pushups'), pushupKind: d.pushupKind ?? 'knee', squats: got('squats', 'squats'), plankSec: got('plankSec', 'plank'),
    pullups: got('pullups', 'pullups'), hangSec: got('hangSec', 'hang'),
    experience: d.experience ?? 0, jogMin: d.jogMin,
  };
}
