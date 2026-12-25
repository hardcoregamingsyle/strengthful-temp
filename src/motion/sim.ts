/**
 * Synthetic sensor data for a phone in a trouser pocket. A physically motivated stand-in, not real recordings.
 * The thigh is a rigid link turning at the hip: gravity turns with it, the pocket is pushed around by that
 * turning (tangential and centripetal acceleration), and the hip adds bounce, foot strikes or road noise.
 */
import type { GeoSample, LiveMotion, MotionSample } from '../types';
import { MotionEngine } from './engine';

export type SimKind =
  | 'walk' | 'jog' | 'run' | 'cycle' | 'hike' | 'stairs'
  | 'car' | 'carIdle' | 'bus' | 'train' | 'motorbike' | 'shake' | 'rocking' | 'still' | 'fidget' | 'wag' | 'squats';
export interface SimOptions {
  hz?: number; noise?: number; seed?: number; gps?: boolean; jitterMs?: number; dropout?: number;
  /** steps a minute, or pedal turns a minute on the bike */
  cadence?: number;
  /** 'upright' keeps the phone square to the thigh; the default is any way round */
  orientation?: 'random' | 'upright';
  /** 0..1, a baggy pocket: the phone wobbles and rattles */
  loose?: number;
  /** pause now and then, like at a road crossing */
  stops?: boolean;
  /** the phone turns over in the pocket half way through */
  shift?: boolean;
}
/** `moving` = seconds of the simulation spent actually walking, running or riding. */
export interface Sim { motion: MotionSample[]; geo: GeoSample[]; trueSteps: number; moving: number }

const G = 9.81;
const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
type V3 = [number, number, number];

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rotate a vector by a unit quaternion [w, x, y, z]. */
function rotate([qw, qx, qy, qz]: number[], [x, y, z]: V3): V3 {
  return [
    (1 - 2 * (qy * qy + qz * qz)) * x + 2 * (qx * qy - qz * qw) * y + 2 * (qx * qz + qy * qw) * z,
    2 * (qx * qy + qz * qw) * x + (1 - 2 * (qx * qx + qz * qz)) * y + 2 * (qy * qz - qx * qw) * z,
    2 * (qx * qz - qy * qw) * x + 2 * (qy * qz + qx * qw) * y + (1 - 2 * (qx * qx + qy * qy)) * z,
  ];
}

export function simulate(kind: SimKind, seconds: number, o: SimOptions = {}): Sim {
  let salt = 0;
  for (const c of kind) salt = (salt * 31 + c.charCodeAt(0)) >>> 0;
  const r = rng((o.seed ?? 1) * 7919 + salt);
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(TAU * r());
  const between = (a: number, b: number) => a + (b - a) * r();
  const hz = o.hz ?? 60, noise = o.noise ?? 0.1, loose = o.loose ?? 0;
  const t0 = 1_700_000_000_000;

  // how the phone lies in the pocket (uniform random quaternion)
  const u = r(), v = r() * TAU, w = r() * TAU;
  const q = o.orientation === 'upright'
    ? [1, 0, 0, 0]
    : [Math.sqrt(1 - u) * Math.sin(v), Math.sqrt(1 - u) * Math.cos(v), Math.sqrt(u) * Math.sin(w), Math.sqrt(u) * Math.cos(w)];

  const onFoot = kind === 'walk' || kind === 'jog' || kind === 'run' || kind === 'hike' || kind === 'stairs';
  const airborne = kind === 'jog' || kind === 'run';
  // one person's habits for this outing
  // ranges are wide on purpose, and jogging overlaps running as it does in real people
  const stepHz = o.cadence && onFoot ? o.cadence / 60
    : kind === 'run' ? between(2.6, 3.2) : kind === 'jog' ? between(2.25, 2.75) : kind === 'hike' ? between(1.5, 1.85)
    : kind === 'stairs' ? between(1.4, 1.8) : between(1.55, 2.15);
  const pedalHz = o.cadence && kind === 'cycle' ? o.cadence / 60 : between(0.85, 1.65);
  const cycleHz = kind === 'cycle' ? pedalHz : stepHz / 2; // one turn of the thigh
  const lever = between(0.09, 0.25); // hip joint to pocket, metres
  const swing = (kind === 'run' ? between(31, 46) : kind === 'jog' ? between(22, 33) : kind === 'cycle' ? between(17, 28)
    : kind === 'stairs' ? between(26, 35) : between(15, 26)) * RAD;
  const swing2 = (kind === 'cycle' ? between(0, 2) : between(2, 6)) * RAD;
  const lean = (kind === 'cycle' ? between(48, 65) : kind === 'stairs' ? between(20, 28) : between(5, 12)) * RAD;
  const duty = kind === 'run' ? between(0.46, 0.62) : between(0.58, 0.74);
  const strike = (kind === 'run' ? between(8, 18) : kind === 'jog' ? between(5, 11) : kind === 'stairs' ? between(2.5, 6) : between(2.5, 7));
  const bounce = kind === 'stairs' ? between(2.2, 3.2) : between(1.6, 3);
  const otherLeg = between(0.45, 0.7); // the far foot is felt less than the near one
  const irregular = kind === 'hike' ? 0.05 : 0.022;
  const seated = kind === 'car' || kind === 'carIdle' || kind === 'motorbike' || kind === 'rocking' || kind === 'fidget' || kind === 'wag'
    || ((kind === 'bus' || kind === 'train' || kind === 'still') && r() < 0.6);
  const sit = seated ? between(70, 88) * RAD : between(0, 8) * RAD;
  const shakeHz = between(3, 6), rockHz = between(0.45, 0.85), squatHz = between(0.35, 0.6), bounceHz = between(4.2, 6.5), wagHz = between(1, 2.4);

  // filtered noise: two high-pass stages at 5 Hz then a low-pass at 20 Hz
  const roadState = [0, 1, 2, 3, 4, 5].map(() => ({ l1: 0, l2: 0, l3: 0 }));
  const road = (axis: number, dt: number, rms: number) => {
    const s = roadState[axis], k = 1 - Math.exp(-TAU * 5 * dt), k2 = 1 - Math.exp(-TAU * 20 * dt);
    const x = gauss();
    s.l1 += k * (x - s.l1);
    const h1 = x - s.l1;
    s.l2 += k * (h1 - s.l2);
    s.l3 += k2 * (h1 - s.l2 - s.l3);
    return s.l3 * rms * 1.7;
  };
  // slow random drift, for a loose phone and for people balancing
  const driftState = [0, 0, 0, 0, 0, 0];
  const drift = (i: number, dt: number, f: number) => {
    const k = 1 - Math.exp(-TAU * f * dt);
    driftState[i] += k * (gauss() * Math.sqrt(2 / k) - driftState[i]);
    return driftState[i];
  };

  const speed =
    kind === 'walk' ? stepHz * 0.72 : kind === 'jog' ? stepHz * 0.95 : kind === 'run' ? stepHz * 1.2 : kind === 'hike' ? 1.1 : kind === 'stairs' ? 0.6
    : kind === 'cycle' ? between(3.5, 7.5) : kind === 'car' ? 11 : kind === 'bus' ? 8 : kind === 'train' ? 22 : kind === 'motorbike' ? 9 : 0;
  const climbPerS = kind === 'hike' ? 9 / 60 : kind === 'stairs' ? 10 / 60 : 0;
  const speedAt = (t: number) => (kind === 'car' || kind === 'bus' ? Math.max(0, speed + 5 * Math.sin(t / 9)) : speed);

  const motion: MotionSample[] = [];
  const n = Math.floor(seconds * hz);
  let last = 0, steps = 0, moving = 0;
  let phase = r(), period = 1 / cycleHz, amp = 1, half = phase < 0.5 ? 0 : 1;
  let goUntil = between(20, 40), stopUntil = 0, go = 1; // for stops
  let bumpT = -10, bumpA = 0, nextBump = 2, ringT = -10, ringA = 0, stir = 0;
  const stopped: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const t = i / hz + (((r() - 0.5) * 2 * (o.jitterMs ?? 0)) / 1000) * (i ? 1 : 0);
    const dt = Math.max(0.001, t - last);
    last = t;
    if (o.stops && (onFoot || kind === 'cycle')) {
      if (go === 1 && t > goUntil) { go = 0; stopUntil = t + between(6, 20); stopped.push([t, stopUntil]); }
      if (go === 0 && t > stopUntil) { go = 1; goUntil = t + between(20, 40); }
    }
    // thigh angle (rad, forward positive) with its speed and acceleration; hip acceleration in the world frame
    let th = 0, dth = 0, ddth = 0, roll = 0, ax = 0, ay = 0, az = 0;
    // on a bike the legs rest for a few seconds now and then
    const coasting = kind === 'cycle' && t % 34 > 28;

    if ((onFoot || kind === 'cycle') && go === 1) {
      moving += dt;
      const turning = !coasting;
      if (turning) {
        phase += dt / period;
        if (phase >= 1) { phase -= 1; period = (1 / cycleHz) * (1 + irregular * gauss()); amp = 1 + 0.06 * gauss(); }
      }
      const a = TAU * phase, f = turning ? 1 / period : 0;
      th = lean + amp * (swing * Math.cos(a) + swing2 * Math.cos(2 * a + 1));
      dth = -TAU * f * amp * (swing * Math.sin(a) + 2 * swing2 * Math.sin(2 * a + 1));
      ddth = -((TAU * f) ** 2) * amp * (swing * Math.cos(a) + 4 * swing2 * Math.cos(2 * a + 1));
      if (onFoot) {
        const h = phase < 0.5 ? 0 : 1;
        if (h !== half) { steps++; half = h; ringT = t; ringA = strike * (h ? otherLeg : 1); }
        const near = h ? otherLeg : 1;
        const s = (phase * 2) % 1; // 0..1 through this step, 0 = foot down
        const stepT = period / 2;
        const pulse = s * stepT < 0.06 ? Math.sin((Math.PI * s * stepT) / 0.06) : 0;
        const pulseMean = (2 / Math.PI) * (0.06 / stepT);
        if (airborne) {
          // the stance leg pushes as a half sine; in flight the body is in free fall
          const push = s < duty ? ((G * Math.PI) / (2 * duty)) * Math.sin((Math.PI * s) / duty) : 0;
          az = push - G + strike * near * (pulse - pulseMean);
          ax = 2.5 * Math.sin(2 * a) - 0.3 * strike * near * pulse;
        } else {
          az = bounce * (0.85 + 0.15 * near) * Math.cos(2 * a + 0.5) + strike * near * (pulse - pulseMean);
          ax = 1.2 * Math.sin(2 * a + 1) - 0.3 * strike * near * pulse;
        }
        ay = 0.8 * Math.sin(a);
        roll = 4 * RAD * Math.sin(a + 0.7);
      } else {
        ax = road(0, dt, 0.35) + 0.25 * Math.sin(2 * a);
        ay = road(1, dt, 0.35) + 0.4 * Math.sin(a);
        az = road(2, dt, 0.5);
        roll = 3 * RAD * Math.sin(a);
      }
    } else if (onFoot) {
      th = 3 * RAD + 0.02 * drift(0, dt, 0.3);
      ax = 0.05 * drift(1, dt, 1); az = 0.05 * drift(2, dt, 1);
    } else if (kind === 'cycle') {
      // waiting at the lights, still on the saddle
      th = lean + 0.02 * drift(0, dt, 0.3);
      ax = road(0, dt, 0.04); az = road(2, dt, 0.05);
    } else if (kind === 'car' || kind === 'bus') {
      const big = kind === 'bus';
      th = sit + 0.015 * drift(0, dt, 0.5) * (seated ? 1 : 2.5);
      // braking, bends, road buzz and the springs ringing after bumps
      ax = road(0, dt, big ? 0.7 : 0.45) + 0.7 * Math.sin(TAU * 0.13 * t) - (t % 17 < 2 ? 2.5 * Math.sin((Math.PI * (t % 17)) / 2) : 0);
      ay = road(1, dt, big ? 0.7 : 0.45) + 0.8 * Math.sin(TAU * 0.27 * t + 1);
      az = road(2, dt, big ? 1.1 : 0.7) + 0.2 * Math.sin(TAU * 0.4 * t);
      if (t > nextBump) { bumpT = t; bumpA = (big ? 3.5 : 1.8) * between(0.4, 1.4); nextBump = t + between(1.5, 6.5); }
      const s = t - bumpT;
      if (s >= 0 && s < 2) az += bumpA * Math.exp(-3 * s) * Math.sin(TAU * 1.7 * s);
      // a driver's foot moving between the pedals
      if (kind === 'car' && t % 11 < 0.8) th += 4 * RAD * Math.sin((Math.PI * (t % 11)) / 0.8);
    } else if (kind === 'train') {
      th = sit + 0.015 * drift(0, dt, 0.5) * (seated ? 1 : 2.5);
      const c = (t * 1.4) % 1;
      az = road(2, dt, 0.25) + (c < 0.05 ? 3 * Math.sin((Math.PI * c) / 0.05) : 0);
      ay = road(1, dt, 0.15) + 0.6 * Math.sin(TAU * 0.6 * t);
      ax = road(0, dt, 0.15) + 0.3 * Math.sin(TAU * 0.1 * t);
    } else if (kind === 'motorbike') {
      // riding or sitting behind: the legs hold on while the engine buzzes, the road thumps and the bike leans
      th = sit + 0.02 * drift(0, dt, 0.5) + 6 * RAD * Math.sin(TAU * 0.11 * t);
      const buzz = 2.5 * Math.sin(TAU * 19 * t + 2 * Math.sin(TAU * 0.2 * t));
      if (t > nextBump) { bumpT = t; bumpA = 4 * between(0.4, 1.4); nextBump = t + between(0.8, 3.5); }
      const s = t - bumpT;
      ax = road(0, dt, 0.8) + 0.4 * buzz + 0.6 * Math.sin(TAU * 0.09 * t);
      ay = road(1, dt, 0.8) + 0.3 * buzz;
      az = road(2, dt, 1.1) + buzz + (s >= 0 && s < 2 ? bumpA * Math.exp(-3 * s) * Math.sin(TAU * 2 * s) : 0);
    } else if (kind === 'carIdle') {
      th = sit;
      ax = 0.1 * Math.sin(TAU * 23 * t) + road(0, dt, 0.05);
      ay = road(1, dt, 0.05);
      az = 0.3 * Math.sin(TAU * 24.3 * t) + road(2, dt, 0.08);
    } else if (kind === 'still') {
      th = sit + 0.01 * drift(0, dt, 0.2);
    } else if (kind === 'rocking') {
      const a = TAU * rockHz * t, A = 8 * RAD;
      th = sit + A * Math.sin(a); dth = A * TAU * rockHz * Math.cos(a); ddth = -A * (TAU * rockHz) ** 2 * Math.sin(a);
      ax = 0.5 * Math.sin(a);
    } else if (kind === 'fidget') {
      // heel bouncing under the desk, in bursts
      const on = t % 14 < 10 ? 1 : 0, a = TAU * bounceHz * t, A = 3 * RAD * on;
      th = sit + A * Math.sin(a); dth = A * TAU * bounceHz * Math.cos(a); ddth = -A * (TAU * bounceHz) ** 2 * Math.sin(a);
      az = 2.5 * on * Math.sin(a);
    } else if (kind === 'wag') {
      // knee swaying in and out: mostly a twist of the thigh
      th = sit + 3 * RAD * Math.sin(TAU * wagHz * t);
      roll = 14 * RAD * Math.sin(TAU * wagHz * t + 1);
      ay = 1.2 * Math.sin(TAU * wagHz * t);
    } else if (kind === 'squats') {
      const a = TAU * squatHz * t, A = 42 * RAD;
      th = A * (1 - Math.cos(a)); dth = A * TAU * squatHz * Math.sin(a); ddth = A * (TAU * squatHz) ** 2 * Math.cos(a);
      az = -0.18 * (TAU * squatHz) ** 2 * Math.cos(a);
    }

    // specific force at the pocket, world frame: hip + turning of the thigh - gravity
    const s = Math.sin(th), c = Math.cos(th);
    const fx = ax + lever * (ddth * c - dth * dth * s);
    const fy = ay;
    const fz = az + lever * (ddth * s + dth * dth * c) + G;
    // into the thigh frame (x forward, y out to the side, z up the thigh), then twist about the thigh
    let p: V3 = [fx * c + fz * s, fy, -fx * s + fz * c];
    const cr = Math.cos(roll), sr = Math.sin(roll);
    p = [p[0] * cr - p[1] * sr, p[0] * sr + p[1] * cr, p[2]];

    if (kind === 'shake') {
      // held in a hand and shaken hard, not in a pocket
      const a = Math.sin(TAU * shakeHz * t), tip = 0.7 * Math.sin(TAU * 0.7 * t);
      p = [17 * a + G * Math.sin(tip), 9 * Math.sin(TAU * shakeHz * t + 1), 14 * a + G * Math.cos(tip)];
    }
    // how hard the body is moving right now: a baggy pocket only swings when the person does
    stir += (1 - Math.exp(-dt / 0.6)) * (Math.min(1, (Math.hypot(fx, fy, fz - G) + 2 * Math.abs(dth)) / 2.5) - stir);
    if (loose) {
      // baggy pocket: the phone wobbles, and rattles after every foot strike
      const k = loose * 9 * RAD * stir;
      const wx = k * drift(3, dt, 2.5), wy = k * drift(4, dt, 2.5), wz = k * drift(5, dt, 2.5);
      p = [p[0] - wz * p[1] + wy * p[2], p[1] + wz * p[0] - wx * p[2], p[2] - wy * p[0] + wx * p[1]];
      const since = t - ringT;
      if (since >= 0 && since < 0.25) {
        const ring = loose * ringA * 0.5 * Math.exp(-since / 0.06) * Math.sin(TAU * 11 * since);
        p = [p[0] + ring, p[1] + 0.6 * ring, p[2] + 0.4 * ring];
      }
      const rattle = 0.5 * loose * stir;
      p = [p[0] + road(3, dt, rattle), p[1] + road(4, dt, rattle), p[2] + road(5, dt, rattle)];
    }
    let m = rotate(q, p);
    if (o.shift) {
      // over half a second the phone turns a quarter turn
      const a = (Math.PI / 2) * Math.max(0, Math.min(1, (t - seconds / 2) / 0.5));
      m = [m[0] * Math.cos(a) - m[2] * Math.sin(a), m[1], m[0] * Math.sin(a) + m[2] * Math.cos(a)];
    }
    if (i && r() < (o.dropout ?? 0)) continue;
    motion.push({ t: t0 + t * 1000, ax: m[0] + noise * gauss(), ay: m[1] + noise * gauss(), az: m[2] + noise * gauss() });
  }

  const geo: GeoSample[] = [];
  if (o.gps !== false) {
    let east = 0, ex = 0, ey = 0;
    for (let s = 0; s < seconds; s++) {
      const sp = stopped.some(([a, b]) => s > a && s < b) || (kind === 'cycle' && s % 34 > 33) ? 0 : speedAt(s);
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
  return { motion, geo, trueSteps: onFoot ? steps : 0, moving: onFoot || kind === 'cycle' ? moving : 0 };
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
