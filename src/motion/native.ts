/** The bridge to the Android background recorder (MotionPlugin.java). */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { GeoSample, MotionSample } from '../types';

export interface RecorderStatus {
  enabled: boolean;
  running: boolean;
  /** false while it waits for the phone to move */
  sampling: boolean;
  sensor: boolean;
  /** the phone can feel air pressure, so it can tell a hill walk from a flat one */
  barometer: boolean;
  notifications: boolean;
}

/** A place in the stored readings: which file, and how many records into it. */
export interface Cursor { seq: number; off: number }

export interface Recorder {
  start(): Promise<RecorderStatus>;
  stop(o: { wipe: boolean }): Promise<void>;
  status(): Promise<RecorderStatus>;
  requestNotifications(): Promise<{ notifications: boolean }>;
  /** Reads from a place. `file` is where the data came from; `seq` and `off` are where to read next. */
  drain(o: Cursor): Promise<Cursor & { data: string; file: number; more: boolean }>;
  /** Throws away the files before `seq`. */
  ack(o: { seq: number }): Promise<void>;
}

let plugin: Recorder | null = null;

/**
 * The Android recorder, or null in a browser. Not async on purpose: awaiting a Capacitor plugin object
 * makes JavaScript treat it as a promise, which never settles.
 */
export function recorder(): Recorder | null {
  if (Capacitor.getPlatform() !== 'android') return null;
  return (plugin ??= registerPlugin<Recorder>('MotionRecorder'));
}

const view = (b64: string) => { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new DataView(b.buffer); };

/** Air pressure at one moment, hPa. */
export interface PressureSample { t: number; hPa: number }

/**
 * The stored readings are 20 bytes each: time as a double, then x, y, z as floats. They are movement,
 * except where x is not a number: then y is the air pressure in hPa.
 */
function records(b64: string): MotionSample[] {
  const v = view(b64), out: MotionSample[] = [];
  for (let i = 0; i + 20 <= v.byteLength; i += 20) out.push({ t: v.getFloat64(i, true), ax: v.getFloat32(i + 8, true), ay: v.getFloat32(i + 12, true), az: v.getFloat32(i + 16, true) });
  return out;
}

export const decodeMotion = (b64: string): MotionSample[] => records(b64).filter((r) => !Number.isNaN(r.ax));

export const decodePressure = (b64: string): PressureSample[] => records(b64).filter((r) => Number.isNaN(r.ax)).map((r) => ({ t: r.t, hPa: r.ay }));

/** 48 bytes a fix: time, latitude, longitude, speed, altitude, accuracy as doubles. NaN means unknown. */
export function decodeGeo(b64: string): GeoSample[] {
  const v = view(b64), out: GeoSample[] = [];
  const num = (x: number) => (Number.isNaN(x) ? null : x);
  for (let i = 0; i + 48 <= v.byteLength; i += 48) {
    out.push({ t: v.getFloat64(i, true), lat: v.getFloat64(i + 8, true), lon: v.getFloat64(i + 16, true), speed: num(v.getFloat64(i + 24, true)), alt: num(v.getFloat64(i + 32, true)), acc: v.getFloat64(i + 40, true) });
  }
  return out;
}
