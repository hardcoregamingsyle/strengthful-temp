import { useMemo, useState } from 'react';
import * as engine from '../../engine';
import * as game from '../../game';
import { EX, PATTERN_LABEL, tierOf } from '../../data/exercises';
import { abilities, planRequest, useApp } from '../../store/store';
import type { Energy, Pattern, Quest, SessionStep } from '../../types';
import { PATTERNS } from '../../types';
import Barbell from '../components/Barbell';
import { Btn, Chip, CountUp, Segmented, Sheet, Sleeve, Slider, TIER_COLOR, Toggle, fmtTime, plural, toast } from '../components/kit';
import { Icon } from '../components/icons';
import { DemoFigure } from '../figure';
import { burst } from '../fx/particles';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';

export default function Home() {
  const profile = useApp((s) => s.profile)!;
  const brain = useApp((s) => s.brain)!;
  const g = useApp((s) => s.game);
  const sessions = useApp((s) => s.sessions);
  const moves = useApp((s) => s.moves);
  const prefs = useApp((s) => s.prefs);
  const settings = useApp((s) => s.settings);
  const active = useApp((s) => s.active);
  const incoming = useApp((s) => s.incoming);
  const { go, setPrefs, setSettings, startSession } = useApp.getState();

  const [sheet, setSheet] = useState<null | 'streak' | 'adjust' | 'plan'>(null);
  const now = useMemo(() => Date.now(), [brain, prefs, g]);
  const ability = useMemo(() => abilities(brain, now), [brain, now]);
  const score = engine.strengthScore(brain, now);
  const plan = useMemo(() => engine.planSession(brain, profile, sessions, moves, planRequest({ prefs, profile, settings })), [brain, profile, sessions, moves, prefs, settings.quiet]);
  const load = useMemo(() => engine.dayLoad(sessions, moves, now), [sessions, moves, now]);
  const lvl = game.levelInfo(g.xp);
  const trainedToday = sessions.some((s) => game.dayKey(s.endedAt) === game.dayKey(now));
  const boosted = g.boostUntil > now;

  return (
    <main className="screen" style={{ gap: 20 }}>
      <header className="row" style={{ gap: 4, marginBottom: -14 }}>
        <button type="button" className="row" style={{ gap: 6, minHeight: 44, paddingRight: 12 }} onClick={() => { sfx('tap'); setSheet('streak'); }} aria-label={`Streak ${plural(g.streak.current, 'day')}. Open details`}>
          <Icon name="flame" size={26} style={{ color: trainedToday ? 'var(--yellow)' : 'var(--steel-dark)' }} />
          <span className="cast num" style={{ fontSize: 21 }}>{g.streak.current}</span>
        </button>
        <button type="button" className="row grow" style={{ gap: 9, minHeight: 44 }} onClick={() => { sfx('tap'); go({ name: 'you' }); }} aria-label={`Level ${lvl.level}, ${Math.round(lvl.pct * 100)} percent to the next`}>
          <span className="small" style={{ fontWeight: 650, whiteSpace: 'nowrap' }}>Level {lvl.level}</span>
          <span className="grow"><Sleeve thin value={lvl.pct} label="Level progress" /></span>
        </button>
        {!settings.calm && g.chests.length > 0 ? (
          <button type="button" className="iconbtn wiggle" style={{ color: 'var(--yellow)', width: 52, position: 'relative' }} aria-label={`${plural(g.chests.length, 'chest')} to open`} onClick={() => { sfx('tap'); go({ name: 'shop' }); }}>
            <Icon name="chest" size={30} />
          </button>
        ) : (
          <button type="button" className="row" style={{ gap: 5, minHeight: 44, paddingLeft: 10 }} aria-label={`${g.chalk} chalk. Open the locker`} onClick={() => { sfx('tap'); go({ name: 'shop' }); }}>
            <Icon name="chalk" size={22} style={{ color: 'var(--dim)' }} /><span className="num" style={{ fontWeight: 650 }}>{g.chalk}</span>
          </button>
        )}
      </header>

      <section style={{ position: 'relative', margin: '0 -12px' }}>
        <Barbell ability={ability} score={score} onPick={(p: Pattern) => go({ name: 'ladder', pattern: p })} height={218} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 24, textAlign: 'center', pointerEvents: 'none' }}>
          <CountUp value={score} className="cast" style={{ fontSize: 58, letterSpacing: '-.05em', display: 'block' }} />
        </div>
        <p className="small dim center" style={{ position: 'absolute', left: 0, right: 0, top: 132, pointerEvents: 'none', fontWeight: 600 }}>{Math.max(0, 100 - Math.round(score))} to MAX</p>
      </section>

      <h1 className="cast h2" style={{ lineHeight: 1.12, marginTop: -6 }}>{game.openerLine(g, profile, sessions, now)}</h1>

      {incoming && (
        <button type="button" className="choice" onClick={() => go({ name: 'dare' })} style={{ background: 'var(--blue)', color: '#fff' }}>
          <Icon name="flag" size={28} />
          <span className="grow h3">{incoming.from} did {incoming.score} {EX[incoming.exerciseId]?.name.toLowerCase()}{EX[incoming.exerciseId]?.mode === 'hold' ? ' seconds' : 's'}. Your turn.</span>
          <Icon name="next" />
        </button>
      )}

      {active ? (
        <section className="stack">
          <p className="dim">You stopped at move {Math.min(active.index + 1, active.plan.steps.length)} of {active.plan.steps.length}.</p>
          <Btn block size="lg" icon="play" onClick={() => go({ name: 'workout' })}>Carry on</Btn>
          <Btn kind="bare" onClick={() => useApp.getState().endSession()}>{active.sets.length ? 'Bank what I did' : 'Start over'}</Btn>
        </section>
      ) : (
        <section className="stack" style={{ gap: 14 }}>
          <div>
            <div className="row between"><h2 className="h3">How long have you got?</h2><span className="cast num" style={{ fontSize: 22 }}>{prefs.minutes} min</span></div>
            <Slider label="Minutes today" min={2} max={60} value={prefs.minutes} onChange={(minutes) => setPrefs({ minutes })} ticks={[5, 15, 30, 45, 60]} />
          </div>
          <Btn block size="lg" icon="play" kind={load.capReached && plan.kind !== 'recovery' ? 'soft' : 'tier'} onClick={() => { sfx('go'); buzz('medium'); startSession(plan); }}>
            {plan.kind === 'recovery' ? 'Start recovery' : trainedToday ? 'Go again' : 'Start'}
          </Btn>
          <button type="button" onClick={() => { sfx('tap'); setSheet('plan'); }} className="stack" style={{ gap: 10 }} aria-label="See the full plan">
            <span className="row between"><span className="h3">{plan.title}</span><span className="small dim num">{moveCount(plan.steps)} moves, {fmtTime(plan.estSeconds)}{boosted ? ', 2x XP' : ''}</span></span>
            <StepStrip steps={plan.steps} />
            <span className="small dim">{load.message ?? plan.why[0]}</span>
          </button>
          <div className="row wrap" style={{ gap: 8 }}>
            <Chip icon="gear" onClick={() => setSheet('adjust')}>{prefs.focus ? `Focus: ${PATTERN_LABEL[prefs.focus].toLowerCase()}` : prefs.energy < 3 ? 'Low energy' : prefs.energy > 3 ? 'Fired up' : settings.quiet ? 'Quiet mode' : 'Adjust today'}</Chip>
            {prefs.minutes > 3 && !trainedToday && <Chip icon="bolt" onClick={() => setPrefs({ minutes: 2 })}>Only got 2 minutes</Chip>}
          </div>
        </section>
      )}

      <Week />
      {!settings.calm && <Quests />}
      <NextUnlock />
      <Race />
      <Btn kind="soft" block icon="flag" onClick={() => go({ name: 'dare' })}>Dare a friend</Btn>

      <Sheet open={sheet === 'plan'} onClose={() => setSheet(null)} title={plan.title}>
        <ul className="stack" style={{ gap: 6 }}>{plan.why.map((w) => <li key={w} className="dim">{w}</li>)}</ul>
        <ol className="stack" style={{ gap: 4 }}>
          {grouped(plan.steps).map(({ step, sets }) => {
            const e = EX[step.exerciseId];
            return (
              <li key={step.id} className="row" style={{ minHeight: 68 }}>
                <DemoFigure anim={e.anim} playing={false} size={64} />
                <span className="grow"><span className="h3" style={{ display: 'block' }}>{e.name}</span><span className="small dim">{step.reason}</span></span>
                <span className="num" style={{ fontWeight: 650, whiteSpace: 'nowrap' }}>{sets > 1 ? `${sets} x ` : ''}{step.unit === 'sec' ? `${step.target} s` : step.target}{e.unilateral ? ' a side' : ''}</span>
              </li>
            );
          })}
        </ol>
        <Btn block size="lg" icon="play" onClick={() => { setSheet(null); startSession(plan); }}>Start</Btn>
      </Sheet>

      <Sheet open={sheet === 'adjust'} onClose={() => setSheet(null)} title="Adjust today">
        <div className="stack"><h3 className="h3">How do you feel?</h3>
          <Segmented<number> label="Energy" value={prefs.energy <= 2 ? 1 : prefs.energy >= 4 ? 5 : 3} onChange={(e) => setPrefs({ energy: e as Energy })}
            options={[{ value: 1, label: 'Tired' }, { value: 3, label: 'Normal' }, { value: 5, label: 'Fired up' }]} /></div>
        <div className="stack"><h3 className="h3">What do you want to hit?</h3>
          <div className="row wrap" style={{ gap: 8 }}>
            <Chip on={!prefs.focus} onClick={() => setPrefs({ focus: null })}>Coach decides</Chip>
            {PATTERNS.map((p) => <Chip key={p} on={prefs.focus === p} onClick={() => setPrefs({ focus: p })}>{PATTERN_LABEL[p]}</Chip>)}
          </div></div>
        <Toggle on={settings.quiet} onChange={(quiet) => setSettings({ quiet })} title="Quiet mode" detail="No jumping. Good for late nights and thin floors." />
        <Btn block onClick={() => setSheet(null)}>Done</Btn>
      </Sheet>

      <Sheet open={sheet === 'streak'} onClose={() => setSheet(null)} title={plural(g.streak.current, 'day') + ' in a row'}>
        <Week bare />
        <p>{g.streak.repair ? `Your ${g.streak.repair.value} day streak can come back: ${plural(g.streak.repair.need - g.streak.repair.done, 'more session')} by ${nice(g.streak.repair.until)}.` : 'Any session counts, even two minutes. So does eight minutes of walking.'}</p>
        <div className="row" style={{ alignItems: 'flex-start' }}><Icon name="snow" style={{ color: 'var(--blue)' }} /><p className="grow dim">You have {plural(g.streak.freezes, 'freeze')}. Each one covers a missed day by itself. You earn one every seven days.</p></div>
        <div className="row" style={{ alignItems: 'flex-start' }}><Icon name="heart" style={{ color: 'var(--green)' }} /><p className="grow dim">You planned {profile.daysPerWeek} training days a week, so {plural(7 - profile.daysPerWeek, 'rest day')} never hurt your streak. Muscle grows while you rest.</p></div>
        <p className="small dim">Best ever: {plural(g.streak.best, 'day')}</p>
      </Sheet>
    </main>
  );
}

const nice = (key: string) => new Date(key + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' });
const grouped = (steps: SessionStep[]) => {
  const out: { step: SessionStep; sets: number }[] = [];
  for (const s of steps) { const f = out.find((o) => o.step.exerciseId === s.exerciseId && o.step.block === s.block); if (f) f.sets++; else out.push({ step: s, sets: 1 }); }
  return out;
};
const moveCount = (s: SessionStep[]) => grouped(s).length;

function StepStrip({ steps }: { steps: SessionStep[] }) {
  return (
    <span style={{ display: 'flex', gap: 8, overflow: 'hidden', margin: '0 -20px', padding: '0 20px', maskImage: 'linear-gradient(90deg,#000 82%,transparent)' }}>
      {grouped(steps).slice(0, 7).map(({ step }) => (
        <span key={step.id} style={{ width: 84, flex: 'none', background: 'var(--floor-2)', borderRadius: 14, padding: '8px 6px 9px', textAlign: 'center' }}>
          <span style={{ height: 58, display: 'grid', placeItems: 'center' }}><DemoFigure anim={EX[step.exerciseId].anim} playing={false} size={58} /></span>
          <span className="num" style={{ display: 'block', fontWeight: 700, fontSize: 14, marginTop: 4 }}>{step.unit === 'sec' ? `${step.target} s` : `${step.target} reps`}</span>
        </span>
      ))}
    </span>
  );
}

const DAY_LOOK = {
  done: { bg: 'var(--tier)', ink: 'var(--tier-ink)', icon: 'check' }, rest: { bg: 'var(--floor-3)', ink: 'var(--green)', icon: 'heart' },
  frozen: { bg: '#1f3f74', ink: '#cfe0ff', icon: 'snow' }, missed: { bg: 'transparent', ink: 'var(--faint)', icon: 'minus' },
  today: { bg: 'transparent', ink: 'var(--chalk)', icon: null }, ahead: { bg: 'transparent', ink: 'var(--faint)', icon: null },
} as const;
const DAY_WORD = { done: 'trained', rest: 'rest day', frozen: 'saved by a freeze', missed: 'missed', today: 'today', ahead: 'coming up' };

export function Week({ bare }: { bare?: boolean }) {
  const g = useApp((s) => s.game); const profile = useApp((s) => s.profile)!;
  const strip = useMemo(() => game.weekStrip(g, profile, Date.now()), [g, profile]);
  const done = strip.filter((d) => d.state === 'done').length;
  return (
    <section className="stack" style={{ gap: 12 }}>
      {!bare && <div className="row between"><h2 className="h3">This week</h2><span className="small dim num">{done} of {profile.daysPerWeek} days</span></div>}
      <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 6 }}>
        {strip.map((d) => {
          const k = DAY_LOOK[d.state];
          return (
            <li key={d.key} className="center" aria-label={`${d.label}: ${DAY_WORD[d.state]}`}>
              <span style={{ aspectRatio: '1', maxWidth: 46, margin: '0 auto', borderRadius: '50%', display: 'grid', placeItems: 'center', background: k.bg, color: k.ink, boxShadow: d.state === 'today' ? 'inset 0 0 0 3px var(--chalk)' : k.bg === 'transparent' ? 'inset 0 0 0 2px var(--line)' : 'none' }}>
                {k.icon ? <Icon name={k.icon} size={20} strokeWidth={2.8} /> : <span style={{ width: 8, height: 8, borderRadius: '50%', background: d.state === 'today' ? 'var(--chalk)' : 'var(--line)' }} />}
              </span>
              <span className="tiny" style={{ color: d.state === 'today' ? 'var(--chalk)' : 'var(--faint)', fontWeight: 600 }}>{d.label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Quests() {
  const list = useApp((s) => s.game.quests.list);
  const claim = (q: Quest, el: HTMLElement) => {
    const ev = useApp.getState().claimQuest(q.id);
    const b = el.getBoundingClientRect(); burst('gold', b.left + b.width / 2, b.top + b.height / 2, 0.8); sfx('coin', 2); buzz('success');
    const xp = ev.reduce((n, e) => n + (e.type === 'xp' ? e.amount : 0), 0);
    toast(xp ? `${xp} XP banked` : 'Quest banked');
  };
  if (!list.length) return null;
  return (
    <section className="stack">
      <h2 className="h3">Today's quests</h2>
      <ul className="stack" style={{ gap: 16 }}>
        {list.map((q) => {
          const full = q.progress >= q.goal;
          return (
            <li key={q.id} className="row" style={{ opacity: q.claimed ? 0.5 : 1 }}>
              <div className="grow stack" style={{ gap: 7 }}>
                <div className="row between" style={{ alignItems: 'baseline' }}><span style={{ fontWeight: 600 }}>{q.title}</span><span className="small dim num">{Math.min(Math.round(q.progress), q.goal)}/{q.goal}</span></div>
                <Sleeve value={q.progress / q.goal} color={full ? 'var(--yellow)' : undefined} label={q.title} />
              </div>
              {q.claimed ? <Icon name="check" style={{ color: 'var(--green)', width: 64 }} /> : full
                ? <Btn size="sm" className="wiggle" silent style={{ background: 'var(--yellow)', color: '#1b1a14', boxShadow: '0 4px 0 #b08200' }} onClick={(e) => claim(q, e.currentTarget)}>Claim</Btn>
                : <span className="num dim" style={{ width: 64, textAlign: 'right', fontWeight: 650, fontSize: 14 }}>{q.xp} XP</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NextUnlock() {
  const brain = useApp((s) => s.brain)!; const profile = useApp((s) => s.profile)!;
  const best = useMemo(() => {
    const now = Date.now();
    return PATTERNS.filter((p) => p !== 'engine').map((p) => ({ p, u: engine.nextUnlock(brain, p, profile.equipment, now) })).filter((x) => x.u).sort((a, b) => b.u!.pct - a.u!.pct)[0];
  }, [brain, profile.equipment]);
  if (!best?.u) return null;
  const { exercise, have, need, pct, etaDays } = best.u;
  const gap = Math.max(1, Math.ceil(need - have));
  return (
    <button type="button" className="panel row" style={{ width: '100%', gap: 16 }} onClick={() => { sfx('tap'); useApp.getState().go({ name: 'ladder', pattern: best.p }); }}>
      <DemoFigure anim={exercise.anim} size={96} />
      <span className="grow stack" style={{ gap: 8 }}>
        <span><span className="small dim" style={{ display: 'block' }}>Next unlock</span><span className="h3" style={{ display: 'block', fontSize: 19 }}>{exercise.name}</span></span>
        <Sleeve value={pct / 100} color={TIER_COLOR[tierOf(exercise.level)]} label="Unlock progress" />
        <span className="small dim">{plural(gap, 'point')} to go{etaDays ? `, about ${plural(etaDays, 'day')} at your pace` : ''}</span>
      </span>
    </button>
  );
}

function Race() {
  const g = useApp((s) => s.game);
  const r = useMemo(() => game.ghostRace(g, Date.now()), [g]);
  const today = (new Date().getDay() + 6) % 7;
  const top = Math.max(1, ...r.you, ...r.ghost);
  const X = (i: number) => 8 + (i * 304) / 6, Y = (v: number) => 92 - (v / top) * 80;
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const you = r.you.slice(0, today + 1);
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div className="row between"><h2 className="h3">You against your best week</h2></div>
      <svg viewBox="0 0 320 112" role="img" aria-label={`This week ${r.youTotal} XP. ${r.message}`} style={{ width: '100%' }}>
        <path d="M8 92H312" stroke="var(--line)" />
        <path d={path(r.ghost)} fill="none" stroke="var(--steel-dark)" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" />
        <path d={path(you)} fill="none" stroke="var(--tier)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={X(today)} cy={Y(you.at(-1) ?? 0)} r="7" fill="var(--tier)" stroke="var(--floor)" strokeWidth="3" />
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => <text key={d} x={X(i)} y="108" textAnchor={i === 0 ? 'start' : i === 6 ? 'end' : 'middle'} fontSize="11" fontWeight="600" fill={i === today ? 'var(--chalk)' : 'var(--faint)'}>{d}</text>)}
      </svg>
      <p className="small dim">{r.message}</p>
    </section>
  );
}
