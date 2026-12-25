/** Every sound is synthesised, so there are no files to load and nothing to license. */
export type Sfx =
  | 'tap' | 'tick' | 'count' | 'go' | 'rep' | 'sloppy' | 'golden' | 'set' | 'clank' | 'coin'
  | 'level' | 'tier' | 'streak' | 'chestHit' | 'chestOpen' | 'finish' | 'whoosh';
export type SoundPack = 'steel' | 'wood' | 'synth' | 'drum';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let enabled = true;
let pack: SoundPack = 'steel';

export const setSound = (v: boolean) => { enabled = v; };
export const setSoundPack = (p: string | undefined) => { pack = (['steel', 'wood', 'synth', 'drum'] as const).find((x) => x === p) ?? 'steel'; };

function audio(): AudioContext | null {
  if (!enabled || typeof AudioContext === 'undefined') return null;
  if (!ctx) {
    ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = 0.55;
    out.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(f: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine', to = f) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out!); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf: AudioBuffer | null = null;
function noise(at: number, dur: number, gain: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass') {
  const c = ctx!, t = c.currentTime + at;
  if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true; b.type = type; b.frequency.value = freq; b.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(b).connect(g).connect(out!); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
/** Struck iron: inharmonic partials plus a short knock. */
function clank(base: number, at = 0, gain = 0.3, dur = 0.5) {
  [1, 1.51, 2.24, 2.98, 4.17].forEach((r, i) => tone(base * r, at, dur / (1 + i * 0.5), gain / (1 + i * 0.9), 'triangle'));
  noise(at, 0.05, gain * 0.9, 2600, 0.8); tone(110, at, 0.12, gain * 0.9, 'sine', 55);
}

const PENTA = [0, 2, 4, 7, 9];
/** Climbs a pentatonic scale with the combo, so a clean streak sounds like it is building to something. */
const step = (n: number) => 392 * 2 ** ((PENTA[n % 5] + 12 * Math.min(2, Math.floor(n / 5))) / 12);

export function sfx(name: Sfx, n = 0) {
  if (!audio()) return;
  switch (name) {
    case 'tap': noise(0, 0.025, 0.10, 1800, 1.2); break;
    case 'tick': tone(1500, 0, 0.03, 0.07, 'square'); break;
    case 'count': tone(520, 0, 0.12, 0.2, 'triangle'); break;
    case 'go': tone(784, 0, 0.32, 0.26, 'triangle'); tone(1176, 0, 0.32, 0.12, 'triangle'); break;
    case 'whoosh': noise(0, 0.28, 0.14, 700, 0.6); break;
    case 'sloppy': tone(196, 0, 0.13, 0.18, 'triangle', 165); break;
    case 'rep': {
      const f = step(n);
      if (pack === 'wood') { tone(f, 0, 0.12, 0.34, 'sine', f * 0.98); noise(0, 0.02, 0.2, f * 2, 3); }
      else if (pack === 'synth') { tone(f, 0, 0.22, 0.13, 'sawtooth'); tone(f * 1.5, 0.02, 0.2, 0.07, 'square'); }
      else if (pack === 'drum') { tone(160, 0, 0.16, 0.5, 'sine', 60); noise(0, 0.07, 0.16, 1200 + n * 90, 0.9); tone(f, 0, 0.08, 0.1); }
      else { tone(f, 0, 0.34, 0.26, 'triangle'); tone(f * 2.76, 0, 0.16, 0.07); noise(0, 0.02, 0.14, 4200, 1.4); }
      break;
    }
    case 'golden': [0, 4, 7, 12, 16].forEach((s, i) => tone(784 * 2 ** (s / 12), i * 0.055, 0.5, 0.17, 'triangle')); noise(0, 0.5, 0.05, 7000, 0.7); break;
    case 'set': clank(294, 0, 0.28, 0.6); tone(587, 0.1, 0.4, 0.16, 'triangle'); break;
    case 'clank': clank(240 + n * 26, 0, 0.34, 0.55); break;
    case 'coin': tone(1320 + n * 60, 0, 0.07, 0.13, 'square'); tone(1980 + n * 60, 0.05, 0.16, 0.09, 'square'); break;
    case 'streak': noise(0, 0.6, 0.18, 420, 0.5); [392, 494, 587].forEach((f, i) => tone(f, 0.12 + i * 0.08, 0.5, 0.17, 'triangle')); break;
    case 'level': [392, 494, 587, 784].forEach((f, i) => tone(f, i * 0.09, i === 3 ? 0.7 : 0.2, 0.22, 'triangle')); clank(196, 0.27, 0.22, 0.8); break;
    case 'tier': clank(147, 0, 0.45, 1.2); [294, 440, 587, 880, 1174].forEach((f, i) => tone(f, 0.18 + i * 0.1, 0.8, 0.18, 'triangle')); break;
    case 'chestHit': tone(140 + n * 22, 0, 0.16, 0.45, 'sine', 70); noise(0, 0.06, 0.24, 900 + n * 300, 0.8); break;
    case 'chestOpen': noise(0, 0.5, 0.2, 1800, 0.4, 'highpass'); [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.08 + i * 0.06, 0.6, 0.16, 'triangle')); break;
    case 'finish': clank(196, 0, 0.34, 0.9); [392, 587, 784].forEach((f, i) => tone(f, 0.16 + i * 0.12, 0.7, 0.2, 'triangle')); break;
  }
}

/** Browsers only allow sound after a tap. Call from the first pointerdown. */
export const unlockAudio = () => { audio(); };
