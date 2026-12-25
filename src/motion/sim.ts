/** Synthetic sensor data. A physically motivated stand-in, not real recordings. */
import type { GeoSample, LiveMotion, MotionSample } from '../types';
import { MotionEngine } from './engine';

export type SimKind = 'walk' | 'run' | 'cycle' | 'hike' | 'car' | 'carIdle' | 'bus' | 'train' | 'shake' | 'rocking' | 'still' | 'stairs';
export interface SimOptions {
  hz?: number; noise?: number; cadence?: number; seed?: number; gps?: boolean;
  orientation?: 'random' | 'pocket'; jitterMs?: number; dropout?: number;
}
export interface Sim { motion: MotionSample[]; geo: GeoSample[]; trueSteps: number }

const G = 9.81;
const TAU = Math.PI * 2;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(kind: SimKind, seconds: number, o: SimOptions = {}): Sim {
  const r = rng((o.seed ?? 1) * 7919 + kind.length * 31 + kind.charCodeAt(0));
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(TAU * r());
  const hz = o.hz ?? 60, noise = o.noise ?? 0.1;
  const t0 = 1_700_000_000_000;

  // random phone orientation (uniform quaternion)
  const u = r(), v = r() * TAU, w = r() * TAU;
  const q = o.orientation === 'pocket'
    ? [1, 0, 0, 0]
    : [Math.sqrt(1 - u) * Math.sin(v), Math.sqrt(1 - u) * Math.cos(v), Math.sqrt(u) * Math.sin(w), Math.sqrt(u) * Math.cos(w)];
  const [qw, qx, qy, qz] = q;
  const rot = (x: number, y: number, z: number): [number, number, number] => [
    (1 - 2 * (qy * qy + qz * qz)) * x + 2 * (qx * qy - qz * qw) * y + 2 * (qx * qz + qy * qw) * z,
    2 * (qx * qy + qz * qw) * x + (1 - 2 * (qx * qx + qz * qz)) * y + 2 * (qy * qz - qx * qw) * z,
    2 * (qx * qz - qy * qw) * x + 2 * (qy * qz + qx * qw) * y + (1 - 2 * (qx * qx + qy * qy)) * z,
  ];

  const gait = kind === 'walk' || kind === 'run' || kind === 'hike' || kind === 'stairs';
  const stepHz = o.cadence ? o.cadence / 60
    : kind === 'run' ? 2.6 + r() * 0.4 : kind === 'hike' ? 1.65 + r() * 0.15 : kind === 'stairs' ? 1.55 + r() * 0.2 : 1.75 + r() * 0.35;
  const irregular = kind === 'hike' ? 0.06 : 0.025;
  const asym = 0.04 + r() * 0.05;
  const shakeHz = 3 + r() * 3, rockHz = 0.5 + r() * 0.5, pedalHz = 1.05 + r() * 0.45;
  let steps = 0, phase = 0, period = 1 / stepHz;

  // filtered noise: two high-pass stages at 5 Hz then a low-pass at 20 Hz
  const roadState = [0, 1, 2].map(() => ({ l1: 0, l2: 0, l3: 0 }));
  const road = (axis: number, dt: number, rms: number) => {
    const s = roadState[axis], k = 1 - Math.exp(-TAU * 5 * dt), k2 = 1 - Math.exp(-TAU * 20 * dt);
    const x = gauss();
    s.l1 += k * (x - s.l1);
    const h1 = x - s.l1;
    s.l2 += k * (h1 - s.l2);
    s.l3 += k2 * (h1 - s.l2 - s.l3);
    return s.l3 * rms * 1.7;
  };
  let bumpT = -10, bumpA = 0, nextBump = 2;

  const speed =
    kind === 'walk' ? stepHz * 0.72 : kind === 'run' ? stepHz * 1.1 : kind === 'hike' ? 1.1 : kind === 'stairs' ? 0.6
    : kind === 'cycle' ? 4 + r() * 3 : kind === 'car' ? 11 : kind === 'bus' ? 8 : kind === 'train' ? 22 : 0;
  const climbPerS = kind === 'hike' ? 9 / 60 : kind === 'stairs' ? 10 / 60 : 0;
  const speedAt = (t: number) => (kind === 'car' || kind === 'bus' ? Math.max(0, speed + 5 * Math.sin(t / 9)) : speed);

  const motion: MotionSample[] = [];
  const n = Math.floor(seconds * hz);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const t = i / hz + (((r() - 0.5) * 2 * (o.jitterMs ?? 0)) / 1000) * (i ? 1 : 0);
    const dt = Math.max(0.001, t - last);
    last = t;
    let x = 0, y = 0, z = 0, gx = 0, gy = 0, gz = G;
    if (gait) {
      phase += dt / period;
      if (phase >= 1) { phase -= 1; steps++; period = (1 / stepHz) * (1 + irregular * gauss()); }
      const side = steps % 2 ? 1 : -1;
      const amp = 1 + side * asym;
      if (kind === 'run') {
        // stance is a half sine push; flight is free fall (-g)
        z = (phase < 0.6 ? ((G * Math.PI) / 1.2) * Math.sin((Math.PI * phase) / 0.6) : 0) * amp - G;
        x = 2.5 * Math.sin(TAU * phase);
      } else {
        const a = kind === 'stairs' ? 3.2 : kind === 'hike' ? 2.9 : 2.5;
        z = amp * (a * Math.cos(TAU * phase) + 0.3 * a * Math.cos(2 * TAU * phase + 1));
        x = 1.1 * Math.sin(TAU * phase + 0.6);
      }
      y = 0.6 * side * Math.sin(Math.PI * phase);
      if (o.orientation === 'pocket') {
        // thigh swing tilts gravity at the stride rate
        const th = 0.3 * Math.sin(Math.PI * (phase + (steps % 2)));
        gx = G * Math.sin(th); gz = G * Math.cos(th);
      }
    } else if (kind === 'cycle') {
      const coasting = t % 30 > 25;
      if (!coasting) {
        phase += pedalHz * dt * (1 + 0.02 * gauss());
        z = 1.1 * Math.sin(TAU * phase) + 0.25 * Math.sin(2 * TAU * phase);
        y = 0.8 * Math.sin(Math.PI * phase);
      }
      x = road(0, dt, 0.35); y += road(1, dt, 0.35); z += road(2, dt, 0.4);
    } else if (kind === 'car' || kind === 'bus') {
      const big = kind === 'bus';
      x = road(0, dt, big ? 0.7 : 0.45) + 0.7 * Math.sin(TAU * 0.13 * t) - (t % 17 < 2 ? 2.5 * Math.sin((Math.PI * (t % 17)) / 2) : 0);
      y = road(1, dt, big ? 0.7 : 0.45) + 0.8 * Math.sin(TAU * 0.27 * t + 1);
      z = road(2, dt, big ? 1.1 : 0.7) + 0.2 * Math.sin(TAU * 0.4 * t);
      if (t > nextBump) { bumpT = t; bumpA = (big ? 3.5 : 1.8) * (0.4 + r()); nextBump = t + 1.5 + r() * 5; }
      const s = t - bumpT;
      if (s >= 0 && s < 2) z += bumpA * Math.exp(-3 * s) * Math.sin(TAU * 1.7 * s);
    } else if (kind === 'train') {
      // lateral sway plus sharp rail-joint clicks
      const c = (t * 1.4) % 1;
      z = road(2, dt, 0.25) + (c < 0.05 ? 3 * Math.sin((Math.PI * c) / 0.05) : 0);
      y = road(1, dt, 0.15) + 0.6 * Math.sin(TAU * 0.6 * t);
      x = road(0, dt, 0.15) + 0.3 * Math.sin(TAU * 0.1 * t);
    } else if (kind === 'carIdle') {
      x = 0.1 * Math.sin(TAU * 23 * t) + road(0, dt, 0.05);
      y = road(1, dt, 0.05);
      z = 0.3 * Math.sin(TAU * 24.3 * t) + road(2, dt, 0.08);
    } else if (kind === 'shake') {
      const s = Math.sin(TAU * shakeHz * t);
      x = 17 * s; y = 9 * Math.sin(TAU * shakeHz * t + 1); z = 14 * s;
      const th = 0.7 * Math.sin(TAU * 0.7 * t);
      gx = G * Math.sin(th); gz = G * Math.cos(th);
    } else if (kind === 'rocking') {
      const th = 0.4 * Math.sin(TAU * rockHz * t);
      gx = G * Math.sin(th); gz = G * Math.cos(th);
      x = 1.2 * Math.sin(TAU * rockHz * t); z = 0.8 * Math.sin(TAU * rockHz * t + 0.5);
    }
    const [ax, ay, az] = rot(x + gx, y + gy, z + gz);
    if (i && r() < (o.dropout ?? 0)) continue;
    motion.push({ t: t0 + t * 1000, ax: ax + noise * gauss(), ay: ay + noise * gauss(), az: az + noise * gauss() });
  }

  const geo: GeoSample[] = [];
  if (o.gps !== false) {
    let east = 0, ex = 0, ey = 0;
    for (let s = 0; s < seconds; s++) {
      const sp = speedAt(s);
      east += sp;
      ex = 0.9 * ex + gauss() * 1.1; ey = 0.9 * ey + gauss() * 1.1; // drifting position error
      geo.push({
        t: t0 + s * 1000 + 5,
        lat: 12.97 + ey / 111320,
        lon: 77.59 + (east + ex) / (111320 * Math.cos((12.97 * Math.PI) / 180)),
        speed: Math.max(0, sp + 0.2 * gauss()),
        alt: 900 + climbPerS * s + 0.8 * gauss(),
        acc: 5 + 4 * r(),
      });
    }
  }
  return { motion, geo, trueSteps: gait ? steps : 0 };
}

/** Play a simulation through an engine in real time (or faster), for demos without sensors. */
export function replay(
  sim: Sim,
  onLive: (l: LiveMotion, wave: number[]) => void,
  speed = 1,
  o: { heightCm: number | null } = { heightCm: null },
): { engine: MotionEngine; stop(): void } {
  const engine = new MotionEngine(o);
  let i = 0, j = 0, elapsed = 0;
  const start = sim.motion[0]?.t ?? 0;
  const id = setInterval(() => {
    elapsed += 200 * speed;
    while (i < sim.motion.length && sim.motion[i].t - start <= elapsed) {
      while (j < sim.geo.length && sim.geo[j].t <= sim.motion[i].t) engine.pushGeo(sim.geo[j++]);
      engine.pushMotion(sim.motion[i++]);
    }
    onLive(engine.live(), engine.wave());
    if (i >= sim.motion.length) clearInterval(id);
  }, 200);
  return { engine, stop: () => clearInterval(id) };
}
