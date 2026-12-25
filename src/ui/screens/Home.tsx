import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import * as engine from '../../engine';
import * as game from '../../game';
import { EX, TIERS, tierOf } from '../../data/exercises';
import { useApp } from '../../store/store';
import { clearAssess } from './onboarding/assessSave';
import type { RewardEvent } from '../../types';
import type { Energy, Quest, SessionLog, SessionStep } from '../../types';
import { PATTERNS } from '../../types';
import { Btn, Segmented, Sheet, Sleeve, Slider, Toggle, plural, toast } from '../components/kit';
import { Icon } from '../components/icons';
import { Behind, Mega, Pad, Still, useShot, type Shot } from '../stage';
import { useRoom } from './workout/room';
import { burst } from '../fx/particles';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';

const CSS = `
.hm-path{position:relative;flex:1;min-height:0;margin:0 calc(var(--pad) * -1);container-type:size}
.hm-road{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;fill:none;stroke-linecap:round}
.hm-stop{position:absolute;width:var(--s);height:var(--s);margin:calc(var(--s) / -2) 0 0 calc(var(--s) / -2);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;line-height:1;font-size:calc(var(--s) * .52)}
.hm-stop.done{background:var(--ink);color:var(--on)}
.hm-stop.locked{background:var(--lo);box-shadow:inset 0 0 0 3px rgb(var(--i) / .5)}
.hm-stop.check{background:var(--pop);color:var(--pop-on);box-shadow:0 0 0 3px var(--pop-on),0 0 0 7px var(--pop);font-size:calc(var(--s) * .34)}
.hm-stop.check.done{background:var(--ink);color:var(--on)}
.hm-stop.now{background:var(--ink);color:var(--on);font-size:calc(var(--s) * .34);box-shadow:0 8px 0 rgb(0 0 0 / .26);transition:transform .08s,box-shadow .08s}
.hm-stop.now.check{background:var(--pop);color:var(--pop-on);font-size:calc(var(--s) * .3);box-shadow:0 0 0 4px var(--pop-on),0 8px 0 4px var(--pop)}
.hm-stop.now::after{content:'';position:absolute;inset:6px;border-radius:50%;border:2px solid currentColor;opacity:.22;pointer-events:none}
.hm-stop.now:active{transform:translateY(6px);box-shadow:0 2px 0 rgb(0 0 0 / .26)}
.hm-stop.pulse::before{content:'';position:absolute;inset:-2px;border-radius:50%;border:3px solid var(--ink);opacity:0;animation:hm-pulse 2.2s ease-out infinite;pointer-events:none}
.hm-stop .two{font-size:.84em;line-height:.88;width:min-content}
.hm-stop small{font-size:max(11px, calc(var(--s) * .125));font-weight:760;margin-top:.25em}
.hm-ring{position:absolute;left:-13px;top:-13px;width:calc(100% + 26px);height:calc(100% + 26px);max-width:none;transform:rotate(-90deg);fill:none;stroke-width:6;pointer-events:none}
.hm-say{font-size:clamp(27px,7.8vw,34px);line-height:.98;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.hm-mins{min-height:44px;margin:10px 0 2px}
.hm-secret{position:relative}.hm-secret canvas{filter:brightness(0);opacity:.62}
.hm-secret b{position:absolute;inset:0;display:grid;place-items:center;font-size:120px;color:var(--big)}
@media (max-height:700px){.hm-say{font-size:24px}.hm-mins{margin:4px 0 0}}
@media (max-height:600px){.hm-say{font-size:21px;-webkit-line-clamp:2}}
@keyframes hm-pulse{0%{transform:scale(1);opacity:.75}70%,100%{transform:scale(1.34);opacity:0}}
`;

const POKES: Shot['pose'][] = ['flex', 'wave', 'cheer', 'proud', 'discus'];

/* The road, in percent of the path area: two lessons behind, the one you are on, then the ones you cannot see into yet. */
const ROAD = [
  { x: 34, y: 92, s: 'clamp(34px, 9.5cqh, 52px)', o: 1 },
  { x: 14, y: 81.5, s: 'clamp(40px, 11cqh, 60px)', o: 1 },
  { x: 31, y: 61, s: 'clamp(76px, 25cqh, 124px)', o: 1 },
  { x: 39, y: 38.5, s: 'clamp(40px, 11.5cqh, 62px)', o: 1 },
  { x: 17, y: 28, s: 'clamp(40px, 10cqh, 54px)', o: 0.82 },
  { x: 17, y: 15.5, s: 'clamp(34px, 8.5cqh, 46px)', o: 0.62 },
  { x: 36, y: 6, s: 'clamp(28px, 7cqh, 38px)', o: 0.45 },
  { x: 17, y: -8, s: 'clamp(28px, 6.5cqh, 34px)', o: 0.35 },
];
const HERE = 2;
/** With little behind you the road slides down, so a beginner does not see an empty floor. */
const SLIDE = [17, 9, 0];
type Spot = { x: number; y: number };
/** a smooth line through the stops */
const curve = (p: Spot[]) => p.slice(1).reduce((d, b, i) => {
  const a = p[i]!, z = p[i - 1] ?? a, c = p[i + 2] ?? b;
  return `${d}C${a.x + (b.x - z.x) / 6} ${a.y + (b.y - z.y) / 6} ${b.x - (c.x - a.x) / 6} ${b.y - (c.y - a.y) / 6} ${b.x} ${b.y}`;
}, `M${p[0]!.x} ${p[0]!.y}`);

/** Rewards earned by walks and rides the app noticed by itself, as short lines. */
function rewardLines(events: RewardEvent[]): string[] {
  const xp = events.reduce((n, e) => n + (e.type === 'xp' ? e.amount : 0), 0);
  const rest = events.map((e) => (e.type === 'levelUp' ? `Level ${e.level}`
    : e.type === 'quest' ? `Quest done: ${e.quest.title}`
      : e.type === 'achievement' ? e.title
        : e.type === 'chest' ? 'A box to crack'
          : e.type === 'streak' ? `${e.days} day streak${e.repaired ? ', repaired' : ''}` : ''));
  return [xp > 0 ? `+${xp} XP` : '', ...new Set(rest)].filter(Boolean);
}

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

  const [sheet, setSheet] = useState<null | 'streak' | 'adjust' | 'none' | 'unseen'>(null);
  const unseen = useApp((s) => s.unseen);
  const [why, setWhy] = useState<string[]>([]);
  const [poke, setPoke] = useState<{ pose: Shot['pose']; n: number } | null>(null);
  const now = useMemo(() => Date.now(), [brain, prefs, g]);
  const score = Math.round(engine.strengthScore(brain, now));
  const load = useMemo(() => engine.dayLoad(sessions, moves, now), [sessions, moves, now]);
  const trained = sessions.some((s) => game.dayKey(s.endedAt) === game.dayKey(now));
  const lesson = sessions.length + 1;

  // Nobody picks what is inside a lesson, so a choice saved by an older version must not linger.
  useEffect(() => { if (prefs.focus) setPrefs({ focus: null }); }, [prefs.focus]);
  useEffect(() => { if (!poke) return; const t = setTimeout(() => setPoke(null), 2400); return () => clearTimeout(t); }, [poke]);
  const [words, floor] = useRoom<HTMLElement>(!!active, trained, !!incoming);
  useShot({ pose: poke?.pose ?? (trained ? 'proud' : 'stand'), rect: [0.5, 0.11, 0.99, Math.max(0.36, floor - 0.012)], spin: true, yaw: poke?.pose === 'discus' ? 60 : 22 });

  const begin = () => {
    if (active) { sfx('tap'); go({ name: 'workout' }); return; }
    sfx('go'); buzz('medium');
    const plan = useApp.getState().makePlan();
    if (!plan) return;
    if (plan.steps.length) startSession(plan); else { setWhy(plan.why); setSheet('none'); }
  };
  const done = active ? active.index / Math.max(1, active.plan.steps.length) : 0;
  const line = active ? `Lesson ${lesson} is ${done < 0.34 ? 'waiting for you' : done < 0.67 ? 'half done' : 'nearly done'}.`
    : load.capReached ? 'That is plenty for one day. Muscles grow while you rest.'
      : load.message ?? game.openerLine(g, profile, sessions, now);
  const mood = prefs.energy < 3 ? 'Tired' : prefs.energy > 3 ? 'Fired up' : '';
  const feel = mood && settings.quiet ? `${mood}, quiet` : settings.quiet ? 'Quiet mode' : mood === 'Tired' ? 'Tired today' : mood;

  return (
    <>
      <style>{CSS}</style>
      <main className="poster">
        <Behind><Mega top={0.14} h={0.3} fill={0.43} style={{ left: '50%' }}>{String(lesson).padStart(2, '0')}</Mega></Behind>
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

        <div className="hm-path">
          <Pad style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: '50%', margin: 0 }} onTap={() => { const n = (poke?.n ?? Math.floor(Math.random() * 5)) + 1; sfx('clank', n % 6); buzz('medium'); setPoke({ pose: POKES[n % POKES.length]!, n }); }} />
          <Road sessions={sessions} label={active ? 'Carry on' : trained ? 'Go again' : 'Start'} ring={active ? done : null} calm={settings.calm} onGo={begin} />
        </div>

        <section ref={words}>
          {incoming && !active && (
            <Btn block className="pop-c" style={{ marginBottom: 12, whiteSpace: 'normal' }} onClick={() => go({ name: 'dare' })}>{incoming.from} did {incoming.score} {EX[incoming.exerciseId]?.name.toLowerCase()}{EX[incoming.exerciseId]?.mode === 'hold' ? ' seconds' : 's'}. Your turn</Btn>
          )}
          {!active && unseen.length > 0 && !settings.calm && (
            <Btn block kind="soft" style={{ marginBottom: 12, whiteSpace: 'normal' }} onClick={() => setSheet('unseen')}>You moved, and it counted. See what you got</Btn>
          )}
          {!active && engine.neckRetestDue(brain, now) && (
            <Btn block kind="soft" style={{ marginBottom: 12, whiteSpace: 'normal' }} onClick={() => { clearAssess(); useApp.setState({ assessed: false }); }}>A month on. Run your muscle check again</Btn>
          )}
          <h1 key={line} className="cast slidein hm-say">{line}</h1>
          {active ? (
            <Btn kind="bare" style={{ marginLeft: -14, marginTop: 6 }} onClick={() => useApp.getState().endSession()}>{active.sets.length ? 'Bank what I did' : 'Start over'}</Btn>
          ) : (
            <>
              <div className="row between hm-mins">
                <p className="row" style={{ gap: 6, alignItems: 'baseline', whiteSpace: 'nowrap' }}>
                  <b className="cast num" style={{ fontSize: 38 }}>{prefs.minutes}</b>
                  <span className="h3">min{g.boostUntil > now ? ', 2x XP' : ' today'}</span>
                </p>
                <Btn kind="soft" size="sm" onClick={() => setSheet('adjust')}>{feel || 'Adjust'}</Btn>
              </div>
              <Slider label="Minutes today" min={2} max={60} value={prefs.minutes} onChange={(minutes) => { setPrefs({ minutes }); setPoke(null); }} />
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

      <Sheet open={sheet === 'none'} onClose={() => setSheet(null)} title="No lesson right now">
        {why.map((w) => <p key={w}>{w}</p>)}
        <Btn block size="lg" onClick={() => setSheet(null)}>OK</Btn>
      </Sheet>

      <Sheet open={sheet === 'unseen'} onClose={() => { setSheet(null); useApp.getState().seen(); }} title="While you were out">
        <ul className="stack" style={{ gap: 6 }}>
          {rewardLines(unseen).map((t, i) => <li key={i} className="h3">{t}</li>)}
        </ul>
        <Btn block size="lg" onClick={() => { setSheet(null); useApp.getState().seen(); }}>Nice</Btn>
      </Sheet>

      <Sheet open={sheet === 'adjust'} onClose={() => setSheet(null)} title="Adjust today">
        <div className="stack"><h3 className="h3">How do you feel?</h3>
          <Segmented<number> label="Energy" value={prefs.energy <= 2 ? 1 : prefs.energy >= 4 ? 5 : 3} onChange={(e) => setPrefs({ energy: e as Energy })}
            options={[{ value: 1, label: 'Tired' }, { value: 3, label: 'Normal' }, { value: 5, label: 'Fired up' }]} /></div>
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

/** The lesson path. What is in a lesson stays unknown until you are in it. Every fifth one is a checkpoint. */
function Road({ sessions, label, ring, calm, onGo }: { sessions: SessionLog[]; label: string; ring: number | null; calm: boolean; onGo: () => void }) {
  const lesson = sessions.length + 1;
  const slide = SLIDE[Math.min(sessions.length, HERE)]!;
  const stops = ROAD.map((r, i) => ({ ...r, y: r.y + slide, n: lesson + i - HERE })).filter((s) => s.n > 0 && s.y >= 4);
  const here = stops.findIndex((s) => s.n === lesson);
  const peek = (n: number, el: HTMLElement) => {
    sfx('tick'); buzz('light');
    if (n < lesson) { toast(`Lesson ${n} done, ${new Date(sessions[n - 1]!.endedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`); return; }
    el.animate?.([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '-3px' }, { translate: '0' }], { duration: 360 });
    toast(n % 5 === 0 ? `Checkpoint ${n}: ${plural(n - lesson, 'lesson')} to go` : `Locked. Finish lesson ${lesson} first.`);
  };
  return (
    <>
      <svg className="hm-road" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d={curve(stops.slice(here))} stroke="rgb(var(--i) / .42)" strokeWidth="7" strokeDasharray="0 17" vectorEffect="non-scaling-stroke" />
        {here > 0 && <path d={curve(stops.slice(0, here + 1))} stroke="var(--ink)" strokeWidth="9" vectorEffect="non-scaling-stroke" />}
      </svg>
      {stops.map((s) => {
        const check = s.n % 5 === 0, state = s.n < lesson ? 'done' : s.n === lesson ? 'now' : 'locked';
        const now = state === 'now';
        const size = check && !now ? `calc(${s.s} * 1.18)` : s.s;
        return (
          <button key={s.n} type="button" className={`hm-stop ${state} ${check ? 'check' : ''} ${now && ring === null && !calm ? 'pulse' : ''}`}
            style={{ left: `${s.x}%`, top: `${s.y}%`, '--s': size, opacity: s.o } as CSSProperties}
            aria-label={now ? label : check ? `Checkpoint ${s.n}, ${state}` : `Lesson ${s.n}, ${state}`}
            aria-describedby={now ? 'hm-lesson' : undefined}
            onClick={(e) => (now ? onGo() : peek(s.n, e.currentTarget))}>
            {now ? (
              <>
                {check && <Icon name="star" style={{ width: '18%', height: '18%' }} />}
                <span className={`cast ${label.includes(' ') ? 'two' : ''}`}>{label}</span>
                <small id="hm-lesson">lesson {s.n}</small>
                {ring !== null && (
                  <svg className="hm-ring" viewBox="0 0 100 100" aria-hidden>
                    <circle cx="50" cy="50" r="46" stroke="rgb(var(--i) / .25)" />
                    <circle cx="50" cy="50" r="46" stroke="var(--pop)" strokeLinecap="round" strokeDasharray={`${Math.max(0.03, ring) * 289} 289`} />
                  </svg>
                )}
              </>
            ) : check ? (
              <>
                <Icon name="star" style={{ width: '44%', height: '44%' }} />
                <span className="cast num">{s.n}</span>
              </>
            ) : state === 'done' ? <Icon name="check" strokeWidth={3.6} style={{ width: '48%', height: '48%' }} /> : <span className="cast" aria-hidden>?</span>}
          </button>
        );
      })}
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

/** A new move is coming. Which one stays a secret. */
function NextUnlock() {
  const brain = useApp((s) => s.brain)!, profile = useApp((s) => s.profile)!;
  const best = useMemo(() => {
    const now = Date.now();
    return PATTERNS.filter((p) => p !== 'engine').map((p) => engine.nextUnlock(brain, p, profile.equipment, now)).filter((u) => u !== null).sort((a, b) => b.pct - a.pct)[0];
  }, [brain, profile.equipment]);
  if (!best) return null;
  const { have, need, pct, etaDays } = best, gap = Math.max(1, Math.ceil(need - have));
  return (
    <section>
      <h2 className="cast h2" style={{ marginBottom: 14 }}>A mystery move is close</h2>
      <div className="hm-secret">
        <Still shot={{ pose: 'flex', still: 0.5 }} w="100%" h={230} />
        <b className="cast" aria-hidden>?</b>
      </div>
      <div className="stack" style={{ gap: 10, marginTop: 16 }}>
        <Sleeve value={pct / 100} label="Unlock progress" />
        <p className="h3">{plural(gap, 'point')} to go{etaDays ? `, about ${plural(etaDays, 'day')} at your pace` : ''}</p>
      </div>
    </section>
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
