import { describe, expect, it } from 'vitest';
import { MotionEngine, simulate, type Sim, type SimKind } from '../src/motion';
import type { MotionLabel } from '../src/types';

function run(sim: Sim) {
  const e = new MotionEngine({ heightCm: 170 });
  const labels: MotionLabel[] = [];
  let j = 0, prev = '', sec = 0;
  for (const m of sim.motion) {
    while (j < sim.geo.length && sim.geo[j].t <= m.t) e.pushGeo(sim.geo[j++]);
    e.pushMotion(m);
    const s = Math.floor((m.t - sim.motion[0].t) / 1000);
    if (s !== sec && s >= 7) { sec = s; const l = e.live(); labels.push(l.label); prev = l.label; }
  }
  return { e, labels, live: e.live(), prev, end: sim.motion[sim.motion.length - 1].t };
}

const OK: Record<SimKind, MotionLabel[]> = {
  walk: ['walk'], run: ['run'], cycle: ['cycle'], hike: ['hike'], stairs: ['walk', 'hike'],
  car: ['vehicle'], carIdle: ['still', 'vehicle'], bus: ['vehicle'], train: ['vehicle'],
  shake: ['shake', 'vehicle'], rocking: ['still', 'shake', 'unsure', 'vehicle'], still: ['still'],
};
const REJECT: SimKind[] = ['car', 'carIdle', 'bus', 'train', 'shake', 'rocking', 'still'];
const NOISE = [0.1, 0.4, 0.8];
const SEEDS = [1, 2, 3];

describe('motion', { timeout: 60000 }, () => {
  it('confusion matrix over kinds, noise, orientation, uneven sampling, dropout', () => {
    const rows: string[] = [];
    const acc = NOISE.map(() => ({ ok: 0, n: 0 }));
    const worstReject: Record<string, number> = {};
    for (const kind of Object.keys(OK) as SimKind[]) {
      for (const gps of [true, false]) {
        if (!gps && kind === 'cycle') continue; // cycling needs speed
        const count: Record<string, number> = {};
        NOISE.forEach((noise, ni) => {
          for (const seed of SEEDS) {
            const secs = kind === 'hike' || kind === 'stairs' ? 90 : 45;
            const r = run(simulate(kind, secs, { noise, seed, gps, hz: 55 + seed * 15, jitterMs: 4, dropout: 0.1 }));
            // hike needs 30 s of altitude history before it can be told from a walk
            const expected = kind === 'hike' && !gps ? ['walk'] : OK[kind];
            r.labels.forEach((l, i) => {
              count[l] = (count[l] ?? 0) + 1;
              if (kind === 'hike' && gps && i < 28) return;
              acc[ni].n++;
              if (expected.includes(l)) acc[ni].ok++;
            });
            if (REJECT.includes(kind)) {
              const share = r.live.activeSec / secs;
              worstReject[kind] = Math.max(worstReject[kind] ?? 0, share);
            }
          }
        });
        const total = Object.values(count).reduce((a, b) => a + b, 0);
        rows.push(`${kind.padEnd(8)} ${gps ? 'gps ' : 'nogps'} ` + Object.entries(count).map(([k, v]) => `${k} ${((100 * v) / total).toFixed(1)}%`).join(', '));
      }
    }
    const pct = acc.map((a) => (100 * a.ok) / a.n);
    console.log(rows.join('\n'));
    console.log('window accuracy by noise', NOISE, pct.map((p) => p.toFixed(1)));
    console.log('worst accepted share', worstReject);
    expect(pct[0]).toBeGreaterThanOrEqual(95);
    expect(pct[1]).toBeGreaterThanOrEqual(88);
    expect(pct[2]).toBeGreaterThanOrEqual(88);
    for (const v of Object.values(worstReject)) expect(v).toBeLessThan(0.05);
  });

  it('counts steps within 4 percent', () => {
    const out: string[] = [];
    let worst = 0;
    for (const kind of ['walk', 'run', 'hike'] as const) {
      for (const noise of NOISE) for (const seed of SEEDS) for (const orientation of ['random', 'pocket'] as const) {
        const sim = simulate(kind, 90, { noise, seed, orientation, jitterMs: 4, dropout: 0.1 });
        const got = run(sim).live.steps;
        const err = Math.abs(got - sim.trueSteps) / sim.trueSteps;
        worst = Math.max(worst, err);
        if (err > 0.03) out.push(`${kind} n${noise} s${seed} ${orientation}: ${got}/${sim.trueSteps}`);
      }
    }
    console.log('worst step error', (worst * 100).toFixed(2) + '%', out.join(' | '));
    expect(worst).toBeLessThanOrEqual(0.04);
  });

  it('distance, logs, gait and train safety', () => {
    for (const gps of [true, false]) {
      const sim = simulate('walk', 180, { gps, cadence: 110 });
      const r = run(sim);
      const log = r.e.finish(r.end)!;
      const truth = sim.trueSteps * 0.72;
      console.log('walk gps', gps, 'distance', log.distanceM, 'truth about', Math.round(truth), r.e.gait());
      expect(log.kind).toBe('walk');
      expect(Math.abs(log.distanceM - truth) / truth).toBeLessThan(0.15);
    }
    const walk = simulate('walk', 60, { gps: false });
    const train = simulate('train', 60);
    const inTrain = run({ ...walk, geo: train.geo });
    console.log('walking in a train: distance', inTrain.live.distanceM, 'active', inTrain.live.activeSec);
    expect(inTrain.live.distanceM).toBeLessThan(80);
    const car = run(simulate('car', 120));
    expect(car.e.finish(car.end)).toBeNull();
    expect(car.live.steps).toBe(0);
    const rock = run(simulate('rocking', 120));
    expect(rock.live.steps).toBe(0);
    const c = run(simulate('cycle', 120));
    console.log('cycle distance', Math.round(c.live.distanceM), c.e.finish(c.end)?.kind);
  });
});
