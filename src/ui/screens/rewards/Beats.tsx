import { useEffect, useMemo, useState } from 'react';
import type { Dare, Pattern, Profile, RewardEvent, Tier } from '../../../types';
import { PATTERNS } from '../../../types';
import { abilities, planRequest, useApp, type RewardReel } from '../../../store/store';
import * as engine from '../../../engine';
import * as game from '../../../game';
import { EX, PATTERN_LABEL, TIERS } from '../../../data/exercises';
import { CountUp, Plate, Sleeve, TIER_COLOR, TIER_INK, fmtKm, plural } from '../../components/kit';
import { Icon } from '../../components/icons';
import Barbell from '../../components/Barbell';
import { DemoFigure } from '../../figure';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';

type Ev<T extends RewardEvent['type']> = Extract<RewardEvent, { type: T }>;
export const pick = <T extends RewardEvent['type']>(reel: RewardReel, type: T) => reel.events.filter((e): e is Ev<T> => e.type === type);

export const amount = (exerciseId: string, v: number) => `${v} ${EX[exerciseId]?.mode === 'hold' ? (v === 1 ? 'second' : 'seconds') : (v === 1 ? 'rep' : 'reps')}`;
export const exName = (id: string) => EX[id]?.name ?? 'that exercise';

/** The numbers of the work just done. */
export function workStats(reel: RewardReel): { value: string; label: string }[] {
  const { session: s, move: m } = reel;
  if (m) return [
    { value: String(Math.max(1, Math.round(m.activeSec / 60))), label: m.activeSec < 90 ? 'active minute' : 'active minutes' },
    { value: fmtKm(m.distanceM), label: 'covered' },
    { value: m.steps.toLocaleString(), label: m.kind === 'cycle' ? 'pedal strokes' : 'steps' },
  ];
  if (!s) return [];
  const done = s.sets.filter((x) => x.done > 0);
  const clean = done.reduce((n, x) => n + (x.cleanReps ?? 0), 0);
  const reps = done.filter((x) => x.unit === 'reps').reduce((n, x) => n + x.done, 0);
  return [
    { value: String(Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000))), label: s.endedAt - s.startedAt < 90000 ? 'minute' : 'minutes' },
    clean > 0 ? { value: String(clean), label: 'clean reps' } : { value: String(reps), label: 'reps' },
    { value: String(done.length), label: done.length === 1 ? 'set' : 'sets' },
  ];
}

export function Stats({ reel }: { reel: RewardReel }) {
  return (
    <div className="rw-stats">
      {workStats(reel).map((s) => <p key={s.label}><span className="cast num">{s.value}</span><span className="small dim">{s.label}</span></p>)}
    </div>
  );
}

export function Work({ reel, calm }: { reel: RewardReel; calm?: boolean }) {
  const xp = useApp((s) => s.game.xp);
  const now = game.levelInfo(xp);
  const then = game.levelInfo(Math.max(0, xp - reel.xp));
  const [fill, setFill] = useState(then.level === now.level ? then.pct : 0);
  const gains = PATTERNS.filter((p) => reel.after[p] - reel.before[p] >= 0.05);
  const note = pick(reel, 'xp').find((e) => e.label.startsWith('Enough') || e.label.startsWith('Big day') || e.label.includes('double') || e.label.startsWith('Great effort'));

  useEffect(() => {
    const t = setTimeout(() => setFill(now.pct), 350);
    let n = 0;
    const i = calm || !reel.xp ? 0 : window.setInterval(() => { sfx('tick'); if (++n >= 9) clearInterval(i); }, 95);
    return () => { clearTimeout(t); clearInterval(i); };
  }, []);

  return (
    <>
      <h2 className="cast h1">{reel.title}</h2>
      <Stats reel={reel} />
      <div className="stack" style={{ gap: 8 }}>
        <p><span className="cast rw-xp">+{calm ? reel.xp : <CountUp value={reel.xp} />}</span> <span className="h3 dim">XP</span></p>
        <Sleeve value={fill} label={`Level ${now.level} progress`} />
        <p className="row between small"><span style={{ fontWeight: 700 }}>Level {now.level}</span><span className="dim num">{now.need - now.into} XP to level {now.level + 1}</span></p>
        {note && <p className="small dim">{note.label}.</p>}
      </div>
      {gains.length ? (
        <div className="stack">
          {!calm && <Barbell ability={reel.after} score={reel.scoreAfter} animate />}
          <ul className="rw-gains">
            {gains.map((p, i) => (
              <li key={p} className="slidein" style={{ animationDelay: `${0.3 + i * 0.12}s` }}>
                <span style={{ fontWeight: 650 }}>{PATTERN_LABEL[p]}</span>
                <span className="cast num" style={{ color: 'var(--green)' }}>+{(reel.after[p] - reel.before[p]).toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="h3 rw-say">{reel.kind === 'move'
          ? 'Moving under your own power builds the base that everything else stands on.'
          : 'The coach now knows you better, so next time the targets fit you more closely.'}</p>
      )}
    </>
  );
}

const DAY_SAY = { done: 'trained', rest: 'rest day', frozen: 'covered by a freeze', missed: 'missed', today: 'today', ahead: 'coming up' };

export function Streak({ reel, profile }: { reel: RewardReel; profile: Profile }) {
  const g = useApp((s) => s.game);
  const days = g.streak.current;
  const repaired = pick(reel, 'streak').some((e) => e.repaired);
  const froze = pick(reel, 'freezeUsed')[0];
  const fresh = pick(reel, 'streak').length > 0;
  const week = game.weekStrip(g, profile, Date.now());
  useEffect(() => {
    if (!fresh) return;
    sfx('streak'); buzz('medium');
    burst('flame', innerWidth / 2, innerHeight * 0.3, 1.2);
  }, []);
  return (
    <>
      <div className="rw-flame">
        <Icon name="flame" size={132} className={fresh ? 'pop' : ''} style={{ color: days ? 'var(--yellow)' : 'var(--faint)' }} />
        <p><span className="cast num" style={{ fontSize: 110 }}>{fresh ? <CountUp value={days} from={Math.max(0, days - 1)} ms={600} /> : days}</span></p>
        <h2 className="cast h2">{days === 1 ? 'day streak' : 'days in a row'}</h2>
      </div>
      <ul className="rw-week">
        {week.map((d) => (
          <li key={d.key} aria-label={`${d.label}, ${DAY_SAY[d.state]}`}>
            <span className={`rw-day ${d.state}`}>
              {d.state === 'done' && <Icon name="check" size={20} strokeWidth={3.4} />}
              {d.state === 'frozen' && <Icon name="snow" size={20} />}
              {d.state === 'rest' && <i />}
            </span>
            <span className="tiny dim" aria-hidden>{d.label}</span>
          </li>
        ))}
      </ul>
      <p className="h3 rw-say">{repaired ? 'You earned your streak back.'
        : froze ? 'A freeze covered the gap. Your streak is safe.'
        : days === 0 ? 'A couple more minutes of work starts the flame.'
        : 'Rest days are part of the plan. They keep the flame too.'}</p>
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
    ...pick(reel, 'achievement').map((a) => ({ title: a.title, detail: 'Achievement, 20 chalk' })),
    ...pick(reel, 'quest').map((q) => ({ title: q.quest.title, detail: q.quest.claimed ? 'Quest done' : 'Quest done, claim it on Home' })),
  ];
  if (goals.length) out.push({ kind: 'goals', lines: goals.slice(0, 5) });
  return out;
}

export function Big({ m }: { m: Moment }) {
  useEffect(() => {
    if (m.kind === 'level') { sfx('level'); buzz('success'); burst('confetti'); }
    else if (m.kind === 'tier') { sfx('tier'); buzz('golden'); burst('confetti', innerWidth / 2, innerHeight * 0.4, 1.4, [TIER_COLOR[m.tier], '#F3F1EA']); }
    else if (m.kind === 'unlock') { sfx('set'); buzz('success'); burst('chalk'); }
    else if (m.kind === 'record') { sfx('golden'); buzz('golden'); burst('gold'); }
    else { sfx('coin'); buzz('success'); burst('spark', innerWidth / 2, innerHeight * 0.3, 1.5); }
  }, []);

  if (m.kind === 'level') return (
    <div className="rw-mid">
      <Plate value={1} size={230} label={`Level ${m.level}`} className="pop"><span className="cast num" style={{ fontSize: 76 }}>{m.level}</span></Plate>
      <h2 className="cast h1">Level up</h2>
      <p className="h3 dim">A lockbox came with it.</p>
    </div>
  );
  if (m.kind === 'tier') {
    const t = TIERS.find((x) => x.tier === m.tier)!;
    return (
      <div className="rw-mid">
        <div className="rw-plate pop" style={{ background: TIER_COLOR[m.tier], color: TIER_INK[m.tier] }}>
          <span className="cast" style={{ fontSize: 34 }}>{t.label}</span>
          <i />
          <span className="cast" style={{ fontSize: 24 }}>{t.kg}</span>
        </div>
        <h2 className="cast h1">{PATTERN_LABEL[m.pattern]} moved up a plate</h2>
        <p className="h3 dim">You lift the {t.label.toLowerCase()} plate now.</p>
      </div>
    );
  }
  if (m.kind === 'unlock') {
    const [first, ...rest] = m.ids;
    const e = EX[first!]!;
    return (
      <div className="rw-mid">
        <h2 className="cast h1">New move unlocked</h2>
        <div className="rw-figure pop"><DemoFigure anim={e.anim} title={e.name} /></div>
        <p className="cast h2">{e.name}</p>
        <p className="h3 dim">{e.why}</p>
        {rest.length > 0 && <p className="small">Also open now: {rest.map(exName).join(', ')}</p>}
      </div>
    );
  }
  if (m.kind === 'record') return (
    <div className="rw-mid">
      <Icon name="trophy" size={120} className="pop" style={{ color: 'var(--yellow)' }} />
      <h2 className="cast h1">{m.list.length === 1 ? 'Your best yet' : 'New bests'}</h2>
      {m.list.map((r) => (
        <p key={r.exerciseId}>
          <span className="h3" style={{ display: 'block' }}>{exName(r.exerciseId)}</span>
          <span className="cast num" style={{ fontSize: 40 }}>{amount(r.exerciseId, r.value)}</span>
          <span className="dim" style={{ display: 'block' }}>before it was {r.previous}</span>
        </p>
      ))}
    </div>
  );
  return (
    <>
      <h2 className="cast h1">Goals cleared</h2>
      <ul className="stack">
        {m.lines.map((l, i) => (
          <li key={i} className="row slidein" style={{ animationDelay: `${i * 0.14}s`, minHeight: 56 }}>
            <Icon name="star" size={34} style={{ color: 'var(--yellow)' }} />
            <span className="grow"><span className="h3" style={{ display: 'block' }}>{l.title}</span><span className="small dim">{l.detail}</span></span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** How the dare went. Kind either way. */
export function DareResult({ dare, reel }: { dare: Dare; reel: RewardReel }) {
  const mine = Math.max(0, ...(reel.session?.sets ?? []).filter((s) => s.exerciseId === dare.exerciseId).map((s) => s.done));
  const from = dare.from.trim() || 'your friend';
  const From = from[0]!.toUpperCase() + from.slice(1);
  const won = mine > dare.score;
  useEffect(() => { if (won) { sfx('golden'); buzz('golden'); burst('confetti'); } else sfx('clank'); }, []);
  return (
    <div className="rw-mid">
      <h2 className="cast h1">{!mine ? 'Dare still open' : won ? 'You took it' : mine === dare.score ? 'Dead level' : `${From} holds it`}</h2>
      <p className="h3 dim">{exName(dare.exerciseId)}</p>
      <div className="rw-versus">
        <p><span className="cast num" style={{ color: won ? 'var(--green)' : 'var(--chalk)' }}>{mine}</span><span className="h3">You</span></p>
        <p><span className="cast num" style={{ color: !won && mine !== dare.score ? 'var(--green)' : 'var(--chalk)' }}>{dare.score}</span><span className="h3">{From}</span></p>
      </div>
      <p className="h3 rw-say">{!mine ? 'You skipped that move this time. It will wait.'
        : won ? `Nicely done. ${From} set a good target.`
        : mine === dare.score ? 'Same number. One clean rep decides the rematch.'
        : `Good attempt. You were ${dare.score - mine} short, and you still trained.`}</p>
    </div>
  );
}

const DAY = 86400000;
export function yourAnchor(anchor: string): string {
  const a = anchor.trim().replace(/[.!]+$/, '').replace(/^after\s+(i\s+)?/i, '').replace(/\bmy\b/gi, 'your').replace(/\bI am\b/g, 'you are').replace(/\bI\b/g, 'you');
  return a ? a[0]!.toLowerCase() + a.slice(1) : 'brush your teeth';
}

export function Hook() {
  const profile = useApp((s) => s.profile);
  const brain = useApp((s) => s.brain);
  const g = useApp((s) => s.game);
  const sessions = useApp((s) => s.sessions);
  const moves = useApp((s) => s.moves);
  const prefs = useApp((s) => s.prefs);
  const settings = useApp((s) => s.settings);

  const next = useMemo(() => {
    if (!profile || !brain) return null;
    const t = Date.now() + DAY;
    const rest = game.isRestDay(g, profile, t);
    let plan = null;
    let unlock: ReturnType<typeof engine.nextUnlock> = null;
    try {
      if (!rest) plan = engine.planSession(brain, profile, sessions, moves, { ...planRequest({ prefs, profile, settings }), now: t, focus: null, energy: 3 });
      const ab = abilities(brain);
      for (const p of PATTERNS) {
        const u = engine.nextUnlock(brain, p, profile.equipment, Date.now());
        if (u && ab[p] >= 0 && (!unlock || u.pct > unlock.pct)) unlock = u;
      }
    } catch (e) { console.warn('next session preview failed', e); }
    return { rest, plan, unlock };
  }, [brain, g, profile, sessions, moves, prefs, settings]);
  if (!profile || !next) return null;

  const names = next.plan ? [...new Set(next.plan.steps.filter((s) => s.block === 'main').map((s) => exName(s.exerciseId)))].slice(0, 3) : [];
  const anchor = yourAnchor(profile.anchor);
  return (
    <>
      <h2 className="cast h1">{next.rest ? 'Tomorrow you rest' : 'Tomorrow is ready'}</h2>
      {next.rest ? <p className="h3 rw-say">Muscle gets built while you recover. A short walk or a stretch is welcome.</p> : next.plan && (
        <div className="stack" style={{ gap: 6 }}>
          <p className="cast h2">{next.plan.title}</p>
          <p className="small dim">{plural(Math.round(next.plan.estSeconds / 60), 'minute')}</p>
          <ul>{names.map((n) => <li key={n} className="h3" style={{ padding: '3px 0' }}>{n}</li>)}</ul>
        </div>
      )}
      {next.unlock && (
        <div className="stack" style={{ gap: 8 }}>
          <p className="small dim">Next unlock</p>
          <p className="h3">{next.unlock.exercise.name}</p>
          <Sleeve value={next.unlock.pct / 100} label={`${next.unlock.pct} percent of the way`} />
          <p className="small">{next.unlock.pct}% of the way{next.unlock.etaDays ? `, about ${plural(next.unlock.etaDays, 'day')} at your pace` : ''}</p>
        </div>
      )}
      <p className="cast h2 rw-anchor">{next.rest
        ? `Next training day, after you ${anchor}, start with one set.`
        : `After you ${anchor} tomorrow, do your first set.`}</p>
    </>
  );
}
