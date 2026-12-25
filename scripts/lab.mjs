// node scripts/lab.mjs <out.png> <query> [width] [height]      or several pictures from one browser:
// node scripts/lab.mjs --size=1200x700 a.png "p=pushup,squat&cols=4" b.png "p=plank"
import { chromium } from 'playwright-core';
let args = process.argv.slice(2), w = 1200, h = 800;
if (args[0]?.startsWith('--size=')) [w, h] = args.shift().slice(7).split('x').map(Number);
else if (args.length > 2) { [w, h] = [+(args[2] ?? w), +(args[3] ?? h)]; args = args.slice(0, 2); }
setTimeout(() => { console.log('time is up'); process.exit(1); }, 55000);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (let i = 0; i < args.length; i += 2) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 600))); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404/.test(m.text()) && console.log(m.type(), m.text().slice(0, 900)));
  await p.goto(`http://localhost:5173/lab.html?${args[i + 1]}`, { waitUntil: 'commit' }); await p.waitForFunction('window.done', null, { timeout: 30000 }).catch((e) => console.log(String(e).slice(0, 120)));
  await p.waitForTimeout(120); await p.screenshot({ path: args[i] }); await p.close();
}
process.exit(0);
