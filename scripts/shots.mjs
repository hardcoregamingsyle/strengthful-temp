// node scripts/shots.mjs <outDir> <base> name=query[@full] ...   several screens in one browser, in parallel
import { chromium } from 'playwright-core';
const [dir, base, ...jobs] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
await Promise.all(jobs.map(async (j) => {
  const [name, rest] = [j.slice(0, j.indexOf('=')), j.slice(j.indexOf('=') + 1)];
  const [q, full] = rest.split('@');
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 });
  p.on('console', (m) => m.type() === 'error' && console.log(name, 'console:', m.text().slice(0, 260)));
  p.on('pageerror', (e) => console.log(name, 'page error:', e.message.slice(0, 300)));
  try { await p.goto(`${base}/?dev=${q}`, { waitUntil: 'domcontentloaded', timeout: 25000 }); await p.waitForTimeout(3500); await p.screenshot({ path: `${dir}/${name}.png`, fullPage: full === 'full' }); }
  catch (e) { console.log(name, 'failed', e.message.slice(0, 200)); }
}));
await b.close();
