import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Assessment, BrainState, PainNote, ChestKind, ChestReward, Dare, Energy, GameState, MoveLog, Pattern, PlanRequest,
  PostureScan, Profile, RewardEvent, SessionLog, SessionPlan, SetLog, Settings,
} from '../types';
import { PATTERNS } from '../types';
import * as engine from '../engine';
import * as game from '../game';

export type Route =
  | { name: 'home' } | { name: 'move' } | { name: 'body' } | { name: 'you' }
  | { name: 'workout' } | { name: 'rewards' }
  | { name: 'ladder'; pattern: Pattern }
  | { name: 'posture' } | { name: 'science' } | { name: 'shop' }
  | { name: 'dare' } | { name: 'assess' };

/** A workout in progress. Persisted, so closing the app mid-set loses nothing. */
export interface ActiveSession {
  plan: SessionPlan;
  index: number;
  sets: SetLog[];
  startedAt: number;
  xp: number;
  combo: number;
  bestCombo: number;
  goldenReps: number;
  /** set when this session answers a friend's dare */
  dare: Dare | null;
}

/** Everything the reward screen needs to play back. */
export interface RewardReel {
  kind: 'session' | 'move';
  title: string;
  events: RewardEvent[];
  xp: number;
  session: SessionLog | null;
  move: MoveLog | null;
  before: Record<Pattern, number>;
  after: Record<Pattern, number>;
  scoreBefore: number;
  scoreAfter: number;
  dare: Dare | null;
}

export interface PlanPrefs { minutes: number; energy: Energy; focus: Pattern | null }

interface AppState {
  profile: Profile | null;
  assessment: Assessment | null;
  brain: BrainState | null;
  game: GameState;
  sessions: SessionLog[];
  moves: MoveLog[];
  scans: PostureScan[];
  settings: Settings;
  prefs: PlanPrefs;
  active: ActiveSession | null;
  /** the "getting to know you" check is done or skipped */
  assessed: boolean;
  /** dare that arrived through a link and has not been answered */
  incoming: Dare | null;
  reel: RewardReel | null;
  route: Route;

  go: (r: Route) => void;
  open: () => void;
  setPrefs: (p: Partial<PlanPrefs>) => void;
  setSettings: (s: Partial<Settings>) => void;
  updateProfile: (p: Partial<Profile>) => void;

  finishOnboarding: (p: Profile, a: Assessment) => void;
  makePlan: () => SessionPlan | null;
  startSession: (plan: SessionPlan, dare?: Dare | null) => void;
  recordSet: (log: SetLog, extra: { xp: number; combo: number; bestCombo: number; golden: number }) => void;
  skipStep: () => void;
  swapStep: (reason: 'hard' | 'easy' | 'hurts' | 'gear') => void;
  endSession: () => void;
  saveMove: (m: Omit<MoveLog, 'id' | 'xp'>) => void;
  saveScan: (s: PostureScan) => void;
  /** a movement the app noticed by itself: banked without leaving the current screen */
  autoMove: (m: Omit<MoveLog, 'id' | 'xp'>) => void;
  /** checked: the camera counted it and the number was not raised by hand afterwards */
  recordTest: (exerciseId: string, value: number, checked?: boolean) => void;
  /** remember a pain and rework what is left of the lesson */
  reportPain: (note: Omit<PainNote, 't'>) => void;
  finishAssessment: () => void;
  openChest: () => { kind: ChestKind; reward: ChestReward } | null;
  claimQuest: (id: string) => RewardEvent[];
  equip: (id: string) => void;
  buy: (id: string) => boolean;
  receiveDare: (d: Dare | null) => void;
  importData: (json: string) => boolean;
  exportData: () => string;
  resetAll: () => void;
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function abilities(brain: BrainState | null, now = Date.now()): Record<Pattern, number> {
  return Object.fromEntries(PATTERNS.map((p) => [p, brain ? engine.abilityNow(brain, p, now) : 0])) as Record<Pattern, number>;
}

export function planRequest(s: Pick<AppState, 'prefs' | 'profile' | 'settings'>): PlanRequest {
  return {
    minutes: s.prefs.minutes,
    now: Date.now(),
    energy: s.prefs.energy,
    equipment: s.profile?.equipment ?? [],
    quiet: s.settings.quiet,
    focus: s.prefs.focus,
  };
}

const DEFAULT_SETTINGS: Settings = { sound: true, voice: true, haptics: true, reminders: true, quiet: false, calm: false };

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      profile: null,
      assessment: null,
      brain: null,
      game: game.initGame(Date.now()),
      sessions: [],
      moves: [],
      scans: [],
      settings: DEFAULT_SETTINGS,
      prefs: { minutes: 15, energy: 3, focus: null },
      active: null,
      assessed: false,
      incoming: null,
      reel: null,
      route: { name: 'home' },

      go: (route) => { set({ route }); window.scrollTo(0, 0); },

      /** Called on every open and when the app returns to the foreground. */
      open: () => {
        const { profile, game: g, brain, sessions, settings } = get();
        if (!profile || !brain) return;
        const now = Date.now();
        const r = game.tick(g, { profile, now });
        set({ game: r.game, brain: engine.snapshot(brain, now) });
        if (settings.reminders) void game.syncReminders(game.reminderPlan(r.game, profile, sessions, now)).catch(() => {});
        else void game.syncReminders([]).catch(() => {});
      },

      setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),
      setSettings: (p) => { set((s) => ({ settings: { ...s.settings, ...p } })); if ('reminders' in p) get().open(); },
      updateProfile: (p) => set((s) => (s.profile ? { profile: { ...s.profile, ...p } } : {})),

      finishOnboarding: (profile, assessment) => {
        const now = Date.now();
        const brain = engine.snapshot(engine.initBrain(profile, assessment, now), now);
        const g = game.tick(game.initGame(now), { profile, now }).game;
        set({
          profile, assessment, brain, game: g, assessed: false,
          prefs: { minutes: profile.minutes, energy: 3, focus: null },
          route: { name: 'home' },
        });
      },

      makePlan: () => {
        const s = get();
        if (!s.profile || !s.brain) return null;
        return engine.planSession(s.brain, s.profile, s.sessions, s.moves, planRequest(s));
      },

      startSession: (plan, dare = null) => set({
        active: { plan, index: 0, sets: [], startedAt: Date.now(), xp: 0, combo: 0, bestCombo: 0, goldenReps: 0, dare },
        route: { name: 'workout' },
      }),

      recordSet: (log, extra) => {
        const { active, brain } = get();
        if (!active || !brain) return;
        const nextBrain = engine.applySet(brain, log);
        const plan = active.dare ? active.plan : engine.adaptMidSession(nextBrain, active.plan, active.index, log);
        set({
          brain: nextBrain,
          active: {
            ...active, plan, index: active.index + 1, sets: [...active.sets, log],
            xp: active.xp + extra.xp, combo: extra.combo,
            bestCombo: Math.max(active.bestCombo, extra.bestCombo), goldenReps: active.goldenReps + extra.golden,
          },
        });
      },

      skipStep: () => set((s) => (s.active ? { active: { ...s.active, index: s.active.index + 1 } } : {})),

      swapStep: (reason) => {
        const s = get();
        if (!s.active || !s.brain || !s.profile) return;
        const left = Math.max(3, Math.round((s.active.plan.estSeconds - (Date.now() - s.active.startedAt) / 1000) / 60));
        const plan = engine.swapStep(s.brain, s.profile, s.active.plan, s.active.index, reason, { ...planRequest(s), minutes: left });
        set({ active: { ...s.active, plan } });
      },

      endSession: () => {
        const s = get();
        const a = s.active;
        if (!a || !s.profile || !s.brain) { set({ active: null, route: { name: 'home' } }); return; }
        if (a.sets.length === 0) { set({ active: null, route: { name: 'home' } }); return; }
        const now = Date.now();
        const log: SessionLog = {
          id: uid(), planId: a.plan.id, title: a.plan.title, kind: a.plan.kind,
          startedAt: a.startedAt, endedAt: now, minutesPlanned: a.plan.minutes,
          sets: a.sets, xp: Math.round(a.xp), bestCombo: a.bestCombo, goldenReps: a.goldenReps,
        };
        const lastSnap = s.brain.history.at(-1);
        const after = abilities(s.brain, now);
        const before = beforeSession(s, a.startedAt, after, lastSnap?.ability);
        const r = game.finishSession(s.game, log, { profile: s.profile, now, sessions: s.sessions, abilityBefore: before, abilityAfter: after });
        const brain = engine.snapshot(s.brain, now);
        const banked = r.events.filter((e) => e.type === 'xp').reduce((n, e) => n + (e.type === 'xp' ? e.amount : 0), 0);
        const sessions = [...s.sessions, { ...log, xp: banked || log.xp }];
        set({
          game: r.game, brain, sessions, active: null, route: { name: 'rewards' },
          incoming: a.dare ? null : s.incoming,
          reel: {
            kind: 'session', title: a.plan.title, events: r.events, xp: banked, session: log, move: null,
            before, after, scoreBefore: mean(before), scoreAfter: mean(after), dare: a.dare,
          },
        });
      },

      saveMove: (m) => {
        const s = get();
        if (!s.profile || !s.brain) return;
        const now = Date.now();
        const move: MoveLog = { ...m, id: uid(), xp: game.moveXp(m) };
        const before = abilities(s.brain, now);
        const brain = engine.snapshot(engine.applyMove(s.brain, move), now);
        const after = abilities(brain, now);
        const r = game.finishMove(s.game, move, { profile: s.profile, now });
        set({
          brain, game: r.game, moves: [...s.moves, move], route: { name: 'rewards' },
          reel: { kind: 'move', title: 'Out and moving', events: r.events, xp: move.xp, session: null, move, before, after, scoreBefore: mean(before), scoreAfter: mean(after), dare: null },
        });
      },

      autoMove: (m) => {
        const s = get();
        if (!s.profile || !s.brain) return;
        // the same stretch of time is never banked twice
        if (s.moves.some((x) => m.startedAt < x.endedAt && m.endedAt > x.startedAt)) return;
        const now = Date.now();
        const move: MoveLog = { ...m, id: uid(), xp: game.moveXp(m) };
        const brain = engine.snapshot(engine.applyMove(s.brain, move), now);
        const r = game.finishMove(s.game, move, { profile: s.profile, now });
        set({ brain, game: r.game, moves: [...s.moves, move] });
      },

      recordTest: (exerciseId, value, checked = true) => { const b = get().brain; if (b) set({ brain: engine.applyTest(b, exerciseId, value, Date.now(), checked) }); },
      reportPain: (note) => {
        const s = get();
        if (!s.profile || !s.brain) return;
        const full: PainNote = { ...note, t: Date.now() };
        const profile = { ...s.profile, pain: [...(s.profile.pain ?? []).filter((p) => p.spot !== full.spot), full] };
        const active = s.active ? { ...s.active, plan: engine.applyPain(s.brain, profile, s.active.plan, s.active.index, full, planRequest({ ...s, profile })) } : s.active;
        set({ profile, active });
      },
      finishAssessment: () => { const b = get().brain; set({ assessed: true, brain: b ? engine.snapshot(b, Date.now()) : b, route: { name: 'home' } }); },

      saveScan: (scan) => set((s) => ({ scans: [...s.scans, scan] })),

      openChest: () => {
        const r = game.openChest(get().game, Math.random);
        if (!r) return null;
        set({ game: r.game });
        return { kind: r.kind, reward: r.reward };
      },

      claimQuest: (id) => { const r = game.claimQuest(get().game, id); set({ game: r.game }); return r.events; },
      equip: (id) => set((s) => ({ game: game.equip(s.game, id) })),
      buy: (id) => { const g = game.buyItem(get().game, id); if (!g) return false; set({ game: g }); return true; },
      receiveDare: (incoming) => set({ incoming }),

      exportData: () => {
        const { profile, assessment, brain, game: g, sessions, moves, scans, settings, prefs, assessed } = get();
        return JSON.stringify({ app: 'strengthful', v: 1, assessed, profile, assessment, brain, game: g, sessions, moves, scans, settings, prefs });
      },
      importData: (json) => {
        try {
          const d = JSON.parse(json);
          if (d?.app !== 'strengthful' || !d.profile || !d.brain || !d.game || !Array.isArray(d.sessions)) return false;
          set({
            profile: d.profile, assessment: d.assessment ?? null, brain: d.brain, game: d.game, sessions: d.sessions,
            moves: d.moves ?? [], scans: d.scans ?? [], assessed: !!d.assessed, settings: { ...DEFAULT_SETTINGS, ...d.settings },
            prefs: d.prefs ?? { minutes: 15, energy: 3, focus: null }, active: null, reel: null, route: { name: 'home' },
          });
          return true;
        } catch { return false; }
      },
      resetAll: () => set({
        profile: null, assessment: null, brain: null, game: game.initGame(Date.now()), sessions: [], moves: [], scans: [],
        settings: DEFAULT_SETTINGS, prefs: { minutes: 15, energy: 3, focus: null }, active: null, assessed: false, incoming: null, reel: null,
        route: { name: 'home' },
      }),
    }),
    {
      name: 'strengthful-v1',
      partialize: (s) => ({
        profile: s.profile, assessment: s.assessment, brain: s.brain, game: s.game, sessions: s.sessions, moves: s.moves,
        scans: s.scans, settings: s.settings, prefs: s.prefs, active: s.active, incoming: s.incoming, assessed: s.assessed,
      }),
    },
  ),
);

const mean = (a: Record<Pattern, number>) => PATTERNS.reduce((n, p) => n + a[p], 0) / PATTERNS.length;

/** Ability at the moment the session started, kept outside React so mid-session updates do not hide the gain. */
let startAbility: { at: number; ability: Record<Pattern, number> } | null = null;
useApp.subscribe((s, prev) => {
  if (s.active && s.active.startedAt !== prev.active?.startedAt) {
    startAbility = { at: s.active.startedAt, ability: abilities(prev.brain ?? s.brain, s.active.startedAt) };
  }
});
function beforeSession(_s: AppState, startedAt: number, after: Record<Pattern, number>, snap?: Record<Pattern, number>) {
  if (startAbility && startAbility.at === startedAt) return startAbility.ability;
  return snap ?? after;
}
