/**
 * Everything here is measured on made-up sensor readings (src/motion/sim.ts), not on real phones.
 * The seeds (101 and up) were never used while the thresholds were being chosen.
 */
import { describe, expect, it } from 'vitest';
import { MotionEngine, Outings, QUIET_MS, simulate, type Outing, type Sim, type SimKind, type SimOptions } from '../src/motion';
import { decodeMotion, decodePressure } from '../src/motion/native';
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

/** These runs give no GPS and no air pressure, so hills read as walking; hills are tested further down. */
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

/* ------------------------------------------------- hills, from air pressure */

describe('the stored readings', () => {
  it('hands movement and air pressure out separately', () => {
    const b = Buffer.alloc(60);
    [[1000, 1.5, -2, 9.75], [1010, NaN, 1013.25, 0], [1020, 0, 0.5, 10]].forEach(([t, x, y, z], i) => {
      b.writeDoubleLE(t, i * 20);
      b.writeFloatLE(x, i * 20 + 8); b.writeFloatLE(y, i * 20 + 12); b.writeFloatLE(z, i * 20 + 16);
    });
    expect(decodeMotion(b.toString('base64'))).toEqual([{ t: 1000, ax: 1.5, ay: -2, az: 9.75 }, { t: 1020, ax: 0, ay: 0.5, az: 10 }]);
    expect(decodePressure(b.toString('base64'))).toEqual([{ t: 1010, hPa: 1013.25 }]);
  });
});

interface Part { kind: SimKind; sec: number; /** metres gained over the part, evenly */ rise?: number }
interface Air {
  /** hPa of noise on each reading; 0.03 is a good sensor, 0.12 is about a metre */
  noise?: number;
  /** hPa a minute the weather takes off the pressure, which reads as climbing */
  falling?: number;
  /** now and then the phone is squeezed and reads 3 hPa high for two seconds */
  squeeze?: boolean;
  /** share of readings lost */
  lost?: number;
  /** ms the readings arrive behind the movement */
  late?: number;
  none?: boolean;
}

const pressureAt = (metres: number) => 1013.25 * (1 - metres / 44330) ** (1 / 0.1903);

/** Movement and one pressure reading a second, as the phone records them. */
function journey(parts: Part[], o: Air = {}, seed = 101) {
  const { all, end } = day(parts.map((p) => [p.kind, p.sec] as [SimKind, number]), seed);
  const air: { t: number; hPa: number }[] = [];
  let x = seed;
  const random = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  let t = 0, height = 100, part = 0, into = 0, squeezed = 0;
  for (; part < parts.length && !o.none; t++) {
    height += (parts[part].rise ?? 0) / parts[part].sec;
    if (o.squeeze && random() < 0.02) squeezed = 2;
    const hPa = pressureAt(height) - ((o.falling ?? 0) * t) / 60 + (o.noise ?? 0.03) * normal() + (squeezed-- > 0 ? 3 : 0);
    if (random() >= (o.lost ?? 0)) air.push({ t: DAY + t * 1000 + 500, hPa });
    if (++into >= parts[part].sec) { part++; into = 0; }
  }
  return { motion: all, air, end, late: o.late ?? 0 };
}

/** Plays it into the app's side, with the store's rule that no stretch of time is banked twice. */
function travel(j: ReturnType<typeof journey>, got: Outing[] = []) {
  const o = new Outings(170, (x) => { if (!got.some((g) => x.startedAt < g.endedAt && x.endedAt > g.startedAt)) got.push(x); });
  const labels: MotionLabel[] = [];
  let a = 0, sec = 0;
  for (const m of j.motion) {
    for (; a < j.air.length && j.air[a].t + j.late <= m.t; a++) o.pressure(j.air[a].t, j.air[a].hPa);
    o.push(m);
    if (m.t - DAY >= (sec + 1) * 1000) { sec++; labels.push(o.engine.live().label); }
  }
  o.tick(j.end + QUIET_MS + 1000);
  return { got, o, labels };
}

const share = (labels: MotionLabel[], l: MotionLabel) => labels.filter((x) => x === l).length / (labels.length || 1);
const told = (got: Outing[]) => got.map((g) => `${g.kind} ${g.activeSec}s up ${g.climbM}m`).join(', ');

describe('telling a hill walk by air pressure', { timeout: 240_000 }, () => {
  const hill: Part[] = [{ kind: 'walk', sec: 480, rise: 72 }];
  const AIRS: [string, Air][] = [['clean', {}], ['noisy sensor', { noise: 0.12 }], ['squeezed phone', { squeeze: true }], ['half lost', { lost: 0.5 }], ['arrives late', { late: 6000 }]];

  it('calls a steady climb on foot a hike, with a messy sensor too', () => {
    for (const [name, o] of AIRS) {
      for (const seed of [101, 102, 103]) {
        const { got, labels } = travel(journey(hill, o, seed));
        expect(got.map((g) => g.kind), `${name} ${seed}: ${told(got)}`).toEqual(['hike']);
        // it needs two minutes of climbing before it says so
        expect(share(labels.slice(180), 'hike'), `${name} ${seed}`).toBeGreaterThan(0.85);
        expect(got[0].climbM, `${name} ${seed}`).toBeGreaterThan(50);
        expect(got[0].climbM, `${name} ${seed}`).toBeLessThan(84);
      }
    }
  });

  it('keeps counting through a breather every minute', () => {
    const parts: Part[] = Array.from({ length: 8 }, () => [{ kind: 'walk', sec: 60, rise: 9 }, { kind: 'still', sec: 20 }] as Part[]).flat();
    const { got } = travel(journey(parts));
    expect(got.map((g) => g.kind), told(got)).toEqual(['hike']);
    expect(got[0].climbM, told(got)).toBeGreaterThan(50);
  });

  it('keeps a hike a hike on the way down, and through a rest at the top', () => {
    const { got } = travel(journey([{ kind: 'walk', sec: 420, rise: 60 }, { kind: 'still', sec: 90 }, { kind: 'walk', sec: 600, rise: -60 }]));
    expect(got.map((g) => g.kind), told(got)).toEqual(['hike']);
  });

  it('draws the line at about four metres a minute', () => {
    const rows: string[] = [];
    for (const perMin of [1, 2, 3, 4, 5, 8, 15, 25]) {
      const { got } = travel(journey([{ kind: 'walk', sec: 600, rise: perMin * 10 }]));
      rows.push(`${perMin} m a minute for 10 minutes: ${told(got)}`);
      if (perMin <= 3) expect(got[0].kind, rows.at(-1)).toBe('walk');
      if (perMin >= 5) expect(got[0].kind, rows.at(-1)).toBe('hike');
    }
    console.log(rows.join('\n'));
  });

  it('stops calling it a hike once the pressure readings stop', () => {
    for (const seed of [101, 102]) {
      const j = journey([{ kind: 'walk', sec: 180, rise: 30 }, { kind: 'walk', sec: 600 }], {}, seed);
      const { got, labels } = travel({ ...j, air: j.air.filter((a) => a.t < DAY + 180_000) });
      expect(share(labels.slice(220), 'hike'), `${seed}`).toBe(0);
      expect(got.map((g) => g.kind), `${seed}: ${told(got)}`).toEqual(['walk']);
    }
  });

  it('does not add two short climbs together across a ride', () => {
    for (const seed of [101, 102]) {
      const { got, labels } = travel(journey([{ kind: 'walk', sec: 100, rise: 17 }, { kind: 'cycle', sec: 600 }, { kind: 'walk', sec: 90, rise: 14 }], {}, seed));
      expect(share(labels, 'hike'), `${seed}: ${told(got)}`).toBe(0);
      expect(got.map((g) => g.kind), `${seed}: ${told(got)}`).toEqual(['walk', 'cycle', 'walk']);
    }
  });

  it('is not turned into a hike by going up and down stairs all morning', () => {
    const parts: Part[] = Array.from({ length: 8 }, () => [{ kind: 'walk', sec: 60 }, { kind: 'stairs', sec: 60, rise: 10 }, { kind: 'walk', sec: 90 }, { kind: 'stairs', sec: 55, rise: -10 }] as Part[]).flat();
    for (const seed of [101, 102]) {
      const { got } = travel(journey(parts, {}, seed));
      expect(got.map((g) => g.kind), `${seed}: ${told(got)}`).toEqual(['walk']);
      expect(got[0].climbM, told(got)).toBeGreaterThan(50);
    }
  });

  it('needs the barometer: without one a hill is a walk', () => {
    const { got } = travel(journey(hill, { none: true }));
    expect(got.map((g) => [g.kind, g.climbM])).toEqual([['walk', 0]]);
  });

  it('is not fooled by a flat walk, the weather, a lift or a staircase', () => {
    const flat = (sec: number): Part => ({ kind: 'walk', sec });
    const lift = (rise: number, mps: number): Part => ({ kind: 'still', sec: Math.round(rise / mps) + 2, rise });
    const cases: [string, Part[], Air][] = [
      ['flat', [flat(600)], {}],
      ['flat, noisy sensor', [flat(600)], { noise: 0.15 }],
      ['flat, squeezed phone', [flat(600)], { squeeze: true, noise: 0.12 }],
      ['bad weather', [flat(900)], { falling: 0.05 }],
      ['a storm', [flat(900)], { falling: 0.2 }],
      ['slow lift', [flat(200), lift(30, 0.6), flat(200)], {}],
      ['lift', [flat(200), lift(40, 1.5), flat(200)], {}],
      ['fast lift', [flat(200), lift(120, 4), flat(200)], {}],
      ['lift up twice', [flat(150), lift(30, 1), flat(100), lift(30, 1), flat(150)], {}],
      ['lift down', [flat(200), lift(-40, 1), flat(200)], {}],
      ['one floor in a lift, straight out', [flat(200), lift(12, 2), flat(200)], {}],
      ['one flight of stairs', [flat(200), { kind: 'stairs', sec: 20, rise: 3.5 }, flat(200)], {}],
      ['four floors of stairs', [flat(200), { kind: 'stairs', sec: 55, rise: 13 }, flat(200)], {}],
    ];
    const rows: string[] = [];
    for (const [name, parts, o] of cases) {
      for (const seed of [101, 102]) {
        const { got } = travel(journey(parts, o, seed));
        rows.push(`${name} ${seed}: ${told(got)}`);
        expect(got.map((g) => g.kind), rows.at(-1)).toEqual(['walk']);
        // only the stairs are real climbing
        expect(got[0].climbM, rows.at(-1)).toBeLessThanOrEqual(name.includes('stairs') ? 16 : name === 'a storm' ? 35 : 6);
      }
    }
    console.log(rows.join('\n'));
  });

  it('adds nothing for driving up a hill, and a ride uphill is a ride', () => {
    for (const kind of ['car', 'bus', 'motorbike', 'train'] as const) {
      const { got } = travel(journey([{ kind, sec: 600, rise: 300 }, { kind: 'walk', sec: 240 }]));
      expect(got.map((g) => g.kind), `${kind}: ${told(got)}`).toEqual(['walk']);
      expect(got[0].climbM, kind).toBeLessThanOrEqual(6);
    }
    const bike = travel(journey([{ kind: 'cycle', sec: 600, rise: 150 }])).got;
    expect(bike.map((g) => g.kind), told(bike)).toEqual(['cycle']);
    expect(bike[0].climbM).toBeGreaterThan(100);
  });
});

/* ------------------------------------------------- one kind after another */

describe('splitting when the way of moving changes', { timeout: 240_000 }, () => {
  const go = (parts: [SimKind, number][], seed = 101) => travel(journey(parts.map(([kind, sec]) => ({ kind, sec })), { none: true }, seed)).got;

  it('keeps walk, ride and walk apart without any pause between them', () => {
    for (const seed of [101, 102, 103, 104]) {
      const got = go([['walk', 180], ['cycle', 240], ['walk', 180]], seed);
      expect(got.map((g) => g.kind), `${seed}: ${told(got)}`).toEqual(['walk', 'cycle', 'walk']);
      expect(got[0].activeSec).toBeGreaterThan(160);
      expect(got[1].activeSec).toBeGreaterThan(190);
      expect(got[2].activeSec).toBeGreaterThan(155);
      expect(got.reduce((n, g) => n + g.activeSec, 0)).toBeLessThan(605);
      expect(got[0].endedAt).toBeLessThan(got[1].startedAt);
      expect(got[1].endedAt).toBeLessThan(got[2].startedAt);
      expect(got[1].steps).toBeLessThan(20);
    }
  });

  it('keeps the walks apart from a ride on which you keep getting off to push', () => {
    const ride = Array.from({ length: 6 }, () => [['cycle', 55], ['walk', 10]] as [SimKind, number][]).flat();
    for (const seed of [101, 102, 103, 104]) {
      const got = go([['walk', 200], ...ride, ['walk', 200]], seed);
      expect(got.map((g) => g.kind), `${seed}: ${told(got)}`).toEqual(['walk', 'cycle', 'walk']);
      expect(got[0].activeSec, told(got)).toBeLessThan(215);
      expect(got[1].activeSec, told(got)).toBeGreaterThan(330);
    }
  });

  it('splits after a change that lasts, and not after one that does not', () => {
    const cases: [string, [SimKind, number][], string[]][] = [
      ['80 s on a bike', [['walk', 200], ['cycle', 80], ['walk', 200]], ['walk', 'cycle', 'walk']],
      ['bike unlocked and locked', [['walk', 200], ['still', 45], ['cycle', 200], ['still', 45], ['walk', 200]], ['walk', 'cycle', 'walk']],
      ['walk then run', [['walk', 200], ['run', 200]], ['walk', 'run']],
      ['run then walk home', [['jog', 240], ['walk', 240]], ['jog', 'walk']],
      ['40 s on a bike', [['walk', 200], ['cycle', 40], ['walk', 200]], ['walk']],
      ['40 s dash', [['walk', 200], ['run', 40], ['walk', 200]], ['walk']],
      ['half a minute to the bike', [['walk', 30], ['cycle', 240]], ['cycle']],
      ['off the bike for the last 40 s', [['cycle', 240], ['walk', 40]], ['cycle']],
      ['a lift in a car', [['walk', 200], ['car', 90], ['walk', 200]], ['walk']],
      ['jog and run are one', [['jog', 200], ['run', 200], ['jog', 200]], ['run|jog']],
      ['one minute run, minute and a half walk', [['walk', 120], ['run', 60], ['walk', 90], ['run', 60], ['walk', 90], ['run', 60], ['walk', 120]], ['walk']],
    ];
    for (const [name, parts, kinds] of cases) {
      for (const seed of [101, 102, 103]) {
        const got = go(parts, seed);
        const say = `${name} ${seed}: ${told(got)}`;
        expect(got.length, say).toBe(kinds.length);
        got.forEach((g, i) => expect(kinds[i].split('|'), say).toContain(g.kind));
      }
    }
  });

  it('never cuts one kind of movement into pieces, however messy the readings', () => {
    const cases: [SimKind, number | undefined][] = [['walk', undefined], ['walk', 135], ['jog', 140], ['run', undefined], ['cycle', 55], ['stairs', undefined]];
    for (const [kind, cadence] of cases) {
      for (const [name, o] of CONDITIONS) {
        const sim = simulate(kind, 240, { gps: false, ...o, cadence, seed: 102 });
        const got: Outing[] = [];
        collect(sim.motion, sim.motion[sim.motion.length - 1].t + QUIET_MS + 1000, got);
        expect(got.length, `${kind} ${cadence ?? ''} ${name}: ${told(got)}`).toBe(1);
      }
    }
  });

  it('loses nothing and doubles nothing when the app is closed around a change and reads again', () => {
    const j = journey([{ kind: 'walk', sec: 200 }, { kind: 'cycle', sec: 260 }, { kind: 'walk', sec: 150 }], { none: true });
    const whole = travel(j).got;
    for (let cut = 190; cut <= 560; cut += 23) {
      const got: Outing[] = [];
      const first = new Outings(170, (x) => got.push(x));
      for (const m of j.motion) { if (m.t > DAY + cut * 1000) break; first.push(m); }
      // the phone keeps whole files of about a minute, so reading starts at or before the safe point
      const from = DAY + Math.floor((first.safeUntil() - DAY) / 59_000) * 59_000;
      travel({ ...j, motion: j.motion.filter((m) => m.t >= from) }, got);
      const say = `closed at ${cut} s: ${told(got)}`;
      expect(got.map((g) => g.kind), say).toEqual(['walk', 'cycle', 'walk']);
      got.forEach((g, i) => expect(Math.abs(g.activeSec - whole[i].activeSec), say).toBeLessThanOrEqual(12));
    }
  });
});
