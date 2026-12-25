// node scripts/icons.mjs   renders the app icon from the same statue the app shows (needs the dev server on 5173)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
setTimeout(() => { console.log('time is up'); process.exit(1); }, 50000);
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300)));
await p.goto('http://localhost:5173/lab.html?p=stand&w=1&h=1', { waitUntil: 'commit' });
const out = await p.evaluate(async () => {
  const { Stage } = await import('/src/ui/stage/stage.ts');
  const c = document.createElement('canvas'), s = new Stage(c); await s.ready; s.resize(1024, 1024); s.setTier('white');
  const shot = (rect) => s.picture({ pose: 'flex', yaw: 16, pitch: 0, rect }, 1024, 1024, 'white');
  const paint = async (rect, bg, size, round) => {
    const st = await shot(rect), o = document.createElement('canvas'); o.width = o.height = size; const g = o.getContext('2d');
    if (round) { g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, 7); g.clip(); }
    if (bg) { const r = g.createRadialGradient(size * 0.5, size * 0.36, 0, size * 0.5, size * 0.4, size * 0.75); r.addColorStop(0, '#F6825C'); r.addColorStop(1, '#E4532A'); g.fillStyle = r; g.fillRect(0, 0, size, size); }
    g.imageSmoothingQuality = 'high'; g.drawImage(st, 0, 0, size, size); return o.toDataURL('image/png');
  };
  const full = [-0.4, 0.13, 1.4, 1.98], safe = [-0.05, 0.27, 1.05, 1.42], r = {};
  r['public/icons/icon-192.png'] = await paint(full, 1, 192); r['public/icons/icon-512.png'] = await paint(full, 1, 512); r['public/icons/maskable-512.png'] = await paint(safe, 1, 512);
  for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const m = `android/app/src/main/res/mipmap-${d}/`;
    r[m + 'ic_launcher.png'] = await paint(full, 1, 48 * k); r[m + 'ic_launcher_round.png'] = await paint(full, 1, 48 * k, 1); r[m + 'ic_launcher_foreground.png'] = await paint(safe, 0, 108 * k);
  }
  /* notification icon: the outline only */
  const st = await shot([-0.4, 0.06, 1.4, 1.9]), o = document.createElement('canvas'); o.width = o.height = 72; const g = o.getContext('2d'); g.drawImage(st, 0, 0, 72, 72); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, 72, 72);
  r['android/app/src/main/res/drawable-xxhdpi/ic_stat_plate.png'] = o.toDataURL('image/png');
  return r;
});
for (const [f, d] of Object.entries(out)) { mkdirSync(f.slice(0, f.lastIndexOf('/')), { recursive: true }); writeFileSync(f, Buffer.from(d.split(',')[1], 'base64')); }
console.log(Object.keys(out).length, 'icons'); process.exit(0);
