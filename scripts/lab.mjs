// node scripts/lab.mjs <out.png> <query> [width] [height]
import { chromium } from 'playwright-core';
const [out, q, w = '1200', h = '800'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 600))); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900)));
await p.goto(`http://localhost:5173/lab.html?${q}`); await p.waitForFunction('window.done', null, { timeout: 30000 }).catch((e) => console.log(String(e).slice(0, 120)));
await p.waitForTimeout(150); await p.screenshot({ path: out }); await b.close(); process.exit(0);
