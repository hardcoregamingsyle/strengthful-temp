import { useEffect, useRef, useState } from 'react';
import type { PoseFrame, PostureScan } from '../../types';
import { EXERCISES } from '../../data/exercises';
import { PoseCamera, createPostureScanner, type PoseStatus } from '../../vision';
import { SIDE_IDX } from '../../vision/geometry';
import { DemoFigure } from '../figure';
import { Btn, Plate, Screen } from '../components/kit';
import { Icon } from '../components/icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { say, hush } from '../fx/voice';
import { burst } from '../fx/particles';
import { useApp } from '../../store/store';
import { shortDate } from './body/common';
import { ExerciseSheet } from './body/ExerciseSheet';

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
  g.setLineDash([12, 14]); g.strokeStyle = '#9aa1a9'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(pts[2][0], pts[2][1]); g.lineTo(pts[2][0], pts[0][1] - 40); g.stroke();
  g.setLineDash([]); g.strokeStyle = '#F3F1EA'; g.lineWidth = 10;
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  g.fillStyle = '#F5B700';
  for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fill(); }
}

export default function Posture() {
  const scans = useApp((s) => s.scans);
  const saveScan = useApp((s) => s.saveScan);
  const go = useApp((s) => s.go);
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState<PoseStatus>('loading');
  const [detail, setDetail] = useState('');
  const [load, setLoad] = useState(0);
  const [hint, setHint] = useState('');
  const [progress, setProgress] = useState(0);
  const [exercise, setExercise] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cam = useRef<PoseCamera | null>(null);
  const [mirror, setMirror] = useState(true);
  const failed = status === 'denied' || status === 'nocamera' || status === 'failed';

  useEffect(() => {
    if (!on || !video.current) return;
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
        setOn(false);
        window.scrollTo(0, 0);
      }
    }, (s, d, p) => { setStatus(s); if (d) setDetail(d); if (p !== undefined) setLoad(p); });
    return () => { done = true; camera.stop(); hush(); };
  }, [on, saveScan]);

  const last = scans.at(-1), prev = scans.at(-2);

  return (
    <Screen title="Posture check" back={() => go({ name: 'body' })}>
      <style>{`.po-view{position:relative;width:100%;aspect-ratio:3/4;max-height:64dvh;border-radius:var(--r);overflow:hidden;background:#111316}
      .po-view video,.po-view canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}`}</style>

      {on ? (
        <>
          <div className="po-view">
            <video ref={video} playsInline muted aria-label="Camera preview" style={{ transform: mirror ? 'scaleX(-1)' : undefined }} />
            <canvas ref={canvas} aria-hidden />
            {!failed && (status === 'running' || load < 1) && (
              <div style={{ position: 'absolute', right: 12, bottom: 12 }}>
                <Plate value={status === 'running' ? progress : load} size={92} color={status === 'running' ? 'var(--green)' : 'var(--steel)'} label={status === 'running' ? 'Hold progress' : 'Loading'}>
                  <span className="cast num" style={{ fontSize: 20 }}>{Math.round((status === 'running' ? progress : load) * 100)}</span>
                </Plate>
              </div>
            )}
            {failed && (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', gap: 14, padding: 24 }} role="alert">
                <Icon name="camera" size={40} />
                <p className="cast h2">{status === 'denied' ? 'Camera is off' : status === 'nocamera' ? 'No camera here' : 'The camera stopped'}</p>
                <p className="dim">{status === 'denied' ? 'Allow the camera for Strengthful in your settings, then try again. Pictures never leave your phone.' : detail || 'Try again in a moment.'}</p>
                <Btn onClick={() => { setOn(false); setTimeout(() => setOn(true), 50); }}>Try again</Btn>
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
            <Btn kind="bare" onClick={() => setOn(false)}>Stop</Btn>
          </div>
        </>
      ) : (
        <>
          {last ? <Result scan={last} prev={prev} onExercise={setExercise} /> : (
            <ol className="stack" style={{ gap: 18 }}>
              {['Lean your phone upright at about hip height.', 'Step back until it sees your head and hips.', 'Turn sideways, stand how you normally stand, and hold still.'].map((t, i) => (
                <li key={t} className="row"><span className="cast num" style={{ fontSize: 40, width: 40, color: 'var(--steel)' }}>{i + 1}</span><span className="grow h3">{t}</span></li>
              ))}
            </ol>
          )}
          <Btn block size="lg" icon="camera" kind={last ? 'soft' : 'tier'} onClick={() => setOn(true)}>{last ? 'Scan again' : 'Start the scan'}</Btn>
          <p className="small dim">A rough estimate from your phone camera. Good for watching your own trend. It is not a medical measurement. Pictures stay on your phone.</p>
        </>
      )}
      <ExerciseSheet id={exercise} onClose={() => setExercise(null)} />
    </Screen>
  );
}

function Result({ scan, prev, onExercise }: { scan: PostureScan; prev?: PostureScan; onExercise: (id: string) => void }) {
  const head = Math.round(scan.headForward), sh = Math.round(scan.shoulderForward);
  const d = prev ? scan.score - prev.score : 0;
  const anims = sh > 6 ? ['wallAngel', 'chinTuck'] : ['chinTuck', 'proneY'];
  const help = anims.map((a) => EXERCISES.find((e) => e.anim === a)).filter((e) => !!e);
  const color = scan.score >= 80 ? 'var(--green)' : scan.score >= 60 ? 'var(--yellow)' : 'var(--red)';
  return (
    <>
      <div className="row pop" style={{ gap: 18 }}>
        <Plate value={scan.score / 100} size={132} color={color} label={`Posture score ${scan.score} out of 100`}><span className="cast num" style={{ fontSize: 34 }}>{scan.score}</span></Plate>
        <div className="grow">
          <p className="h3">{shortDate(scan.t)}</p>
          <p className="small dim">{!prev ? 'Your first scan. This is your mark.' : d > 0 ? `Up ${d} since ${shortDate(prev.t)}. Nice work.` : d < 0 ? `${-d} lower than ${shortDate(prev.t)}. Scans wobble, so watch the trend.` : `Same score as ${shortDate(prev.t)}.`}</p>
        </div>
      </div>
      <div className="stack">
        <p className="cast h2">{head <= 8 ? 'Your head sits nicely over your shoulders' : `Your head sits ${head} degrees forward`}</p>
        <p>{sh <= 4 ? 'Your shoulders are stacked over your hips.' : `Your shoulders sit ${sh} degrees ahead of your hips.`}</p>
        {prev && <p className="small dim">Last time: head {Math.round(prev.headForward)} degrees, shoulders {Math.round(prev.shoulderForward)} degrees.</p>}
      </div>
      <div>
        <h2 className="cast h2">Two moves that help</h2>
        {help.map((e) => (
          <button key={e.id} type="button" className="row" style={{ width: '100%', minHeight: 92, borderBottom: '1px solid var(--line)' }} onClick={() => { sfx('tap'); onExercise(e.id); }}>
            <DemoFigure anim={e.anim} size={76} />
            <span className="grow"><span className="h3" style={{ display: 'block' }}>{e.name}</span><span className="small dim">{e.why}</span></span>
            <Icon name="next" size={18} />
          </button>
        ))}
      </div>
    </>
  );
}
