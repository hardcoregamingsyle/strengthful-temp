/**
 * STRENGTHFUL: shared contracts.
 * Every module codes against this file. Do not change a shape here without updating all users.
 *
 * THE 0 -> MAX SCALE
 * Each movement pattern has an "ability" from 0 to 100. An exercise's `level` sits on the same
 * scale: a person whose ability equals the exercise level can do about 8 clean reps of it to
 * failure (or a 20 second hold). See engine/ability.ts for the maths.
 */

/* ------------------------------------------------------------------ body */

export type Pattern = 'push' | 'pull' | 'legs' | 'core' | 'posture' | 'engine';
export const PATTERNS: Pattern[] = ['push', 'pull', 'legs', 'core', 'posture', 'engine'];

export type Muscle =
  | 'chest' | 'shoulders' | 'triceps' | 'biceps' | 'forearms'
  | 'upperBack' | 'lats' | 'lowerBack' | 'neck'
  | 'abs' | 'obliques'
  | 'glutes' | 'quads' | 'hamstrings' | 'calves'
  | 'heart';
export const MUSCLES: Muscle[] = [
  'chest', 'shoulders', 'triceps', 'biceps', 'forearms', 'upperBack', 'lats', 'lowerBack', 'neck',
  'abs', 'obliques', 'glutes', 'quads', 'hamstrings', 'calves', 'heart',
];

/** Gear or furniture. 'none' never appears in an exercise; an empty list means "just you". */
export type Equipment = 'bar' | 'chair' | 'wall' | 'table' | 'band' | 'dumbbell' | 'backpack';

/** Areas the user said hurt. Exercises list what they must be avoided for. */
export type SoreSpot = 'knee' | 'shoulder' | 'wrist' | 'elbow' | 'lowerBack' | 'neck' | 'ankle' | 'upperBack' | 'hip';

/**
 * Not all pain is the same. burn: exercise soreness. stiff: from sitting or a phone. nagging: an ache that keeps
 * coming back. These three are trained (gently). sharp, injury and nerve (tingly, numb, shooting) take moves away.
 */
export type PainKind = 'burn' | 'stiff' | 'nagging' | 'sharp' | 'injury' | 'nerve';
export interface PainNote { spot: SoreSpot; kind: PainKind; /** a little, medium, a lot */ level: 1 | 2 | 3; t: number }

export type PostureIssue = 'headForward' | 'roundShoulders' | 'hipsTipped' | 'hipsUneven' | 'lowBack';

/** 'presence' = look intimidating; it turns up an emphasis that is otherwise small and unannounced. */
export type Goal = 'strength' | 'muscle' | 'posture' | 'stamina' | 'energy' | 'presence';

export type Gender = 'man' | 'woman' | 'unsaid';

/* -------------------------------------------------------------- exercises */

export type Mode = 'reps' | 'hold';

/**
 * Which camera detector scores this exercise. One detector covers a family of movements.
 *  pushup    elbow angle + body line, side view, floor
 *  pike      elbow angle, hips high, side view
 *  dip       elbow angle, upright torso, side view
 *  pullup    chin relative to hands + elbow angle, front or back view
 *  row       elbow angle with straight body, side view
 *  hang      dead hang hold: hands above head, arms long
 *  squat     knee + hip angle, side or 3/4 view
 *  lunge     front-knee angle, torso upright, side view
 *  hinge     hip angle with near-straight knees, side view
 *  bridge    hip angle lying on the back, side view
 *  calf      heel rise via ankle height
 *  situp     torso-to-thigh angle, side view
 *  legraise  leg angle lying or hanging, side view
 *  plank     hold: shoulder-hip-ankle line, side view
 *  sideplank hold: body line on one side
 *  hollow    hold: shoulders and heels off the floor
 *  wallsit   hold: knee angle near 90
 *  superman  chest and legs lifted, side view
 *  jack      arms overhead + feet apart, front view
 *  highknee  alternating knee height, front view
 *  climber   alternating knee drive in plank, side view
 *  burpee    stand -> floor -> stand
 *  wallangel arms sliding overhead, front view
 *  birddog   opposite arm and leg reach, side view
 */
export type Detector =
  | 'pushup' | 'pike' | 'dip' | 'pullup' | 'row' | 'hang'
  | 'squat' | 'lunge' | 'hinge' | 'bridge' | 'calf'
  | 'situp' | 'legraise' | 'plank' | 'sideplank' | 'hollow' | 'wallsit' | 'superman'
  | 'jack' | 'highknee' | 'climber' | 'burpee' | 'wallangel' | 'birddog' | 'necklift';

export type CameraView = 'side' | 'front';

/** Key of a looping demo animation in ui/figure. */
export type AnimKey =
  | 'pushupWall' | 'pushupIncline' | 'pushupKnee' | 'pushup' | 'pushupDecline' | 'pushupDiamond'
  | 'pushupArcher' | 'pushupOneArm' | 'pseudoPlanche' | 'pike' | 'pikeElevated' | 'handstandPushup' | 'dipChair' | 'dip'
  | 'hang' | 'scapPull' | 'negativePullup' | 'pullup' | 'chinup' | 'archerPullup' | 'rowTable' | 'rowBackpack' | 'towelCurl'
  | 'sitToStand' | 'squat' | 'squatJump' | 'splitSquat' | 'bulgarian' | 'lunge' | 'cossack' | 'shrimp' | 'pistol'
  | 'bridge' | 'bridgeSingle' | 'hinge' | 'hingeSingle' | 'calfRaise' | 'wallSit'
  | 'deadBug' | 'crunch' | 'plank' | 'sidePlank' | 'hollow' | 'legRaise' | 'hangingLegRaise' | 'lSit' | 'dragonFlag' | 'shoulderTap'
  | 'chinTuck' | 'wallAngel' | 'proneY' | 'superman' | 'birdDog' | 'catCow' | 'openBook' | 'hipFlexor' | 'chestStretch' | 'childPose' | 'thoracicExt'
  | 'jack' | 'highKnees' | 'climber' | 'burpee' | 'marchInPlace' | 'skater' | 'armCircles' | 'inchworm' | 'neckPress' | 'neckRecline' | 'neckLift';

export interface Exercise {
  id: string;
  name: string;
  pattern: Pattern;
  mode: Mode;
  /** 0..100 on the 0 -> MAX scale. */
  level: number;
  /** Reps (or seconds) to failure when ability == level. Default 8 reps / 20 s. Bigger for cardio. */
  base?: number;
  /** How hard each muscle works, 0..1. */
  muscles: Partial<Record<Muscle, number>>;
  equipment: Equipment[];
  /** true = done per side; targets are per side. */
  unilateral?: boolean;
  /** null = timer or tap only. */
  camera: { detector: Detector; view: CameraView } | null;
  anim: AnimKey;
  /** Seconds for one controlled rep (reps mode). */
  secPerRep: number;
  /** 'ladder' = strength progressions, 'cardio' = conditioning, 'mobility' = warm-up / posture / cool-down,
   *  'neck' = neck steps, picked only by the measured neck score. */
  role: 'ladder' | 'cardio' | 'mobility' | 'neck';
  /** neck steps: the neck strength score (0..100) needed before this is offered */
  minNeck?: number;
  /** Jumping or stomping. Skipped when the user picks Quiet. */
  noisy?: boolean;
  avoidIf?: SoreSpot[];
  /** Three short coaching cues, imperative, under 6 words each. */
  cues: [string, string, string];
  /** One plain sentence: what this does for you. */
  why: string;
}

/* ---------------------------------------------------------------- profile */

export interface Profile {
  name: string;
  /** missing on profiles saved before it was asked */
  gender?: Gender;
  heightCm: number | null;
  weightKg: number | null;
  goals: Goal[];
  equipment: Equipment[];
  /** spots to leave alone (older saves and doctor's orders) */
  sore: SoreSpot[];
  /** newest note per spot */
  pain?: PainNote[];
  posture?: PostureIssue[];
  /** a doctor said to avoid something, or there was surgery: no posture claims */
  doctorSaid?: boolean;
  /** neck questions: true passed, false leave the neck steps out, missing not asked yet */
  neckClear?: boolean;
  /** Usual minutes a day. */
  minutes: number;
  /** Training days a week the user committed to (2..7). */
  daysPerWeek: number;
  /** "After I ___" anchor for the habit, e.g. "brush my teeth". */
  anchor: string;
  /** Reminder hour 0..23, local time. */
  remindHour: number;
  /** Why they started, in their own words. */
  reason: string;
  createdAt: number;
}

/** Raw answers of the onboarding fitness check. null = not tested. */
export interface Assessment {
  pushups: number | null;
  /** Which push-up variation was tested. */
  pushupKind: 'wall' | 'knee' | 'full';
  squats: number | null;
  plankSec: number | null;
  pullups: number | null;
  hangSec: number | null;
  /** Self-rated: 0 never trained .. 4 trains hard every week. */
  experience: 0 | 1 | 2 | 3 | 4;
  /** Minutes of non-stop jogging the user thinks they can do. */
  jogMin: number;
}

/* ------------------------------------------------------------------ brain */

/** Kalman estimate of one pattern's ability. */
export interface AbilityEstimate {
  /** 0..100 */
  mean: number;
  /** Uncertainty in ability points (standard deviation). */
  sd: number;
  /** Last update, epoch ms. */
  t: number;
}

/** How strong and how lasting one muscle is, both on the 0..100 scale. */
export interface MuscleScore { strength: number; stamina: number; /** uncertainty, points */ sd: number; t: number }

/** What the camera last saw wrong with an exercise, so the plan can react. */
export interface FormMemory { form: number; fix: string | null; t: number; sets: number }

/** Tiny online-trained neural net, stored as plain numbers so it persists as JSON. */
export interface NetState {
  sizes: number[];
  w: number[][];
  b: number[][];
  /** Personal training examples seen so far. */
  seen: number;
  /** Rolling mean absolute prediction error in ability points. */
  err: number;
}

export interface ReplayRow { x: number[]; y: number }

export interface BrainState {
  ability: Record<Pattern, AbilityEstimate>;
  /** Fatigue per muscle 0..100 at time `fatigueT`; decays with time. */
  fatigue: Record<Muscle, number>;
  fatigueT: number;
  net: NetState;
  replay: ReplayRow[];
  /** Ability snapshots for charts, at most one per day. */
  history: { t: number; ability: Record<Pattern, number> }[];
  /** per muscle; missing on older saves, read it through engine.muscleScores */
  muscles?: Record<Muscle, MuscleScore>;
  /** by exercise id */
  form?: Record<string, FormMemory>;
}

export type Energy = 1 | 2 | 3 | 4 | 5;

export interface PlanRequest {
  minutes: number;
  now: number;
  energy: Energy;
  equipment: Equipment[];
  /** No jumping, no thumps. */
  quiet: boolean;
  /** User wants to hit this today; null = the coach decides. */
  focus: Pattern | null;
}

export type Block = 'warmup' | 'main' | 'finisher' | 'cooldown';

/** One set. The player walks through steps in order. */
export interface SessionStep {
  id: string;
  exerciseId: string;
  block: Block;
  /** Reps or seconds, per side if the exercise is unilateral. */
  target: number;
  unit: 'reps' | 'sec';
  setIndex: number;
  setCount: number;
  /** Rest after this step, seconds. */
  restSec: number;
  /** Reps (or seconds) the brain expects at failure right now. */
  predictedMax: number;
  /** The net's input features for this set, kept so the result can train it. */
  features: number[];
  /** Short plain reason, e.g. "Back is freshest today". */
  reason: string;
  /** One coaching instruction for this set, spoken as it starts, e.g. "Lower for three seconds". */
  tip?: string;
}

export interface SessionPlan {
  id: string;
  createdAt: number;
  title: string;
  kind: 'micro' | 'standard' | 'long' | 'recovery';
  minutes: number;
  estSeconds: number;
  focus: Pattern[];
  steps: SessionStep[];
  /** 2-4 short sentences: why this session, today. */
  why: string[];
}

/** How the set felt. 1 = could do lots more, 2 = just right, 3 = nearly failed. */
export type Effort = 1 | 2 | 3;

export interface SetLog {
  id: string;
  t: number;
  exerciseId: string;
  block: Block;
  target: number;
  done: number;
  unit: 'reps' | 'sec';
  /** 0..100 from the camera, null without it. */
  form: number | null;
  /** Reps that passed the form check. */
  cleanReps: number | null;
  effort: Effort | null;
  /** Only 'camera' is verified. 'tap' and 'timer' are the person's own word. */
  source: 'camera' | 'tap' | 'timer';
  /** most common form fix the camera asked for */
  fix?: string | null;
  predictedMax: number;
  features: number[];
}

export interface SessionLog {
  id: string;
  planId: string;
  title: string;
  kind: SessionPlan['kind'];
  startedAt: number;
  endedAt: number;
  minutesPlanned: number;
  sets: SetLog[];
  xp: number;
  bestCombo: number;
  goldenReps: number;
}

/* ----------------------------------------------------------------- vision */

/** Normalised image coordinates: x,y in 0..1 (y down), z relative depth, v visibility 0..1. */
export interface Landmark { x: number; y: number; z: number; v: number }

export interface PoseFrame {
  /** ms, monotonic */
  t: number;
  /** 33 BlazePose landmarks. Empty = nobody found. */
  lm: Landmark[];
  /** video width / height, needed to turn normalised coords into true angles */
  aspect: number;
}

export type CoachPhase = 'searching' | 'setup' | 'ready' | 'lowering' | 'bottom' | 'rising' | 'holding' | 'paused';

export interface RepEvent {
  index: number;
  /** 0..100 */
  quality: number;
  /** quality >= 70 and full range */
  clean: boolean;
  /** 0..1 share of the full range reached */
  rom: number;
  durationMs: number;
  /** Plain fixes, most important first, e.g. "Go lower". */
  faults: string[];
}

export interface CoachState {
  phase: CoachPhase;
  reps: number;
  cleanReps: number;
  /** Seconds held in good position (hold mode). */
  holdSec: number;
  /** 0 = top/rest position, 1 = full depth. Drives the live depth meter. */
  depth: number;
  /** Rolling 0..100 */
  form: number;
  /** One short instruction or praise to show and speak, or null. */
  cue: string | null;
  cueKind: 'setup' | 'fix' | 'good' | null;
  /** Landmark indexes to paint red. */
  badJoints: number[];
  /** a hold or timed move was broken off: the set is finished */
  over?: boolean;
}

export interface SetSummary {
  done: number;
  cleanReps: number;
  form: number;
  /** Most common fix, or null if form was solid. */
  topFix: string | null;
  /** Average rep speed loss first->last, 0..1. High = close to failure. */
  slowdown: number;
}

export interface FormCoach {
  update(frame: PoseFrame): CoachState;
  onRep(cb: (r: RepEvent) => void): void;
  reset(): void;
  summary(): SetSummary;
}

export interface PostureScan {
  t: number;
  /** Degrees the head sits forward of the shoulder line (0 = stacked). */
  headForward: number;
  /** Degrees the shoulders sit forward of the hips. */
  shoulderForward: number;
  /** Left/right shoulder height difference in degrees, null for side view. */
  shoulderTilt: number | null;
  /** 0..100, higher is better. */
  score: number;
}

/* ----------------------------------------------------------------- motion */

export type ActivityKind = 'walk' | 'jog' | 'run' | 'cycle' | 'hike';
/** What the classifier can say about a window; only ActivityKind earns XP. */
export type MotionLabel = ActivityKind | 'still' | 'vehicle' | 'shake' | 'unsure';

/** Accelerometer sample INCLUDING gravity, m/s^2. */
export interface MotionSample { t: number; ax: number; ay: number; az: number }

export interface GeoSample {
  t: number; lat: number; lon: number;
  /** m/s or null */
  speed: number | null;
  /** metres or null */
  alt: number | null;
  /** accuracy radius, metres */
  acc: number;
}

export interface MotionFeatures {
  /** RMS of acceleration with gravity removed, m/s^2 */
  rms: number;
  /** Strongest body rhythm, Hz (0 if none) */
  domHz: number;
  /** 0..1 share of energy in the rhythm and its harmonics */
  rhythm: number;
  /** 0..1 share of energy above 5 Hz (engine and road buzz) */
  highBand: number;
  /** vertical bounce estimate, metres peak to peak */
  bounce: number;
  /** cadence variation between strides, 0 = robotic */
  jitter: number;
  /** m/s from GPS, null if none */
  speed: number | null;
  /** metres climbed per minute, null if none */
  climb: number | null;
}

export interface LiveMotion {
  label: MotionLabel;
  confidence: number;
  steps: number;
  /** steps (or pedal strokes) per minute */
  cadence: number;
  distanceM: number;
  climbM: number;
  /** seconds spent actually moving under your own power */
  activeSec: number;
  /** seconds rejected as vehicle or shaking */
  rejectedSec: number;
  features: MotionFeatures;
  /** One plain sentence explaining the label. */
  why: string;
}

export interface MoveLog {
  id: string;
  startedAt: number;
  endedAt: number;
  kind: ActivityKind;
  steps: number;
  distanceM: number;
  climbM: number;
  activeSec: number;
  rejectedSec: number;
  avgCadence: number;
  usedGps: boolean;
  xp: number;
}

/* ------------------------------------------------------------------- game */

/** Olympic plate colours double as rank. */
export type Tier = 'white' | 'green' | 'yellow' | 'blue' | 'red' | 'max';

export interface StreakState {
  /** consecutive days kept alive (training, move, or planned recovery day) */
  current: number;
  best: number;
  /** local day key YYYY-MM-DD last counted */
  lastDay: string | null;
  freezes: number;
  /** day keys on which a freeze was spent */
  frozenDays: string[];
  /** Set after a break: finish `need` sessions before `until` to restore `value`. */
  repair: { value: number; need: number; done: number; until: string } | null;
}

export type QuestKind = 'session' | 'cleanReps' | 'minutes' | 'moveMin' | 'pattern' | 'combo' | 'early' | 'posture' | 'steps';

export interface Quest {
  id: string;
  kind: QuestKind;
  title: string;
  goal: number;
  progress: number;
  xp: number;
  pattern?: Pattern;
  claimed: boolean;
}

export type ItemSlot = 'bar' | 'floor' | 'trail' | 'title' | 'sound';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export interface Item {
  id: string;
  slot: ItemSlot;
  name: string;
  rarity: Rarity;
  /** css colour(s) or text used by the UI */
  value: string;
}

export type ChestKind = 'steel' | 'chrome' | 'gold';
export interface ChestReward { chalk: number; item: Item | null; freeze: boolean; xpBoost: boolean }

export interface Achievement { id: string; title: string; detail: string; at: number | null; progress: number; goal: number }

/** Weekly race against your own past weeks. No fake people. */
export interface GhostWeek { weekKey: string; xpByDay: number[]; total: number }

export interface GameState {
  xp: number;
  /** soft currency earned by training */
  chalk: number;
  streak: StreakState;
  quests: { day: string; list: Quest[] };
  /** xp per local day, last 120 days */
  xpDays: Record<string, number>;
  chests: ChestKind[];
  /** sessions since the last epic+ drop, guarantees one eventually */
  pity: number;
  items: string[];
  equipped: Partial<Record<ItemSlot, string>>;
  achievements: Record<string, number>;
  /** 2x XP until this time */
  boostUntil: number;
  /** planned rest days this week, day keys */
  restDays: string[];
}

export type RewardEvent =
  | { type: 'xp'; amount: number; label: string }
  | { type: 'levelUp'; level: number }
  | { type: 'tierUp'; pattern: Pattern; tier: Tier }
  | { type: 'unlock'; exerciseId: string }
  | { type: 'streak'; days: number; repaired?: boolean }
  | { type: 'freezeUsed'; days: number }
  | { type: 'quest'; quest: Quest }
  | { type: 'achievement'; id: string; title: string }
  | { type: 'chest'; chest: ChestKind }
  | { type: 'record'; exerciseId: string; value: number; previous: number };

/** A dare sent as a link. No server: everything is inside the URL. */
export interface Dare { from: string; exerciseId: string; score: number; form: number | null; t: number }

/* --------------------------------------------------------------- settings */

export interface Settings {
  sound: boolean;
  voice: boolean;
  haptics: boolean;
  reminders: boolean;
  quiet: boolean;
  /** turns off chests, combos and countdowns for people who want calm */
  calm: boolean;
  /** the statue wears a training top */
  top?: boolean;
  /** "get up and move" reminders between two hours of the day */
  sitBreaks?: { everyMin: number; fromHour: number; toHour: number } | null;
}

/* ---------------------------------------------------------------- science */

export interface ScienceCard {
  id: string;
  /** e.g. "Why the streak has a safety net" */
  title: string;
  /** what the app does */
  mechanic: string;
  /** what the study found, plain words, with the number if there is one */
  finding: string;
  source: string;
  url: string;
  topic: 'habit' | 'reward' | 'social' | 'training' | 'safety';
}
