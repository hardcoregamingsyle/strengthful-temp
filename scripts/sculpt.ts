/**
 * Sculpts the athlete. The body is a signed distance field (every muscle is a blended ellipsoid or tapered capsule),
 * turned into a mesh with surface nets, then given bone weights, muscle masks and soft shadows baked per vertex.
 * npx tsx scripts/sculpt.ts [voxel metres]   ->   src/ui/stage/athlete.bin
 */
import { writeFileSync } from 'node:fs';
import { B, J, KNUCKLE, FINGER2, FORE, PALM, MUSCLE_ID, RIGHT, at, type V3 } from '../src/ui/stage/skeleton';

const H = +(process.argv[2] ?? 0.0066), OUT = process.argv[3] ?? 'src/ui/stage/athlete.bin';
type F = (x: number, y: number, z: number) => number;
interface Prim { f: F; c: V3; R: number; k: number; tag: string; cut?: boolean }
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = len(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];

function capsule(a: V3, b: V3, r1: number, r2: number): F {
  const d = sub(b, a), L = dot(d, d);
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * d[0] + py * d[1] + pz * d[2]) / L);
    return len(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (r1 + (r2 - r1) * t);
  };
}
/** r = [across, along axis, depth] */
function ellipsoid(c: V3, r: V3, axis: V3 = Y, ref: V3 = Z): F {
  const v = norm(axis), u = norm(cross(v, ref)), w = cross(u, v);
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const a = (px * u[0] + py * u[1] + pz * u[2]) / r[0], b = (px * v[0] + py * v[1] + pz * v[2]) / r[1], d = (px * w[0] + py * w[1] + pz * w[2]) / r[2];
    const k0 = len(a, b, d), k1 = len(a / r[0], b / r[1], d / r[2]);
    return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}

/** soft = 0: carved athlete. soft = 1: the same person before training. */
function sculpt(soft: number) {
  const P: Prim[] = [];
  const cap = (tag: string, a: V3, b: V3, r1: number, r2: number, k: number, cut = false) =>
    P.push({ tag, k, cut, c: mix(a, b, 0.5), R: len(...sub(b, a)) / 2 + Math.max(r1, r2), f: capsule(a, b, r1, r2) });
  const ell = (tag: string, c: V3, r: V3, k: number, axis?: V3, ref?: V3, cut = false) =>
    P.push({ tag, k, cut, c, R: Math.max(...r), f: ellipsoid(c, r, axis, ref) });
  /** a muscle belly: smaller and blurrier on the untrained body */
  const g = 1 - 0.14 * soft, q = 1 + 2.2 * soft;
  const mus = (tag: string, c: V3, r: V3, k: number, axis?: V3, ref?: V3) => ell(tag, c, [r[0] * g, r[1], r[2] * g], k * q, axis, ref);

  /* torso */
  ell('torso', [0, 0.905, -0.006], [0.152, 0.108, 0.094], 0.05);
  ell('torso', [0, 1.055, 0.002], [0.122 + 0.008 * soft, 0.16, 0.083 + 0.008 * soft], 0.06);
  ell('torso', [0, 1.258, -0.010], [0.157 - 0.006 * soft, 0.188, 0.110], 0.06);
  cap('torso', [0, 1.385, -0.022], [0.150, 1.388, -0.018], 0.060, 0.048, 0.05);
  cap('neck', [0, 1.40, -0.026], [0, 1.565, 0.004], 0.060 - 0.004 * soft, 0.053 - 0.003 * soft, 0.03);
  cap('neck', [0.052, 1.582, -0.014], [0.014, 1.432, 0.040], 0.013, 0.012, 0.014 * q);
  cap('traps', [0.022, 1.515, -0.034], [0.158, 1.420, -0.024], 0.034 * g, 0.027, 0.035);
  mus('traps', [0.040, 1.330, -0.099], [0.046, 0.125, 0.024], 0.045, [0.16, 1, -0.06]);
  mus('scap', [0.108, 1.335, -0.094], [0.058, 0.062, 0.026], 0.026, [0.35, 1, 0]);
  cap('scap', [0.115, 1.285, -0.090], [0.212, 1.338, -0.040], 0.027 * g, 0.022, 0.02 * q);
  mus('lats', [0.128, 1.215, -0.046], [0.046, 0.140, 0.056], 0.024, [0.24, 1, -0.05]);
  cap('erect', [0.031, 0.965, -0.078], [0.034, 1.25, -0.098], 0.027 * g, 0.020 * g, 0.034 * q);
  mus('chest', [0.079, 1.303, 0.068], [0.086, 0.060, 0.041], 0.013, [-0.22, 1, 0.1]);
  cap('chest', [0.125, 1.328, 0.060], [0.196, 1.362, 0.020], 0.033 * g, 0.028, 0.022 * q);
  /* one long abdominal muscle per side, then the tendon lines cut across it */
  mus('abs', [0.0355, 1.135, 0.0765], [0.0365, 0.125, 0.0255], 0.012, [0.02, 1, 0.10]);
  mus('abs', [0.0320, 1.005, 0.0680], [0.0330, 0.085, 0.0230], 0.014);
  if (!soft) for (const [y, z] of [[1.176, 0.1075], [1.118, 0.1055], [1.058, 0.1005]] as const) cap('cut', [0.010, y, z + 0.003], [0.066, y + 0.007, z - 0.011], 0.0062, 0.0058, 0.016, true);
  if (!soft) cap('cut', [0.074, 1.215, 0.100], [0.066, 1.00, 0.088], 0.005, 0.005, 0.018, true);
  /* side of the rib cage: one flat sheet, the fingers are only hinted at by the bump shading */
  mus('obl', [0.1165, 1.165, 0.034], [0.0215, 0.082, 0.050], 0.034, [0.12, 1, -0.12]);
  mus('obl', [0.101, 1.045, 0.022], [0.038, 0.088, 0.058], 0.026, [0.1, 1, 0]);
  mus('glute', [0.077, 0.893, -0.064], [0.083, 0.090, 0.068], 0.018, [-0.15, 1, 0.1]);

  /* legs */
  const H0 = J.thigh, K = J.knee, A = J.ankle, thigh = sub(K, H0), shin = sub(A, K);
  cap('leg', [0.096, 0.875, -0.004], [0.112, 0.505, 0.004], 0.081, 0.0475, 0.04);
  ell('leg', [0.060, 0.800, -0.004], [0.046, 0.105, 0.060], 0.03);
  mus('quad', [0.108, 0.705, 0.041], [0.045, 0.165, 0.043], 0.014, thigh);
  mus('quad', [0.145, 0.668, 0.014], [0.033, 0.155, 0.050], 0.014, thigh);
  mus('quad', [0.081, 0.565, 0.034], [0.030, 0.062, 0.033], 0.012, [0.2, 1, 0]);
  mus('ham', [0.127, 0.690, -0.040], [0.031, 0.150, 0.036], 0.012, thigh);
  mus('ham', [0.088, 0.685, -0.042], [0.030, 0.150, 0.036], 0.012, thigh);
  ell('leg', [0.112, 0.488, 0.010], [0.045, 0.048, 0.043], 0.018);
  ell('leg', [0.112, 0.494, 0.046], [0.024, 0.029, 0.014], 0.010);
  cap('leg', [0.114, 0.455, 0.0], [0.128, 0.100, -0.012], 0.044, 0.030, 0.02);
  mus('calf', [0.097, 0.362, -0.034], [0.030, 0.082, 0.036], 0.010, shin);
  mus('calf', [0.137, 0.376, -0.030], [0.028, 0.074, 0.034], 0.010, shin);
  mus('calf', [0.131, 0.330, 0.014], [0.023, 0.115, 0.022], 0.014, shin);

  /* arms */
  const S = J.shoulder, E = J.elbow, W = J.wrist, u = norm(sub(E, S)), up: V3 = [0.7071, 0.7071, 0];
  cap('arm', S, E, 0.045, 0.036, 0.022);
  mus('delt', at(at(S, u, 0.042), up, 0.012), [0.056, 0.088, 0.060], 0.022, u, Z);
  mus('delt', [0.202, 1.368, 0.030], [0.040, 0.070, 0.034], 0.012, [0.72, -0.66, -0.1], Z);
  mus('bi', at([S[0], S[1], 0.015], u, 0.172), [0.0345, 0.082, 0.0340], 0.009, u, Z);
  mus('tri', at(at([S[0], S[1], -0.029], u, 0.140), up, 0.004), [0.034, 0.098, 0.030], 0.010, u, Z);
  mus('tri', at(at([S[0], S[1], -0.015], u, 0.150), up, 0.024), [0.022, 0.075, 0.026], 0.010, u, Z);
  ell('arm', E, [0.033, 0.036, 0.033], 0.014, u, Z);
  cap('arm', E, W, 0.036, 0.0250, 0.014);
  mus('forearm', at(at(at(E, FORE, 0.068), up, 0.013), Z, 0.006), [0.0285, 0.090, 0.030], 0.012, FORE, Z);
  mus('forearm', at(at(at(E, FORE, 0.078), up, -0.013), Z, -0.004), [0.0270, 0.092, 0.029], 0.012, FORE, Z);
  /* hand: palm block, four fingers, thumb */
  const T = norm(cross(PALM, FORE)), tz: V3 = T[2] > 0 ? T : [-T[0], -T[1], -T[2]];
  const hp = (al: number, ac: number, th = 0): V3 => at(at(at(W, FORE, al), tz, ac), PALM, th);
  const pc = hp(0.052, 0.0);
  P.push({ tag: 'hand', k: 0.014, c: pc, R: 0.075, f: (x, y, z) => {
    const p: V3 = [x - pc[0], y - pc[1], z - pc[2]];
    const a = Math.abs(dot(p, FORE)) - 0.034, b = Math.abs(dot(p, tz)) - 0.027, c = Math.abs(dot(p, PALM)) - 0.0035;
    return len(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - 0.0115;
  } });
  const tips = [0.166, 0.177, 0.170, 0.152];
  [0.0285, 0.0098, -0.0092, -0.0275].forEach((ac, i) => cap('hand', hp(0.085, ac * 0.98), hp(tips[i]!, ac * 1.12), 0.0102, 0.0082, 0.004));
  cap('hand', hp(0.022, 0.024, 0.006), hp(0.060, 0.047, 0.012), 0.0165, 0.0120, 0.010);
  cap('hand', hp(0.060, 0.047, 0.012), hp(0.098, 0.058, 0.014), 0.0115, 0.0088, 0.005);

  /* head */
  ell('head', [0, 1.655, -0.014], [0.0735, 0.088, 0.093], 0.02);
  ell('head', [0, 1.600, 0.024], [0.0575, 0.076, 0.062], 0.03);
  cap('head', [0.036, 1.572, 0.012], [0.010, 1.546, 0.060], 0.023, 0.0185, 0.02);
  cap('head', [0, 1.638, 0.084], [0, 1.604, 0.101], 0.0075, 0.0115, 0.012);
  cap('head', [0.010, 1.652, 0.083], [0.047, 1.651, 0.063], 0.0115, 0.010, 0.016);
  ell('head', [0.046, 1.610, 0.055], [0.016, 0.014, 0.018], 0.018);
  ell('head', [0, 1.574, 0.081], [0.019, 0.0085, 0.009], 0.010);
  ell('head', [0.030, 1.633, 0.0985], [0.016, 0.0095, 0.0145], 0.012, Y, Z, true);
  ell('head', [0.077, 1.620, -0.012], [0.0075, 0.028, 0.017], 0.006, [0.1, 1, -0.2]);
  /* short hair, cut along a hairline */
  const scalp = ellipsoid([0, 1.666, -0.020], [0.0835, 0.092, 0.1005]), hc: V3 = [0, 1.666, -0.02];
  P.push({ tag: 'hair', k: 0.004, c: hc, R: 0.11, f: (x, y, z) => {
    const lump = 0.0016 * Math.sin(x * 95 + Math.sin(z * 60) * 2) * Math.sin(z * 82 + y * 40) + 0.0012 * Math.sin(y * 150 + z * 70);
    const face = (z - 0.050) * 0.80 - (y - 1.708) * 0.60, nape = (1.592 - y) + Math.max(0, z + 0.02) * 0.95;
    return smax(smax(scalp(x, y, z) + lump, face, 0.006), nape, 0.006);
  } });
  /* headband */
  const ring = ellipsoid([0, 1.655, -0.016], [0.0835, 0.096, 0.1035]);
  P.push({ tag: 'band', k: 0.002, c: hc, R: 0.115, f: (x, y, z) => smax(ring(x, y, z), Math.abs((y - 1.683) * 0.97 - (z + 0.016) * 0.24) - 0.0135, 0.005) });

  /* shorts: a shell over hips and thighs, cut at waistband and hem */
  const s1 = ellipsoid([0, 0.910, -0.002], [0.168, 0.140, 0.116]), s2 = capsule([0.100, 0.880, -0.006], [0.118, 0.60, 0.004], 0.096, 0.080), s3 = ellipsoid([0.077, 0.893, -0.066], [0.092, 0.098, 0.078]);
  P.push({ tag: 'shorts', k: 0.003, c: [0.05, 0.82, 0], R: 0.27, f: (x, y, z) => {
    let d = smin(smin(s1(x, y, z), s2(x, y, z), 0.035), s3(x, y, z), 0.02);
    d += 0.0022 * Math.sin(y * 70 + z * 45 + Math.sin(x * 50)) * ss(0.86, 0.70, y);
    const cut = Math.max(y - 0.990 - 0.10 * z, 0.655 - y - 0.10 * (x - 0.11));
    return smax(d, cut, 0.006);
  } });
  P.push({ tag: 'shorts', k: 0.006, c: [0, 0.975, 0], R: 0.2, f: (x, y, z) => smax(s1(x, y - 0.012, z) - 0.002, Math.abs(y - 0.976 - 0.10 * z) - 0.0145, 0.005) });

  /* shoes */
  const collar = capsule([0.127, 0.150, -0.014], [0.128, 0.05, -0.016], 0.0385, 0.043);
  P.push({ tag: 'shoe', k: 0.003, c: [0.128, 0.09, -0.014], R: 0.1, f: (x, y, z) => smax(collar(x, y, z), y - 0.118 - 0.25 * (z + 0.012), 0.005) });
  cap('shoe', [0.128, 0.072, -0.010], [0.135, 0.040, 0.105], 0.041, 0.030, 0.02);
  ell('shoe', [0.127, 0.044, -0.036], [0.036, 0.045, 0.036], 0.015);
  ell('shoe', [0.1365, 0.032, 0.118], [0.0425, 0.029, 0.055], 0.018);
  P.push({ tag: 'sole', k: 0.0025, c: [0.13, 0.014, 0.045], R: 0.15, f: (x, y, z) => {
    const t = clamp((z + 0.036) / 0.158), cx = 0.127 + 0.011 * t, dz = z - (-0.036 + 0.158 * t);
    const r = len(x - cx, 0, dz) - (0.0375 + 0.0085 * t), h = Math.abs(y - 0.0135 - 0.012 * ss(0.10, 0.18, z)) - 0.0135;
    return smax(r, h, 0.007);
  } });

  // Only the shapes close to a 5 cm cell can matter for points in it.
  const C = 0.05, cells = new Map<number, Prim[]>();
  const f: F = (x, y, z) => {
    x = Math.abs(x);
    const i = Math.floor(x / C), j = Math.floor(y / C) + 4, k = Math.floor(z / C) + 10, key = i + 64 * (j + 64 * k);
    let L = cells.get(key);
    if (!L) {
      const a = (i + 0.5) * C, b = (j - 3.5) * C, c = (k - 9.5) * C;
      L = P.filter((p) => len(a - p.c[0], b - p.c[1], c - p.c[2]) - p.R < 0.10 + p.k && p.f(a, b, c) < 0.115 + p.k);
      cells.set(key, L);
    }
    let d = 1;
    for (const p of L) d = p.cut ? -smin(-d, p.f(x, y, z), p.k) : smin(d, p.f(x, y, z), p.k);
    return d;
  };
  const group = (tags: string[]): F => { const S = P.filter((p) => tags.includes(p.tag)); return (x, y, z) => { let d = 10; for (const p of S) d = Math.min(d, p.f(Math.abs(x), y, z)); return d; }; };
  return { f, group };
}

const hard = sculpt(0), softer = sculpt(1);
const t0 = Date.now();
/* ---- surface nets on a sparse grid ---- */
const lo: V3 = [-0.77, -0.02, -0.18], hi: V3 = [0.77, 1.79, 0.21], N = lo.map((l, i) => Math.ceil((hi[i]! - l) / H / 8) * 8 + 1) as V3;
const [NX, NY, NZ] = N, id = (i: number, j: number, k: number) => i + NX * (j + NY * k);
const val = new Float32Array(NX * NY * NZ).fill(1);
const pos = (i: number, a: number) => lo[a]! + i * H;
for (let k = 0; k < NZ - 1; k += 8) for (let j = 0; j < NY - 1; j += 8) for (let i = 0; i < NX - 1; i += 8) {
  const d = hard.f(pos(i + 4, 0), pos(j + 4, 1), pos(k + 4, 2)), near = Math.abs(d) < H * 8.2;
  for (let c = k; c <= k + 8; c++) for (let b = j; b <= j + 8; b++) for (let a = i; a <= i + 8; a++) {
    const n = id(a, b, c);
    if (near) { if (Math.abs(val[n]!) === 1) val[n] = hard.f(pos(a, 0), pos(b, 1), pos(c, 2)); } else if (val[n] === 1 && d < 0) val[n] = -1;
  }
}
const cell = new Int32Array(NX * NY * NZ).fill(-1), V: V3[] = [];
/** Direction away from the surface, from four samples. */
const grad = (f: F, p: V3, e = 0.0012): V3 => {
  const [x, y, z] = p, a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  return norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
};
/** Distance read back from the grid, for shading only. */
const field = (x: number, y: number, z: number) => {
  const i = Math.round((x - lo[0]) / H), j = Math.round((y - lo[1]) / H), k = Math.round((z - lo[2]) / H);
  return i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ ? 1 : val[id(i, j, k)]!;
};
for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
  let m = 0; const v: number[] = [];
  for (let c = 0; c < 8; c++) { const x = val[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!; v.push(x); if (x < 0) m |= 1 << c; }
  if (m === 0 || m === 255) continue;
  let n = 0; const s: V3 = [0, 0, 0];
  for (let a = 0; a < 8; a++) for (const ax of [1, 2, 4]) { if (a & ax) continue; const b = a | ax; if ((v[a]! < 0) === (v[b]! < 0)) continue;
    const t = v[a]! / (v[a]! - v[b]!); s[0] += (a & 1) + (ax === 1 ? t : 0); s[1] += ((a >> 1) & 1) + (ax === 2 ? t : 0); s[2] += (a >> 2) + (ax === 4 ? t : 0); n++; }
  cell[id(i, j, k)] = V.length;
  V.push([lo[0] + (i + s[0] / n) * H, lo[1] + (j + s[1] / n) * H, lo[2] + (k + s[2] / n) * H]);
}
const I: number[] = [];
const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
  if (a < 0 || b < 0 || c < 0 || d < 0) return;
  const q = flip ? [a, d, c, b] : [a, b, c, d], L = (m: number, n: number) => len(...sub(V[q[m]!]!, V[q[n]!]!));
  if (L(0, 2) < L(1, 3)) I.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!); else I.push(q[0]!, q[1]!, q[3]!, q[1]!, q[2]!, q[3]!);
};
for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
  const v = val[id(i, j, k)]! < 0;
  if (v !== val[id(i + 1, j, k)]! < 0) quad(cell[id(i, j - 1, k - 1)]!, cell[id(i, j, k - 1)]!, cell[id(i, j, k)]!, cell[id(i, j - 1, k)]!, !v);
  if (v !== val[id(i, j + 1, k)]! < 0) quad(cell[id(i - 1, j, k - 1)]!, cell[id(i - 1, j, k)]!, cell[id(i, j, k)]!, cell[id(i, j, k - 1)]!, !v);
  if (v !== val[id(i, j, k + 1)]! < 0) quad(cell[id(i - 1, j - 1, k)]!, cell[id(i, j - 1, k)]!, cell[id(i, j, k)]!, cell[id(i - 1, j, k)]!, !v);
}
const t1 = Date.now();
console.log('mesh', V.length, 'vertices', I.length / 3, 'triangles', Date.now() - t0, 'ms');

/* ---- per vertex data ---- */
const n = V.length, project = (f: F, p: V3, steps: number): V3 => { let q = p; for (let s = 0; s < steps; s++) q = at(q, grad(f, q), -clamp(f(...q), -0.02, 0.02) * 0.9); return q; };
const dirs: V3[] = []; for (let i = 0; i < 14; i++) { const y = 1 - (i + 0.5) / 14, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
const armD = hard.group(['arm', 'delt', 'bi', 'tri', 'forearm', 'hand']), torsoD = hard.group(['torso', 'traps', 'scap', 'lats', 'chest', 'erect', 'neck']);
const MUS: [number, F][] = ([['chest', ['chest']], ['shoulders', ['delt']], ['triceps', ['tri']], ['biceps', ['bi']], ['forearms', ['forearm']], ['upperBack', ['traps', 'scap']], ['lats', ['lats']], ['lowerBack', ['erect']], ['neck', ['neck']], ['abs', ['abs']], ['obliques', ['obl']], ['glutes', ['glute']], ['quads', ['quad']], ['hamstrings', ['ham']], ['calves', ['calf']]] as const).map(([m, t]) => [MUSCLE_ID[m], hard.group([...t])]);
const elbowAxis = norm([0.7034, -0.7034, 0.07]), fw = FORE;

function weights(p: V3): [number, number][] {
  const s = p[0] < 0 ? RIGHT : 0, q: V3 = [Math.abs(p[0]), p[1], p[2]], w = new Map<number, number>();
  const put = (b: number, v: number) => { if (v > 0.003) w.set(b, (w.get(b) ?? 0) + v); };
  const arm = q[0] < 0.1 ? 0 : ss(-0.034, 0.034, torsoD(...q) - armD(...q)) * ss(1.02, 1.1, q[1] + q[0] * 0.9);
  const leg = ss(-0.070, 0.070, dot(sub(q, [0.09, 0.905, 0]), norm([0.22, -1, 0.05]))) * (q[1] > 0.80 ? 0.5 + 0.5 * ss(0.0, 0.045, q[0]) : 1);
  if (arm > 0.003) {
    const e = ss(-0.042, 0.042, dot(sub(q, J.elbow), elbowAxis)), h = ss(-0.020, 0.020, dot(sub(q, J.wrist), fw)), tw = ss(0.03, 0.23, dot(sub(q, J.elbow), fw));
    const across = dot(sub(q, J.wrist), [0, 0, 1]) - dot(sub(q, J.wrist), fw) * fw[2];
    const thumb = ss(0.038, 0.044, across) * ss(0.125, 0.115, dot(sub(q, J.wrist), fw));
    const f1 = ss(-0.010, 0.010, dot(sub(q, KNUCKLE), fw)) * (1 - thumb), f2 = ss(-0.008, 0.008, dot(sub(q, FINGER2), fw)) * (1 - thumb);
    put(B.arm + s, arm * (1 - e)); put(B.fore + s, arm * e * (1 - h) * (1 - tw)); put(B.twist + s, arm * e * (1 - h) * tw);
    put(B.hand + s, arm * h * (1 - f1)); put(B.fing + s, arm * h * f1 * (1 - f2)); put(B.tip + s, arm * h * f1 * f2);
  }
  const rest = 1 - arm;
  if (q[1] < 1.0 && leg > 0.003) {
    const k = ss(0.048, -0.048, q[1] - J.knee[1]), f = Math.max(ss(0.105, 0.045, q[1]), q[1] < 0.12 ? ss(0.02, 0.05, q[2]) : 0), t = ss(-0.016, 0.016, q[2] - J.toe[2]) * f;
    put(B.thigh + s, rest * leg * (1 - k)); put(B.shin + s, rest * leg * k * (1 - f)); put(B.foot + s, rest * leg * k * (f - t)); put(B.toe + s, rest * leg * k * t);
    put(B.pelvis, rest * (1 - leg));
  } else {
    const sp = ss(0.95, 1.10, q[1]), ch = ss(1.10, 1.27, q[1]), ne = ss(1.425, 1.485, q[1] - 0.25 * (q[2] + 0.02) - 0.25 * Math.max(0, q[0] - 0.05)), he = ss(1.525, 1.572, q[1] + 0.55 * q[2]);
    const cl = ss(0.045, 0.16, q[0]) * ss(1.29, 1.40, q[1]) * 0.85;
    put(B.pelvis, rest * (1 - sp)); put(B.spine, rest * sp * (1 - ch));
    put(B.chest, rest * ch * (1 - ne) * (1 - cl)); put(B.clav + s, rest * ch * (1 - ne) * cl); put(B.neck, rest * ne * (1 - he)); put(B.head, rest * ne * he);
  }
  const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0);
  return top.map(([b, v]) => [b, v / sum]);
}

const position = new Int16Array(n * 3), normal = new Int8Array(n * 4), dSoft = new Int8Array(n * 4), nSoft = new Int8Array(n * 4), info = new Uint8Array(n * 4), bone = new Uint8Array(n * 4), weight = new Uint8Array(n * 4);
let far = 0;
for (let i = 0; i < n; i++) {
  const p = project(hard.f, V[i]!, 2), nn = grad(hard.f, p, 0.0016), s = project(softer.f, p, 3), sn = grad(softer.f, s, 0.003), dl = sub(s, p);
  far = Math.max(far, ...dl.map(Math.abs));
  const t = norm(cross(nn, Math.abs(nn[1]) < 0.9 ? Y : [1, 0, 0])), b = cross(nn, t);
  let ao = 0;
  for (const d of dirs) { const w: V3 = [t[0] * d[0] + nn[0] * d[1] + b[0] * d[2], t[1] * d[0] + nn[1] * d[1] + b[1] * d[2], t[2] * d[0] + nn[2] * d[1] + b[2] * d[2]];
    let o = 1; for (const h of [0.012, 0.03, 0.07]) o = Math.min(o, clamp(field(p[0] + w[0] * h, p[1] + w[1] * h, p[2] + w[2] * h) / (h * 0.8))); ao += o; }
  let best = 0, bw = 0;
  for (const [m, f] of MUS) { const v = ss(0.011, -0.003, f(...p)); if (v > bw) { bw = v; best = m; } }
  const cv = clamp(0.5 + (hard.f(...at(p, nn, -0.010)) + 0.010) * 60 - (0.010 - hard.f(...at(p, nn, 0.010))) * 60);
  for (let a = 0; a < 3; a++) { position[i * 3 + a] = Math.round(p[a]! / 2 * 32767); normal[i * 4 + a] = Math.round(nn[a]! * 127); dSoft[i * 4 + a] = clamp(Math.round(dl[a]! / 0.03 * 127), -127, 127); nSoft[i * 4 + a] = Math.round(sn[a]! * 127); }
  info.set([Math.round(ao / dirs.length * 255), best, Math.round(bw * 255), Math.round(cv * 255)], i * 4);
  weights(p).forEach(([bo, w], j) => { bone[i * 4 + j] = bo; weight[i * 4 + j] = Math.round(w * 255); });
}
const index = n > 65535 ? new Uint32Array(I) : new Uint16Array(I);
const head = Buffer.alloc(16); head.writeUInt32LE(n, 0); head.writeUInt32LE(I.length, 4); head.writeUInt32LE(index.BYTES_PER_ELEMENT, 8);
const pad = (b: ArrayBufferView) => { const x = Buffer.from(b.buffer, b.byteOffset, b.byteLength); return Buffer.concat([x, Buffer.alloc((4 - (x.length % 4)) % 4)]); };
writeFileSync(OUT, Buffer.concat([head, ...[position, normal, dSoft, nSoft, info, bone, weight, index].map(pad)]));
console.log('largest soft offset', far.toFixed(4), 'm. total', Date.now() - t0, 'ms');
