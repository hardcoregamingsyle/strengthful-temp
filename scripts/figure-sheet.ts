/** npx tsx scripts/figure-sheet.ts [out.html] [filter] : contact sheet of every animation, plus a PNG screenshot. */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright-core';
import type { AnimKey } from '../src/types';
import { ANIMS, poseAt } from '../src/ui/figure/anims';
import { floorParts, parts, viewBoxOf, type Part } from '../src/ui/figure/draw';
import { BodyMap } from '../src/ui/figure/BodyMap';

const out = resolve(process.argv[2] ?? join(tmpdir(), 'figure-sheet.html'));
const filter = process.argv[3] ?? '';
const png = out.replace(/\.html?$/, '') + '.png';

const path = (p: Part) =>
  `<path d="${p.d}" style="fill:${p.fill};stroke:${p.stroke ?? 'none'}" stroke-width="${p.sw ?? 0.007}" opacity="${p.opacity ?? 1}"/>`;

const svg = (k: AnimKey, ph: number) => {
  const b = viewBoxOf(k);
  return `<svg viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="200" height="170" stroke-linejoin="round">${[...floorParts(b), ...parts(k, poseAt(k, ph))].map(path).join('')}</svg>`;
};

let body = '';
if (filter === 'body') {
  const values = { chest: 0.9, shoulders: 0.6, biceps: 0.3, abs: 0.75, quads: 0.5, lats: 0.8, glutes: 0.4, hamstrings: 1, heart: 0.7, calves: 0.2, upperBack: 0.6, triceps: 0.5 };
  for (const mode of ['strength', 'fatigue'] as const)
    for (const view of ['front', 'back'] as const)
      body += `<div class="map">${renderToStaticMarkup(createElement(BodyMap, { values, view, mode, labels: true }))}</div>`;
} else {
  const keys = (Object.keys(ANIMS) as AnimKey[]).filter((k) => !filter || filter.split(',').includes(k));
  body = keys.map((k) => `<div class="c"><b>${k}</b><div>${[0, 0.33, 0.6].map((p) => svg(k, p)).join('')}</div></div>`).join('');
}
writeFileSync(out, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#14161A;color:#eee;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:4px;width:1216px}
.c{background:#1E2127;border-radius:6px;padding:2px;width:600px}.c>div{display:flex}.map{width:300px}</style>${body}`);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1216, height: 400 } });
await page.goto(pathToFileURL(out).href);
const height: number = await page.evaluate('document.body.scrollHeight');
if (!filter && height > 1800) {
  // Split tall sheets into pages so each PNG stays readable.
  for (let i = 0, y = 0; y < height; i++, y += 1580) {
    await page.screenshot({ path: png.replace('.png', `-${i}.png`), fullPage: true, clip: { x: 0, y, width: 1216, height: Math.min(1580, height - y) } });
    console.log(png.replace('.png', `-${i}.png`));
  }
} else {
  await page.screenshot({ path: png, fullPage: true });
  console.log(png);
}
// browser.close() can hang with system Chrome on Windows, so do not wait on it for ever.
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
