import { useEffect, useState } from 'react';
import type { Assessment, Equipment, Gender, Goal, Profile, SoreSpot } from '../../../types';
import { localUnits, type LengthUnit, type MassUnit } from './units';

/** Answers so far. A test value of undefined = not answered yet, null = "not sure". */
export interface Draft {
  step: string;
  name: string;
  age: number;
  guardian: boolean;
  gender: Gender | null;
  /** metric whatever the ruler showed; null = not answered (weight: or skipped) */
  heightCm: number | null;
  weightKg: number | null;
  heightUnit: LengthUnit;
  weightUnit: MassUnit;
  goals: Goal[];
  equipment: Equipment[];
  sore: SoreSpot[];
  noPain: boolean;
  pushupKind: Assessment['pushupKind'] | null;
  pushups?: number | null;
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
  step: 'welcome', name: '', age: 16, guardian: false, gender: null, heightCm: null, weightKg: null, ...localUnits(typeof navigator === 'undefined' ? '' : navigator.language), goals: [], equipment: ['wall'], sore: [], noPain: false,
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
  return {
    name: d.name.trim(), age: d.age, gender: d.gender ?? 'unsaid', heightCm: d.heightCm, weightKg: d.weightKg, goals: d.goals, equipment: d.equipment, sore: d.sore,
    minutes: d.minutes, daysPerWeek: d.days, anchor: d.ownAnchor.trim() || d.anchor || 'get home', remindHour: d.hour,
    reason: [...d.whys, d.whyText.trim()].filter(Boolean).join('. '), createdAt: now,
  };
}

export function toAssessment(d: Draft): Assessment {
  const bar = d.equipment.includes('bar');
  return {
    pushups: d.pushups ?? null, pushupKind: d.pushupKind ?? 'knee', squats: d.squats ?? null, plankSec: d.plankSec ?? null,
    pullups: bar ? d.pullups ?? null : null, hangSec: bar ? d.hangSec ?? null : null,
    experience: d.experience ?? 0, jogMin: d.jogMin,
  };
}
