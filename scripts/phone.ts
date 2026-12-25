/** Drives the installed Android app through its WebView: plugins, the automatic motion recorder, camera. */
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

// Automatic recorder: it records, sleeps when told the phone is still, and wakes to record with the screen off.
// An emulator never reports significant motion, so `debug` (test builds only) stands in for it.
const recorder = (method: string, options: object = {}) => page.evaluate(([m, o]) => (window as any).Capacitor.nativePromise('MotionRecorder', m, o), [method, options] as const);
/**
 * Reads everything stored from a place on: how many movement samples and air pressure readings (x is not a
 * number), over how long, and where to read next.
 */
async function readFrom(at: { seq: number; off: number }) {
  let n = 0, air = 0, hPa = 0, from = Infinity, to = -Infinity;
  for (;;) {
    const d = await recorder('drain', at);
    const bytes = Buffer.from(d.data, 'base64');
    for (let i = 0; i + 20 <= bytes.length; i += 20) {
      if (Number.isNaN(bytes.readFloatLE(i + 8))) { air++; hPa = bytes.readFloatLE(i + 12); continue; }
      n++;
      const t = bytes.readDoubleLE(i);
      from = Math.min(from, t);
      to = Math.max(to, t);
    }
    at = { seq: d.seq, off: d.off };
    if (!d.more) return { at, n, air, hPa, seconds: n ? (to - from) / 1000 : 0 };
  }
}
// an emulator has an air pressure sensor; give it something to say
try { sh('adb emu sensor set pressure 1013.25'); } catch { /* a real phone */ }
await recorder('start');
await wait(7000);
const on = await readFrom({ seq: 0, off: 0 });
out.samplesWithScreenOn = on.n;
// the sensor is read twice as fast as that and averaged: no more than 50 a second may be stored
out.storedPerSecond = Math.round(on.n / Math.max(1, on.seconds));

await recorder('debug', { action: 'sleep' });
await wait(2500);
const settled = await readFrom(on.at);
await wait(3000);
const asleep = await readFrom(settled.at);
out.samplesWhileAsleep = asleep.n;
out.samplingWhileAsleep = (await recorder('status')).sampling;

await recorder('debug', { action: 'stay' });
sh('adb shell input keyevent KEYCODE_SLEEP');
await wait(12000);
sh('adb shell input keyevent KEYCODE_WAKEUP');
sh('adb shell wm dismiss-keyguard');
await wait(1500);
const first = await readFrom(asleep.at); // also asks the sensor for what it is still holding
await wait(1500);
const rest = await readFrom(first.at);
out.samplesWithScreenOff = first.n + rest.n;
const status = await recorder('status');
out.barometer = status.barometer;
out.pressureWithScreenOff = first.air + rest.air;
out.secondsWithScreenOff = Math.round(first.seconds + rest.seconds);
out.pressureHpa = rest.hPa || first.hPa;
out.recorderRunning = status.running;
out.notification = /com\.strengthful\.app/.test(sh('adb shell dumpsys notification --noredact | grep -A2 "pkg=com.strengthful.app" || true'));

// Files already dealt with can be thrown away, and switching off deletes the rest.
await recorder('ack', { seq: rest.at.seq });
await recorder('stop', { wipe: true });
await wait(1500);
out.afterStop = { running: (await recorder('status')).running, samples: (await readFrom({ seq: 0, off: 0 })).n };

// Camera opens inside the app shell.
out.camera = await page.evaluate(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); const t = s.getVideoTracks()[0]; const l = t.label || 'camera'; t.stop(); return l; } catch (e) { return 'failed: ' + (e as Error).message; } });
sh('adb exec-out screencap -p > phone/2-after.png');
writeFileSync('phone/result.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await device.close();
const ok = out.secure === true && (out.samplesWithScreenOn as number) > 100 && (out.storedPerSecond as number) <= 55 && (out.samplesWhileAsleep as number) < 50 && out.samplingWhileAsleep === false
  && (out.samplesWithScreenOff as number) > 300 && out.recorderRunning === true
  && (out.afterStop as { samples: number }).samples === 0 && !String(out.camera).startsWith('failed')
  // where there is a barometer: stored with the screen off too, and no more than about once a second (a slow
  // test machine records for longer, so this is measured against the movement stored over the same time)
  && (!out.barometer || ((out.pressureWithScreenOff as number) > 4 && (out.pressureWithScreenOff as number) <= (out.secondsWithScreenOff as number) * 1.5 + 4));
if (!ok) { console.error('phone check failed'); process.exit(1); }
