import { useEffect, useMemo, useRef, useState } from 'react';
import type { CoachState, Exercise, RepEvent } from '../../../types';
import { PoseCamera, createCoach, drawSkeleton, setupHint, synthFrames, type PoseStatus } from '../../../vision';
import type { NeckState } from '../../../vision/neck';
import { useApp } from '../../../store/store';
import { Btn, IconBtn, Sleeve, toast } from '../../components/kit';
import { sfx, setSound, unlockAudio } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { hush, setVoice } from '../../fx/voice';
import { cueLine, holdLine, startLine } from '../../fx/lines';
import { coachSay, repFeel, tracker, type SetResult } from './feel';
import HurtSheet, { tellCoach } from './Hurt';
import { WK_CSS } from './style';
import { useShot } from '../../stage';

export interface CoachCameraProps {
  exercise: Exercise;
  target: number | null;
  onDone: (r: SetResult) => void;
  onCancel: () => void;
  onRep?: (r: RepEvent) => void;
  headline?: string;
  /** a friend's score to beat */
  ghost?: { name: string; score: number };
  /** one instruction for this set, spoken as it starts */
  tip?: string;
  /** "Count myself": falls back to onCancel */
  onTap?: (blocked: boolean) => void;
  /** "It hurts": gets what was done so far. Without it the camera asks about the pain itself, then leaves */
  onHurt?: (r: SetResult) => void;
}

const IDLE: CoachState = { phase: 'searching', reps: 0, cleanReps: 0, holdSec: 0, depth: 0, form: 100, cue: null, cueKind: null, badJoints: [] };

export default function CoachCamera({ exercise, target, onDone, onCancel, onRep, headline, ghost, tip, onTap, onHurt }: CoachCameraProps) {
  const calm = useApp((s) => s.settings.calm);
  const sound = useApp((s) => s.settings.sound || s.settings.voice);
  const setSettings = useApp((s) => s.setSettings);
  const hold = exercise.mode === 'hold';
  const neck = exercise.camera?.detector === 'necklift';
  /* neck training stops with strength to spare: at the target nobody is asked for more */
  const soft = exercise.role === 'neck' && exercise.id !== 'neck-test';

  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const num = useRef<HTMLDivElement>(null);
  const cam = useMemo(() => new PoseCamera(), []);
  const coach = useMemo(() => createCoach(exercise, target), [exercise]);

  const [status, setStatus] = useState<PoseStatus>(exercise.camera ? 'loading' : 'failed');
  const [progress, setProgress] = useState(0);
  const [mirror, setMirror] = useState(true);
  /** Landscape feed on a tall screen: show all of it, so people can see their whole body. */
  const [wide, setWide] = useState<number | null>(null);
  const [demo, setDemo] = useState(false);
  const [st, setSt] = useState<CoachState>(IDLE);
  const [count, setCount] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const [golden, setGolden] = useState(0);
  const [hurting, setHurting] = useState(false);

  const ref = useRef({ live: false, counting: false, held: 0, done: false, over: false, said: null as string | null, repped: false, hit: false, full: false });
  const props = useRef({ onDone, onRep, onCancel, target });
  props.current = { onDone, onRep, onCancel, target };

  const result = (): SetResult => {
    const s = coach.summary();
    return { done: s.done, cleanReps: s.cleanReps, form: s.done ? s.form : null, source: 'camera', slowdown: s.slowdown, fix: s.topFix, over: ref.current.over };
  };
  const finish = () => {
    const r = ref.current;
    if (r.done) return;
    r.done = true;
    cam.stop();
    const out = result();
    // a head lift that never got going is not a score of nothing
    if (neck && !out.done) { toast('Nothing counted this time'); props.current.onCancel(); return; }
    props.current.onDone(out);
  };
  const hurt = () => {
    const r = ref.current;
    r.done = true;
    cam.stop(); hush(); setCount(null);
    if (onHurt) onHurt(result()); else setHurting(true);
  };
  /** the camera could not judge it: start the whole check again */
  const again = () => {
    const r = ref.current;
    coach.reset(); r.live = false; r.counting = false; r.said = null; r.over = false; r.hit = false; r.held = 0;
    setLive(false); setCount(null); setSt(IDLE);
  };
  const leave = (blocked?: boolean) => { cam.stop(); if (blocked === undefined || !onTap) onCancel(); else onTap(blocked); };

  const go = () => {
    const r = ref.current;
    coach.reset(); r.live = true; r.counting = false; r.held = 0; r.said = null; tracker.said = null;
    setCount(null); setLive(true); sfx('go'); buzz('heavy');
    // the start of the set outranks whatever setup help was still being read out
    hush(); coachSay(startLine(exercise, tip), true);
  };
  const countIn = () => { const r = ref.current; if (r.live || r.counting) return; unlockAudio(); r.counting = true; setCount(3); };

  useEffect(() => {
    if (count === null) return;
    if (count === 0) { go(); return; }
    sfx('count'); coachSay({ text: String(count), kind: 'chat' }, true);
    const t = setTimeout(() => setCount(count - 1), 900);
    return () => clearTimeout(t);
  }, [count]);

  useEffect(() => {
    coach.onRep((e) => {
      const r = ref.current;
      if (!r.live) return;
      r.repped = true;
      const before = tracker.golden;
      repFeel({ n: e.index, target: props.current.target, quality: e.quality, clean: e.clean, fix: e.faults[0], el: num.current });
      if (tracker.golden > before) setGolden(e.index);
      props.current.onRep?.(e);
    });
  }, [coach]);

  // live camera
  useEffect(() => {
    if (demo || !exercise.camera) return;
    ref.current.done = false;
    void cam.start(video.current!, (frame) => {
      const r = ref.current;
      if (r.done) return;
      r.repped = false;
      const s = coach.update(frame);
      const c = canvas.current;
      if (c) {
        if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; }
        const fit = frame.aspect > 1.05 && innerHeight > innerWidth ? frame.aspect : null;
        setWide((w) => (w === fit ? w : fit));
        drawSkeleton(c.getContext('2d')!, frame, s, { width: c.width, height: c.height, mirror: cam.facing === 'user', cover: !fit, view: exercise.camera!.view });
      }
      const t = props.current.target;
      if (!r.live) {
        // a practice that stopped before "go" starts over
        if (s.over) coach.reset();
        else if (!r.counting && (s.phase === 'ready' || s.phase === 'holding')) countIn();
      } else {
        const sec = Math.floor(s.holdSec);
        if (hold && sec > r.held) { sfx('tick'); coachSay(soft && t && sec >= t ? null : holdLine(r.held, sec, t)); r.held = sec; }
        if (t && (hold ? sec : s.reps) >= t && !r.hit) { r.hit = true; sfx('set'); buzz('success'); }
        const full = !hold && s.depth > 0.9;
        if (full && !r.full) sfx('tick');
        r.full = full;
      }
      // a rep speaks for itself (see feel.ts), and the end of a set is spoken by whoever asked for it
      if (s.cue && s.cue !== r.said && !r.repped && !s.over && (r.live || s.cue !== 'Keep going')) coachSay(cueLine(s.cue, s.cueKind));
      r.said = s.cue;
      if (r.live && s.over) { r.over = true; finish(); }
      setSt(s);
    }, (s, _d, p) => { setStatus(s); if (p !== undefined) setProgress(p); setMirror(cam.facing === 'user'); });
    return () => cam.stop();
  }, [cam, coach, demo]);

  // demo: synthetic skeleton through the same coach, never recorded
  useEffect(() => {
    if (!demo || !exercise.camera) return;
    const frames = synthFrames(exercise.camera.detector, { reps: 6, seconds: 12, variant: exercise.id });
    const own = createCoach(exercise);
    let raf = 0, i = 0, start = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const t0 = frames[0]!.t;
      let f = null, state = IDLE;
      while (i < frames.length && frames[i]!.t - t0 <= now - start) { f = frames[i++]!; state = own.update(f); setSt(state); }
      const c = canvas.current;
      if (f && c) {
        const h = Math.round(640 / f.aspect);
        if (c.width !== 640 || c.height !== h) { c.width = 640; c.height = h; }
        drawSkeleton(c.getContext('2d')!, f, state, { width: 640, height: h, mirror: false, view: exercise.camera!.view });
      }
      if (i >= frames.length) { i = 0; start = now + 600; own.reset(); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [demo]);

  // leaving in the middle stops the talking; a finished set may still be told how it went
  useEffect(() => () => { if (!ref.current.done) hush(); }, []);

  const value = hold ? Math.floor(st.holdSec) : st.reps;
  const shown = live || demo ? value : 0;
  const hit = !!target && live && value >= target;
  const blocked = !demo && (status === 'denied' || status === 'nocamera' || status === 'failed');
  const loading = !demo && (status === 'loading' || status === 'model');
  const unreadable = !demo && !blocked && !!(st as NeckState).unreadable;
  /* until there is a picture, the statue shows the move in the studio */
  const studio = loading || blocked;
  useShot(studio ? { pose: exercise.anim, muscles: exercise.muscles, spin: true, rect: [0.03, 0.12, 0.97, blocked ? 0.54 : 0.74] } : { pose: 'stand', hidden: true });
  const toggleSound = () => { setSound(!sound); setVoice(!sound); setSettings({ sound: !sound, voice: !sound }); };

  return (
    <>
    {hurting && <HurtSheet exercise={exercise} onClose={onCancel} onPick={(h) => { tellCoach(h); onCancel(); }} />}
    <div className={`wk-full ${studio ? '' : 'wk-cam'}`} role="group" aria-label={`Camera coach, ${exercise.name}`}>
      <style>{WK_CSS}</style>
      <div className="wk-layer" style={wide && !demo ? { inset: 'auto 0', top: '50%', height: 'auto', aspectRatio: wide, transform: 'translateY(-54%)' } : undefined}>
        {!demo && <video ref={video} className="wk-layer" playsInline muted style={{ objectFit: 'cover', transform: mirror ? 'scaleX(-1)' : undefined, opacity: studio ? 0 : 1 }} />}
        <canvas ref={canvas} className="wk-layer" aria-hidden style={demo ? { objectFit: 'contain' } : studio ? { opacity: 0 } : undefined} />
      </div>

      {!calm && live && shown > 0 && !hold && <i key={`f${shown}`} className="wk-flash" style={{ background: golden === shown ? '#FFD23F' : '#fff', opacity: hit && shown === target ? 0.85 : golden === shown ? 0.7 : 0.28 }} />}
      <div className="wk-pad" style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className={`row ${studio ? '' : 'wk-shade'}`} style={{ padding: studio ? 0 : '6px 8px 6px 22px', gap: 4 }}>
          <div className="grow">
            <div className="h3">{exercise.name}</div>
            <div className="small dim">{demo ? 'Demo, nothing is recorded' : headline ?? (target ? `Target ${target}${hold ? ' seconds' : ' reps'}` : 'Do as many good ones as you can')}</div>
          </div>
          <IconBtn icon={sound ? 'sound' : 'mute'} label={sound ? 'Mute' : 'Unmute'} onClick={toggleSound} />
          {!demo && !blocked && <IconBtn icon="flip" label="Flip camera" onClick={() => void cam.flip()} />}
          <IconBtn icon="x" label="Leave camera" onClick={() => leave()} />
        </div>

        {blocked ? (
          <div className="stack" style={{ flex: 1, justifyContent: 'flex-end' }}>
            <h2 className="cast h1">{status === 'denied' ? 'Camera is off' : status === 'nocamera' ? 'No camera here' : 'The coach could not start'}</h2>
            <p className="dim">{status === 'denied' ? 'To let the coach see you, allow the camera in your settings.'
              : status === 'nocamera' ? 'The session still works without one.' : 'Check your connection and try again.'} If you count yourself, it is not checked and earns less XP.</p>
            {/* the camera gave up part way: what it already saw is not thrown away */}
            {live && value > 0 && <Btn size="lg" block onClick={finish}>Bank {value} {hold ? 'seconds' : value === 1 ? 'rep' : 'reps'}</Btn>}
            <Btn kind={live && value > 0 ? 'soft' : undefined} size="lg" block onClick={() => leave(true)}>Count myself</Btn>
            <Btn kind="soft" block onClick={hurt}>It hurts</Btn>
            {exercise.camera && <Btn kind="soft" block onClick={() => { setSt(IDLE); setDemo(true); }}>Watch the coach work</Btn>}
          </div>
        ) : (
          <>
            {(!hold || neck) && !loading && !unreadable && (
              <div className={`wk-meter ${st.depth > 0.9 ? 'hit' : ''}`} role="meter" aria-label="Depth" aria-valuenow={Math.round(st.depth * 100)} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ height: `${st.depth * 100}%` }} />
              </div>
            )}
            {!loading && !unreadable && (
              <div style={{ marginTop: 8 }}>
                <div ref={num} key={shown} className="cast num wk-giant bump" style={{ color: golden && golden === shown ? 'var(--pop)' : '#fff', width: 'fit-content' }}>{shown}</div>
                {golden > 0 && golden === shown && <div className="cast h2 pop" style={{ color: 'var(--pop)' }}>Golden rep</div>}
                {!calm && live && tracker.combo >= 2 && <div className="cast h2" style={{ textShadow: '0 2px 8px #000' }}>{tracker.combo} in a row</div>}
                {ghost && <div className="h3" style={{ textShadow: '0 2px 8px #000' }}>{shown > ghost.score ? `You passed ${ghost.name}` : `${ghost.name} did ${ghost.score}`}</div>}
              </div>
            )}
            {count !== null && count > 0 && <div key={count} className="cast pop center" style={{ position: 'absolute', left: 0, right: 0, top: '36%', fontSize: 340, lineHeight: .74, color: '#fff', textShadow: '0 2px 40px rgb(0 0 0 / .6)' }}>{count}</div>}

            <div className="stack" style={{ marginTop: 'auto' }}>
              {loading ? (
                <div className="stack" role="status">
                  <div className="cast h1">{status === 'loading' ? 'Opening the camera' : 'Waking your coach'}</div>
                  <Sleeve value={status === 'model' ? progress : 0.05} label="Coach model loading" />
                  <div className="small dim">{status === 'model' ? `${Math.round(progress * 100)} percent. ` : ''}Video never leaves this phone.</div>
                </div>
              ) : (
                <div className="wk-shade" style={{ padding: '18px 22px' }} aria-live="polite">
                  <div className="cast h2" style={{ color: st.cueKind === 'fix' ? 'var(--pop)' : '#fff' }}>
                    {st.cue ?? (hit ? (soft ? 'Target. Head down and rest' : hold ? 'Target. Keep holding' : 'Target. Two more?') : live || demo ? tip ?? exercise.cues[1] : 'Get into position')}
                  </div>
                  {unreadable && <div className="small dim" style={{ marginTop: 6 }}>Lie still until I ask, then lift. More light or a closer phone helps. Counting yourself is not checked.</div>}
                  {!live && !demo && !unreadable && <div className="small dim" style={{ marginTop: 6 }}>{setupHint(exercise)} Video never leaves this phone.</div>}
                  {(live || demo) && !unreadable && <div className="row small" style={{ marginTop: 10 }}><span>Form</span><div className="grow"><Sleeve thin value={st.form / 100} label="Form score" /></div><span className="num">{Math.round(st.form)}</span></div>}
                </div>
              )}
              {demo ? <Btn size="lg" block onClick={() => leave(false)}>Count myself</Btn> : unreadable ? (
                <>
                  <Btn size="lg" block onClick={() => leave(false)}>Count myself</Btn>
                  <div className="row">
                    <Btn kind="soft" size="lg" className="wk-hurt" onClick={hurt}>It hurts</Btn>
                    <Btn kind="soft" size="lg" className="wk-hurt" block onClick={again}>Try again</Btn>
                  </div>
                </>
              ) : (
                <div className="row">
                  <Btn kind="soft" size="lg" className="wk-hurt" block={!live && (loading || count !== null)} onClick={hurt}>It hurts</Btn>
                  {live ? <Btn size="lg" block onClick={finish}>{hit ? 'Bank it' : 'Done'}</Btn>
                    : !loading && count === null && <Btn size="lg" block onClick={countIn}>Start now</Btn>}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
    </>
  );
}
