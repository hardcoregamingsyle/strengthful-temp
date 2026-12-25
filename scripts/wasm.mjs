// Copies the pose detector runtime next to the app so the camera coach needs no CDN.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
const from = 'node_modules/@mediapipe/tasks-vision/wasm';
mkdirSync('public/wasm', { recursive: true });
mkdirSync('public/models', { recursive: true });
for (const f of readdirSync(from)) if (f.startsWith('vision_wasm') && !f.includes('nosimd')) copyFileSync(`${from}/${f}`, `public/wasm/${f}`);
console.log('pose runtime ready');
