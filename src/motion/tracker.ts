/** Browser glue. The only file here that touches the DOM. */
import type { LiveMotion, MoveLog } from '../types';
import { MotionEngine, type GaitReport } from './engine';
import { nativeRecorder } from './native';

type PermissionedMotion = { requestPermission?: () => Promise<'granted' | 'denied' | 'default'> };

/** Call from a tap handler: iOS only shows the prompt then. */
export async function requestMotionPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return 'unsupported';
  const ev = window.DeviceMotionEvent as unknown as PermissionedMotion;
  if (!ev.requestPermission) return 'granted';
  try {
    return (await ev.requestPermission()) === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export class MotionTracker {
  private engine: MotionEngine;
  private gps: boolean;
  private timer: ReturnType<typeof setInterval> | null = null;
  private watch: number | null = null;
  private lock: { release(): Promise<void> } | null = null;
  private running = false;
  private paused = false;
  private ms = 0;
  private since = 0;
  private native: Awaited<ReturnType<typeof nativeRecorder>> = null;
  private collecting = false;

  constructor(o: { heightCm: number | null; gps: boolean }) {
    this.engine = new MotionEngine({ heightCm: o.heightCm });
    this.gps = o.gps;
  }

  get seconds(): number {
    return Math.floor((this.ms + (this.running && !this.paused ? Date.now() - this.since : 0)) / 1000);
  }

  private onMotion = (e: DeviceMotionEvent): void => {
    const a = e.accelerationIncludingGravity;
    if (this.paused || !a || a.x === null || a.y === null || a.z === null) return;
    this.engine.pushMotion({ t: Date.now(), ax: a.x, ay: a.y, az: a.z });
  };

  private onVisible = (): void => {
    if (this.running && document.visibilityState === 'visible') void this.acquireLock();
  };

  private async acquireLock(): Promise<void> {
    try {
      const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      this.lock = (await wl?.request('screen')) ?? null;
    } catch {
      this.lock = null; // not fatal, the screen may just sleep
    }
  }

  async start(onLive: (l: LiveMotion, wave: number[]) => void): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.since = Date.now();
    document.addEventListener('visibilitychange', this.onVisible);
    // On Android the app's own service records in the background, so a phone in a pocket keeps counting.
    this.native = await nativeRecorder(this.gps);
    if (!this.native) window.addEventListener('devicemotion', this.onMotion);
    if (!this.native && this.gps && 'geolocation' in navigator) {
      this.watch = navigator.geolocation.watchPosition(
        (p) => {
          if (this.paused) return;
          const c = p.coords;
          this.engine.pushGeo({ t: p.timestamp, lat: c.latitude, lon: c.longitude, speed: c.speed, alt: c.altitude, acc: c.accuracy });
        },
        () => { /* no GPS: the engine falls back to steps */ },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
      );
    }
    this.timer = setInterval(() => {
      if (this.native) void this.collect();
      if (!this.paused) onLive(this.engine.live(), this.engine.wave());
    }, this.native ? 300 : 200);
    await this.acquireLock();
  }

  /** Pull whatever the background service recorded since last time. */
  private async collect(): Promise<void> {
    if (!this.native || this.collecting) return;
    this.collecting = true;
    try {
      const { motion, geo } = await this.native.drain();
      if (!this.paused) {
        let g = 0;
        for (const m of motion) {
          while (g < geo.length && geo[g].t <= m.t) this.engine.pushGeo(geo[g++]);
          this.engine.pushMotion(m);
        }
        while (g < geo.length) this.engine.pushGeo(geo[g++]);
      }
    } finally { this.collecting = false; }
  }

  /** Call before stop() so the last seconds are not lost. */
  async flush(): Promise<void> { await this.collect(); }

  pause(): void {
    if (!this.running || this.paused) return;
    this.ms += Date.now() - this.since;
    this.paused = true;
  }

  resume(): void {
    if (!this.running || !this.paused) return;
    this.since = Date.now();
    this.paused = false;
  }

  stop(): { log: Omit<MoveLog, 'id' | 'xp'> | null; gait: GaitReport | null } {
    if (this.running && !this.paused) this.ms += Date.now() - this.since;
    this.running = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', this.onMotion);
      document.removeEventListener('visibilitychange', this.onVisible);
    }
    if (this.watch !== null) navigator.geolocation.clearWatch(this.watch);
    if (this.timer !== null) clearInterval(this.timer);
    this.watch = null;
    this.timer = null;
    void this.native?.stop();
    void this.lock?.release().catch(() => {});
    this.lock = null;
    return { log: this.engine.finish(Date.now()), gait: this.engine.gait() };
  }
}
