/** How much each muscle matters for this person. Hand-picked weights the planner uses and no screen shows. */
import { MUSCLES } from '../types';
import type { Muscle, Profile } from '../types';

type Weights = Partial<Record<Muscle, number>>;
type Side = 'man' | 'woman';

/** Extra weight for shape. */
const SHAPE: Record<Side, Weights> = {
  man: { chest: 0.3, shoulders: 0.35, lats: 0.3, upperBack: 0.15, biceps: 0.2, triceps: 0.15, abs: 0.2 },
  woman: { glutes: 0.4, hamstrings: 0.2, quads: 0.15, calves: 0.1, abs: 0.2, obliques: 0.1, upperBack: 0.2, shoulders: 0.15 },
};
/** What reads as presence differs: size up top for a man, upright athletic strength for a woman. */
const PRESENCE: Record<Side, Weights> = {
  man: { neck: 1, upperBack: 1, shoulders: 1, lats: 0.9, forearms: 0.8, chest: 0.8 },
  woman: { upperBack: 1, glutes: 1, shoulders: 0.9, lats: 0.8, abs: 0.8, quads: 0.7, hamstrings: 0.7, obliques: 0.6 },
};
const POSTURE: Weights = { upperBack: 0.3, lowerBack: 0.2, neck: 0.2, abs: 0.15, glutes: 0.1 };
/** Over 60: the muscles that keep you on your feet. */
const STEADY: Weights = { quads: 0.3, glutes: 0.3, calves: 0.25, lowerBack: 0.1 };

const sides = (p: Profile): Side[] => (p.gender === 'man' || p.gender === 'woman' ? [p.gender] : ['man', 'woman']);
const mix = (p: Profile, table: Record<Side, Weights>, m: Muscle): number =>
  sides(p).reduce((a, s) => a + (table[s][m] ?? 0), 0) / sides(p).length;

export const isPresenceMuscle = (p: Profile, m: Muscle): boolean => mix(p, PRESENCE, m) > 0;
/** One of the muscles presence leans on hardest. */
export const isKeyPresence = (p: Profile, m: Muscle): boolean => mix(p, PRESENCE, m) >= 0.8;

export function priorities(p: Profile): { strength: Record<Muscle, number>; stamina: Record<Muscle, number> } {
  const shape = (p.age < 16 ? 0.5 : 1) * (p.goals.includes('muscle') ? 1.5 : 1);
  const presence = p.goals.includes('presence') ? 1 : 0.15;
  const strength = Object.fromEntries(MUSCLES.map((m) => [m,
    1 + mix(p, SHAPE, m) * shape + mix(p, PRESENCE, m) * presence
    + (p.goals.includes('posture') ? POSTURE[m] ?? 0 : 0) + (p.age > 60 ? STEADY[m] ?? 0 : 0),
  ])) as Record<Muscle, number>;
  const lasting = p.goals.includes('stamina') || p.goals.includes('energy');
  return { strength, stamina: { ...strength, heart: lasting ? 1.8 : 1 } };
}
