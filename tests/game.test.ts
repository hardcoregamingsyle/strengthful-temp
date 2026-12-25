process.env.TZ = 'America/New_York';
import { describe, expect, it, vi } from 'vitest';
import * as G from '../src/game';
import { EX } from '../src/data/exercises';
import { metrics } from '../src/game/achievements';
import type { GameState, MoveLog, Profile, SessionLog, SetLog } from '../src/types';

const profile: Profile = { name: 'Asha', heightCm: null, weightKg: null, goals: ['strength'], equipment: [], sore: [], minutes: 15, daysPerWeek: 4, anchor: 'brush my teeth', remindHour: 18, reason: '', createdAt: new Date(2026, 1, 20, 8).getTime() };
const ab = { push: 10, pull: 10, legs: 10, core: 10, posture: 10, engine: 10 };
const set = (o: Partial<SetLog> = {}): SetLog => ({ id: 's', t: 0, exerciseId: 'pushup', block: 'main', target: 10, done: 10, unit: 'reps', form: 90, cleanReps: 8, effort: 2, source: 'camera', predictedMax: 12, features: [], ...o });
let n = 0;
const session = (now: number, minutes = 15, sets = 12): SessionLog => ({ id: `l${n++}`, planId: 'p', title: 't', kind: 'standard', startedAt: now - minutes * 60000, endedAt: now, minutesPlanned: minutes, sets: Array.from({ length: sets }, () => set()), xp: 0, bestCombo: 8, goldenReps: 0 });
const day = (i: number, h = 17) => new Date(2026, 1, 20 + i, h).getTime(); // spans the March DST change
const train = (g: GameState, now: number, p = profile, minutes = 15, sets = 12) => G.finishSession(g, session(now, minutes, sets), { profile: p, now, sessions: [], abilityBefore: ab, abilityAfter: ab });
function rng(seed: number) { return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

describe('dates', () => {
  it('walks across DST without skipping a day in several zones', () => {
    for (const tz of ['America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe', 'America/Havana']) {
      process.env.TZ = tz;
      let key = '2026-01-01';
      for (let i = 0; i < 400; i++) {
        const [y, m, d] = key.split('-').map(Number);
        expect(G.dayKey(new Date(y!, m! - 1, d!, 12).getTime())).toBe(key);
        const next = G.addDays(key, 1);
        expect(next > key).toBe(true);
        key = next;
      }
      expect(key).toBe('2027-02-05');
    }
    process.env.TZ = 'America/New_York';
    expect(G.weekKey(new Date(2026, 2, 8, 23).getTime())).toBe('2026-03-02');
  });
});

describe('levels and xp', () => {
  it('starts endowed and reaches level 2 in the first session', () => {
    const g = G.initGame(day(0));
    expect([g.xp, g.chalk, g.chests.length, g.streak.freezes]).toEqual([40, 20, 1, 1]);
    const r = train(g, day(0));
    expect(r.events.some((e) => e.type === 'levelUp' && e.level === 2)).toBe(true);
    const xp = r.events.find((e) => e.type === 'xp');
    console.log('15 min session xp', xp, 'level', G.levelInfo(r.game.xp).level);
    expect(g.xp).toBe(40); // input untouched
  });
  it('level and xp are monotonic', () => {
    let last = 1;
    for (let x = 0; x < 20000; x += 7) { const l = G.levelInfo(x); expect(l.level).toBeGreaterThanOrEqual(last); expect(l.into).toBeLessThan(l.need); last = l.level; }
    expect(G.setXp(set({ form: 100 }), 100)).toBeGreaterThan(G.setXp(set({ form: 0 }), 0));
    expect(G.comboNext(10, 30)).toBe(5);
  });
  it('halves after 45 minutes and stops after 75', () => {
    let g = G.initGame(day(0));
    const got: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = train(g, day(0, 9 + i), profile, 15, 20);
      got.push((r.events.find((e) => e.type === 'xp') as { amount: number }).amount);
      expect(r.game.xp).toBeGreaterThanOrEqual(g.xp);
      if (i >= 5) expect(r.events.filter((e) => e.type !== 'xp' && e.type !== 'freezeUsed')).toEqual([]);
      g = r.game;
    }
    console.log('xp per 15 min session in one day', got.join(','));
    expect(got[3]).toBeLessThan(got[0]!);
    expect(got[5]).toBe(0);
  });
  it('ignores an inflated log.xp', () => {
    const s = { ...session(day(0)), xp: 1e9 };
    const r = G.finishSession(G.initGame(day(0)), s, { profile, now: day(0), sessions: [], abilityBefore: ab, abilityAfter: { ...ab, push: 36 } });
    expect(r.game.xp).toBeLessThan(1000);
    expect(r.events.some((e) => e.type === 'unlock' && e.exerciseId === 'pushup')).toBe(true);
    expect(r.events.some((e) => e.type === 'tierUp')).toBe(true);
  });
});

describe('unchecked sets', () => {
  const by = (source: SetLog['source'], o: Partial<SetLog> = {}) => set({ done: 30, form: null, cleanReps: null, source, ...o });
  const xpOf = (sets: SetLog[], claimed = 0) => (G.finishSession(G.initGame(day(0)), { ...session(day(0)), sets, xp: claimed }, { profile, now: day(0), sessions: [], abilityBefore: ab, abilityAfter: ab }).events.find((e) => e.type === 'xp') as { amount: number }).amount;
  it('earn about a third when the camera could have watched, and more when it could not', () => {
    for (const source of ['tap', 'timer'] as const) {
      const hold = source === 'timer';
      const seen = G.setXp(by('camera', hold ? { exerciseId: 'plank', unit: 'sec', done: 90 } : {}), 0);
      const said = G.setXp(by(source, hold ? { exerciseId: 'plank', unit: 'sec', done: 90 } : {}), 0);
      expect(said / seen).toBeCloseTo(0.35, 1);
    }
    // towel curl has no camera: 30 reps, 3 s each, two sides unless it says otherwise
    const full = G.setXp(by('camera', { exerciseId: 'towel-curl' }), 0);
    expect(G.setXp(by('tap', { exerciseId: 'towel-curl' }), 0) / full).toBeCloseTo(0.6, 1);
  });
  it('get no combo bonus, and the ceiling is cut the same way', () => {
    expect(G.setXp(by('tap'), 20)).toBe(G.setXp(by('tap'), 0));
    const seen = Array.from({ length: 4 }, () => by('camera')), said = Array.from({ length: 4 }, () => by('tap'));
    expect(xpOf(said, 1e9)).toBeLessThanOrEqual(Math.ceil(xpOf(seen, 1e9) * 0.3));
    expect(xpOf(said, 1e9)).toBeGreaterThanOrEqual(xpOf(said));
  });
  it('set no record on a move the camera could have watched', () => {
    const before = [{ ...session(day(0)), sets: [by('camera', { done: 5 })] }];
    const records = (sets: SetLog[]) => G.finishSession(G.initGame(day(1)), { ...session(day(1)), sets }, { profile, now: day(1), sessions: before, abilityBefore: ab, abilityAfter: ab }).events.filter((e) => e.type === 'record').length;
    expect(records([by('tap', { done: 500 })])).toBe(0);
    expect(records([by('camera', { done: 6 })])).toBe(1);
  });
});

describe('streak', () => {
  it('60 days on a 4 day week: rest days keep it alive', () => {
    let g = G.initGame(day(0));
    for (let i = 0; i < 60; i++) {
      g = G.tick(g, { profile, now: day(i, 8) }).game;
      expect(g.quests.day).toBe(G.dayKey(day(i)));
      expect(g.quests.list).toHaveLength(3);
      if (!G.isRestDay(g, profile, day(i))) g = train(g, day(i)).game;
    }
    console.log('60 days: streak', g.streak.current, 'freezes', g.streak.freezes, 'level', G.levelInfo(g.xp).level);
    expect(g.streak.current).toBeGreaterThanOrEqual(58);
    expect(g.streak.frozenDays).toEqual([]);
    expect(G.weekStrip(g, profile, day(59)).map((d) => d.state)).not.toContain('missed');
    expect(Object.keys(g.xpDays).length).toBeLessThanOrEqual(120);
  });
  it('freeze, then break, then repair with 2 sessions', () => {
    const daily = { ...profile, daysPerWeek: 7 };
    let g = G.initGame(day(0));
    for (let i = 0; i < 5; i++) g = train(g, day(i), daily).game;
    let r = G.tick(g, { profile: daily, now: day(6) }); // day 5 missed
    expect(r.events).toContainEqual({ type: 'freezeUsed', days: 1 });
    expect(r.game.streak.current).toBe(5);
    r = G.tick(r.game, { profile: daily, now: day(7) }); // day 6 missed, no freeze left
    expect(r.game.streak.current).toBe(0);
    expect(r.game.streak.repair?.value).toBe(5);
    g = train(r.game, day(7), daily).game;
    const last = train(g, day(8), daily);
    expect(last.events.some((e) => e.type === 'streak' && e.repaired)).toBe(true);
    expect(last.game.streak.current).toBe(7);
    const gone = G.tick(last.game, { profile: daily, now: day(40) }).game;
    expect(gone.streak.current).toBe(0);
    expect(gone.streak.repair).toBeNull();
    expect(gone.streak.best).toBe(7);
  });
  it('8 active minutes of moving counts the day', () => {
    const m: MoveLog = { id: 'm', startedAt: day(0), endedAt: day(0) + 480000, kind: 'walk', steps: 900, distanceM: 700, climbM: 0, activeSec: 480, rejectedSec: 0, avgCadence: 110, usedGps: false, xp: 0 };
    const r = G.finishMove(G.initGame(day(0)), m, { profile, now: day(0) });
    expect(G.moveXp(m)).toBe(40);
    expect(r.game.streak.current).toBe(1);
    expect(G.finishMove(G.initGame(day(0)), { ...m, activeSec: 400 }, { profile, now: day(0) }).game.streak.current).toBe(0);
  });
});

describe('chests and shop', () => {
  it('10000 opens respect odds and pity', () => {
    const rand = rng(7);
    let g = G.initGame(day(0));
    let dry = 0, maxDry = 0, noEpic = 0, maxNoEpic = 0;
    const count = { steel: 0, chrome: 0, gold: 0 };
    for (let i = 0; i < 10000; i++) {
      // keep the collection empty-ish so an epic is always available
      const r = G.openChest({ ...g, chests: ['steel'], items: ['title-starter'] }, rand)!;
      g = r.game;
      count[r.kind]++;
      dry = r.kind === 'steel' ? dry + 1 : 0;
      noEpic = r.reward.item && ['epic', 'legendary'].includes(r.reward.item.rarity) ? 0 : noEpic + 1;
      maxDry = Math.max(maxDry, dry); maxNoEpic = Math.max(maxNoEpic, noEpic);
    }
    console.log('kinds', count, 'longest steel run', maxDry, 'longest no-epic', maxNoEpic);
    expect(maxDry).toBeLessThanOrEqual(7);
    expect(maxNoEpic).toBeLessThanOrEqual(19);
    expect(G.openChest({ ...g, chests: [] }, rand)).toBeNull();
  });
  it('buys and equips only what is allowed', () => {
    const g = { ...G.initGame(0), chalk: 100 };
    expect(G.ITEMS.length).toBeGreaterThanOrEqual(28);
    expect(new Set(G.ITEMS.map((i) => i.id)).size).toBe(G.ITEMS.length);
    const b = G.buyItem(g, 'bar-moss')!;
    expect(b.chalk).toBe(40);
    expect(G.buyItem(b, 'bar-moss')).toBeNull();
    expect(G.buyItem(b, 'bar-gold')).toBeNull();
    expect(G.equip(b, 'bar-moss').equipped.bar).toBe('bar-moss');
    expect(G.equip(b, 'bar-gold').equipped.bar).toBeUndefined();
  });
});

describe('quests', () => {
  it('can always all be completed and claimed', () => {
    let g = G.initGame(day(0));
    for (let i = 0; i < 45; i++) {
      g = G.tick(g, { profile, now: day(i, 6) }).game;
      const sets = [...['pushup', 'squat', 'plank'].flatMap((id) => [set({ exerciseId: id, cleanReps: 20, done: 20 }), set({ exerciseId: id, cleanReps: 20, done: 20 })]),
        set({ exerciseId: 'cat-cow' }), set({ exerciseId: 'chin-tuck' }), set({ exerciseId: 'bird-dog' })];
      const s = { ...session(day(i, 7), 35, 0), sets, bestCombo: 12 };
      g = G.finishSession(g, s, { profile, now: day(i, 7), sessions: [], abilityBefore: ab, abilityAfter: ab }).game;
      g = G.finishMove(g, { id: 'm', startedAt: day(i, 8), endedAt: day(i, 9), kind: 'walk', steps: 5000, distanceM: 3000, climbM: 0, activeSec: 2400, rejectedSec: 0, avgCadence: 100, usedGps: false, xp: 0 }, { profile, now: day(i, 8) }).game;
      for (const q of g.quests.list) { expect(q.progress, q.title).toBe(q.goal); g = G.claimQuest(g, q.id).game; }
      expect(G.claimQuest(g, g.quests.list[0]!.id).events).toEqual([]);
    }
  });
});

describe('dares', () => {
  const d = { from: 'Ravi é', exerciseId: 'pushup', score: 21, form: 88, t: 1700000000000 };
  it('round trips and reads from a url', () => {
    expect(G.decodeDare(G.encodeDare(d))).toEqual(d);
    const url = G.dareUrl(d, 'https://x.test/app');
    expect(G.dareFromLocation(url.slice(url.indexOf('#')))).toEqual(d);
    expect(G.encodeDare(d)).toMatch(/^[A-Za-z0-9_.-]+$/);
  });
  it('rejects 200+ malformed inputs', () => {
    const rand = rng(3);
    const good = G.encodeDare(d);
    const chars = 'abcXYZ019_-.%<>{}"';
    const bad = ['', '.', 'a.b', good + 'x', 'x'.repeat(5000), G.encodeDare({ ...d, exerciseId: '__proto__' }), G.encodeDare({ ...d, exerciseId: 'nope' })];
    for (let i = 0; i < 120; i++) bad.push(Array.from({ length: Math.floor(rand() * 80) }, () => chars[Math.floor(rand() * chars.length)]).join(''));
    for (let i = 0; i < 120; i++) { const at = Math.floor(rand() * good.indexOf('.')); bad.push(good.slice(0, at) + (good[at] === 'A' ? 'B' : 'A') + good.slice(at + 1)); }
    for (const s of bad) expect(G.decodeDare(s)).toBeNull();
    expect(bad.length).toBeGreaterThanOrEqual(200);
  });
});

describe('reminders, opener, race, achievements', () => {
  it('never in quiet hours, slows down when ignored', () => {
    for (const hour of [0, 3, 6, 12, 22, 23]) {
      const list = G.reminderPlan(G.initGame(day(0)), { ...profile, remindHour: hour, createdAt: day(0) }, [], day(0, 5));
      for (const r of list) { const d = new Date(r.at); const m = d.getHours() * 60 + d.getMinutes(); expect(m >= 420 && m < 1290).toBe(true); expect(r.title + r.body).not.toMatch(/[!\u2014]/); }
    }
    const sessions = [session(day(0, 7)), session(day(1, 7)), session(day(2, 7))];
    const list = G.reminderPlan(G.initGame(day(2)), profile, sessions, day(2, 20));
    expect(new Date(list[0]!.at).getHours()).toBe(6 + 1);
    expect(list[0]!.body).toContain('brush my teeth');
    expect(new Set(list.map((r) => r.title)).size).toBeGreaterThan(3);
    const later = G.reminderPlan(G.initGame(day(2)), profile, sessions, day(20));
    expect(later.length).toBeLessThanOrEqual(3);
  });
  it('opener, race and achievements', async () => {
    let g = G.initGame(day(0));
    expect(G.openerLine(g, profile, [], day(0))).toContain('Welcome');
    const s = session(day(0));
    g = train(g, day(0)).game;
    expect(G.openerLine(g, profile, [s], day(0))).toContain('Done for today');
    const race = G.ghostRace(g, day(0));
    expect(race.you).toHaveLength(7);
    expect(G.ghostRace(g, day(7)).ghostTotal).toBe(race.youTotal);
    expect(G.ACHIEVEMENTS.length).toBeGreaterThanOrEqual(24);
    expect(G.achievementList(g, [s], []).find((a) => a.id === 'first')!.at).not.toBeNull();
    expect(G.planRest(g, '2026-02-21').restDays).toEqual(['2026-02-21']);
    await G.syncReminders([{ at: 1, title: 'a', body: 'b' }]);
  });
});

const walk = (startedAt: number, o: Partial<MoveLog> = {}): MoveLog => ({ id: `w${n++}`, startedAt, endedAt: startedAt + 1800000, kind: 'walk', steps: 3000, distanceM: 2000, climbM: 0, activeSec: 1500, rejectedSec: 0, avgCadence: 110, usedGps: true, xp: 0, ...o });

describe('only checked work keeps the streak', () => {
  const finish = (g: GameState, now: number, o: Partial<SetLog>) =>
    G.finishSession(g, { ...session(now), sets: Array.from({ length: 12 }, () => set(o)) }, { profile, now, sessions: [], abilityBefore: ab, abilityAfter: ab });
  it('typed numbers earn a little xp but no streak day and no quest', () => {
    const r = finish(G.initGame(day(0)), day(0), { source: 'tap' });
    expect([r.game.streak.current, r.game.quests.list.every((q) => q.progress === 0)]).toEqual([0, true]);
    expect(r.events.some((e) => e.type === 'xp' && e.amount > 0)).toBe(true);
  });
  it('a camera set counts, and so does a move no camera can watch', () => {
    expect(finish(G.initGame(day(0)), day(0), {}).game.streak.current).toBe(1);
    const blind = Object.values(EX).find((e) => !e.camera)!;
    expect(finish(G.initGame(day(0)), day(0), { exerciseId: blind.id, source: 'tap' }).game.streak.current).toBe(1);
  });
});

describe('walks found later', () => {
  it('counts for the day it happened and gives a broken streak back', () => {
    let g = train(G.initGame(day(0)), day(0)).game;
    g = train(g, day(1)).game;
    g = { ...g, streak: { ...g.streak, freezes: 0 } };
    // day 2 looks empty until the walk turns up on day 3
    g = G.tick(g, { profile: { ...profile, daysPerWeek: 7 }, now: day(3, 9) }).game;
    const r = G.finishMove(g, walk(day(2, 8)), { profile: { ...profile, daysPerWeek: 7 }, now: day(3, 10) });
    expect(r.game.streak.current).toBe(3);
    expect(r.game.xp).toBeGreaterThan(g.xp);
  });
  it('judges the days again when several walks arrive at once, oldest first', () => {
    for (const [daysPerWeek, freezes, away] of [[7, 1, 3], [7, 0, 2], [6, 0, 3], [4, 0, 4]] as const) {
      const p = { ...profile, daysPerWeek };
      let g = G.initGame(day(0));
      for (let d = 0; d < 10; d++) g = G.finishMove(g, walk(day(d, 8)), { profile: p, now: day(d, 10) }).game;
      g = { ...g, streak: { ...g.streak, freezes } };
      // the app stays shut while they walk every day
      const now = day(10 + away, 9);
      g = G.tick(g, { profile: p, now }).game;
      for (let d = 10; d < 10 + away; d++) g = G.finishMove(g, walk(day(d, 8)), { profile: p, now }).game;
      expect([daysPerWeek, away, g.streak.current, g.streak.freezes >= freezes, g.streak.repair]).toEqual([daysPerWeek, away, 10 + away, true, null]);
    }
  });
  it('a very old or broken record changes no streak and never turns totals into nonsense', () => {
    const g = train(G.initGame(day(20)), day(20)).game;
    for (const m of [walk(0), walk(NaN), walk(day(60)), walk(day(19), { activeSec: NaN, steps: NaN, distanceM: -5 })]) {
      const r = G.finishMove(g, m, { profile, now: day(20, 18) });
      expect(Number.isFinite(r.game.xp)).toBe(true);
      expect(r.game.streak.current).toBeGreaterThanOrEqual(1);
      expect(Object.values((r.game as GameState & { habit: { totals: Record<string, number> } }).habit.totals).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    }
  });
});

describe('quests follow the hidden lesson', () => {
  const push = (kind: string) => kind === 'pattern';
  it('only asks for sets the lesson has', () => {
    for (let i = 0; i < 30; i++) {
      const g = G.tick(G.initGame(day(0)), { profile, now: day(i), lesson: { core: 1 } }).game;
      for (const q of g.quests.list.filter((x) => push(x.kind))) expect([q.pattern, q.goal]).toEqual(['core', 1]);
      const none = G.tick(G.initGame(day(0)), { profile, now: day(i) }).game;
      expect(none.quests.list.some((x) => push(x.kind))).toBe(false);
      expect(none.quests.list.filter((x) => x.kind === 'minutes').length).toBeLessThanOrEqual(1);
    }
  });
  it('moves an untouched sets quest onto the lesson being started', () => {
    let g = G.initGame(day(0));
    for (let i = 1; i < 40 && !g.quests.list.some((q) => q.kind === 'pattern'); i++) g = G.tick(g, { profile, now: day(i), lesson: { push: 4 } }).game;
    const fitted = G.fitQuests(g, { legs: 3 }).quests.list.find((q) => q.kind === 'pattern')!;
    expect([fitted.pattern, fitted.title]).toEqual(['legs', 'Do 2 leg sets']);
    expect(G.fitQuests(g, {})).toBe(g);
  });
});

describe('sitting breaks', () => {
  const g = G.initGame(day(0));
  const plan = (sitBreaks: { everyMin: number; fromHour: number; toHour: number }, p: Profile = profile) => G.reminderPlan(g, p, [], day(0, 0), { daily: false, sitBreaks });
  it('at most five a day, never at night, whatever is typed in', () => {
    for (const sit of [{ everyMin: 45, fromHour: 9, toHour: 18 }, { everyMin: 0, fromHour: 0, toHour: 99 }, { everyMin: -20, fromHour: -5, toHour: 24 }]) {
      const per = new Map<number, number>();
      for (const r of plan(sit)) {
        expect(r.title).toBe('Up for 2 minutes?');
        const d = new Date(r.at);
        expect(d.getHours()).toBeGreaterThanOrEqual(7);
        expect(d.getHours()).toBeLessThan(22);
        per.set(d.getDate(), (per.get(d.getDate()) ?? 0) + 1);
      }
      expect(per.size).toBeGreaterThan(0);
      expect(Math.max(...per.values())).toBeLessThanOrEqual(5);
    }
    for (const bad of [{ everyMin: NaN, fromHour: 9, toHour: 18 }, { everyMin: 45, fromHour: 23, toHour: 5 }, {} as never]) expect(plan(bad)).toEqual([]);
  });
  it('no chin tucks for a neck that hurts', () => {
    const bodies = plan({ everyMin: 60, fromHour: 9, toHour: 18 }, { ...profile, sore: ['neck'] }).map((r) => r.body).join(' ');
    expect(bodies).not.toMatch(/chin/);
  });
});

describe('a long history stays small', () => {
  const sets = (i: number) => Array.from({ length: 24 }, (_, k) => set({
    id: `plan-${i}-${k}`, exerciseId: ['pushup', 'squat', 'plank', 'row-backpack', 'prone-y', 'march'][k % 6], done: 11 + (k % 3), predictedMax: 14.123456, features: Array.from({ length: 12 }, (_, j) => (j + k) / 7), fix: 'Keep your hips level',
  }));
  it('1000 lessons fit in storage with the same totals', () => {
    const list = Array.from({ length: 1100 }, (_, i) => ({ ...session(day(i)), sets: sets(i) }));
    const moves = Array.from({ length: 2000 }, (_, i) => walk(day(Math.floor(i / 2), 7 + (i % 2) * 5)));
    const g = G.initGame(day(0)), now = day(1101);
    const a = G.compact(g, list, moves, now);
    expect(JSON.stringify(a).length).toBeLessThan(3_000_000);
    expect(a.sessions).toHaveLength(1100);
    expect(a.sessions.slice(-20)).toEqual(list.slice(-20));
    const sum = (m: MoveLog[]) => m.reduce((t, x) => t + x.steps, 0);
    expect(sum(a.moves)).toBe(sum(moves));
    const totals = { moveM: 0, steps: 0 };
    const before = metrics(g, list, totals), after = metrics(a.game, a.sessions, totals);
    for (const k of ['sessions', 'cleanReps', 'posture', 'patterns'] as const) expect([k, after[k]]).toEqual([k, before[k]]);
    const b = G.compact(a.game, a.sessions, a.moves, now);
    expect([b.game === a.game, b.sessions === a.sessions, b.moves === a.moves]).toEqual([true, true, true]);
  });
});

describe('the saved app', () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };

  it('keeps no age, reworks a lesson on pain and remembers rewards earned unseen', async () => {
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);
    const { useApp } = await import('../src/store/store');
    const app = () => useApp.getState();
    app().finishOnboarding({ ...profile, createdAt: Date.now() - 1000, equipment: ['wall', 'chair'] }, { pushups: 6, pushupKind: 'full', squats: 20, plankSec: 30, pullups: null, hangSec: null, experience: 1, jogMin: 5 });
    const plan = app().makePlan()!;
    app().startSession(plan);
    const first = plan.steps[0]!;
    app().recordSet(set({ id: first.id, exerciseId: first.exerciseId, block: first.block, target: first.target, done: first.target }), { xp: 10, combo: 1, bestCombo: 1, golden: 0 });
    app().reportPain({ spot: 'shoulder', kind: 'sharp', level: 2 });
    expect(app().profile!.pain).toHaveLength(1);
    app().endSession();
    expect(app().sessions).toHaveLength(1);
    app().clearPain('shoulder');
    expect(app().profile!.pain).toEqual([]);

    const then = Date.now() - 3 * 86400000;
    app().autoMove({ startedAt: then, endedAt: then + 1800000, kind: 'walk', steps: 3000, distanceM: 2000, climbM: 0, activeSec: 1500, rejectedSec: 0, avgCadence: 110, usedGps: true });
    expect(app().unseen.length).toBeGreaterThan(0);
    app().seen();
    expect(app().unseen).toEqual([]);

    // an old backup and an old save both lose their age on the way in
    const backup = JSON.parse(app().exportData());
    backup.profile.age = 14;
    expect(app().importData(JSON.stringify(backup))).toBe(true);
    expect('age' in app().profile!).toBe(false);
    const saved = JSON.parse(mem.get('strengthful-v1')!);
    saved.state.profile.age = 14;
    mem.set('strengthful-v1', JSON.stringify(saved));
    await useApp.persist.rehydrate();
    expect('age' in app().profile!).toBe(false);
    vi.unstubAllGlobals();
  }, 30000);
});
