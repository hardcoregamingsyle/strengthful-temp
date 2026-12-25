process.env.TZ = 'America/New_York';
import { describe, expect, it } from 'vitest';
import * as G from '../src/game';
import type { GameState, MoveLog, Profile, SessionLog, SetLog } from '../src/types';

const profile: Profile = { name: 'Asha', age: 15, heightCm: null, weightKg: null, goals: ['strength'], equipment: [], sore: [], minutes: 15, daysPerWeek: 4, anchor: 'brush my teeth', remindHour: 18, reason: '', createdAt: new Date(2026, 1, 20, 8).getTime() };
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
      g = G.finishMove(g, { id: 'm', startedAt: 0, endedAt: 1, kind: 'walk', steps: 5000, distanceM: 3000, climbM: 0, activeSec: 2400, rejectedSec: 0, avgCadence: 100, usedGps: false, xp: 0 }, { profile, now: day(i, 8) }).game;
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
