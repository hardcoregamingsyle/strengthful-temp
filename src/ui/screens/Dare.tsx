import { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useApp, uid } from '../../store/store';
import * as game from '../../game';
import * as engine from '../../engine';
import { EX } from '../../data/exercises';
import type { Dare as DareT, Exercise, SessionPlan, SetLog } from '../../types';
import { Btn, Screen, toast } from '../components/kit';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { burst } from '../fx/particles';

const unitWords = (e: Exercise, n: number) => {
  const name = e.name.toLowerCase();
  if (e.mode === 'hold') return `${n === 1 ? 'second' : 'seconds'} of ${name}`;
  if (n === 1) return name;
  if (/(up|dip|raise|row|squat|curl|bridge|lunge|burpee|crunch|tap|tuck)$/.test(name)) return `${name}s`;
  return `reps of ${name}`;
};

const CSS = `
.dr-card{background:var(--floor-2);border-radius:26px;padding:24px 20px;border-top:10px solid var(--tier);overflow-wrap:anywhere}
.dr-num{font-size:clamp(96px,30vw,140px);display:block;margin:6px 0 2px}
.dr-code{width:100%;min-height:88px;padding:14px 16px;resize:vertical;font-size:15px;overflow-wrap:anywhere}
.dr-pick{width:100%;display:flex;align-items:center;gap:14px;min-height:60px;padding:10px 16px;border-radius:16px;background:var(--floor-2);box-shadow:inset 0 0 0 2px transparent}
.dr-pick[aria-checked='true']{background:var(--floor-3);box-shadow:inset 0 0 0 2px var(--chalk)}
`;

function Poster({ from, e, score, form, line }: { from: string; e: Exercise; score: number; form: number | null; line: string }) {
  return (
    <div className="dr-card slidein">
      <p className="h3">{from} did</p>
      <span className="cast num dr-num">{score}</span>
      <p className="cast h2">{unitWords(e, score)}</p>
      {form !== null && <p className="dim" style={{ marginTop: 8 }}>Form score {form} out of 100</p>}
      <p className="cast h1" style={{ marginTop: 18 }}>{line}</p>
    </div>
  );
}

function Incoming({ dare }: { dare: DareT }) {
  const brain = useApp((s) => s.brain);
  const profile = useApp((s) => s.profile);
  const busy = useApp((s) => !!s.active);
  const { go, startSession, receiveDare } = useApp.getState();
  const e = Object.prototype.hasOwnProperty.call(EX, dare.exerciseId) ? EX[dare.exerciseId] : undefined;

  if (!e) return (
    <>
      <p>This dare names a move this version of the app does not know.</p>
      <Btn block onClick={() => receiveDare(null)}>Clear it</Btn>
    </>
  );

  const target = dare.score + 1;
  const max = brain ? engine.predictMax(brain, e.id, Date.now()) : 0;
  const sore = profile ? (e.avoidIf ?? []).filter((x) => profile.sore.includes(x)) : [];
  const missing = profile ? e.equipment.filter((q) => !profile.equipment.includes(q)) : [];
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
    <>
      <Poster from={dare.from} e={e} score={dare.score} form={dare.form} line="Your turn." />
      {!profile && <p>Set yourself up first. The dare will wait for you.</p>}
      {sore.length > 0 && <p>You marked a sore spot this move loads, so sit this one out. No thanks is a fine answer.</p>}
      {missing.length > 0 && <p>This one needs a {missing.join(' and a ')}. Add it in your settings if you have it.</p>}
      {stretch && sore.length === 0 && <p>That is well past your level today. Do what you can with good form, it all counts.</p>}
      {busy && <p>You have a workout open. Finish it, then take the dare.</p>}
      <div className="stack">
        {!profile
          ? <Btn size="lg" block onClick={() => go({ name: 'home' })}>Set up</Btn>
          : busy
            ? <Btn size="lg" block onClick={() => go({ name: 'workout' })}>Back to my workout</Btn>
            : sore.length === 0 && missing.length === 0 && <Btn size="lg" block silent icon="bolt" onClick={accept}>Go for {target}</Btn>}
        <Btn kind="bare" block onClick={() => { receiveDare(null); go({ name: 'home' }); }}>No thanks</Btn>
      </div>
    </>
  );
}

function Create() {
  const sessions = useApp((s) => s.sessions);
  const name = useApp((s) => s.profile?.name.trim() || 'A friend');
  const go = useApp((s) => s.go);
  const calm = useApp((s) => s.settings.calm);
  const bests = useMemo(() => {
    const m = new Map<string, SetLog>();
    for (const s of sessions) for (const x of s.sets) {
      const e = EX[x.exerciseId];
      if (!e || e.role === 'mobility' || x.block === 'warmup' || x.done <= 0) continue;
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

  if (!best) return (
    <div className="panel stack">
      <h2 className="cast h2">Set a score first</h2>
      <p className="dim">Finish one workout and your best sets show up here, ready to send.</p>
      <Btn block onClick={() => go({ name: 'home' })}>Go train</Btn>
    </div>
  );
  return (
    <>
      <div className="stack" role="radiogroup" aria-label="Pick a best to send">
        {bests.map((b) => (
          <button key={b.exerciseId} type="button" role="radio" aria-checked={b === best} className="dr-pick"
            onClick={() => { sfx('tick'); buzz('light'); setPick(b.exerciseId); setLink(null); }}>
            <span className="grow h3">{EX[b.exerciseId]!.name}</span>
            <span className="cast num" style={{ fontSize: 30 }}>{b.done}</span>
            <span className="small dim" style={{ width: 34 }}>{b.unit === 'sec' ? 'sec' : 'reps'}</span>
          </button>
        ))}
      </div>
      <Poster from={name} e={EX[best.exerciseId]!} score={best.done} form={best.form === null ? null : Math.round(best.form)} line="Your turn." />
      <div className="stack">
        <Btn size="lg" block icon="share" onClick={() => void share()}>Send the dare</Btn>
        <Btn kind="bare" block onClick={() => void copy()}>Copy it instead</Btn>
        {link && <textarea className="field dr-code" readOnly aria-label="Your dare, select and copy it" value={link} onFocus={(e) => e.currentTarget.select()} />}
      </div>
    </>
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
  const go = useApp((s) => s.go);
  return (
    <Screen title={incoming ? 'You got dared' : 'Dare a friend'} back={() => go({ name: 'you' })}>
      <style>{CSS}</style>
      {incoming ? <Incoming dare={incoming} /> : <><Create /><Paste /></>}
    </Screen>
  );
}
