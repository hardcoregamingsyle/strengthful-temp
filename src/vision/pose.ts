/** Camera plus MediaPipe PoseLandmarker. Frames are processed on the device and never stored or sent. */
import type { Landmark, PoseFrame } from '../types';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';

export type PoseStatus = 'loading' | 'model' | 'running' | 'denied' | 'nocamera' | 'failed';
type StatusFn = (s: PoseStatus, detail?: string, progress?: number) => void;
type Facing = 'user' | 'environment';

const LOCAL = 'models/pose_landmarker_lite.task';
const REMOTE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const CACHE = 'strengthful-model-v1';

async function download(res: Response, progress: (p: number) => void): Promise<Uint8Array> {
  const total = Number(res.headers.get('content-length')) || 5_800_000;
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array(await res.arrayBuffer());
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    progress(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

async function loadModel(progress: (p: number) => void): Promise<Uint8Array> {
  try {
    const res = await fetch(new URL(LOCAL, document.baseURI).href);
    const type = res.headers.get('content-type') ?? '';
    // The Android shell sends no content-length, so judge by the bytes themselves.
    if (res.ok && !type.includes('text/html')) {
      const bytes = await download(res, progress);
      if (bytes.length > 1_000_000) return bytes;
    } else void res.body?.cancel();
  } catch { /* not bundled, use the cached or remote copy */ }
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await cache?.match(REMOTE);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(REMOTE);
  if (!res.ok) throw new Error('Could not download the pose model. Check your connection.');
  const bytes = await download(res, progress);
  if (bytes.length > 1_000_000) await cache?.put(REMOTE, new Response(bytes.slice().buffer)).catch(() => undefined);
  return bytes;
}

let shared: Promise<PoseLandmarker> | null = null;
let lastStamp = 0;

function landmarker(progress: (p: number) => void): Promise<PoseLandmarker> {
  shared ??= (async () => {
    const lib = await import('@mediapipe/tasks-vision');
    const [files, model] = await Promise.all([
      lib.FilesetResolver.forVisionTasks(new URL('wasm', document.baseURI).href),
      loadModel(progress),
    ]);
    const make = (delegate: 'GPU' | 'CPU') => lib.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1,
    });
    return make('GPU').catch(() => make('CPU'));
  })();
  shared.catch(() => { shared = null; });
  return shared;
}

export class PoseCamera {
  private _facing: Facing;
  private _fps = 0;
  private run = 0;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private onFrame: ((f: PoseFrame) => void) | null = null;
  private onStatus: StatusFn = () => undefined;
  private onVisible = () => {
    if (!document.hidden) void this.video?.play().catch(() => undefined);
  };

  constructor(opts: { facing?: Facing } = {}) { this._facing = opts.facing ?? 'user'; }
  get facing() { return this._facing; }
  get fps() { return this._fps; }

  async start(video: HTMLVideoElement, onFrame: (f: PoseFrame) => void, onStatus?: StatusFn): Promise<void> {
    this.stop();
    const run = this.run;
    this.video = video;
    this.onFrame = onFrame;
    this.onStatus = onStatus ?? (() => undefined);
    this.onStatus('loading');
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onStatus('nocamera', 'This device or page cannot open a camera. It needs https.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: this._facing, width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch (e) {
      const name = (e as Error).name;
      if (run !== this.run) return;
      if (name === 'NotAllowedError' || name === 'SecurityError') this.onStatus('denied', 'Camera access is off. You can turn it on in settings, or count by tapping.');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') this.onStatus('nocamera', 'No camera found.');
      else this.onStatus('failed', (e as Error).message);
      return;
    }
    if (run !== this.run) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.stream = stream;
    try {
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      this.onStatus('model', undefined, 0);
      const model = await landmarker((p) => run === this.run && this.onStatus('model', undefined, p));
      if (run !== this.run) return;
      document.addEventListener('visibilitychange', this.onVisible);
      this.onStatus('running');
      this.loop(run, model);
    } catch (e) {
      if (run !== this.run) return;
      this.stop();
      this.onStatus('failed', (e as Error).message);
    }
  }

  private loop(run: number, model: PoseLandmarker) {
    const video = this.video!;
    const useVideoCallback = 'requestVideoFrameCallback' in video;
    let busy = false, lastMedia = -1, lastAt = 0, errors = 0;
    const tick = () => {
      if (run !== this.run) return;
      if (useVideoCallback) video.requestVideoFrameCallback(tick);
      else requestAnimationFrame(tick);
      if (busy || document.hidden || video.readyState < 2 || video.currentTime === lastMedia) return;
      busy = true;
      lastMedia = video.currentTime;
      try {
        const now = performance.now();
        lastStamp = Math.max(now, lastStamp + 1);
        const res = model.detectForVideo(video, lastStamp);
        const lm: Landmark[] = (res.landmarks[0] ?? []).map((p) => ({ x: p.x, y: p.y, z: p.z, v: p.visibility ?? 1 }));
        if (lastAt) this._fps = this._fps * 0.9 + (1000 / Math.max(1, now - lastAt)) * 0.1;
        lastAt = now;
        errors = 0;
        this.onFrame?.({ t: now, lm, aspect: video.videoWidth / video.videoHeight || 4 / 3 });
      } catch (e) {
        if (++errors > 30) { this.stop(); this.onStatus('failed', (e as Error).message); }
      } finally {
        busy = false;
      }
    };
    tick();
  }

  stop(): void {
    this.run++;
    this._fps = 0;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisible);
  }

  async flip(): Promise<void> {
    this._facing = this._facing === 'user' ? 'environment' : 'user';
    if (this.video && this.onFrame) await this.start(this.video, this.onFrame, this.onStatus);
  }
}
