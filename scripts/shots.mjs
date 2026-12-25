// node scripts/shots.mjs <out.png> <base> name=query[@full|@wait:ms|@w:360|@h:640|@tap:label|@scroll:px|@step:x|@check:x] ...   many screens in one browser, laid side by side in one picture
//   step:  a sign-up screen (use query "onboarding"): welcome, name, gender, sore, pain:neck, doctor, posture, pushups ...
//   check: a muscle check screen (use query "assess"): intro, a move id such as neck-test (asks the neck questions first), posture, reveal
import { chromium } from 'playwright-core';
import { mkdirSync as slotMk, rmdirSync as slotRm, statSync as slotStat } from 'node:fs';

/* several runs can be asked for at once: two at a time keep the computer usable */
let slot; slotMk('shots', { recursive: true });
for (let t = 0; !slot && t < 300; t++) {
  for (const d of ['shots/.slot0', 'shots/.slot1']) {
    try { slotMk(d); slot = d; break; } catch { try { if (Date.now() - slotStat(d).mtimeMs > 60000) slotRm(d); } catch { /* another run took it */ } }
  }
  if (!slot) await new Promise((r) => setTimeout(r, 300));
}
process.on('exit', () => { try { slotRm(slot); } catch { /* already gone */ } });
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
    const step = opt('step'), check = opt('check');
    // half-way answers, so a later sign-up screen has something to show
    if (step) await p.addInitScript((v) => sessionStorage.setItem('strengthful-onboarding', v), JSON.stringify({ step, ok13: true, name: 'Sam', sore: ['neck', 'knee'], pain: { neck: { kind: 'stiff', level: 1 }, knee: { kind: 'injury', level: 3 } }, posture: ['headForward'] }));
    await p.goto(`${base}/?dev=${q}`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    if (check) {
      await p.waitForFunction('window.app?.getState().profile', null, { timeout: 20000 });
      await p.evaluate(async (c) => {
        const profile = window.app.getState().profile;
        const E = await import('/src/engine/index.ts');
        const at = E.assessmentTests({ ...profile, neckClear: true }).findIndex((t) => t.id === c);
        localStorage.setItem('strengthful-assess', JSON.stringify({ who: profile.createdAt, phase: at < 0 ? c : 'test', at: Math.max(0, at), done: {} }));
      }, check);
      // without ?dev= the same person is kept
      await p.goto(`${base}/?noauth=1`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    }
    // a seeded person has not done the muscle check, which would cover every other screen
    if (!q.startsWith('assess')) await p.waitForFunction('window.app', null, { timeout: 20000 }).then(() => p.evaluate('window.app.setState({ assessed: true })')).catch(() => {});
    await p.waitForTimeout(+(opt('wait') ?? 3200));
    for (const o of opts.filter((x) => x.startsWith('tap:'))) { // an open sheet covers the page, so the label is looked for inside it
      const name = o.slice(4), root = (await p.locator('.sheet').count()) ? p.locator('.sheet') : p;
      await root.getByRole('button', { name }).or(root.getByRole('radio', { name })).or(root.getByRole('checkbox', { name })).or(root.getByRole('switch', { name })).first().click({ timeout: 4000 }); await p.waitForTimeout(1100); }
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
