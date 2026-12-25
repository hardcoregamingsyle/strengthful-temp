import { useEffect, useRef, useState } from 'react';
import type { PoseFrame, PostureIssue, PostureScan } from '../../types';
import { EX } from '../../data/exercises';
import { moveAllowed } from '../../engine';
import { PoseCamera, createPostureScanner, type PoseStatus } from '../../vision';
import { SIDE_IDX } from '../../vision/geometry';
import { Hero } from '../components/Hero';
import { Behind, Mega, Still, useShot } from '../stage';
import { Btn, Plate, Screen } from '../components/kit';
import { Icon } from '../components/icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { say, hush } from '../fx/voice';
import { burst } from '../fx/particles';
import { useApp } from '../../store/store';
import { shortDate } from './body/common';
import { ExerciseSheet } from './body/ExerciseSheet';
import { FIT, useGap, within } from './move/gap';

/** Ear, shoulder and hip of the side the camera sees best, over a straight plumb line. */
function draw(c: HTMLCanvasElement, f: PoseFrame, mirror: boolean) {
  const g = c.getContext('2d');
  if (!g) return;
  const W = (c.width = c.clientWidth * 2), H = (c.height = c.clientHeight * 2);
  if (f.lm.length < 33) return;
  const wide = W / H > f.aspect;
  const w = wide ? W : H * f.aspect, h = wide ? W / f.aspect : H;
  const k = (['l', 'r'] as const).map((s) => ({ s, v: f.lm[SIDE_IDX[s].ear].v + f.lm[SIDE_IDX[s].sh].v + f.lm[SIDE_IDX[s].hip].v })).sort((a, b) => b.v - a.v)[0].s;
  const pts = [SIDE_IDX[k].ear, SIDE_IDX[k].sh, SIDE_IDX[k].hip].map((i) => {
    const x = (W - w) / 2 + f.lm[i].x * w;
    return [mirror ? W - x : x, (H - h) / 2 + f.lm[i].y * h] as const;
  });
  g.lineCap = g.lineJoin = 'round';
  g.setLineDash([12, 14]); g.strokeStyle = 'rgb(255 255 255 / .6)'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(pts[2][0], pts[2][1]); g.lineTo(pts[2][0], pts[0][1] - 40); g.stroke();
  g.setLineDash([]); g.strokeStyle = '#fff'; g.lineWidth = 10;
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  g.fillStyle = '#F5B700';
  for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fill(); }
}

/** The side-on camera view. Saves the scan by itself. The muscle check offers the same one. */
export function ScanCamera({ onScan, onStop }: { onScan: (scan: PostureScan) => void; onStop: () => void }) {
  const saveScan = useApp((s) => s.saveScan);
  const [tries, setTries] = useState(0);
  const [status, setStatus] = useState<PoseStatus>('loading');
  const [detail, setDetail] = useState('');
  const [load, setLoad] = useState(0);
  const [hint, setHint] = useState('');
  const [progress, setProgress] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cam = useRef<PoseCamera | null>(null);
  const scanned = useRef(onScan); scanned.current = onScan;
  const [mirror, setMirror] = useState(true);
  const failed = status === 'denied' || status === 'nocamera' || status === 'failed';
  useShot({ pose: 'stand', hidden: true });

  useEffect(() => {
    if (!video.current) return;
    const camera = (cam.current = new PoseCamera({ facing: 'user' }));
    const scanner = createPostureScanner();
    let spoken = '', done = false;
    setMirror(true); setStatus('loading'); setProgress(0); setHint('');
    void camera.start(video.current, (f) => {
      if (done) return;
      if (canvas.current) draw(canvas.current, f, camera.facing === 'user');
      const r = scanner.update(f);
      setProgress(r.progress);
      setHint(r.hint ?? '');
      if (r.hint && r.hint !== spoken) { spoken = r.hint; say(r.hint); }
      if (r.scan) {
        done = true;
        saveScan(r.scan);
        sfx('finish'); buzz('success'); say('Got it', { force: true });
        if (!useApp.getState().settings.calm) burst('chalk', innerWidth / 2, innerHeight * 0.35, 1.4);
        scanned.current(r.scan);
        window.scrollTo(0, 0);
      }
    }, (s, d, p) => { setStatus(s); if (d) setDetail(d); if (p !== undefined) setLoad(p); });
    return () => { done = true; camera.stop(); hush(); };
  }, [tries, saveScan]);

  return (
    <Screen full title="Posture check" back={onStop}>
      <style>{`.po-view{position:relative;margin:0 calc(var(--pad)*-1);aspect-ratio:3/4;max-height:calc(100dvh - 296px);overflow:hidden;background:#0c0a09;color:#fff}
      .po-view video,.po-view canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}`}</style>

          <div className="po-view">
            <video ref={video} playsInline muted aria-label="Camera preview" style={{ transform: mirror ? 'scaleX(-1)' : undefined }} />
            <canvas ref={canvas} aria-hidden />
            {!failed && (status === 'running' || load < 1) && (
              <div style={{ position: 'absolute', right: 12, bottom: 12 }}>
                <Plate value={status === 'running' ? progress : load} size={92} color="#fff" label={status === 'running' ? 'Hold progress' : 'Loading'}>
                  <span className="cast num" style={{ fontSize: 20 }}>{Math.round((status === 'running' ? progress : load) * 100)}</span>
                </Plate>
              </div>
            )}
            {failed && (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', gap: 14, padding: 24 }} role="alert">
                <Icon name="camera" size={40} />
                <p className="cast h2">{status === 'denied' ? 'Camera is off' : status === 'nocamera' ? 'No camera here' : 'The camera stopped'}</p>
                <p className="dim">{status === 'denied' ? 'Allow the camera for Strengthful in your settings, then try again. Pictures never leave your phone.' : detail || 'Try again in a moment.'}</p>
                <Btn onClick={() => setTries((n) => n + 1)}>Try again</Btn>
              </div>
            )}
          </div>
          {!failed && (
            <p className="cast h2" role="status" style={{ minHeight: 52 }}>
              {status === 'loading' ? 'Opening the camera' : status === 'model' ? 'Loading the body tracker' : hint || 'Stand side on'}
            </p>
          )}
          <div className="row">
            {!failed && <Btn kind="soft" icon="flip" onClick={() => { setMirror((m) => !m); void cam.current?.flip(); }}>Flip camera</Btn>}
            <Btn kind="bare" onClick={onStop}>Stop</Btn>
          </div>
    </Screen>
  );
}

export default function Posture() {
  const scans = useApp((s) => s.scans);
  const go = useApp((s) => s.go);
  const [on, setOn] = useState(false);
  const [exercise, setExercise] = useState<string | null>(null);

  const last = scans.at(-1), prev = scans.at(-2);

  const gap = useGap('.po-fit', { top: 0.09, h: 0.45 });
  useShot(on ? { pose: 'stand', hidden: true } : { pose: 'stand', yaw: 84, spin: true, rect: within(gap, 0.04, 0.975) });

  if (on) return <ScanCamera onScan={() => setOn(false)} onStop={() => setOn(false)} />;
  return (
    <div className="fit po-fit" style={{ '--fit': '88dvh' } as React.CSSProperties}>
      <style>{FIT}</style>
      <Hero title="Posture" back={() => go({ name: 'body' })} h={88}>
        <Behind>{last ? <Mega top={gap.top + 0.01} h={gap.h * 0.86} fill={0.86}>{last.score}</Mega>
          /* a plumb line: ear, shoulder, hip and ankle should all hang on it */
          : <i style={{ left: 'calc(50% - 2px)', width: 4, top: `${gap.top * 100}%`, height: `${gap.h * 100}%`, background: 'var(--big)' }} />}</Behind>
        <section className="stack">
          <h2 className="cast h1">{!last ? 'How do you really stand?' : last.headForward <= 8 ? 'Your head sits nicely over your shoulders' : `Your head sits ${Math.round(last.headForward)} degrees forward`}</h2>
          <p>{last ? (!prev ? 'Your first scan. This is your mark.' : last.score > prev.score ? `Up ${last.score - prev.score} since ${shortDate(prev.t)}.` : last.score < prev.score ? `${prev.score - last.score} lower than ${shortDate(prev.t)}. Scans wobble, so watch the trend.` : `Same score as ${shortDate(prev.t)}.`)
            : 'Lean your phone upright at hip height, step back, turn sideways and hold still.'}</p>
          <Btn block size="lg" onClick={() => setOn(true)}>{last ? 'Scan again' : 'Start the scan'}</Btn>
        </section>
      </Hero>
      <div className="after">
        <Moves scan={last} onExercise={setExercise} />
        <p className="small dim">A rough estimate from your phone camera, good for watching your own trend. It cannot see slouched shoulders, a twisted pelvis or your lower back, and it is not a medical measurement. Pictures stay on your phone.</p>
      </div>
      <ExerciseSheet id={exercise} onClose={() => setExercise(null)} />
    </div>
  );
}

/** moves that can help each thing someone says about how they stand, easiest first */
const HELP: Record<PostureIssue, [string, string]> = {
  headForward: ['chin-tuck', 'prone-y'], roundShoulders: ['prone-pulldown', 'wall-angel'],
  hipsTipped: ['bridge', 'dead-bug'], hipsUneven: ['side-plank', 'bird-dog'], lowBack: ['bird-dog', 'bridge'],
};

function Moves({ scan, onExercise }: { scan?: PostureScan; onExercise: (id: string) => void }) {
  const profile = useApp((s) => s.profile), brain = useApp((s) => s.brain);
  const lean = Math.round(scan?.shoulderForward ?? 0);
  const said = profile?.posture ?? [];
  // what they told me first, then what the camera saw, then moves that suit most people; never one that pain or gear rules out
  const wanted = [...said.map((i) => HELP[i][0]), ...(scan && scan.headForward > 8 ? ['chin-tuck'] : []), ...said.map((i) => HELP[i][1]), 'chin-tuck', 'prone-y', 'wall-angel', 'bird-dog', 'bridge'];
  const help = [...new Set(wanted)].filter((id) => profile && brain && moveAllowed(brain, profile, id, Date.now())).slice(0, 2).map((id) => EX[id]!);
  return (
    <section>
      {scan && <p style={{ marginBottom: 20 }}>{lean <= 4 ? 'Your upper body stands over your hips.' : `Your upper body leans ${lean} degrees ahead of your hips.`}</p>}
      {profile?.doctorSaid ? <p>You told me a doctor gave you advice. Follow that first.</p> : help.length > 0 && (
        <>
          <h2 className="cast h2">{help.length > 1 ? 'Two moves that can help' : 'A move that can help'}</h2>
          <div className="lines">
            {help.map((e) => (
              <button key={e.id} type="button" className="item" onClick={() => { sfx('tap'); onExercise(e.id); }}>
                <Still shot={{ pose: e.anim, still: 0.5, muscles: e.muscles }} w={92} />
                <span className="grow"><span className="cast h2" style={{ display: 'block' }}>{e.name}</span><span className="small">{e.why}</span></span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
