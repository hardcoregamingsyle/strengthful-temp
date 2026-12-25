import { useEffect, useMemo, useRef, useState } from 'react';
import { ladder, PATTERN_LABEL, TIERS, tierOf, EXERCISES } from '../../data/exercises';
import { K } from '../../engine';
import { IconBtn, Sleeve } from '../components/kit';
import { Still, useShot } from '../stage';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { useApp, abilities } from '../../store/store';
import { GEAR } from './body/common';
import { ExerciseSheet } from './body/ExerciseSheet';

/** The climb from clay to gold: every move stands in the studio of its own material. */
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
  const line = (level: number) => level - K * Math.log(8 / 5), unlocked = (level: number) => line(level) <= ability;
  const doable = (i: number) => !profile || rungs[i].equipment.every((q) => profile.equipment.includes(q));
  const current = rungs.reduce((n, e, i) => (unlocked(e.level) && doable(i) ? i : n), -1);
  const nextUp = rungs.findIndex((e, i) => !unlocked(e.level) && doable(i));
  useShot({ pose: 'stand', hidden: true });
  useEffect(() => { you.current?.scrollIntoView({ block: 'center' }); }, [pattern]);

  return (
    <main>
      <style>{`
      .ld-top{position:sticky;top:0;z-index:5;background:var(--bg);padding:calc(var(--safe-t) + 8px) var(--pad) 8px}
      .ld li{position:relative;color:var(--ink);background:radial-gradient(70% 90% at 78% 45%,var(--hi),var(--bg) 80%)}
      .ld-step{position:relative;width:100%;height:150px;display:flex;flex-direction:column;justify-content:flex-end;padding:0 168px 18px var(--pad);overflow:hidden}
      .ld-step:active .still{transform:scale(1.05)}
      .ld-step .still{position:absolute;right:0;top:0;bottom:0;width:190px!important;height:100%!important;background:none;transition:transform .25s var(--ease)}
      .ld-me .ld-step{height:290px;padding-right:var(--pad)}.ld-me .still{width:100%!important;height:210px!important}
      .ld-lock .still{opacity:.42}.ld-name{font-size:27px;line-height:.95;overflow-wrap:anywhere}.ld-me .ld-name{font-size:46px}
      .ld{padding-bottom:var(--nav)}`}</style>
      <header className="topline ld-top">
        <IconBtn icon="back" label="Back" onClick={() => go({ name: 'body' })} style={{ marginLeft: -14 }} />
        <h1 className="cast" style={{ fontSize: 30 }}>{PATTERN_LABEL[pattern]}</h1>
        <span className="cast num" style={{ fontSize: 30 }} aria-label={`${Math.round(ability)} out of 100`}>{Math.round(ability)}</span>
      </header>
      <ul className="ld">
        {rungs.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => {
          const state = i === current ? 'current' : i === nextUp ? 'next' : unlocked(e.level) ? 'done' : 'locked', tier = tierOf(e.level);
          const gear = profile ? e.equipment.filter((q) => !profile.equipment.includes(q)) : [], prev = i > 0 ? Math.max(0, line(rungs[i - 1].level)) : 0;
          return (
            <li key={e.id} data-tier={tier} ref={i === Math.max(0, current) ? you : undefined} className={state === 'current' ? 'ld-me' : state === 'locked' ? 'ld-lock' : undefined}>
              <button type="button" className="ld-step" onClick={() => { sfx(state === 'locked' ? 'tick' : 'clank'); buzz('light'); setOpen(e.id); }}>
                <Still tier={tier} shot={{ pose: e.anim, still: 0.5, muscles: state === 'current' ? e.muscles : undefined }} />
                <span className="small" style={{ fontWeight: 660, position: 'relative' }}>{state === 'current' ? 'You are here' : state === 'next' ? 'Up next' : state === 'done' ? 'Done' : TIERS.find((t) => t.tier === tier)!.label}{gear.length ? `, needs ${gear.map((q) => GEAR[q]).join(' and ')}` : ''}</span>
                <span className="cast ld-name" style={{ position: 'relative' }}>{e.name}</span>
                {state === 'next' && <span style={{ marginTop: 10, position: 'relative' }}><Sleeve thin value={(ability - prev) / Math.max(1, line(e.level) - prev)} label="Progress to unlock" /></span>}
              </button>
            </li>
          );
        })}
      </ul>
      <ExerciseSheet id={open} onClose={() => setOpen(null)} />
    </main>
  );
}
