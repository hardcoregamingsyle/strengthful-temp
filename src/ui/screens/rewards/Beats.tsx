import { useEffect, useMemo, useState } from 'react';
import type { Dare, Pattern, RewardEvent, Tier } from '../../../types';
import { PATTERNS } from '../../../types';
import { abilities, planRequest, useApp, type RewardReel } from '../../../store/store';
import * as engine from '../../../engine';
import * as game from '../../../game';
import { EX, PATTERN_LABEL, TIERS } from '../../../data/exercises';
import { Sleeve, TIER_COLOR, fmtKm, plural } from '../../components/kit';
import { Behind, Mega, Pad, Words, borrow, useShot, type Shot } from '../../stage';
import { Week } from '../Home';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';

type Ev<T extends RewardEvent['type']> = Extract<RewardEvent, { type: T }>;
export const pick = <T extends RewardEvent['type']>(reel: RewardReel, type: T) => reel.events.filter((e): e is Ev<T> => e.type === type);

export const amount = (exerciseId: string, v: number) => `${v} ${EX[exerciseId]?.mode === 'hold' ? (v === 1 ? 'second' : 'seconds') : (v === 1 ? 'rep' : 'reps')}`;
export const exName = (id: string) => EX[id]?.name ?? 'that exercise';
const scene = (pose: Shot['pose'], more: Partial<Shot> = {}): Shot => ({ pose, spin: true, rect: [0.03, 0.09, 0.97, 0.56], ...more });

/** The work just done, in one sentence. */
export function workLine(reel: RewardReel): string {
  const { session: s, move: m } = reel;
  if (m) return `${plural(Math.max(1, Math.round(m.activeSec / 60)), 'active minute')}, ${fmtKm(m.distanceM)}, ${m.steps.toLocaleString()} ${m.kind === 'cycle' ? 'pedal strokes' : 'steps'}`;
  if (!s) return '';
  const done = s.sets.filter((x) => x.done > 0), clean = done.reduce((n, x) => n + (x.cleanReps ?? 0), 0), reps = done.filter((x) => x.unit === 'reps').reduce((n, x) => n + x.done, 0);
  return [plural(Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000)), 'minute'), clean > 0 ? plural(clean, 'clean rep') : plural(reps, 'rep'), plural(done.length, 'set')].join(', ');
}

function useCount(to: number, from = 0, ms = 1200) {
  const [n, setN] = useState(from);
  useEffect(() => { const t0 = performance.now(); let id = 0; const f = (t: number) => { const k = Math.min(1, (t - t0) / ms); setN(Math.round(from + (to - from) * (1 - (1 - k) ** 3))); if (k < 1) id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, [to]);
  return n;
}

export function Work({ reel, calm }: { reel: RewardReel; calm?: boolean }) {
  const xp = useApp((s) => s.game.xp);
  const now = game.levelInfo(xp), then = game.levelInfo(Math.max(0, xp - reel.xp));
  const [fill, setFill] = useState(then.level === now.level ? then.pct : 0), n = useCount(reel.xp);
  const gains = PATTERNS.filter((p) => reel.after[p] - reel.before[p] >= 0.05);
  const note = pick(reel, 'xp').find((e) => e.label.startsWith('Enough') || e.label.startsWith('Big day') || e.label.includes('double') || e.label.startsWith('Great effort'));
  useShot(calm ? { pose: 'proud', hidden: true } : scene('cheer'));
  useEffect(() => {
    const t = setTimeout(() => setFill(now.pct), 350);
    let k = 0; const i = calm || !reel.xp ? 0 : window.setInterval(() => { sfx('tick'); if (++k >= 9) clearInterval(i); }, 110);
    return () => { clearTimeout(t); clearInterval(i); };
  }, []);
  return (
    <>
      {!calm && <><Behind><Mega top={0.11} h={0.34}>{`+${n}`}</Mega></Behind><Pad /></>}
      <div className="stack" style={{ gap: 12 }}>
        <h2 className="cast h1">{reel.title}</h2>
        <p className="h3">{workLine(reel)}</p>
        <Sleeve value={fill} label={`Level ${now.level} progress`} />
        <p className="small">{reel.xp} XP. {now.need - now.into} more to level {now.level + 1}.{note ? ` ${note.label}.` : ''}</p>
        <p className="h3">{gains.length ? gains.map((p) => `${PATTERN_LABEL[p]} +${(reel.after[p] - reel.before[p]).toFixed(1)}`).join('   ') : reel.kind === 'move' ? 'Moving under your own power is the base everything else stands on.' : 'Your next targets will fit you more closely.'}</p>
      </div>
    </>
  );
}

export function Streak({ reel }: { reel: RewardReel }) {
  const days = useApp((s) => s.game.streak.current);
  const fresh = pick(reel, 'streak').length > 0, repaired = pick(reel, 'streak').some((e) => e.repaired), froze = pick(reel, 'freezeUsed')[0];
  const n = useCount(days, fresh ? Math.max(0, days - 1) : days, 700);
  useShot(scene('flex', { yaw: 10 }));
  useEffect(() => { if (fresh) { sfx('streak'); buzz('medium'); } }, []);
  return (
    <>
      <Behind><Mega top={0.11} h={0.36}>{n}</Mega></Behind><Pad />
      <div className="stack" style={{ gap: 16 }}>
        <h2 className="cast h1">{days === 1 ? 'Day one is done' : days === 0 ? 'Almost a streak' : `${days} days in a row`}</h2>
        <Week bare />
        <p>{repaired ? 'You earned your streak back.' : froze ? 'A freeze covered the gap. Your streak is safe.' : days === 0 ? 'A couple more minutes of work starts it.' : 'Rest days are part of the plan. They keep your streak too.'}</p>
      </div>
    </>
  );
}

export type Moment =
  | { kind: 'level'; level: number }
  | { kind: 'tier'; pattern: Pattern; tier: Tier }
  | { kind: 'unlock'; ids: string[] }
  | { kind: 'record'; list: Ev<'record'>[] }
  | { kind: 'goals'; lines: { title: string; detail: string }[] };

export function moments(reel: RewardReel): Moment[] {
  const out: Moment[] = [];
  const level = pick(reel, 'levelUp').at(-1);
  if (level) out.push({ kind: 'level', level: level.level });
  for (const t of pick(reel, 'tierUp')) out.push({ kind: 'tier', pattern: t.pattern, tier: t.tier });
  const ids = pick(reel, 'unlock').map((u) => u.exerciseId).filter((id) => EX[id]);
  if (ids.length) out.push({ kind: 'unlock', ids });
  const records = pick(reel, 'record');
  if (records.length) out.push({ kind: 'record', list: records.slice(0, 4) });
  const goals = [
    ...pick(reel, 'achievement').map((a) => ({ title: a.title, detail: 'Goal reached, 20 chalk' })),
    ...pick(reel, 'quest').map((q) => ({ title: q.quest.title, detail: q.quest.claimed ? 'Quest done' : 'Quest done, claim it on Today' })),
  ];
  if (goals.length) out.push({ kind: 'goals', lines: goals.slice(0, 4) });
  return out;
}

export function Big({ m }: { m: Moment }) {
  const first = m.kind === 'unlock' ? EX[m.ids[0]!]! : m.kind === 'record' ? EX[m.list[0]!.exerciseId] : null;
  const move = m.kind === 'tier' ? EX[engineBest(m.pattern)] : first;
  useShot(scene(m.kind === 'level' ? 'cheer' : m.kind === 'goals' ? 'proud' : m.kind === 'tier' ? 'flex' : move?.anim ?? 'cheer', m.kind === 'unlock' || m.kind === 'record' ? { muscles: move?.muscles } : {}));
  useEffect(() => {
    if (m.kind === 'level') { sfx('level'); buzz('success'); burst('confetti'); }
    else if (m.kind === 'tier') { sfx('tier'); buzz('golden'); borrow(m.tier); const t = setTimeout(() => burst('confetti', innerWidth / 2, innerHeight * 0.4, 1.4, [TIER_COLOR[m.tier], '#fff']), 1500); return () => { clearTimeout(t); borrow(null); }; }
    else if (m.kind === 'unlock') { sfx('set'); buzz('success'); }
    else if (m.kind === 'record') { sfx('golden'); buzz('golden'); burst('gold'); }
    else { sfx('coin'); buzz('success'); }
  }, []);

  if (m.kind === 'level') return <><Behind><Mega top={0.11} h={0.38}>{m.level}</Mega></Behind><Pad /><h2 className="cast h1">Level {m.level}</h2><p className="h3" style={{ marginTop: 8 }}>A box came with it.</p></>;
  if (m.kind === 'tier') {
    const t = TIERS.find((x) => x.tier === m.tier)!;
    return <><Behind><Words top={0.12} h={0.34}>{t.label}</Words></Behind><Pad /><h2 className="cast h1">Your {PATTERN_LABEL[m.pattern].toLowerCase()} turned to {t.label.toLowerCase()}</h2><p className="h3" style={{ marginTop: 8 }}>You passed {t.from} of 100. Few people keep going long enough to see this.</p></>;
  }
  if (m.kind === 'unlock') return <><Behind><Words top={0.12} h={0.30}>New</Words></Behind><Pad /><p className="h3">New move unlocked</p><h2 className="cast h1">{first!.name}</h2><p style={{ marginTop: 8 }}>{first!.why}{m.ids.length > 1 ? ` Also open now: ${m.ids.slice(1).map(exName).join(', ')}.` : ''}</p></>;
  if (m.kind === 'record') return (
    <><Behind><Mega top={0.11} h={0.36}>{m.list[0]!.value}</Mega></Behind><Pad />
      <h2 className="cast h1">{m.list.length === 1 ? 'Your best yet' : 'New bests'}</h2>
      <ul className="lines">{m.list.map((r) => <li key={r.exerciseId} className="row between" style={{ padding: '10px 0' }}><span className="grow"><span className="h3" style={{ display: 'block' }}>{exName(r.exerciseId)}</span><span className="small">before it was {r.previous}</span></span><span className="cast num" style={{ fontSize: 34 }}>{r.value}</span></li>)}</ul></>
  );
  return (
    <><Pad /><h2 className="cast h1">Goals cleared</h2>
      <ul className="lines">{m.lines.map((l, i) => <li key={i} className="slidein" style={{ animationDelay: `${i * 0.14}s`, padding: '10px 0' }}><span className="h3" style={{ display: 'block' }}>{l.title}</span><span className="small">{l.detail}</span></li>)}</ul></>
  );
}
const engineBest = (p: Pattern) => Object.values(EX).find((e) => e.pattern === p)!.id;

/** How the dare went. Kind either way. */
export function DareResult({ dare, reel }: { dare: Dare; reel: RewardReel }) {
  const mine = Math.max(0, ...(reel.session?.sets ?? []).filter((s) => s.exerciseId === dare.exerciseId).map((s) => s.done));
  const from = dare.from.trim() || 'your friend', From = from[0]!.toUpperCase() + from.slice(1), won = mine > dare.score;
  useShot(scene(won ? 'cheer' : 'proud'));
  useEffect(() => { if (won) { sfx('golden'); buzz('golden'); burst('confetti'); } else sfx('clank'); }, []);
  return (
    <>
      <Behind><Mega top={0.11} h={0.36}>{mine || dare.score}</Mega></Behind><Pad />
      <h2 className="cast h1">{!mine ? 'Dare still open' : won ? 'You took it' : mine === dare.score ? 'Dead level' : `${From} holds it`}</h2>
      <p className="h3" style={{ margin: '8px 0' }}>{exName(dare.exerciseId)}: you {mine}, {from} {dare.score}</p>
      <p>{!mine ? 'You skipped that move this time. It will wait.' : won ? `Nicely done. ${From} set a good target.` : mine === dare.score ? 'Same number. One clean rep decides the rematch.' : `Good attempt. You were ${dare.score - mine} short, and you still trained.`}</p>
    </>
  );
}

const DAY = 86400000;
export function yourAnchor(anchor: string): string {
  const a = anchor.trim().replace(/[.!]+$/, '').replace(/^after\s+(i\s+)?/i, '').replace(/\bmy\b/gi, 'your').replace(/\bI am\b/g, 'you are').replace(/\bI\b/g, 'you');
  return a ? a[0]!.toLowerCase() + a.slice(1) : 'brush your teeth';
}

export function Hook({ calm }: { calm?: boolean }) {
  const { profile, brain, game: g, sessions, moves, prefs, settings } = useApp();
  const next = useMemo(() => {
    if (!profile || !brain) return null;
    const t = Date.now() + DAY, rest = game.isRestDay(g, profile, t);
    let plan = null, unlock: ReturnType<typeof engine.nextUnlock> = null;
    try {
      if (!rest) plan = engine.planSession(brain, profile, sessions, moves, { ...planRequest({ prefs, profile, settings }), now: t, focus: null, energy: 3 });
      const ab = abilities(brain);
      for (const p of PATTERNS) { const u = engine.nextUnlock(brain, p, profile.equipment, Date.now()); if (u && ab[p] >= 0 && (!unlock || u.pct > unlock.pct)) unlock = u; }
    } catch (e) { console.warn('next session preview failed', e); }
    return { rest, plan, unlock };
  }, [brain, g, profile, sessions, moves, prefs, settings]);
  const ids = next?.plan ? [...new Set(next.plan.steps.filter((s) => s.block === 'main').map((s) => s.exerciseId))].slice(0, 3) : [];
  useShot(calm ? null : ids[0] ? scene(EX[ids[0]]!.anim, { muscles: EX[ids[0]]!.muscles, rect: [0.03, 0.09, 0.97, 0.50] }) : scene('rest', { yaw: 48, rect: [0.03, 0.09, 0.97, 0.50] }));
  if (!profile || !next) return null;
  const anchor = yourAnchor(profile.anchor);
  return (
    <>
      {!calm && <Pad />}
      <div className="stack" style={{ gap: 12 }}>
        <h2 className="cast h1">{next.rest ? 'Tomorrow you rest' : 'Tomorrow is ready'}</h2>
        <p className="h3">{next.rest ? 'Muscle gets built while you recover. A short walk or a stretch is welcome.' : next.plan ? `${plural(Math.round(next.plan.estSeconds / 60), 'minute')}: ${ids.map(exName).join(', ')}` : ''}</p>
        <p>{next.rest ? `Next training day, after you ${anchor}, start with one set.` : `After you ${anchor} tomorrow, do your first set.`}</p>
        {next.unlock && <><Sleeve value={next.unlock.pct / 100} label={`${next.unlock.pct} percent of the way`} /><p className="small">{next.unlock.exercise.name} is {next.unlock.pct}% unlocked{next.unlock.etaDays ? `, about ${plural(next.unlock.etaDays, 'day')} away` : ''}.</p></>}
      </div>
    </>
  );
}
