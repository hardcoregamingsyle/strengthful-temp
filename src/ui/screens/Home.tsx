import { useEffect, useMemo, useState } from 'react';
import * as engine from '../../engine';
import * as game from '../../game';
import { EX, PATTERN_LABEL, TIERS, tierOf } from '../../data/exercises';
import { planRequest, useApp } from '../../store/store';
import type { Energy, Quest, SessionStep } from '../../types';
import { PATTERNS } from '../../types';
import { Btn, Chip, Segmented, Sheet, Sleeve, Slider, Toggle, plural, toast } from '../components/kit';
import { Behind, Mega, Pad, Still, useShot, type Shot } from '../stage';
import { useRoom } from './workout/room';
import { burst } from '../fx/particles';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';

const CSS = `
.hm-line{min-height:92px;display:flex;flex-direction:column;justify-content:flex-end}
.hm-say{font-size:clamp(31px,9vw,39px);line-height:.98}.hm-move{font-size:clamp(38px,11.4vw,50px);line-height:.95}
.hm-today{margin-top:7px;font-weight:620;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hm-time{margin:14px 0 10px}
.hm-min{right:var(--pad);top:calc(45.5dvh + 6px);font-size:30px;opacity:.95}
@media (max-height:700px){.hm-line{min-height:62px}.hm-say{font-size:27px}.hm-move{font-size:34px}.hm-today{margin-top:4px;font-size:14.5px;-webkit-line-clamp:1}.hm-time{margin:8px 0 6px}.hm-min{display:none}}
`;

const POKES: Shot['pose'][] = ['flex', 'wave', 'cheer', 'proud', 'discus'];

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
  const [beat, setBeat] = useState(-1);
  const [poke, setPoke] = useState<{ pose: Shot['pose']; n: number } | null>(null);
  const now = useMemo(() => Date.now(), [brain, prefs, g]);
  const score = Math.round(engine.strengthScore(brain, now));
  const plan = useMemo(() => engine.planSession(brain, profile, sessions, moves, planRequest({ prefs, profile, settings })), [brain, profile, sessions, moves, prefs, settings.quiet]);
  const load = useMemo(() => engine.dayLoad(sessions, moves, now), [sessions, moves, now]);
  const list = useMemo(() => grouped(plan.steps), [plan]);
  const work = useMemo(() => { const m = list.filter((x) => x.step.block === 'main' || x.step.block === 'finisher'); return m.length ? m : list; }, [list]);
  const trained = sessions.some((s) => game.dayKey(s.endedAt) === game.dayKey(now));
  const rest = plan.kind === 'recovery';
  const names = work.slice(0, 2).map((x, i) => (i ? EX[x.step.exerciseId].name.toLowerCase() : EX[x.step.exerciseId].name)), more = work.length - names.length;
  const today = names.length < 2 ? names.join('') : `${names.slice(0, more > 0 ? undefined : -1).join(', ')}${more > 0 ? ` and ${more} more` : ` and ${names.at(-1)}`}`;

  /* The statue runs a trailer of today's session: a moment of standing, then each move. */
  useEffect(() => {
    if (active) return;
    const t = setInterval(() => setBeat((b) => (b + 1 >= work.length ? -1 : b + 1)), 4600);
    return () => clearInterval(t);
  }, [work.length, !active]);
  useEffect(() => { if (!poke) return; const t = setTimeout(() => setPoke(null), 2400); return () => clearTimeout(t); }, [poke]);
  const showing = active || poke ? undefined : work[beat];
  const ex = showing && EX[showing.step.exerciseId];
  const [words, floor] = useRoom<HTMLElement>(ex?.id, !!active, trained);
  useShot({ pose: poke?.pose ?? ex?.anim ?? (rest ? 'rest' : trained ? 'proud' : 'stand'), rect: [0.03, 0.085, 0.97, Math.max(0.34, floor - 0.012)], muscles: ex?.muscles, spin: true, yaw: poke?.pose === 'discus' ? 60 : rest && !ex ? 48 : undefined });

  const scrub = (minutes: number) => { setPrefs({ minutes }); setPoke(null); };
  return (
    <>
      <style>{CSS}</style>
      <main className="poster">
        <Behind><Mega top={0.105} h={0.35} weight={560 + 340 * Math.min(1, prefs.minutes / 30)}>{prefs.minutes}</Mega><span className="cast hm-min">min</span></Behind>
        <header className="row between" style={{ minHeight: 48 }}>
          <button type="button" className="cast" style={{ fontSize: 30, minHeight: 48 }} onClick={() => { sfx('tap'); setSheet('streak'); }} aria-label={`Streak ${plural(g.streak.current, 'day')}. Open details`}>
            {g.streak.current ? plural(g.streak.current, 'day') : 'Day one'}
          </button>
          {!settings.calm && g.chests.length > 0
            ? <Btn size="sm" className="wiggle" onClick={() => go({ name: 'shop' })}>{plural(g.chests.length, 'box', 'boxes')} to crack</Btn>
            : <button type="button" className="cast" style={{ fontSize: 30, minHeight: 48 }} onClick={() => { sfx('tap'); go({ name: 'you' }); }} aria-label={`Your rank is ${TIERS.find((t) => t.tier === tierOf(score))!.label}, strength ${score} of 100`}>
              {TIERS.find((t) => t.tier === tierOf(score))!.label} {score}
            </button>}
        </header>

        <Pad onTap={() => { const n = (poke?.n ?? Math.floor(Math.random() * 5)) + 1; sfx('clank', n % 6); buzz('medium'); setPoke({ pose: POKES[n % POKES.length]!, n }); }} />

        <section ref={words} style={{ position: 'relative' }}>
          {incoming && !active && (
            <Btn block className="pop-c" style={{ marginBottom: 14, whiteSpace: 'normal' }} onClick={() => go({ name: 'dare' })}>{incoming.from} did {incoming.score} {EX[incoming.exerciseId]?.name.toLowerCase()}{EX[incoming.exerciseId]?.mode === 'hold' ? ' seconds' : 's'}. Your turn</Btn>
          )}
          <div key={ex ? ex.id : 'line'} className="slidein hm-line">
            {ex && showing
              ? <><p className="h3">{showing.sets > 1 ? `${showing.sets} sets of ` : ''}{showing.step.target}{showing.step.unit === 'sec' ? ' seconds' : ' reps'}{ex.unilateral ? ', each side' : ''}</p><h1 className="cast hm-move">{ex.name}</h1></>
              : <h1 className="cast hm-say">{active ? `You stopped at move ${Math.min(active.index + 1, active.plan.steps.length)} of ${active.plan.steps.length}` : game.openerLine(g, profile, sessions, now)}</h1>}
            {!ex && !active && <p className="hm-today">{rest ? 'Easy today: ' : 'Today: '}{today}</p>}
          </div>
          {active ? (
            <div className="stack" style={{ marginTop: 20 }}>
              <Btn block size="lg" onClick={() => go({ name: 'workout' })}>Carry on</Btn>
              <Btn kind="bare" onClick={() => useApp.getState().endSession()}>{active.sets.length ? 'Bank what I did' : 'Start over'}</Btn>
            </div>
          ) : (
            <>
              <div className="hm-time"><Slider label="Minutes today" min={2} max={60} value={prefs.minutes} onChange={scrub} /></div>
              <Btn block size="lg" onClick={() => { sfx('go'); buzz('medium'); startSession(plan); }}>
                {rest ? 'Start recovery' : trained ? 'Go again' : 'Start'}
              </Btn>
              <div className="row between" style={{ marginTop: 2 }}>
                <Btn kind="bare" style={{ marginLeft: -14 }} onClick={() => setSheet('plan')}>{plural(list.length, 'move')}, {Math.max(1, Math.round(plan.estSeconds / 60))} min{g.boostUntil > now ? ', 2x XP' : ''}</Btn>
                <Btn kind="bare" style={{ marginRight: -14 }} onClick={() => setSheet('adjust')}>{prefs.focus ? PATTERN_LABEL[prefs.focus] + ' day' : prefs.energy < 3 ? 'Tired today' : prefs.energy > 3 ? 'Fired up' : settings.quiet ? 'Quiet mode' : 'Adjust'}</Btn>
              </div>
            </>
          )}
        </section>
      </main>

      <div className="after">
        <Week />
        <NextUnlock />
        {!settings.calm && <Quests />}
        <Race />
        <Btn block onClick={() => go({ name: 'dare' })}>Dare a friend</Btn>
      </div>

      <Sheet open={sheet === 'plan'} onClose={() => setSheet(null)} title={plan.title}>
        <p>{load.message ?? plan.why[0]}</p>
        <ol className="lines">
          {list.map(({ step, sets }) => {
            const e = EX[step.exerciseId];
            return (
              <li key={step.id} className="row" style={{ padding: '12px 0' }}>
                <Still shot={{ pose: e.anim, still: 0.5, muscles: e.muscles }} w={76} />
                <span className="grow"><span className="h3" style={{ display: 'block' }}>{e.name}</span><span className="small dim">{step.reason}</span></span>
                <span className="cast num" style={{ fontSize: 27, whiteSpace: 'nowrap', textAlign: 'right' }}>{sets > 1 ? `${sets} × ` : ''}{step.target}{step.unit === 'sec' ? ' s' : ''}</span>
              </li>
            );
          })}
        </ol>
        {plan.why.length > 1 && <ul className="stack small dim" style={{ gap: 6 }}>{plan.why.slice(1).map((w) => <li key={w}>{w}</li>)}</ul>}
        <Btn block size="lg" onClick={() => { setSheet(null); startSession(plan); }}>Start</Btn>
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
        <Btn block size="lg" onClick={() => setSheet(null)}>Done</Btn>
      </Sheet>

      <Sheet open={sheet === 'streak'} onClose={() => setSheet(null)} title={plural(g.streak.current, 'day') + ' in a row'}>
        <Week bare />
        <p>{g.streak.repair ? `Your ${g.streak.repair.value} day streak can come back: ${plural(g.streak.repair.need - g.streak.repair.done, 'more session')} by ${nice(g.streak.repair.until)}.` : 'Any session counts, even two minutes. So does eight minutes of walking.'}</p>
        <div className="lines">
          <p style={{ padding: '14px 0' }}><b>{plural(g.streak.freezes, 'freeze')}.</b> Each one covers a missed day by itself. You earn one every seven days.</p>
          <p style={{ padding: '14px 0' }}><b>{plural(7 - profile.daysPerWeek, 'rest day')} a week.</b> You planned {profile.daysPerWeek} training days, so rest never hurts your streak. Muscle grows while you rest.</p>
          <p style={{ padding: '14px 0' }}><b>Best ever: {plural(g.streak.best, 'day')}.</b></p>
        </div>
      </Sheet>
    </>
  );
}

const nice = (key: string) => new Date(key + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' });
export const grouped = (steps: SessionStep[]) => {
  const out: { step: SessionStep; sets: number }[] = [];
  for (const s of steps) { const f = out.find((o) => o.step.exerciseId === s.exerciseId && o.step.block === s.block); if (f) f.sets++; else out.push({ step: s, sets: 1 }); }
  return out;
};

const DAY_WORD = { done: 'trained', rest: 'rest day', frozen: 'saved by a freeze', missed: 'missed', today: 'today', ahead: 'coming up' };

export function Week({ bare }: { bare?: boolean }) {
  const g = useApp((s) => s.game), profile = useApp((s) => s.profile)!;
  const strip = useMemo(() => game.weekStrip(g, profile, Date.now()), [g, profile]);
  const done = strip.filter((d) => d.state === 'done').length;
  return (
    <section className="stack" style={{ gap: 18 }}>
      {!bare && <h2 className="cast h2">{done} of {profile.daysPerWeek} days this week</h2>}
      <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 5 }}>
        {strip.map((d) => {
          const full = d.state === 'done' || d.state === 'frozen', on = d.state === 'today';
          return (
            <li key={d.key} className="center" aria-label={`${d.label}: ${DAY_WORD[d.state]}`}>
              <span style={{ height: 74, borderRadius: 99, display: 'grid', placeItems: 'center', background: full ? 'var(--ink)' : d.state === 'rest' ? 'var(--wash)' : 'transparent', color: full ? 'var(--on)' : 'inherit', boxShadow: full || d.state === 'rest' ? 'none' : `inset 0 0 0 ${on ? 4 : 2}px ${on ? 'var(--ink)' : 'var(--line)'}`, fontWeight: 800, fontSize: 15, opacity: d.state === 'frozen' ? 0.6 : 1 }}>
                {d.state === 'rest' ? <small style={{ fontWeight: 650, fontSize: 13 }}>rest</small> : d.label}
              </span>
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
    <section>
      <h2 className="cast h2" style={{ marginBottom: 6 }}>Today's quests</h2>
      <ul className="lines">
        {list.map((q) => {
          const full = q.progress >= q.goal;
          return (
            <li key={q.id} className="row" style={{ padding: '16px 0', opacity: q.claimed ? 0.55 : 1 }}>
              <div className="grow stack" style={{ gap: 10 }}>
                <span className="h3">{q.title}</span>
                <Sleeve thin value={q.progress / q.goal} label={q.title} />
              </div>
              {q.claimed ? <span className="h3">Done</span> : full
                ? <Btn size="sm" className="wiggle pop-c" silent onClick={(e) => claim(q, e.currentTarget)}>Claim</Btn>
                : <span className="cast num" style={{ fontSize: 26, minWidth: 62, textAlign: 'right' }}>{Math.min(Math.round(q.progress), q.goal)}/{q.goal}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NextUnlock() {
  const brain = useApp((s) => s.brain)!, profile = useApp((s) => s.profile)!;
  const best = useMemo(() => {
    const now = Date.now();
    return PATTERNS.filter((p) => p !== 'engine').map((p) => ({ p, u: engine.nextUnlock(brain, p, profile.equipment, now) })).filter((x) => x.u).sort((a, b) => b.u!.pct - a.u!.pct)[0];
  }, [brain, profile.equipment]);
  if (!best?.u) return null;
  const { exercise, have, need, pct, etaDays } = best.u, gap = Math.max(1, Math.ceil(need - have));
  return (
    <button type="button" style={{ display: 'block', width: '100%' }} onClick={() => { sfx('tap'); useApp.getState().go({ name: 'ladder', pattern: best.p }); }}>
      <h2 className="cast h2" style={{ marginBottom: 14 }}>Next unlock: {exercise.name}</h2>
      <Still shot={{ pose: exercise.anim, still: 0.5, muscles: exercise.muscles }} w="100%" h={250} />
      <span className="stack" style={{ gap: 10, marginTop: 16 }}>
        <Sleeve value={pct / 100} label="Unlock progress" />
        <span className="h3">{plural(gap, 'point')} to go{etaDays ? `, about ${plural(etaDays, 'day')} at your pace` : ''}</span>
      </span>
    </button>
  );
}

function Race() {
  const g = useApp((s) => s.game);
  const r = useMemo(() => game.ghostRace(g, Date.now()), [g]);
  const today = (new Date().getDay() + 6) % 7, top = Math.max(1, ...r.you, ...r.ghost);
  const X = (i: number) => 6 + (i * 308) / 6, Y = (v: number) => 118 - (v / top) * 108;
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const you = r.you.slice(0, today + 1);
  return (
    <section className="stack">
      <h2 className="cast h2">You against your best week</h2>
      <svg viewBox="0 0 320 142" role="img" aria-label={`This week ${r.youTotal} XP. ${r.message}`} style={{ width: '100%', overflow: 'visible' }}>
        <path d={path(r.ghost)} fill="none" stroke="rgb(var(--i) / .4)" strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />
        <path d={path(you)} fill="none" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={X(today)} cy={Y(you.at(-1) ?? 0)} r="10" fill="var(--pop)" />
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => <text key={d} x={X(i)} y="140" textAnchor={i === 0 ? 'start' : i === 6 ? 'end' : 'middle'} fontSize="12" fontWeight={i === today ? 850 : 560} fill="var(--ink)">{d}</text>)}
      </svg>
      <p>{r.message}</p>
    </section>
  );
}
