import { FS, powerSpectrum, mean } from './dsp';

export interface Spectral {
  rms: number;
  domHz: number;
  rhythm: number;
  highBand: number;
  bounce: number;
  /** strongest frequency anywhere in 0.7-8 Hz; used to spot impossible body rhythms */
  wideHz: number;
}

/** vertical = gravity-projected acceleration; mag2 = squared size of the whole dynamic vector. */
export function spectralFeatures(vertical: number[], mag2: number[]): Spectral {
  const n = vertical.length;
  const rms = Math.sqrt(mean(mag2));
  const p = powerSpectrum(vertical);
  const df = FS / n;
  let total = 0, high = 0;
  for (let i = 0; i < p.length; i++) {
    const f = i * df;
    if (f < 0.3) continue;
    total += p[i];
    if (f > 5) high += p[i];
  }
  const peak = (lo: number, hi: number): number => {
    let best = 0, bi = 0;
    for (let i = Math.ceil(lo / df); i <= Math.floor(hi / df); i++) if (p[i] > best) { best = p[i]; bi = i; }
    return bi;
  };
  const k = peak(0.7, 4);
  const wideHz = peak(0.7, 8) * df;
  if (!k || total < 1e-9) return { rms, domHz: 0, rhythm: 0, highBand: 0, bounce: 0, wideHz: 0 };
  // parabolic interpolation for a finer peak frequency
  const l = Math.log(p[k - 1] + 1e-12), c = Math.log(p[k] + 1e-12), r = Math.log(p[k + 1] + 1e-12);
  const d = l - 2 * c + r;
  const shift = d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / d)) : 0;
  const domHz = (k + shift) * df;
  const used = new Set<number>();
  for (const h of [0.5, 1, 2, 3, 4]) {
    const b = Math.round((domHz * h) / df);
    for (let i = b - 2; i <= b + 2; i++) if (i * df >= 0.3 && i < p.length) used.add(i);
  }
  let line = 0;
  for (const i of used) line += p[i];
  let fund = 0;
  for (let i = Math.max(1, k - 2); i <= k + 2; i++) fund += p[i];
  // Parseval with a Hann window (mean w^2 = 3/8): amplitude of the fundamental
  const amp = Math.sqrt((2 * 2 * fund) / (n * n * 0.375));
  const bounce = (2 * amp) / (2 * Math.PI * domHz) ** 2;
  return { rms, domHz, rhythm: line / total, highBand: high / total, bounce, wideHz };
}
