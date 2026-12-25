/**
 * The habit engine. Pure: state in, new state and events out (syncReminders is the one side effect).
 * No real money, XP cannot be bought, and grinding past a healthy amount earns nothing.
 */
import type {
  ChestKind, ChestReward, Dare, GameState, Item, MoveLog, Pattern, Profile, Quest, Rarity, RewardEvent, SessionLog, SetLog,
} from '../types';
import { PATTERNS } from '../types';
import { EX, TIERS, ladder, tierOf } from '../data/exercises';
import { addDays, dayKey, daysBetween, mondayOf, weekKey, weekday } from './dates';
import { ITEMS, itemPrice } from './items';
import { copy, emptyDay, newHabit, type DayStats, type FullState } from './state';
import { isRestDay } from './text';
import { fitQuests as fit, makeQuests, type LessonSets } from './quests';
import { ACHIEVEMENTS, metrics, type Metric } from './achievements';

export { dayKey, weekKey, addDays, ITEMS, itemPrice, ACHIEVEMENTS };
export { achievementList, type AchievementDef } from './achievements';
export { encodeDare, decodeDare, dareUrl, dareFromLocation } from './dare';
export { isRestDay, weekStrip, reminderPlan, syncReminders, openerLine } from './text';
export { lessonSets, type LessonSets } from './quests';
export { compact } from './compact';
export type { HabitState, Habit, DayStats } from './state';
export type { Dare };

/** `lesson` is what today's lesson holds, so the quests only ask for that. */
type Ctx = { profile: Profile; now: number; lesson?: LessonSets };
type Result = { game: GameState; events: RewardEvent[] };
const MAX_FREEZES = 3;
const MAX_CHESTS = 30;

export function initGame(now: number): GameState {
  const today = dayKey(now);
  const g: FullState = {
    xp: 40, chalk: 20,
    streak: { current: 0, best: 0, lastDay: null, freezes: 1, frozenDays: [], repair: null },
    quests: { day: '', list: [] },
    xpDays: {}, chests: ['steel'], pity: 0, items: [], equipped: {}, achievements: {}, boostUntil: 0, restDays: [],
    habit: newHabit(today),
  };
  return g;
}

/* ---------------------------------------------------------------- levels and XP */

const needFor = (level: number) => Math.round(60 + 35 * Math.pow(level - 1, 1.25));

export function levelInfo(xp: number): { level: number; into: number; need: number; pct: number } {
  let level = 1;
  let into = Math.max(0, Math.floor(xp) || 0);
  while (into >= needFor(level)) into -= needFor(level++);
  const need = needFor(level);
  return { level, into, need, pct: into / need };
}

/** Seconds of real work in a set. */
function workSec(s: Pick<SetLog, 'done' | 'unit' | 'exerciseId'>): number {
  const e = EX[s.exerciseId];
  const one = s.unit === 'sec' ? 1 : (e?.secPerRep ?? 3);
  return Math.min(600, Math.max(0, s.done) * one * (e?.unilateral ? 2 : 1));
}

/** Did the camera see it? A set on the person's own word only counts for part. */
const checked = (s: Pick<SetLog, 'source'>) => s.source === 'camera';
/** Less when they could have used the camera than when the move has none. */
const unchecked = (s: Pick<SetLog, 'exerciseId'>) => (EX[s.exerciseId]?.camera ? 0.35 : 0.6);

/** About 10 XP a session minute, assuming rest takes about as long as work (heuristic). */
export function setXp(log: SetLog, combo: number): number {
  const sec = workSec(log);
  if (sec <= 0) return 0;
  if (!checked(log)) return Math.max(1, Math.round((sec / 3) * unchecked(log)));
  const form = log.form === null ? 1 : 0.7 + 0.5 * Math.max(0, Math.min(100, log.form)) / 100;
  const mult = 1 + Math.min(20, Math.max(0, combo)) / 40;
  return Math.max(1, Math.round((sec / 3) * form * mult));
}

export const comboNext = (combo: number, quality: number): number =>
  quality >= 70 ? Math.min(999, combo + 1) : Math.floor(combo / 2);

export const rollGolden = (rand: number): boolean => rand < 0.04;

const RATE = { walk: 5, jog: 8, run: 10, cycle: 7, hike: 8 } as const;
export function moveXp(move: Omit<MoveLog, 'id' | 'xp'>): number {
  return Math.round((Math.min(180 * 60, Math.max(0, move.activeSec)) / 60) * RATE[move.kind]);
}

/** Average rate over [from, from+len] minutes: full up to `full`, half up to `stop`, nothing after. */
function capMult(from: number, len: number, full: number, stop: number): number {
  if (len <= 0) return from < full ? 1 : from < stop ? 0.5 : 0;
  const part = (lo: number, hi: number) => Math.max(0, Math.min(from + len, hi) - Math.max(from, lo));
  return (part(0, full) + 0.5 * part(full, stop)) / len;
}

/* ---------------------------------------------------------------- rollover */

/** `paid`: a run that is judged a second time does not earn the same freeze twice. */
function keepDay(g: FullState, paid = 0) {
  g.streak.current += 1;
  g.streak.best = Math.max(g.streak.best, g.streak.current);
  if (g.streak.current % 7 === 0 && g.streak.current > paid) g.streak.freezes = Math.min(MAX_FREEZES, g.streak.freezes + 1);
}

const restsPerWeek = (profile: Profile): number => Math.max(0, 7 - Math.max(2, Math.min(7, Math.round(profile.daysPerWeek))));

/** Keep how things stand before `day` is decided, two weeks back. */
function note(g: FullState, day: string) {
  const s = g.streak;
  const was = { day, current: s.current, freezes: s.freezes, repair: s.repair && { ...s.repair } };
  g.habit.judged = [...(g.habit.judged ?? []).filter((x) => x.day < day), was].slice(-15);
}

/** A finished day with nothing on it: a rest day, else a freeze (answers true), else the run ends. */
function judge(g: FullState, d: string, rests: number, paid = 0): boolean {
  if (g.streak.current <= 0) return false;
  const mon = mondayOf(d);
  if (g.habit.rested.filter((k) => k >= mon && k < d).length < rests) {
    g.habit.rested.push(d);
    g.streak.lastDay = d;
    keepDay(g, paid);
  } else if (g.streak.freezes > 0) {
    g.streak.freezes -= 1;
    g.streak.frozenDays.push(d);
    return true;
  } else {
    g.streak.repair = { value: g.streak.current, need: 2, done: 0, until: addDays(d, 3) };
    g.streak.current = 0;
  }
  return false;
}

/** Judge every finished day since the last visit, then refresh today's counters. */
function roll(g: FullState, ctx: Ctx, events: RewardEvent[]) {
  const today = dayKey(ctx.now);
  const h = g.habit;
  const rests = restsPerWeek(ctx.profile);
  let froze = 0;
  let d = addDays(h.checked, 1);
  if (daysBetween(d, today) > 400) d = addDays(today, -400);
  for (; d < today; d = addDays(d, 1)) {
    h.checked = d;
    note(g, d);
    if (!h.done.includes(d) && judge(g, d, rests)) froze += 1;
  }
  if (froze) events.push({ type: 'freezeUsed', days: froze });
  if (g.streak.repair && today > g.streak.repair.until) g.streak.repair = null;
  if (h.today.key < today) {
    h.recent = [...h.recent, h.today].slice(-14);
    h.today = emptyDay(today);
  }
  if (g.quests.day !== today) {
    if (g.quests.day) h.before = g.quests;
    g.quests = { day: today, list: makeQuests(today, ctx.profile, h, isRestDay(g, ctx.profile, ctx.now), new Date(ctx.now).getHours(), ctx.lesson) };
  }
  const oldest = addDays(today, -119);
  for (const k of Object.keys(g.xpDays)) if (k < oldest) delete g.xpDays[k];
  const keep = (l: string[]) => l.filter((k) => k >= oldest);
  h.done = keep(h.done);
  h.rested = keep(h.rested);
  g.streak.frozenDays = keep(g.streak.frozenDays);
  g.restDays = keep(g.restDays);
}

export function tick(g: GameState, ctx: Ctx): Result {
  const c = copy(g, ctx.now);
  const events: RewardEvent[] = [];
  roll(c, ctx, events);
  return { game: c, events };
}

/** Keep today's untouched sets quest to something the lesson being started really has. */
export function fitQuests(g: GameState, lesson: LessonSets): GameState {
  const list = fit(g.quests.list, lesson);
  return list.every((q, i) => q === g.quests.list[i]) ? g : { ...g, quests: { ...g.quests, list } };
}

function grantChest(g: FullState, events: RewardEvent[], chest: ChestKind = 'steel') {
  if (g.chests.length >= MAX_CHESTS) return;
  g.chests.push(chest);
  events.push({ type: 'chest', chest });
}

function addXp(g: FullState, amount: number, label: string, now: number, events: RewardEvent[]) {
  const before = levelInfo(g.xp).level;
  const n = Math.max(0, Math.round(amount));
  g.xp += n;
  const key = dayKey(now);
  g.xpDays[key] = (g.xpDays[key] ?? 0) + n;
  events.push({ type: 'xp', amount: n, label });
  for (let l = before + 1; l <= levelInfo(g.xp).level; l++) {
    events.push({ type: 'levelUp', level: l });
    grantChest(g, events);
  }
}

/** Mark today as kept by real activity. */
function countToday(g: FullState, today: string, events: RewardEvent[]) {
  if (g.habit.done.includes(today)) return;
  g.habit.done.push(today);
  g.streak.lastDay = today;
  keepDay(g);
  events.push({ type: 'streak', days: g.streak.current });
}

function progress(list: Quest[], events: RewardEvent[], add: (kind: string, pattern?: Pattern) => number) {
  for (const q of list) {
    if (q.progress >= q.goal) continue;
    const n = add(q.kind, q.pattern);
    // combo is a best-so-far, everything else accumulates
    q.progress = Math.min(q.goal, q.kind === 'combo' ? Math.max(q.progress, n) : q.progress + n);
    if (q.progress >= q.goal - 1e-6) {
      q.progress = q.goal;
      events.push({ type: 'quest', quest: { ...q } });
    }
  }
}

function grantAchievements(g: FullState, m: Partial<Record<Metric, number>>, now: number, events: RewardEvent[]) {
  for (const a of ACHIEVEMENTS) {
    if (g.achievements[a.id] !== undefined || (m[a.metric] ?? 0) < a.goal) continue;
    g.achievements[a.id] = now;
    g.chalk += 20;
    events.push({ type: 'achievement', id: a.id, title: a.title });
  }
}

export function finishSession(
  g: GameState,
  log: SessionLog,
  ctx: Ctx & { sessions: SessionLog[]; abilityBefore: Record<Pattern, number>; abilityAfter: Record<Pattern, number> },
): Result {
  const c = copy(g, ctx.now);
  const events: RewardEvent[] = [];
  roll(c, ctx, events);
  const h = c.habit;
  const today = dayKey(ctx.now);
  const sets = log.sets.filter((s) => s.done > 0);
  const work = sets.reduce((a, s) => a + workSec(s), 0) / 60;
  // Wall clock, limited by the work actually logged so an idle open screen earns nothing.
  const minutes = sets.length ? Math.max(0, Math.min((log.endedAt - log.startedAt) / 60000, work * 3 + 2, 120)) : 0;
  const prior = h.today.strengthMin;
  h.today.strengthMin += minutes;
  const capped = prior >= 75;
  // One honest set is enough to keep the day: a minute on the clock, or half a minute of real work done quickly.
  // Quests and the streak also need one set somebody could check: the camera, or a move that has none.
  const witnessed = sets.some((s) => checked(s) || !EX[s.exerciseId]?.camera);
  const counts = witnessed && (minutes >= 1 || work >= 0.5);

  // The player's running total includes combos and golden reps; never trust it above the possible maximum.
  const computed = sets.reduce((a, s) => a + setXp(s, 0), 0);
  const ceiling = sets.reduce((a, s) => a + setXp(s, 20), 0) * 2;
  let raw = log.xp > 0 ? Math.min(log.xp, ceiling) : computed;
  raw *= capMult(prior, minutes, 45, 75);
  let label = capped ? 'Enough for today. Rest is where strength builds' : prior + minutes > 45 ? 'Big day. XP slows down so you can recover' : 'Session done';
  if (h.boostDay === today && h.today.boostMin < 15 && minutes > 0 && !capped) {
    const used = Math.min(minutes, 15 - h.today.boostMin);
    raw *= 1 + used / minutes;
    h.today.boostMin += used;
    label = 'Session done with double XP';
  }
  if (sets.length && !witnessed) label = 'Logged. One camera-checked set keeps your streak';
  addXp(c, raw, label, ctx.now, events);

  if (counts) {
    countToday(c, today, events);
    const r = c.streak.repair;
    if (r && today <= r.until) {
      r.done += 1;
      if (r.done >= r.need) {
        c.streak.current += r.value;
        c.streak.best = Math.max(c.streak.best, c.streak.current);
        c.streak.repair = null;
        h.judged = [];
        events.push({ type: 'streak', days: c.streak.current, repaired: true });
      }
    }
    if (h.chestDay < today && !capped) {
      h.chestDay = today;
      grantChest(c, events);
    }
  }

  const earlier = ctx.sessions.filter((s) => s.id !== log.id);
  if (!capped) {
    const clean = sets.reduce((a, s) => a + (s.cleanReps ?? 0), 0);
    h.today.cleanReps += clean;
    if (witnessed) progress(c.quests.list, events, (kind, pattern) => {
      if (kind === 'session') return counts ? 1 : 0;
      if (kind === 'minutes') return minutes;
      if (kind === 'cleanReps') return clean;
      if (kind === 'combo') return log.bestCombo;
      if (kind === 'pattern') return sets.filter((s) => EX[s.exerciseId]?.pattern === pattern).length;
      if (kind === 'posture') return sets.filter((s) => EX[s.exerciseId]?.pattern === 'posture' || EX[s.exerciseId]?.role === 'mobility').length;
      if (kind === 'early') return counts && new Date(log.startedAt).getHours() < 9 ? 1 : 0;
      return 0;
    });

    // a record needs a witness, when the move has a camera
    const best = (list: SetLog[]) => {
      const m = new Map<string, number>();
      for (const s of list.filter((x) => checked(x) || !EX[x.exerciseId]?.camera)) m.set(s.exerciseId, Math.max(m.get(s.exerciseId) ?? 0, s.done));
      return m;
    };
    const old = best(earlier.flatMap((s) => s.sets));
    for (const [exerciseId, value] of best(sets)) {
      const previous = Math.max(old.get(exerciseId) ?? 0, h.archive?.best[exerciseId] ?? 0);
      if (previous > 0 && value > previous) events.push({ type: 'record', exerciseId, value, previous });
    }
  }

  // Real ability gains are always announced, they are earned, not farmed.
  for (const p of PATTERNS) {
    const a = ctx.abilityBefore[p];
    const b = ctx.abilityAfter[p];
    if (!(b > a)) continue;
    const tier = tierOf(b);
    if (TIERS.findIndex((t) => t.tier === tier) > TIERS.findIndex((t) => t.tier === tierOf(a))) events.push({ type: 'tierUp', pattern: p, tier });
    for (const e of ladder(p)) if (e.level > a && e.level <= b) events.push({ type: 'unlock', exerciseId: e.id });
  }

  if (!capped) grantAchievements(c, metrics(c, [...earlier, log], h.totals), ctx.now, events);
  return { game: c, events };
}

/** The counters of a day that is already over. */
function pastDay(g: FullState, key: string): DayStats {
  const h = g.habit;
  let d = h.recent.find((x) => x.key === key);
  if (!d) {
    d = emptyDay(key);
    h.recent = [...h.recent, d].sort((a, b) => (a.key < b.key ? -1 : 1)).slice(-14);
  }
  return d;
}

/**
 * Real activity turned up for a day that was already judged: judge again from that day on, with it counted.
 * A rest day or freeze it used comes back, and so does a run it broke. It never leaves anyone worse off.
 */
function backfill(g: FullState, day: string, today: string, rests: number, events: RewardEvent[]) {
  const h = g.habit, s = g.streak;
  if (h.done.includes(day) || daysBetween(day, today) > 14) return;
  h.done = [...h.done, day].sort();
  if (!s.lastDay || day > s.lastDay) s.lastDay = day;
  const from = h.judged?.find((x) => x.day === day);
  if (!from) return;
  const again = JSON.parse(JSON.stringify(g)) as FullState;
  const t = again.streak, paid = Math.max(s.current, s.repair?.value ?? 0);
  t.freezes = Math.min(MAX_FREEZES, t.freezes + t.frozenDays.filter((k) => k >= day).length);
  t.frozenDays = t.frozenDays.filter((k) => k < day);
  again.habit.rested = again.habit.rested.filter((k) => k < day);
  t.current = from.current;
  t.repair = from.repair && { ...from.repair };
  for (let d = day; d <= today; d = addDays(d, 1)) {
    if (d < today) note(again, d);
    if (again.habit.done.includes(d)) keepDay(again, paid);
    else if (d < today) judge(again, d, rests, paid);
  }
  if (t.repair && t.repair.until === s.repair?.until) t.repair.done = s.repair.done;
  if (t.repair && today > t.repair.until) t.repair = null;
  const worth = [t.current - s.current, (t.repair?.value ?? 0) - (s.repair?.value ?? 0), t.freezes - s.freezes].find((x) => x !== 0) ?? 0;
  if (worth < 0) return;
  const longer = t.current > s.current, repaired = !!s.repair && !t.repair;
  g.streak = t;
  g.habit = again.habit;
  if (longer) events.push({ type: 'streak', days: t.current, ...(repaired ? { repaired } : {}) });
}

/** A sensor that loses its way must never turn the totals into nonsense. */
const amount = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

/** A walk or ride belongs to the day it happened, even when it is found later. */
export function finishMove(g: GameState, found: MoveLog, ctx: Ctx): Result {
  const move: MoveLog = {
    ...found, activeSec: amount(found.activeSec), steps: amount(found.steps), distanceM: amount(found.distanceM), climbM: amount(found.climbM),
  };
  const c = copy(g, ctx.now);
  const events: RewardEvent[] = [];
  roll(c, ctx, events);
  const today = dayKey(ctx.now);
  const started = Number.isFinite(move.startedAt) ? dayKey(move.startedAt) : today;
  const late = started < today;
  const stats = late ? pastDay(c, started) : c.habit.today;
  const at = late ? move.startedAt : ctx.now;
  const min = move.activeSec / 60;
  const prior = stats.moveMin;
  stats.moveMin += min;
  // Heuristic cap for moving: full XP for 60 minutes a day, half to 120, then none.
  const raw = moveXp(move) * capMult(prior, min, 60, 120);
  addXp(c, raw, prior >= 120 ? 'Great effort. Time to rest' : 'Movement logged', at, events);
  if (stats.moveMin >= 8) {
    if (late) backfill(c, started, today, restsPerWeek(ctx.profile), events);
    else countToday(c, today, events);
  }
  // read after the backfill: it can hand back a new one
  const h = c.habit;
  if (prior < 120) {
    h.totals.moveM += move.distanceM;
    h.totals.steps += move.steps;
    h.totals.climbM += move.climbM;
    const add = (kind: string) => (kind === 'moveMin' ? min : kind === 'steps' ? move.steps : 0);
    if (!late) progress(c.quests.list, events, add);
    else if (h.before?.day === started) {
      // that day's quests are no longer on screen, so finishing one pays out by itself
      const done: RewardEvent[] = [];
      progress(h.before.list, done, add);
      for (const e of done) {
        if (e.type !== 'quest') continue;
        const q = h.before.list.find((x) => x.id === e.quest.id)!;
        q.claimed = true;
        events.push({ type: 'quest', quest: { ...q } });
        addXp(c, q.xp, q.title, at, events);
      }
    }
    grantAchievements(c, {
      moveKm: Math.floor(h.totals.moveM / 1000), steps: h.totals.steps, xp: c.xp, streak: c.streak.best,
    }, ctx.now, events);
  }
  return { game: c, events };
}

export function claimQuest(g: GameState, id: string): Result {
  const found = g.quests.list.find((q) => q.id === id);
  if (!found || found.claimed || found.progress < found.goal) return { game: g, events: [] };
  // Noon of the quest day: claiming late still credits the day it was earned.
  const [y, m, d] = g.quests.day.split('-').map(Number);
  const now = new Date(y!, m! - 1, d!, 12).getTime();
  const c = copy(g, now);
  const events: RewardEvent[] = [];
  const q = c.quests.list.find((x) => x.id === id)!;
  q.claimed = true;
  events.push({ type: 'quest', quest: { ...q } });
  addXp(c, q.xp, q.title, now, events);
  if (c.habit.sweepDay < c.quests.day && c.quests.list.every((x) => x.claimed)) {
    c.habit.sweepDay = c.quests.day;
    grantChest(c, events);
  }
  return { game: c, events };
}

/* ---------------------------------------------------------------- chests and shop */

const RANK: ChestKind[] = ['steel', 'chrome', 'gold'];
const ODDS: Record<ChestKind, { item: number; pool: [Rarity, number][]; chalk: number }> = {
  steel: { item: 0.15, pool: [['common', 0.8], ['rare', 0.2]], chalk: 10 },
  chrome: { item: 0.6, pool: [['common', 0.35], ['rare', 0.5], ['epic', 0.15]], chalk: 25 },
  gold: { item: 1, pool: [['rare', 0.45], ['epic', 0.4], ['legendary', 0.15]], chalk: 60 },
};

export function openChest(g: GameState, rand: () => number): { game: GameState; kind: ChestKind; reward: ChestReward } | null {
  if (!g.chests.length) return null;
  const c = copy(g, Date.now());
  const h = c.habit;
  const stored = c.chests.shift()!;
  const r = rand();
  let kind: ChestKind = r < 0.05 ? 'gold' : r < 0.25 ? 'chrome' : 'steel';
  if (RANK.indexOf(stored) > RANK.indexOf(kind)) kind = stored;
  const unowned = ITEMS.filter((i) => !c.items.includes(i.id));
  const big = (i: Item) => i.rarity === 'epic' || i.rarity === 'legendary';
  const duePity = c.pity >= 19 && unowned.some(big);
  if (kind === 'steel' && (h.chromeGap >= 7 || duePity)) kind = 'chrome';
  const odds = ODDS[kind];

  let item: Item | null = null;
  // First ever chest always holds an item.
  if (duePity || !c.items.length || rand() < odds.item) {
    let pool: Item[] = [];
    if (duePity) pool = unowned.filter(big);
    else {
      let x = rand();
      const rarity = odds.pool.find(([, p]) => (x -= p) < 0)?.[0] ?? odds.pool[0]![0];
      pool = unowned.filter((i) => i.rarity === rarity);
      if (!pool.length) pool = unowned.filter((i) => !big(i));
    }
    item = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))] ?? null;
  }
  // Chalk has a long tail: usually near the base, sometimes several times more.
  let chalk = Math.round(odds.chalk * Math.min(10, Math.pow(Math.max(1e-6, 1 - rand()), -0.6)));
  let freeze = rand() < 0.08;
  if (freeze && c.streak.freezes >= MAX_FREEZES) { freeze = false; chalk += 25; }
  const xpBoost = rand() < 0.1;

  h.chromeGap = kind === 'steel' ? h.chromeGap + 1 : 0;
  c.pity = item && big(item) ? 0 : c.pity + 1;
  if (item) c.items.push(item.id);
  c.chalk += chalk;
  if (freeze) c.streak.freezes += 1;
  if (xpBoost) {
    // Double XP covers the first 15 minutes of the next day.
    const next = addDays(dayKey(Date.now()) > h.today.key ? dayKey(Date.now()) : h.today.key, 1);
    h.boostDay = next;
    const [y, m, d] = next.split('-').map(Number);
    c.boostUntil = new Date(y!, m! - 1, d!, 23, 59, 59).getTime();
  }
  return { game: c, kind, reward: { chalk, item, freeze, xpBoost } };
}

export function equip(g: GameState, itemId: string): GameState {
  const item = ITEMS.find((i) => i.id === itemId);
  if (!item || !g.items.includes(itemId)) return g;
  return { ...g, equipped: { ...g.equipped, [item.slot]: itemId } };
}

export function buyItem(g: GameState, itemId: string): GameState | null {
  const item = ITEMS.find((i) => i.id === itemId);
  if (!item || g.items.includes(itemId) || g.chalk < itemPrice(item)) return null;
  return { ...g, chalk: g.chalk - itemPrice(item), items: [...g.items, itemId] };
}

export function planRest(g: GameState, key: string): GameState {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || g.restDays.includes(key)) return g;
  const mon = mondayOf(key);
  if (g.restDays.filter((k) => mondayOf(k) === mon).length >= 5) return g;
  return { ...g, restDays: [...g.restDays, key] };
}

/* ---------------------------------------------------------------- race and nudges */

export function ghostRace(g: GameState, now: number): { you: number[]; ghost: number[]; youTotal: number; ghostTotal: number; lead: number; message: string } {
  const today = dayKey(now);
  const mon = mondayOf(today);
  const idx = weekday(today);
  const week = (start: string) => Array.from({ length: 7 }, (_, i) => g.xpDays[addDays(start, i)] ?? 0);
  const cum = (a: number[]) => a.map((_, i) => a.slice(0, i + 1).reduce((x, y) => x + y, 0));
  let best: number[] = [];
  let bestTotal = 0;
  for (let w = 1; w <= 8; w++) {
    const days = week(addDays(mon, -7 * w));
    const total = days.reduce((a, b) => a + b, 0);
    if (total > bestTotal) { best = days; bestTotal = total; }
  }
  const pace = !bestTotal;
  // No past week yet: a steady pace line of about three short sessions (heuristic).
  const ghost = pace ? Array.from({ length: 7 }, (_, i) => (i + 1) * 60) : cum(best);
  const you = cum(week(mon).map((v, i) => (i <= idx ? v : 0)));
  const lead = you[idx]! - ghost[idx]!;
  const name = pace ? 'the starter pace' : 'your best week';
  const message = lead > 0 ? `You are ${lead} XP ahead of ${name}.`
    : lead === 0 ? `You are level with ${name}.`
      : -lead <= 80 ? `Just ${-lead} XP to catch ${name}.` : `${name[0]!.toUpperCase()}${name.slice(1)} is ${-lead} XP ahead. One session closes a lot of that.`;
  return { you, ghost, youTotal: you[6]!, ghostTotal: ghost[6]!, lead, message };
}

/** Goal gradient: a line only when something is genuinely close. */
export function goalNudge(g: GameState, now: number): string | null {
  const l = levelInfo(g.xp);
  if (l.need - l.into <= 60) return `${l.need - l.into} XP to level ${l.level + 1}.`;
  const race = ghostRace(g, now);
  if (race.lead < 0 && race.lead >= -80) return race.message;
  return null;
}

/** The next ladder step when it is within a few ability points. */
export function unlockNudge(ability: Record<Pattern, number>): { exerciseId: string; message: string } | null {
  let found: { exerciseId: string; gap: number } | null = null;
  for (const p of PATTERNS) {
    const next = ladder(p).find((e) => e.level > ability[p]);
    if (next && next.level - ability[p] <= 4 && (!found || next.level - ability[p] < found.gap)) found = { exerciseId: next.id, gap: next.level - ability[p] };
  }
  return found ? { exerciseId: found.exerciseId, message: `${EX[found.exerciseId]!.name} is almost unlocked.` } : null;
}

