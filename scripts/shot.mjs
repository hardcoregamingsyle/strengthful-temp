// node scripts/shot.mjs <out.png> <url> [width] [height] [waitMs] [full]
import { chromium } from 'playwright-core';
const [out, url, w = 390, h = 844, wait = 1800, full] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
p.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text().slice(0, 300)));
p.on('pageerror', (e) => console.log('page error:', e.message.slice(0, 400)));
await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
await p.waitForTimeout(+wait);
await p.screenshot({ path: out, fullPage: full === 'full' });
await b.close();
