import { painDetail } from '../engine/spots';
import type { GameState, Profile, SessionLog, Settings } from '../types';
import { addDays, at, dayKey, daysBetween, mondayOf, weekday } from './dates';
import { activeDays, habitOf, trainedInWeekBefore } from './state';

/** Weekdays (0 = Monday) the plan spreads training over. */
const SCHEDULE: Record<number, number[]> = {
  2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6],
};

export function isRestDay(g: GameState, profile: Profile, now: number): boolean {
  const key = dayKey(now);
  if (g.restDays.includes(key)) return true;
  const per = Math.max(2, Math.min(7, Math.round(profile.daysPerWeek)));
  const done = trainedInWeekBefore(g, key);
  if (done >= per) return true;
  const plan = SCHEDULE[per]!;
  const idx = weekday(key);
  // Not a scheduled day and not behind: rest. Behind schedule: today can make it up.
  return !plan.includes(idx) && done >= plan.filter((d) => d < idx).length;
}

export type DayState = 'done' | 'rest' | 'frozen' | 'missed' | 'today' | 'ahead';

export function weekStrip(g: GameState, profile: Profile, now: number): { key: string; label: string; state: DayState }[] {
  const today = dayKey(now);
  const mon = mondayOf(today);
  const h = habitOf(g);
  const done = new Set(activeDays(g));
  const first = h?.first ?? dayKey(profile.createdAt);
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => {
    const key = addDays(mon, i);
    let state: DayState;
    if (done.has(key)) state = 'done';
    else if (g.streak.frozenDays.includes(key)) state = 'frozen';
    else if (key === today) state = 'today';
    else if (key > today) state = g.restDays.includes(key) ? 'rest' : 'ahead';
    else if (key < first || h?.rested.includes(key) || g.restDays.includes(key)) state = 'rest';
    else state = 'missed';
    return { key, label, state };
  });
}

const MESSAGES: [string, string][] = [
  ['Your next rep is waiting', '{anchor}Today has a fresh set of quests.'],
  ['You are someone who trains', '{anchor}A short session keeps that true.'],
  ['What will your form score be?', '{anchor}Two minutes is enough to find out.'],
  ['A box is up for grabs', '{anchor}Your first session today earns one.'],
  ['Small session, real strength', '{anchor}Start with one easy set.'],
  ['Ready when you are', '{anchor}Your plan is already built for today.'],
  ['Race your best week', '{anchor}See where your ghost is today.'],
  ['Strong is built quietly', '{anchor}This is a good moment for it.'],
  ['One set to begin', '{anchor}Decide the rest after that.'],
  ['Your body remembers', '{anchor}Give it a little to build on.'],
  ['Stand a bit taller today', '{anchor}A few minutes of work helps your posture.'],
  ['Curious what you can do now?', '{anchor}You may surprise yourself.'],
  ['Short on time?', '{anchor}Pick 3 minutes and the plan will fit.'],
  ['New day, new quests', '{anchor}One of them takes almost no effort.'],
  ['Your future self says hi', '{anchor}A little practice now goes a long way.'],
  ['Level bar check', '{anchor}See how close the next level is.'],
];
const FRESH: [string, string][] = [
  ['A fresh start is here', 'No catching up needed. One easy set is a great beginning.'],
  ['Welcome back any time', 'Your progress is saved. Start small when it suits you.'],
  ['New week, clean page', 'A gentle three minutes is plenty to begin again.'],
];
const REST: [string, string] = ['Rest is part of the plan', 'Recovery builds strength. A light stretch is welcome if you like.'];

const QUIET_END = 7 * 60;
const QUIET_START = 21 * 60 + 30;

function usualMinute(profile: Profile, sessions: SessionLog[]): number {
  const mins = sessions.slice().sort((a, b) => a.startedAt - b.startedAt).slice(-14)
    .map((s) => { const d = new Date(s.startedAt); return d.getHours() * 60 + d.getMinutes(); })
    .sort((a, b) => a - b);
  const m = mins.length >= 3 ? mins[Math.floor(mins.length / 2)]! : profile.remindHour * 60;
  return Math.max(QUIET_END, Math.min(QUIET_START - 1, m));
}

function lastActive(g: GameState, profile: Profile, sessions: SessionLog[]): string {
  let last = dayKey(profile.createdAt);
  for (const k of activeDays(g)) if (k > last) last = k;
  for (const s of sessions) { const k = dayKey(s.startedAt); if (k > last) last = k; }
  return last;
}

type Reminder = { at: number; title: string; body: string };

const BREAKS_A_DAY = 5, BREAK_DAYS = 5;

/** "Get up and move" nudges between two hours of the day, spread evenly, never at night. */
function breakPlan(sit: Settings['sitBreaks'], profile: Profile, now: number): Reminder[] {
  if (!sit || ![sit.everyMin, sit.fromHour, sit.toHour].every(Number.isFinite)) return [];
  const every = Math.max(15, Math.round(sit.everyMin));
  const end = Math.min(QUIET_START - 1, Math.round(sit.toHour * 60));
  const times: number[] = [];
  for (let t = Math.round(sit.fromHour * 60) + every; t <= end; t += every) if (t >= QUIET_END) times.push(t);
  const n = times.length;
  const picked = n <= BREAKS_A_DAY ? times : Array.from({ length: BREAKS_A_DAY }, (_, i) => times[Math.round((i * (n - 1)) / (BREAKS_A_DAY - 1))]!);
  const pain = painDetail(profile, now);
  // chin tucks only when the neck has nothing sharp or worse going on
  const tuck = profile.neckClear !== false && !pain.avoid.has('neck') && !pain.recovering.has('neck');
  const bodies = ['Walk or march on the spot for a bit.', tuck ? 'A short walk, then a few gentle chin tucks.' : 'A short walk is worth a try.'];
  const out: Reminder[] = [];
  for (let d = 0; d < BREAK_DAYS; d++) {
    const key = addDays(dayKey(now), d);
    picked.forEach((t, i) => { const when = at(key, t); if (when > now) out.push({ at: when, title: 'Up for 2 minutes?', body: bodies[i % bodies.length]! }); });
  }
  return out;
}

/** `daily: false` leaves out the training reminders, so sitting breaks can be on by themselves. */
export function reminderPlan(
  g: GameState, profile: Profile, sessions: SessionLog[], now: number, opts: { sitBreaks?: Settings['sitBreaks']; daily?: boolean } = {},
): Reminder[] {
  const today = dayKey(now);
  const last = lastActive(g, profile, sessions);
  const minute = usualMinute(profile, sessions);
  const anchor = profile.anchor.trim().replace(/[.!]+$/, '').replace(/^after (i )?/i, '');
  const out: Reminder[] = [];
  const trainedToday = activeDays(g).includes(today) || sessions.some((s) => dayKey(s.startedAt) === today);
  for (let i = 0; i < 8 && out.length < 7 && opts.daily !== false; i++) {
    const key = addDays(today, i);
    const time = at(key, minute);
    if (time <= now || (i === 0 && trainedToday) || time > now + 7 * 86400000) continue;
    const gap = daysBetween(last, key);
    const n = Math.abs(daysBetween('2024-01-01', key));
    let msg: [string, string];
    if (gap > 5) {
      // Ignored for a while: every third day, weekly after a month.
      if ((gap - 6) % (gap > 30 ? 7 : 3) !== 0) continue;
      msg = FRESH[n % FRESH.length]!;
    } else if (g.restDays.includes(key)) msg = REST;
    else msg = MESSAGES[n % MESSAGES.length]!;
    out.push({ at: time, title: msg[0], body: msg[1].replace('{anchor}', anchor ? `After you ${anchor}: ` : '') });
  }
  return [...out, ...breakPlan(opts.sitBreaks, profile, now)].sort((a, b) => a.at - b.at);
}

/** Phones keep a limited number of waiting notifications. */
const SLOTS = 40;

export async function syncReminders(list: { at: number; title: string; body: string }[]): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return; // the web cannot schedule local notifications
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted' && list.length) perm = await LocalNotifications.requestPermissions();
    await LocalNotifications.cancel({ notifications: Array.from({ length: SLOTS }, (_, i) => ({ id: 7000 + i })) });
    if (perm.display !== 'granted') return;
    const now = Date.now();
    const notifications = list.filter((r) => r.at > now).slice(0, SLOTS)
      .map((r, i) => ({ id: 7000 + i, title: r.title, body: r.body, schedule: { at: new Date(r.at) } }));
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  } catch {
    // reminders are optional, never break the app over them
  }
}

export const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];

export function openerLine(g: GameState, profile: Profile, sessions: SessionLog[], now: number): string {
  const today = dayKey(now);
  const name = profile.name.trim();
  const hi = name ? `, ${name}` : '';
  const trained = activeDays(g).includes(today);
  if (trained) return `Done for today${hi}. Rest well, it is how you get stronger.`;
  if (!sessions.length && !activeDays(g).length) return `Welcome${hi}. Your first box is waiting.`;
  const r = g.streak.repair;
  if (r && today <= r.until) {
    const left = r.need - r.done;
    return `${left} ${left === 1 ? 'session' : 'sessions'} will bring your ${r.value} day streak back.`;
  }
  if (daysBetween(lastActive(g, profile, sessions), today) >= 3) return `Good to see you${hi}. Today is a fresh start.`;
  if (MILESTONES.includes(g.streak.current + 1)) return `Train today and you reach ${g.streak.current + 1} days.`;
  if (isRestDay(g, profile, now)) return 'Rest day. A short stretch or an easy walk is plenty.';
  const hour = new Date(now).getHours();
  if (hour < 5) return `Late one${hi}. Sleep first, train tomorrow.`;
  if (hour < 12) return `Morning${hi}. A few minutes now sets up the day.`;
  if (hour < 17) return `Afternoon${hi}. Good time to wake your body up.`;
  if (hour < 21) return `Evening${hi}. Your session is ready.`;
  return `Still time${hi}. Even three calm minutes count.`;
}
