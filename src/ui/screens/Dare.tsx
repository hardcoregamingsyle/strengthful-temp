import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { useApp, uid } from '../../store/store';
import * as game from '../../game';
import * as engine from '../../engine';
import { EX } from '../../data/exercises';
import type { Dare as DareT, Exercise, SessionPlan, SetLog } from '../../types';
import { Btn, Chip, Screen, toast } from '../components/kit';
import { Hero } from '../components/Hero';
import { Behind, Mega, useShot } from '../stage';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { burst } from '../fx/particles';
import { GEAR } from './body/common';
import { FIT, useGap, within } from './move/gap';

const unitWords = (e: Exercise, n: number) => {
  const name = e.name.toLowerCase();
  if (e.mode === 'hold') return `${n === 1 ? 'second' : 'seconds'} of ${name}`;
  if (n === 1) return name;
  if (/(up|dip|raise|row|squat|curl|bridge|lunge|burpee|crunch|tap|tuck)$/.test(name)) return `${name}s`;
  return `reps of ${name}`;
};

const CSS = `.dr-code{width:100%;min-height:96px;padding:16px 22px;border-radius:32px;resize:vertical;font-size:15px;overflow-wrap:anywhere}` + FIT;

/** Keeps "push-ups" in one piece at the end of a line. */
const whole = (text: string) => text.split(' ').map((w, i) => <Fragment key={i}>{i > 0 && ' '}{w.includes('-') ? <span style={{ whiteSpace: 'nowrap' }}>{w}</span> : w}</Fragment>);

/** The dare as a poster: the number behind the statue, the challenge and its buttons under it, all on one screen. */
function Poster({ e, score, form, title, line, children }: { e: Exercise; score: number; form: number | null; title: string; line: string; children: ReactNode }) {
  const gap = useGap('.dr-fit', { top: 0.09, h: 0.4 });
  useShot({ pose: e.anim, muscles: e.muscles, spin: true, rect: within(gap, 0.2, 0.985, 0.06) });
  return (
    <Hero title={title} back={() => useApp.getState().go({ name: 'you' })} h={100}>
      <Behind><Mega top={gap.top + 0.01} h={gap.h * 0.8} fill={0.84}>{score}</Mega></Behind>
      <h2 className="cast h1">{whole(line)}</h2>
      {form !== null && <p className="h3" style={{ marginTop: 8 }}>Form {form} out of 100</p>}
      <div className="stack" style={{ marginTop: 16 }}>{children}</div>
    </Hero>
  );
}

function Incoming({ dare }: { dare: DareT }) {
  const brain = useApp((s) => s.brain);
  const profile = useApp((s) => s.profile);
  const busy = useApp((s) => !!s.active);
  const { go, startSession, receiveDare } = useApp.getState();
  const e = Object.prototype.hasOwnProperty.call(EX, dare.exerciseId) ? EX[dare.exerciseId] : undefined;

  if (!e) return (
    <Screen title="You got dared" back={() => go({ name: 'you' })}>
      <p>This dare names a move this version of the app does not know.</p>
      <Btn block onClick={() => receiveDare(null)}>Clear it</Btn>
    </Screen>
  );

  const target = dare.score + 1;
  const max = brain ? engine.predictMax(brain, e.id, Date.now()) : 0;
  const missing = profile ? e.equipment.filter((q) => !profile.equipment.includes(q)) : [];
  const blocked = !!brain && !!profile && !missing.length && !engine.moveAllowed(brain, profile, e.id, Date.now());
  const stretch = !!brain && target > max * 1.3;

  const accept = () => {
    const now = Date.now();
    const unit = e.mode === 'hold' ? 'sec' : 'reps';
    const plan: SessionPlan = {
      id: uid(), createdAt: now, title: `Dare from ${dare.from}`, kind: 'micro', minutes: 3,
      estSeconds: Math.min(600, Math.round(target * (unit === 'sec' ? 1 : e.secPerRep) * (e.unilateral ? 2 : 1)) + 20),
      focus: [e.pattern],
      steps: [{
        id: uid(), exerciseId: e.id, block: 'main', target, unit, setIndex: 0, setCount: 1, restSec: 0,
        predictedMax: Math.round(max * 10) / 10, features: engine.defaultFeatures({ now }), reason: `${dare.from} dared you`,
      }],
      why: [`One set to beat ${dare.from}.`, 'Stop when your form breaks.'],
    };
    sfx('go'); buzz('heavy');
    startSession(plan, dare);
  };

  return (
    <div className="fit dr-fit">
      <Poster title="You got dared" e={e} score={dare.score} form={dare.form} line={`${dare.from} did ${dare.score} ${unitWords(e, dare.score)}. Your turn.`}>
        {!profile && <p>Set yourself up first. The dare will wait for you.</p>}
        {blocked && <p>Sit this one out today. It loads something that is not ready. That is the strong choice.</p>}
        {missing.length > 0 && <p>This one needs {missing.map((q) => GEAR[q]).join(' and ')}. Add it in your settings if you have it.</p>}
        {stretch && !blocked && <p>That is past your level today. Do what you can with good form. It all counts.</p>}
        {busy && <p>You have a workout open. Finish it, then take the dare.</p>}
        {!profile
          ? <Btn size="lg" block onClick={() => go({ name: 'home' })}>Set up</Btn>
          : busy
            ? <Btn size="lg" block onClick={() => go({ name: 'workout' })}>Back to my workout</Btn>
            : !blocked && missing.length === 0 && <Btn size="lg" block silent onClick={accept}>Go for {target}</Btn>}
        <Btn kind="bare" block onClick={() => { receiveDare(null); go({ name: 'home' }); }}>No thanks</Btn>
      </Poster>
    </div>
  );
}

function Create() {
  const sessions = useApp((s) => s.sessions);
  const name = useApp((s) => s.profile?.name.trim() || 'A friend');
  const calm = useApp((s) => s.settings.calm);
  const bests = useMemo(() => {
    const m = new Map<string, SetLog>();
    for (const s of sessions) for (const x of s.sets) {
      const e = EX[x.exerciseId];
      // a score to beat has to be one the camera saw, when the move has a camera
      if (!e || e.role === 'mobility' || x.block === 'warmup' || x.done <= 0 || (e.camera && (x.source !== 'camera' || x.form === null))) continue;
      const old = m.get(x.exerciseId);
      if (!old || x.done > old.done) m.set(x.exerciseId, x);
    }
    return [...m.values()].sort((a, b) => b.t - a.t).slice(0, 6);
  }, [sessions]);
  const [pick, setPick] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const best = bests.find((b) => b.exerciseId === pick) ?? bests[0];

  const message = () => {
    const e = EX[best!.exerciseId]!;
    const d: DareT = { from: name, exerciseId: e.id, score: best!.done, form: best!.form === null ? null : Math.round(best!.form), t: Date.now() };
    const text = `${name} did ${d.score} ${unitWords(e, d.score)}. Your turn.`;
    const base: string | undefined = import.meta.env.VITE_SHARE_URL;
    if (Capacitor.isNativePlatform() && !base) {
      const code = game.encodeDare(d);
      return { text: `${text}\nOpen Strengthful, go to Dare a friend and paste this code:\n${code}`, url: undefined, copy: code };
    }
    const url = game.dareUrl(d, base || location.origin + location.pathname);
    return { text, url, copy: url };
  };

  const copy = async () => {
    const m = message();
    try { await navigator.clipboard.writeText(m.copy); setLink(null); toast('Copied. Send it to your friend.'); }
    catch { setLink(m.copy); }
  };
  const share = async () => {
    const m = message();
    try {
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import('@capacitor/share');
        await Share.share({ text: m.text, url: m.url });
      } else if (navigator.share) await navigator.share({ text: m.text, url: m.url });
      else { await copy(); return; }
      sfx('whoosh'); buzz('success'); if (!calm) burst('chalk');
    } catch (err) {
      if (!/abort|cancel/i.test(String((err as Error)?.name) + String((err as Error)?.message))) await copy();
    }
  };

  if (!best) return <First />;
  return (
    <div className="fit dr-fit">
      <Poster title="Dare a friend" e={EX[best.exerciseId]!} score={best.done} form={best.form === null ? null : Math.round(best.form)} line={`${best.done} ${unitWords(EX[best.exerciseId]!, best.done)}. Who can beat that?`}>
        {bests.length > 1 && <div className="row-x" role="group" aria-label="Pick a best to send">
          {bests.map((b) => <Chip key={b.exerciseId} on={b === best} onClick={() => { setPick(b.exerciseId); setLink(null); }}>{b.done} {EX[b.exerciseId]!.name}</Chip>)}
        </div>}
        <Btn size="lg" block onClick={() => void share()}>Send the dare</Btn>
        <Btn kind="bare" block onClick={() => void copy()}>Copy it instead</Btn>
        {link && <textarea className="field dr-code" readOnly aria-label="Your dare, select and copy it" value={link} onFocus={(e) => e.currentTarget.select()} />}
      </Poster>
      <div className="after"><Paste /></div>
    </div>
  );
}

function First() {
  const gap = useGap('.dr-fit', { top: 0.09, h: 0.44 });
  useShot({ pose: 'discus', yaw: 60, spin: true, rect: within(gap, 0, 0.985) });
  return (
    <div className="fit dr-fit" style={{ '--fit': '84dvh' } as React.CSSProperties}>
      <Hero title="Dare a friend" back={() => useApp.getState().go({ name: 'you' })} h={84}>
        <h2 className="cast h1">Set a score first</h2>
        <p style={{ margin: '8px 0 16px' }}>Finish one workout and your best sets show up here, ready to send. Moves with a camera coach need the camera.</p>
        <Btn block size="lg" onClick={() => useApp.getState().go({ name: 'home' })}>Go train</Btn>
      </Hero>
      <div className="after"><Paste /></div>
    </div>
  );
}

function Paste() {
  const receiveDare = useApp((s) => s.receiveDare);
  const [v, setV] = useState('');
  const [bad, setBad] = useState(false);
  const open = () => {
    const code = /[A-Za-z0-9_-]{16,}\.[0-9a-z]{1,8}(?![\w.-])/.exec(v)?.[0];
    const d = game.dareFromLocation(v.trim()) ?? (code ? game.decodeDare(code) : null) ?? game.decodeDare(v.trim());
    if (!d) { setBad(true); buzz('error'); return; }
    sfx('clank'); receiveDare(d); window.scrollTo(0, 0);
  };
  return (
    <section className="stack">
      <h2 className="cast h2">Got a dare?</h2>
      <textarea className="field dr-code" aria-label="Dare code or link from a friend" placeholder="Paste the code or link here"
        value={v} onChange={(e) => { setV(e.target.value); setBad(false); }} />
      {bad && <p role="alert">That one does not read. Copy the whole code and paste it again.</p>}
      <Btn kind="soft" block disabled={!v.trim()} onClick={open}>Open dare</Btn>
    </section>
  );
}

export default function Dare() {
  const incoming = useApp((s) => s.incoming);
  return <><style>{CSS}</style>{incoming ? <Incoming dare={incoming} /> : <Create />}</>;
}
