/**
 * Everything here is measured on made-up sensor readings (src/motion/sim.ts), not on real phones.
 * The seeds (101 and up) were never used while the thresholds were being chosen.
 */
import { describe, expect, it } from 'vitest';
import { MotionEngine, Outings, QUIET_MS, simulate, type Outing, type Sim, type SimKind, type SimOptions } from '../src/motion';
import type { MotionLabel, MotionSample } from '../src/types';

const DAY = 1.7e12;

function run(sim: Sim) {
  const e = new MotionEngine({ heightCm: 170 });
  const labels: MotionLabel[] = [];
  let j = 0, sec = 0;
  for (const m of sim.motion) {
    while (j < sim.geo.length && sim.geo[j].t <= m.t) e.pushGeo(sim.geo[j++]);
    e.pushMotion(m);
    const s = Math.floor((m.t - sim.motion[0].t) / 1000);
    if (s !== sec && s >= 9) { sec = s; labels.push(e.live().label); }
  }
  return { e, labels, live: e.live() };
}

/** The phone records no GPS in automatic mode, so hills read as walking. */
const MOVES: Partial<Record<SimKind, MotionLabel[]>> = { walk: ['walk'], jog: ['jog'], run: ['run'], cycle: ['cycle'], stairs: ['walk'], hike: ['walk'] };
const CHEATS: SimKind[] = ['car', 'carIdle', 'bus', 'train', 'motorbike', 'shake', 'rocking', 'fidget', 'wag', 'squats', 'still'];
const CONDITIONS: [string, SimOptions][] = [
  ['clean', {}],
  ['noisy', { noise: 0.5 }],
  ['very noisy', { noise: 0.8 }],
  ['loose pocket', { loose: 0.6 }],
  ['baggy and noisy', { loose: 1, noise: 0.3 }],
  ['uneven sampling', { hz: 40, jitterMs: 6, dropout: 0.15 }],
  ['stop and start', { stops: true }],
  ['phone slips', { shift: true }],
  ['upright', { orientation: 'upright' }],
];
const SEEDS = [101, 102, 103];
const SECONDS = 60;

describe('noticing what you are doing, without GPS', { timeout: 240_000 }, () => {
  it('tells walk, jog, run and cycle apart and counts no cheat, in every condition', () => {
    const rows: string[] = [];
    const right: Record<string, number> = {}, counted: Record<string, number> = {};
    const cheated: Record<string, number> = {};
    for (const [name, o] of CONDITIONS) {
      for (const kind of [...Object.keys(MOVES), ...CHEATS] as SimKind[]) {
        const count: Record<string, number> = {};
        let share = 0, ok = 0, n = 0;
        for (const seed of SEEDS) {
          const sim = simulate(kind, SECONDS, { gps: false, ...o, seed });
          const r = run(sim);
          share += r.live.activeSec / (sim.moving || SECONDS) / SEEDS.length;
          for (const l of r.labels) {
            count[l] = (count[l] ?? 0) + 1;
            // standing still during a stop is right
            if (o.stops && l === 'still') continue;
            n++;
            if (MOVES[kind]?.includes(l)) ok++;
          }
        }
        const total = Object.values(count).reduce((a, b) => a + b, 0);
        rows.push(`${name.padEnd(16)} ${kind.padEnd(8)} counted ${share.toFixed(2)}  ` + Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / total)}%`).join(', '));
        if (MOVES[kind]) { right[`${kind}, ${name}`] = ok / (n || 1); counted[`${kind}, ${name}`] = share; }
        else cheated[`${kind}, ${name}`] = share;
      }
    }
    console.log(rows.join('\n'));
    for (const [k, v] of Object.entries(right)) {
      const running = k.startsWith('run,');
      expect(v, `share of seconds named right: ${k}`).toBeGreaterThanOrEqual(running ? 0.75 : 0.85);
    }
    for (const [k, v] of Object.entries(counted)) expect(v, `share of moving time counted: ${k}`).toBeGreaterThanOrEqual(0.75);
    for (const [k, v] of Object.entries(cheated)) expect(v, `share of cheating time counted: ${k}`).toBeLessThanOrEqual(0.08);
  });

  it('counts steps within 8 percent', () => {
    const worst: Record<string, number> = {};
    for (const kind of ['walk', 'jog', 'run'] as const) {
      for (const [name, o] of CONDITIONS) {
        if (o.stops) continue; // each restart costs a few seconds, measured above
        for (const seed of SEEDS) {
          const sim = simulate(kind, 90, { gps: false, ...o, seed });
          const err = Math.abs(run(sim).live.steps - sim.trueSteps) / sim.trueSteps;
          worst[`${kind}, ${name}`] = Math.max(worst[`${kind}, ${name}`] ?? 0, err);
        }
      }
    }
    console.log('worst step error', Object.entries(worst).map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`).join(' | '));
    expect(Math.max(...Object.values(worst))).toBeLessThanOrEqual(0.08);
  });

  it('copes with unusual paces', () => {
    const cases: [SimKind, number, MotionLabel[]][] = [['walk', 80, ['walk']], ['walk', 135, ['walk']], ['jog', 140, ['jog']], ['run', 200, ['run']], ['run', 230, ['run', 'walk']], ['cycle', 55, ['cycle']], ['cycle', 115, ['cycle']]];
    for (const [kind, cadence, ok] of cases) {
      const labels = SEEDS.flatMap((seed) => run(simulate(kind, SECONDS, { gps: false, cadence, seed })).labels);
      const share = labels.filter((l) => ok.includes(l)).length / labels.length;
      console.log(`${kind} at ${cadence} a minute: ${Math.round(share * 100)}% right`);
      expect(share, `${kind} at ${cadence}`).toBeGreaterThanOrEqual(0.8);
    }
  });

  // each of these seeds was once badly wrong
  it('counts easy rides and soft footsteps, and does not count a step twice', () => {
    for (const [seed, cadence] of [[4079, undefined], [4108, undefined], [5005, 50], [5016, 50]] as const) {
      const sim = simulate('cycle', 60, { gps: false, seed, cadence });
      expect(run(sim).live.activeSec / sim.moving, `easy ride ${seed}`).toBeGreaterThan(0.75);
    }
    const soft = simulate('walk', 60, { gps: false, seed: 7072 });
    expect(run(soft).live.activeSec / soft.moving, 'soft walker').toBeGreaterThan(0.75);
    for (const [kind, seed, loose] of [['stairs', 6012, 0], ['walk', 6044, 1]] as const) {
      const sim = simulate(kind, 90, { gps: false, seed, loose, noise: loose ? 0.3 : 0.1 });
      expect(run(sim).live.steps, `${kind} ${seed} steps`).toBeLessThan(1.08 * sim.trueSteps);
    }
  });

  it('is not fooled by a phone waved in the hand', () => {
    const base = simulate('still', 60, { gps: false });
    const wave = (f: (t: number) => [number, number, number]) => ({ ...base, motion: base.motion.map((m) => { const [ax, ay, az] = f((m.t - base.motion[0].t) / 1000); return { t: m.t, ax, ay, az }; }) });
    for (const hz of [0.8, 1.2, 1.8, 2.5]) {
      const swing = run(wave((t) => { const a = 0.5 * Math.sin(2 * Math.PI * hz * t); return [9.81 * Math.sin(a), 0, 9.81 * Math.cos(a)]; }));
      const pump = run(wave((t) => [0, 0, 9.81 + 4 * Math.sin(2 * Math.PI * hz * t)]));
      expect(swing.live.activeSec, `swung at ${hz} Hz`).toBeLessThan(5);
      expect(pump.live.activeSec, `pumped at ${hz} Hz`).toBeLessThan(5);
    }
  });

  it('still measures distance, and climb rides are not believed, when GPS readings are given', () => {
    for (const gps of [true, false]) {
      const sim = simulate('walk', 180, { gps, cadence: 110, seed: 101 });
      const log = run(sim).e.finish()!;
      const truth = sim.trueSteps * 0.72;
      console.log('walk, gps', gps, 'distance', log.distanceM, 'truth about', Math.round(truth));
      expect(log.kind).toBe('walk');
      expect(Math.abs(log.distanceM - truth) / truth).toBeLessThan(0.2);
    }
    const inTrain = run({ ...simulate('walk', 60, { gps: false }), geo: simulate('train', 60).geo });
    expect(inTrain.live.distanceM).toBeLessThan(80);
  });
});

/** Strings simulations together on one clock. */
function day(parts: [SimKind, number][], seed = 101) {
  const all: MotionSample[] = [];
  let t = DAY;
  parts.forEach(([kind, sec], i) => {
    const s = simulate(kind, sec, { seed: seed + i, gps: false });
    for (const m of s.motion) all.push({ ...m, t: t + (m.t - s.motion[0].t) });
    t += sec * 1000;
  });
  return { all, end: t };
}

function collect(samples: MotionSample[], now?: number, got: Outing[] = []) {
  const o = new Outings(170, (x) => got.push(x));
  for (const m of samples) o.push(m);
  if (now !== undefined) o.tick(now);
  return { o, got };
}

describe('splitting a day into outings', { timeout: 120_000 }, () => {
  const busy = day([['walk', 180], ['still', 240], ['bus', 180], ['run', 120], ['still', 200], ['walk', 30], ['still', 200], ['cycle', 240]]);

  it('keeps the walk, the run and the ride, and drops the bus and a half minute stroll', () => {
    const t0 = performance.now();
    const { got } = collect(busy.all, busy.end + QUIET_MS + 1000);
    console.log(`${busy.all.length} readings worked through in ${Math.round(performance.now() - t0)} ms`);
    expect(got.map((g) => g.kind)).toEqual(['walk', 'run', 'cycle']);
    expect(got[0].activeSec).toBeGreaterThan(160);
    expect(got[1].activeSec).toBeGreaterThan(100);
    expect(got[2].activeSec).toBeGreaterThan(200);
    expect(got[0].endedAt).toBeLessThan(got[1].startedAt);
    expect(got[1].endedAt).toBeLessThan(got[2].startedAt);
    // the bus ride before the run is not held against the run for longer than the ride lasted
    expect(got[1].rejectedSec).toBeLessThanOrEqual(5);
    expect(got[0].usedGps).toBe(false);
  });

  it('keeps one outing through a short stop', () => {
    const d = day([['walk', 100], ['still', 80], ['walk', 100]]);
    const { got } = collect(d.all, d.end + QUIET_MS + 1000);
    expect(got).toHaveLength(1);
    expect(got[0].activeSec).toBeGreaterThan(180);
    expect(got[0].activeSec).toBeLessThan(215);
  });

  it('ends an outing by the clock when the recorder has gone to sleep', () => {
    const d = day([['walk', 120]]);
    const { o, got } = collect(d.all, d.end + 60_000);
    expect(got).toHaveLength(0);
    o.tick(d.end + QUIET_MS + 1000);
    expect(got).toHaveLength(1);
    o.tick(d.end + 3 * QUIET_MS);
    expect(got).toHaveLength(1);
  });

  it('gives the same outings when a restarted app reads again from the safe point', () => {
    const d = day([['walk', 150], ['still', 200], ['walk', 90]]);
    // the app is closed part way through the second walk
    const cut = d.all.findIndex((m) => m.t > DAY + 400_000);
    const first = collect(d.all.slice(0, cut));
    expect(first.got).toHaveLength(1);
    const safe = first.o.safeUntil();
    expect(safe).toBeGreaterThan(first.got[0].endedAt);
    const again = collect(d.all.filter((m) => m.t >= safe), d.end + QUIET_MS + 1000);
    const whole = collect(d.all, d.end + QUIET_MS + 1000);
    expect(again.got).toHaveLength(1);
    expect(Math.abs(again.got[0].activeSec - whole.got[1].activeSec)).toBeLessThanOrEqual(8);
    expect(again.got[0].startedAt).toBeGreaterThan(first.got[0].endedAt);
  });

  it('survives repeats, late readings, broken numbers and a clock set back', () => {
    const d = day([['walk', 120]]);
    const messy: MotionSample[] = [];
    d.all.forEach((m, i) => {
      messy.push(m);
      if (i % 50 === 0) messy.push(m, { ...m, t: m.t - 300 }, { t: NaN, ax: 1, ay: 1, az: 1 }, { t: m.t + 1, ax: NaN, ay: 0, az: 0 });
    });
    const { got } = collect(messy, d.end + QUIET_MS + 1000);
    expect(got).toHaveLength(1);
    const back = d.all.map((m) => ({ ...m, t: m.t - 3_600_000 }));
    const both = collect([...d.all, ...back], d.end + QUIET_MS + 1000);
    expect(both.got).toHaveLength(2);
  });

  it('finds nothing in a commute', () => {
    const d = day([['bus', 300], ['train', 200], ['car', 300], ['fidget', 200]]);
    expect(collect(d.all, d.end + QUIET_MS + 1000).got).toHaveLength(0);
  });
});
