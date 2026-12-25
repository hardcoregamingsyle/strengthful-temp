/**
 * Pretrains the coach net on SIMULATED athletes (no real user data). Effects below are assumed, not measured:
 * time of day, energy/sleep, long breaks, being cold on the first set, extra sessions the same day, noise.
 * The app then personalises the net on the user's own sets.  Run: npx tsx scripts/train-net.ts
 */
import { writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../src/engine/net-weights.json', import.meta.url));
if (!existsSync(out)) writeFileSync(out, JSON.stringify({ w: [[], []], b: [[], []] }));
const { defaultFeatures, randomNet, sgd, netOffset } = await import('../src/engine/net');

let s = 12345;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());

function sample(person: { amp: number; peak: number; en: number }) {
  const hour = 6 + rnd() * 17;
  const i = {
    now: new Date(2026, 0, 5, Math.floor(hour), Math.floor((hour % 1) * 60)).getTime(),
    daysSince: rnd() < 0.8 ? rnd() * 3 : rnd() * 30, sessionsToday: Math.floor(rnd() * rnd() * 3),
    minutes: 3 + rnd() * 40, energy: 1 + Math.floor(rnd() * 5), fatigue: rnd() * 70,
    setsToday: Math.floor(rnd() * 16), setIndex: Math.floor(rnd() * 4), gap: rnd() * 30 - 10, isHold: rnd() < 0.3,
  };
  const eff = person.amp * Math.cos(((hour - person.peak) / 24) * 2 * Math.PI)
    + person.en * (i.energy - 3)
    - Math.min(3, Math.max(0, i.daysSince - 6) * 0.15)
    - (i.setIndex === 0 && i.setsToday === 0 ? 1 : 0)
    - i.sessionsToday * 0.7 - i.setsToday * 0.08 + 0.6;
  return { x: defaultFeatures(i), y: (eff + gauss() * 2) / 10 };
}
const person = () => ({ amp: 1 + rnd() * 3, peak: 15 + rnd() * 4, en: 0.5 + rnd() * 1.5 });

const net = randomNet();
let p = person();
const N = 400000;
for (let k = 0; k < N; k++) {
  if (k % 200 === 0) p = person();
  sgd(net, sample(p), 0.02 * (1 - (0.9 * k) / N), 1e-5);
}
let a = 0, b = 0;
for (let k = 0; k < 5000; k++) {
  if (k % 100 === 0) p = person();
  const r = sample(p);
  a += Math.abs(netOffset(net, r.x) - r.y * 10);
  b += Math.abs(r.y * 10);
}
console.log(`held-out simulated sets: mean error with net ${(a / 5000).toFixed(2)}, without ${(b / 5000).toFixed(2)} ability points`);
const round = (m: number[][]) => m.map((r) => r.map((v) => Math.round(v * 1e5) / 1e5));
writeFileSync(out, JSON.stringify({ w: round(net.w), b: round(net.b) }));
