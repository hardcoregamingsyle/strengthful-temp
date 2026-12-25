// node scripts/shots.mjs <out.png> <base> name=query[@full|@wait:ms|@w:340|@do:js] ...   many screens in one browser, laid side by side in one picture
import { chromium } from 'playwright-core';
const [out, base, ...jobs] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const shots = [];
setTimeout(() => { console.log('time is up, saving what is there'); void finish(); }, 45000);
const one = async (j) => {
  const name = j.slice(0, j.indexOf('=')), [q, ...opts] = j.slice(j.indexOf('=') + 1).split('@'), opt = (k) => opts.find((o) => o.startsWith(k + ':'))?.slice(k.length + 1);
  const p = await b.newPage({ viewport: { width: +(opt('w') ?? 390), height: +(opt('h') ?? 844) }, deviceScaleFactor: 1 });
  p.on('console', (m) => m.type() === 'error' && console.log(name, 'console:', m.text().slice(0, 260)));
  p.on('pageerror', (e) => console.log(name, 'page error:', e.message.slice(0, 300)));
  try {
    await p.goto(`${base}/?dev=${q}`, { waitUntil: 'domcontentloaded', timeout: 25000 }); await p.waitForTimeout(+(opt('wait') ?? 3200));
    for (const o of opts.filter((x) => x.startsWith('tap:'))) { await p.getByRole('button', { name: o.slice(4) }).first().click({ timeout: 4000 }); await p.waitForTimeout(1100); }
    if (opt('scroll')) { await p.evaluate((y) => { const s = document.querySelector('.sheet') ?? document.scrollingElement; s.scrollTo(0, y); }, +opt('scroll')); await p.waitForTimeout(700); }
    shots.push({ name, i: jobs.indexOf(j), png: (await p.screenshot({ fullPage: opts.includes('full') })).toString('base64') });
  } catch (e) { console.log(name, 'failed', e.message.slice(0, 260)); }
  void p.close().catch(() => {});
};
const lanes = [...jobs]; await Promise.all(Array.from({ length: 3 }, async () => { while (lanes.length) await one(lanes.shift()); }));
await finish();
async function finish() {
  const s = await b.newPage({ viewport: { width: 1000, height: 800 } });
  await s.setContent(`<body style="margin:0;background:#777;display:inline-flex;gap:10px;padding:10px;align-items:flex-start;font:600 15px sans-serif">${shots.sort((x, y) => x.i - y.i).map((x) => `<div>${x.name}<img style="display:block" src="data:image/png;base64,${x.png}"></div>`).join('')}</body>`);
  await s.locator('body').screenshot({ path: out }); process.exit(0);
}
