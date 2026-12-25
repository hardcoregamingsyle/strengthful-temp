/** Drives the installed Android app through its WebView: plugins, background motion recording, camera. */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { _android } from 'playwright-core';

const sh = (c: string) => execSync(c, { encoding: 'utf8' }).trim();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const out: Record<string, unknown> = {};

// Android's WebView has no browser contexts, so it needs Playwright's Android driver
const [device] = await _android.devices();
const view = await device.webView({ pkg: 'com.strengthful.app' }, { timeout: 60000 });
const page = await view.page();
out.title = await page.title();
out.text = (await page.evaluate(() => document.body.innerText)).slice(0, 200);
out.secure = await page.evaluate(() => isSecureContext);
out.plugins = await page.evaluate(() => Object.keys((window as any).Capacitor.Plugins));

// Background recorder: start, turn the screen off, keep "walking", then read what was recorded.
await page.evaluate(() => (window as any).Capacitor.nativePromise('MotionRecorder', 'start', { gps: false }));
await wait(2500);
await page.evaluate(() => (window as any).Capacitor.nativePromise('MotionRecorder', 'drain', {}));
sh('adb shell input keyevent KEYCODE_SLEEP');
await wait(8000);
sh('adb shell input keyevent KEYCODE_WAKEUP');
sh('adb shell wm dismiss-keyguard');
await wait(1500);
const r = await page.evaluate(() => (window as any).Capacitor.nativePromise('MotionRecorder', 'drain', {}));
out.samplesWithScreenOff = Math.floor(Buffer.from(r.data, 'base64').length / 20);
out.recorderRunning = r.running;
out.notification = /com\.strengthful\.app/.test(sh('adb shell dumpsys notification --noredact | grep -A2 "pkg=com.strengthful.app" || true'));
await page.evaluate(() => (window as any).Capacitor.nativePromise('MotionRecorder', 'stop', {}));

// Camera opens inside the app shell.
out.camera = await page.evaluate(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); const t = s.getVideoTracks()[0]; const l = t.label || 'camera'; t.stop(); return l; } catch (e) { return 'failed: ' + (e as Error).message; } });
sh('adb exec-out screencap -p > phone/2-after.png');
writeFileSync('phone/result.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await device.close();
const ok = out.secure === true && (out.samplesWithScreenOff as number) > 200 && !String(out.camera).startsWith('failed');
if (!ok) { console.error('phone check failed'); process.exit(1); }
