import { Capacitor, registerPlugin } from '@capacitor/core';
import type { GeoSample, MotionSample } from '../types';

interface Raw { running: boolean; data: string; geo: string }
interface RecorderPlugin { start(o: { gps: boolean }): Promise<{ gps: boolean }>; drain(): Promise<Raw>; stop(): Promise<void> }
export interface Recorder { drain(): Promise<{ motion: MotionSample[]; geo: GeoSample[] }>; stop(): Promise<void> }

const view = (b64: string) => { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new DataView(b.buffer); };

/** 20 bytes a sample: time as a double, then x, y, z as floats. */
export function decodeMotion(b64: string): MotionSample[] {
  const v = view(b64), out: MotionSample[] = [];
  for (let i = 0; i + 20 <= v.byteLength; i += 20) out.push({ t: v.getFloat64(i, true), ax: v.getFloat32(i + 8, true), ay: v.getFloat32(i + 12, true), az: v.getFloat32(i + 16, true) });
  return out;
}

/** 48 bytes a fix: time, latitude, longitude, speed, altitude, accuracy as doubles. NaN means unknown. */
export function decodeGeo(b64: string): GeoSample[] {
  const v = view(b64), out: GeoSample[] = [];
  const num = (x: number) => (Number.isNaN(x) ? null : x);
  for (let i = 0; i + 48 <= v.byteLength; i += 48) {
    out.push({ t: v.getFloat64(i, true), lat: v.getFloat64(i + 8, true), lon: v.getFloat64(i + 16, true), speed: num(v.getFloat64(i + 24, true)), alt: num(v.getFloat64(i + 32, true)), acc: v.getFloat64(i + 40, true) });
  }
  return out;
}

/** The Android background recorder (MotionService.java), or null in a browser. */
export async function nativeRecorder(gps: boolean): Promise<Recorder | null> {
  if (Capacitor.getPlatform() !== 'android') return null;
  try {
    const p = registerPlugin<RecorderPlugin>('MotionRecorder');
    await p.start({ gps });
    return {
      drain: async () => { const r = await p.drain(); return { motion: decodeMotion(r.data), geo: decodeGeo(r.geo) }; },
      stop: () => p.stop().catch(() => {}),
    };
  } catch { return null; }
}
