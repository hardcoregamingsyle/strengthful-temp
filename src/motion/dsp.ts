export const FS = 50;
export const WIN = 256;
export const HOP = 50;

const turns = new Map<number, [Float64Array, Float64Array]>();
/** cos and sin of the n / 2 angles an FFT of length n needs, worked out once. */
function twiddles(n: number): [Float64Array, Float64Array] {
  let t = turns.get(n);
  if (!t) {
    t = [new Float64Array(n / 2), new Float64Array(n / 2)];
    for (let k = 0; k < n / 2; k++) { t[0][k] = Math.cos((-2 * Math.PI * k) / n); t[1][k] = Math.sin((-2 * Math.PI * k) / n); }
    turns.set(n, t);
  }
  return t;
}

/** In-place radix-2 FFT. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  const [cos, sin] = twiddles(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len >> 1; k++) {
        const c = cos[k * step], s = sin[k * step];
        const a = i + k, b = a + (len >> 1);
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

/** Power spectrum of a Hann-windowed, mean-removed signal (bins 0..n/2). */
export function powerSpectrum(x: ArrayLike<number>): Float64Array {
  const n = x.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im);
  const p = new Float64Array(n / 2 + 1);
  for (let i = 0; i <= n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
  return p;
}

/** One-pole low-pass coefficient for a cutoff in Hz at FS. */
export const lpAlpha = (hz: number, fs = FS): number => 1 - Math.exp((-2 * Math.PI * hz) / fs);
export const clamp = (x: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, x));
export const mean = (a: number[]): number => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
