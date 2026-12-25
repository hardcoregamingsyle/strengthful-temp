import { useEffect, useMemo, useRef, useState } from 'react';
import { ladder, PATTERN_LABEL, TIERS, tierOf, EXERCISES } from '../../data/exercises';
import { K } from '../../engine';
import { DemoFigure } from '../figure';
import { Screen, Sleeve, TIER_COLOR, TIER_INK } from '../components/kit';
import { Icon } from '../components/icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { useApp, abilities } from '../../store/store';
import { GEAR } from './body/common';
import { ExerciseSheet } from './body/ExerciseSheet';

export default function Ladder() {
  const pattern = useApp((s) => (s.route.name === 'ladder' ? s.route.pattern : 'push'));
  const brain = useApp((s) => s.brain);
  const profile = useApp((s) => s.profile);
  const go = useApp((s) => s.go);
  const [open, setOpen] = useState<string | null>(null);
  const you = useRef<HTMLLIElement>(null);
  const ability = useMemo(() => abilities(brain)[pattern], [brain, pattern]);
  const rungs = useMemo(() => { const l = ladder(pattern); return l.length ? l : EXERCISES.filter((e) => e.pattern === pattern).sort((a, b) => a.level - b.level); }, [pattern]);
  // unlocked = about 5 clean reps, the same line engine.nextUnlock draws
  const unlocked = (level: number) => level - K * Math.log(8 / 5) <= ability;
  const doable = (i: number) => !profile || rungs[i].equipment.every((q) => profile.equipment.includes(q));
  const current = rungs.reduce((n, e, i) => (unlocked(e.level) && doable(i) ? i : n), -1);
  const nextUp = rungs.findIndex((e, i) => !unlocked(e.level) && doable(i));

  useEffect(() => { you.current?.scrollIntoView({ block: 'center' }); }, [pattern]);

  const tier = tierOf(ability);
  return (
    <Screen title={PATTERN_LABEL[pattern]} back={() => go({ name: 'body' })}>
      <style>{`
      .ld{position:relative}.ld::before{content:'';position:absolute;left:24px;top:20px;bottom:20px;width:8px;border-radius:4px;background:repeating-linear-gradient(135deg,var(--steel-dark) 0 5px,var(--floor-3) 5px 10px)}
      .ld li{position:relative;scroll-margin:120px}
      .ld-step{width:100%;display:flex;align-items:center;gap:14px;min-height:92px;padding:8px 0}.ld-step:active{transform:scale(.985)}
      .ld-plate{position:relative;z-index:1;width:56px;height:56px;border-radius:50%;flex:none;display:grid;place-items:center;border:6px solid;box-shadow:0 4px 0 rgb(0 0 0/.4)}
      .ld-fig{width:76px;height:76px;flex:none;border-radius:16px;background:var(--floor-2);display:grid;place-items:center;overflow:hidden}
      .ld-cur .ld-card{background:var(--floor-3);box-shadow:inset 0 0 0 2px var(--tier)}
      .ld-card{display:flex;align-items:center;gap:12px;flex:1;min-width:0;border-radius:18px;padding:8px}`}</style>

      <p className="dim">You are at <b className="num" style={{ color: 'var(--chalk)' }}>{Math.round(ability)}</b> out of 100. Climb from the bottom. Tap any step.</p>

      <ul className="ld">
        <li className="row" style={{ minHeight: 76 }}>
          <span className="ld-plate cast" style={{ background: TIER_INK.red, borderColor: TIER_COLOR.max, color: TIER_COLOR.max }}><Icon name="trophy" size={22} /></span>
          <span className="cast" style={{ fontSize: 34 }}>Max</span>
        </li>
        {rungs.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => {
          const state = i === current ? 'current' : i === nextUp ? 'next' : unlocked(e.level) ? 'done' : 'locked';
          const color = TIER_COLOR[tierOf(e.level)];
          const gear = profile ? e.equipment.filter((q) => !profile.equipment.includes(q)) : [];
          const need = e.level - K * Math.log(8 / 5);
          const prev = i > 0 ? Math.max(0, rungs[i - 1].level - K * Math.log(8 / 5)) : 0;
          const label = state === 'done' ? 'Done' : state === 'current' ? 'You are here' : state === 'next' ? 'Up next' : 'Locked';
          return (
            <li key={e.id} ref={i === Math.max(0, current) ? you : undefined} className={state === 'current' ? 'ld-cur' : undefined}>
              <button type="button" className="ld-step" onClick={() => { sfx(state === 'locked' ? 'tick' : 'clank'); buzz('light'); setOpen(e.id); }}>
                <span className="ld-plate cast num" style={state === 'done' || state === 'current'
                  ? { background: color, borderColor: color, color: TIER_INK[tierOf(e.level)] }
                  : { background: 'var(--floor)', borderColor: state === 'next' ? color : 'var(--line)', color: 'var(--dim)' }}>
                  {state === 'done' ? <Icon name="check" size={22} strokeWidth={3} /> : state === 'locked' ? <Icon name="lock" size={18} /> : Math.round(e.level)}
                </span>
                <span className="ld-card">
                  <span className="grow">
                    <span className="h3" style={{ display: 'block', color: state === 'locked' ? 'var(--dim)' : undefined, overflowWrap: 'anywhere' }}>{e.name}</span>
                    <span className="small dim" style={{ display: 'block' }}>{label}, level {Math.round(e.level)}</span>
                    {gear.length > 0 && <span className="tiny dim" style={{ display: 'block' }}>Needs {gear.map((q) => GEAR[q]).join(' and ')}</span>}
                    {state === 'next' && <span style={{ display: 'block', marginTop: 6 }}><Sleeve thin value={(ability - prev) / Math.max(1, need - prev)} color={color} label="Progress to unlock" /></span>}
                  </span>
                  <span className="ld-fig" style={{ opacity: state === 'locked' ? 0.45 : 1 }}><DemoFigure anim={e.anim} size={74} playing={state === 'current' || state === 'next'} /></span>
                </span>
              </button>
            </li>
          );
        })}
        <li className="row" style={{ minHeight: 64 }}>
          <span className="ld-plate cast" style={{ background: 'var(--floor)', borderColor: TIER_COLOR.white }}>0</span>
          <span className="dim">Where everyone starts</span>
        </li>
      </ul>
      <p className="tiny dim">Your rank here: {TIERS.find((t) => t.tier === tier)?.label.toLowerCase()}.</p>
      <ExerciseSheet id={open} onClose={() => setOpen(null)} />
    </Screen>
  );
}
