/**
 * Which moves load which spot, and what each kind of pain does about it.
 * The map is checked by hand: `avoidIf` on an exercise misses a lot (a squat does not list the knee).
 * The day counts are heuristics, not medicine.
 */
import { EXERCISES } from '../data/exercises';
import type { Equipment, Exercise, PainNote, Profile, SoreSpot } from '../types';

const ARMS: SoreSpot[] = ['shoulder', 'elbow', 'wrist'];
export const LEG: SoreSpot[] = ['hip', 'knee', 'ankle'];
const TRUNK: SoreSpot[] = ['neck', 'upperBack', 'lowerBack'];

export const SPOT_LABEL: Record<SoreSpot, string> = {
  knee: 'knee', shoulder: 'shoulder', wrist: 'wrist', elbow: 'elbow', lowerBack: 'lower back', neck: 'neck', ankle: 'ankle', upperBack: 'upper back', hip: 'hip',
};

const A = ARMS, AL: SoreSpot[] = [...ARMS, 'lowerBack'], AU: SoreSpot[] = [...ARMS, 'upperBack'];
const ALL_FOURS: SoreSpot[] = [...ARMS, 'lowerBack', 'knee', 'ankle', 'hip'];

export const LOADS: Record<string, SoreSpot[]> = {
  'pushup-wall': A, 'pushup-incline': AL, 'pushup-knee': [...AL, 'knee'], 'dip-chair': A, pushup: AL, 'pushup-decline': AL,
  pike: [...AU, 'neck'], 'pushup-diamond': AL, dip: AU, 'pike-elevated': [...AU, 'neck', 'lowerBack'], 'pseudo-planche': [...AL, 'upperBack'],
  'pushup-archer': AL, 'handstand-pushup': [...AU, 'neck', 'lowerBack'], 'pushup-onearm': [...AL, 'upperBack', 'hip'],

  'towel-curl': A, 'prone-pulldown': ['lowerBack', 'upperBack', 'shoulder', 'neck'], 'row-backpack': [...AL, 'upperBack', 'hip'], hang: AU, 'scap-pull': AU,
  // "jump to the top": the legs take the hop up and the drop off
  'row-table': [...AU, 'lowerBack'], 'negative-pullup': [...AU, 'knee', 'ankle'], chinup: AU, pullup: AU, 'pullup-archer': AU, 'chinup-onearm': AU,

  'sit-to-stand': ['knee', 'hip'], bridge: ['hip', 'lowerBack'], 'calf-raise': ['ankle'], squat: ['knee', 'hip', 'ankle', 'lowerBack'],
  hinge: ['lowerBack', 'hip', 'upperBack'], 'wall-sit': ['knee', 'hip'], lunge: LEG, 'bridge-single': ['hip', 'lowerBack', 'knee'], 'split-squat': LEG,
  'squat-jump': [...LEG, 'lowerBack'], 'hinge-single': [...LEG, 'lowerBack'], cossack: LEG, bulgarian: LEG, shrimp: LEG, pistol: [...LEG, 'lowerBack'],

  'dead-bug': ['lowerBack', 'hip'], crunch: ['neck', 'lowerBack', 'upperBack'], plank: ['shoulder', 'elbow', 'lowerBack', 'upperBack'],
  'side-plank': ['shoulder', 'elbow', 'lowerBack', 'hip'], 'shoulder-tap': AL, 'leg-raise': ['lowerBack', 'hip'], hollow: ['lowerBack', 'neck', 'hip'],
  'plank-long': ['shoulder', 'elbow', 'lowerBack', 'upperBack'], 'hanging-leg-raise': [...AU, 'lowerBack', 'hip'], 'l-sit': [...AU, 'hip'],
  'dragon-flag': [...AU, 'lowerBack', 'neck', 'hip'],

  'chin-tuck': ['neck'], 'bird-dog': ['lowerBack', 'hip', 'knee', 'wrist', 'shoulder', 'elbow'], 'wall-angel': ['shoulder', 'upperBack', 'neck'],
  superman: ['lowerBack', 'neck', 'upperBack', 'shoulder'], 'prone-y': ['shoulder', 'upperBack', 'lowerBack', 'neck'],
  'superman-hold': ['lowerBack', 'neck', 'upperBack', 'shoulder'], swimmers: ['shoulder', 'upperBack', 'lowerBack', 'neck'],
  'neck-press': ['neck', 'shoulder', 'wrist'], 'neck-recline': ['neck'], 'neck-lift': ['neck'], 'neck-hold': ['neck'], 'neck-test': ['neck'],

  'cat-cow': ['lowerBack', 'upperBack', 'neck', 'wrist', 'knee', 'shoulder', 'elbow'], 'open-book': ['upperBack', 'shoulder', 'neck'],
  'thoracic-ext': ['upperBack', 'neck', 'shoulder', 'lowerBack'], 'hip-flexor': ['hip', 'knee', 'lowerBack'], 'chest-stretch': ['shoulder'],
  'child-pose': ['knee', 'hip', 'ankle', 'shoulder', 'lowerBack'],

  'arm-circles': ['shoulder'], march: LEG, jacks: [...LEG, 'shoulder', 'lowerBack'], inchworm: AL, 'high-knees': [...LEG, 'lowerBack'],
  climbers: ALL_FOURS, skaters: [...LEG, 'lowerBack'], 'burpee-step': ALL_FOURS, burpee: ALL_FOURS,
};

/** A saved value may be anything, so only real spot names count. */
const known = (s: SoreSpot): boolean => Object.hasOwn(SPOT_LABEL, s);

export const loads = (e: Exercise): SoreSpot[] => LOADS[e.id] ?? e.avoidIf ?? [];
export const touches = (e: Exercise, spots: Set<SoreSpot>): boolean => loads(e).some((s) => spots.has(s));
export const jumps = (e: Exercise): boolean => !!e.noisy || e.id === 'negative-pullup';

export interface PainState { avoid: SoreSpot[]; gentle: SoreSpot[] }

export interface PainDetail {
  /** left out */
  avoid: Set<SoreSpot>;
  /** trained, carefully */
  gentle: Set<SoreSpot>;
  /** back after sharp pain or an injury: the easiest version only */
  recovering: Set<SoreSpot>;
  /** an ache that keeps coming back: one step easier */
  nagging: Set<SoreSpot>;
  /** muscle burn: a bit less for a day or two */
  eased: Set<SoreSpot>;
  /** gentle for more than a burn: only these may also narrow which moves are offered */
  aching: Set<SoreSpot>;
  /** said "a lot": the moves marked for that spot stay out for a few days */
  flagged: Set<SoreSpot>;
  noJump: boolean;
}

const DAY = 86400000;
const BURN = 2 * DAY, BREAK = 3 * DAY, FADE = 14 * DAY, NO_JUMP = 42 * DAY;

const limbAndTrunk = (s: SoreSpot): SoreSpot[] => [...(ARMS.includes(s) ? ARMS : LEG.includes(s) ? LEG : []), ...TRUNK];
export { limbAndTrunk as nerveSpots };

export function painDetail(profile: Profile, now: number): PainDetail {
  const d: PainDetail = { avoid: new Set((profile.sore ?? []).filter(known)), gentle: new Set(), recovering: new Set(), nagging: new Set(), eased: new Set(), aching: new Set(), flagged: new Set(), noJump: false };
  for (const n of profile.pain ?? []) {
    if (!n || !known(n.spot) || !Number.isFinite(n.t)) continue;
    const age = Number.isFinite(now) ? Math.max(0, now - n.t) : 0;
    // tingling never fades by itself: it stays until a doctor clears it and the note is removed
    if (n.kind === 'nerve') { for (const s of limbAndTrunk(n.spot)) d.avoid.add(s); continue; }
    if (n.kind === 'injury' && LEG.includes(n.spot) && age < NO_JUMP) d.noJump = true;
    if (age >= FADE) continue;
    if (n.kind === 'burn') {
      if (age < BURN) { d.gentle.add(n.spot); d.eased.add(n.spot); }
    } else if (n.kind === 'stiff' || n.kind === 'nagging') {
      d.gentle.add(n.spot);
      if (n.kind === 'nagging') d.nagging.add(n.spot);
      if (n.level >= 3 && age < BREAK) d.flagged.add(n.spot);
    } else if (age < BREAK) d.avoid.add(n.spot);
    else { d.gentle.add(n.spot); d.recovering.add(n.spot); }
  }
  for (const set of [d.gentle, d.recovering, d.nagging, d.eased, d.flagged]) for (const s of d.avoid) set.delete(s);
  for (const s of d.gentle) if (!d.eased.has(s)) d.aching.add(s);
  return d;
}

export function painState(profile: Profile, now: number): PainState {
  const d = painDetail(profile, now);
  return { avoid: [...d.avoid], gentle: [...d.gentle] };
}

/** Is this the lowest version of its kind of move that still uses the spot? */
export function isEasiest(e: Exercise, spot: SoreSpot, d: PainDetail, equipment: Equipment[]): boolean {
  return !EXERCISES.some((o) => o.id !== e.id && o.id !== 'neck-test' && o.pattern === e.pattern && o.role === e.role && !o.noisy && o.level < e.level
    && o.equipment.every((q) => equipment.includes(q)) && loads(o).includes(spot) && !touches(o, d.avoid));
}

/** A move that comes back after a sharp pain or injury is also an easy one in itself. */
const GENTLE_TOP = 30;
const gentleEnough = (e: Exercise, spot: SoreSpot, d: PainDetail, equipment: Equipment[]): boolean => !e.noisy && e.level <= GENTLE_TOP && isEasiest(e, spot, d, equipment);
/** spots some move warns about by itself; no move warns about the hip or the upper back */
const WARNED = new Set(EXERCISES.flatMap((e) => e.avoidIf ?? []));

/** A spot that hurts "a lot": is this one of the moves to leave for now? */
export function tooMuch(e: Exercise, spot: SoreSpot, d: PainDetail, equipment: Equipment[]): boolean {
  return WARNED.has(spot) ? !!e.avoidIf?.includes(spot) : loads(e).includes(spot) && !gentleEnough(e, spot, d, equipment);
}

/** May this move be offered at all, going by what hurts? */
export function permitted(e: Exercise, d: PainDetail, equipment: Equipment[]): boolean {
  return !touches(e, d.avoid)
    && ![...d.flagged].some((s) => tooMuch(e, s, d, equipment))
    && loads(e).every((s) => !d.recovering.has(s) || gentleEnough(e, s, d, equipment))
    // a neck or back that had a sharp pain: nothing that warns about it until the note has faded
    && !(e.role !== 'neck' && (e.avoidIf ?? []).some((s) => TRUNK.includes(s) && d.recovering.has(s)));
}

/** Notes with a new report added: the newest per spot, except that a mild one never lifts the limits of a serious one. */
export function addPain(notes: PainNote[] | undefined, n: PainNote): PainNote[] {
  const list = (notes ?? []).filter(Boolean), old = list.find((p) => p.spot === n.spot);
  let next = n;
  if (old) {
    const age = n.t - old.t, serious = n.kind === 'sharp' || n.kind === 'injury' || n.kind === 'nerve';
    if (old.kind === 'nerve' && n.kind !== 'nerve') return list;
    // "no jumping for weeks" on a hurt leg outlasts the rest of the note
    const hurtLeg = old.kind === 'injury' && LEG.includes(n.spot) && age < NO_JUMP;
    const held = hurtLeg || ((old.kind === 'sharp' || old.kind === 'injury') && age < FADE);
    if (n.kind === 'burn' && (held || (old.kind !== 'burn' && age < FADE))) return list;
    // still hurting: it stays at the easiest version, and the days are counted again from here
    if (!serious && held) return list.map((p) => (p === old ? { ...old, t: Math.max(old.t, n.t - BREAK) } : p));
    if (n.kind === 'sharp' && hurtLeg) next = { ...n, kind: 'injury' };
  }
  return [...list.filter((p) => p.spot !== n.spot), next];
}
