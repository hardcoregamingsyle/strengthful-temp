/**
 * End-to-end camera test: draws the demo athlete doing real reps in a room, feeds that to Chrome as a webcam,
 * and checks that the pose model plus our coach count the same number of reps.
 * npx tsx scripts/camera-check.ts <base url> <out dir> <exercise id> [reps] [seconds per rep]
 * A head lift (neck-lift, use 8 seconds a rep) gets one loop more: the coach asks for a practice lift first.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { EX } from '../src/data/exercises';
import { poseAt } from '../src/ui/figure/anims';
import { parts, viewBoxOf } from '../src/ui/figure/draw';

const [base, out, id = 'pushup', repsArg = '5', secArg = '2.6'] = process.argv.slice(2);
const e = EX[id], reps = +repsArg, sec = +secArg, FPS = 30; // Chrome plays an .mjpeg camera file at 30 frames a second, so anything else changes the speed of the reps
mkdirSync(out, { recursive: true });
// Chrome does not look for its webcam file in our folder, so it needs the whole path
const folder = resolve(out);
const css: Record<string, string> = { '--fig-skin': '#c68d66', '--fig-skin-far': '#a87450', '--fig-kit': '#c9373d', '--fig-kit-far': '#a52b31', '--fig-short': '#2c3340', '--fig-shoe': '#e9e7e0', '--fig-prop': '#7b7f86', '--fig-hair': '#2a1c14' };
const box = viewBoxOf(e.anim);
const pad = 0.3, w = Math.max(box.w + pad * 2, (box.h + pad * 2) * 4 / 3), h = w * 3 / 4;
const x0 = box.x + box.w / 2 - w / 2, y0 = box.y + box.h + 0.16 - h;
const svg = (ph: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="${x0} ${y0} ${w} ${h}" stroke-linejoin="round">
<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#cfd3d6"/><rect x="${x0}" y="${box.y + box.h - 0.06}" width="${w}" height="1" fill="#8f7358"/>
${parts(e.anim, poseAt(e.anim, ph)).map((p) => `<path d="${p.d}" style="fill:${p.fill};stroke:${p.stroke ?? 'none'}" stroke-width="${p.sw ?? 0.007}" opacity="${p.opacity ?? 1}"/>`).join('')}</svg>`;

const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...(process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=d3d11'])];
const LEAD = +(process.env.LEAD ?? 22); // seconds of standing still while the model loads and counts 3-2-1 (about 12 s on a test machine)
const b0 = await chromium.launch({ channel: 'chrome' });
const p0 = await b0.newPage({ viewport: { width: 640, height: 480 } });
await p0.setContent(`<style>:root{${Object.entries(css).map(([k, v]) => `${k}:${v}`).join(';')}}body{margin:0}</style><div id=a></div>`);
const N = Math.round(sec * FPS), one: Buffer[] = [];
for (let i = 0; i < N; i++) { await p0.evaluate((s) => { document.getElementById('a')!.innerHTML = s; }, svg(i / N)); one.push(await p0.screenshot({ type: 'jpeg', quality: 88 })); }
writeFileSync(`${out}/${id}-frame.jpg`, one[N >> 1]);
await b0.close();
// time to load and get ready, then the reps, then stillness
const still = Array.from({ length: FPS * LEAD }, () => one[0]);
const loops = reps + (e.camera?.detector === 'necklift' ? 1 : 0);
const film = Buffer.concat([...still, ...Array.from({ length: loops }, () => one).flat(), ...Array.from({ length: FPS * 30 }, () => one[0])]);
const file = `${folder}/${id}.mjpeg`; writeFileSync(file, film);

const b = await chromium.launch({ channel: 'chrome', args: [...args, `--use-file-for-fake-video-capture=${file}`] });
const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.on('pageerror', (x) => console.log('page error', x.message.slice(0, 200)));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 200)));
await page.goto(`${base}/?dev=single&ex=${id}&n=${reps + 30}`);
// a seeded test person has not done the first-run fitness check, which would cover the workout
await page.waitForFunction(() => (window as { app?: unknown }).app, null, { timeout: 15000 });
await page.evaluate(() => (window as unknown as { app: { setState(s: object): void } }).app.setState({ assessed: true }));
await page.getByRole('button', { name: /camera/i }).first().click({ timeout: 15000 });
const go = page.getByRole('button', { name: /^(start|go)/i });
if (await go.count().catch(() => 0)) await go.first().click({ timeout: 1500 }).catch(() => {});
let max = 0, first = 0; const t0 = Date.now();
const cues = new Set<string>(), timeline: string[] = [];
let second = -1, deepest = -1; // one entry per second: state/deepest depth seen
while (Date.now() - t0 < (LEAD + loops * sec + 7) * 1000) {
  const s = await page.evaluate(() => ({ depth: Number(document.querySelector('.wk-meter')?.getAttribute('aria-valuenow') ?? -1), go: document.querySelector('.cast.pop.center')?.textContent ?? '', n: document.querySelector('.wk-giant')?.textContent ?? '', cue: document.querySelector('[aria-live=polite] .cast')?.textContent ?? '', all: document.body.innerText.slice(0, 90) })).catch(() => ({ depth: -1, go: '', n: '', cue: '', all: '' }));
  const n = parseInt(s.n) || 0; if (s.cue) cues.add(s.cue);
  const at = Math.floor((Date.now() - t0) / 1000); deepest = Math.max(deepest, s.depth);
  if (at !== second) { timeline.push(`${at}:${s.depth < 0 ? 'load' : s.go ? 'go' + s.go : n}/${deepest}`); second = at; deepest = -1; }
  if (n > max) { max = n; if (!first) first = Date.now(); if (n === 2) await page.screenshot({ path: `${out}/${id}-live.png` }); }
  if (/how did that feel|how was/i.test(s.all)) break;
  await page.waitForTimeout(250);
}
await page.screenshot({ path: `${out}/${id}-end.png` });
await b.close();
console.log('timeline ' + timeline.join(' '));
console.log(JSON.stringify({ exercise: id, trueReps: reps, counted: max, cues: [...cues].slice(0, 10) }));
process.exit(Math.abs(max - reps) <= 1 ? 0 : 1);
