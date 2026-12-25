/**
 * Notices walking, hiking, jogging, running and cycling by itself, with no Start button.
 * Android: a background service stores the readings, and this works through them whenever the app is open.
 * Browser: listens to the motion sensor while the page is open.
 */
import { createElement, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { LiveMotion } from '../../../types';
import { Outings, type Outing } from '../../../motion/outings';
import { decodeMotion, decodePressure, recorder, type Cursor, type Recorder } from '../../../motion/native';
import { useApp } from '../../../store/store';
import { fmtTime, toast } from '../../components/kit';
import { AskSheet } from './AskSheet';

export interface Auto {
  /** 'ask': waiting for a yes. 'unavailable': nothing here feels movement. 'blocked': the phone refused. */
  status: 'off' | 'ask' | 'on' | 'unavailable' | 'blocked';
  /** what it notices at this moment, or null when nothing has arrived lately */
  live: LiveMotion | null;
  /** recent up and down movement, when it last changed, and how many new samples came with that */
  wave: number[];
  waveAt: number;
  waveNew: number;
  /** Android only: false means the quiet notification is hidden */
  notifications: boolean;
  /** Android only: false means this phone cannot feel height, so hill walks count as walks */
  barometer: boolean;
  /** working through readings recorded while the app was closed */
  catching: boolean;
}

const NAME = { walk: 'Walk', jog: 'Jog', run: 'Run', cycle: 'Ride', hike: 'Hike' };
const PREF = 'sf-auto';
const read = () => { try { return localStorage.getItem(PREF); } catch { return null; } };
const write = (on: boolean) => { try { localStorage.setItem(PREF, on ? '1' : '0'); } catch { /* private mode */ } };

let state: Auto = { status: 'off', live: null, wave: [], waveAt: 0, waveNew: 0, notifications: true, barometer: true, catching: false };
const subs = new Set<() => void>();
const set = (p: Partial<Auto>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useAuto = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

let outings: Outings | null = null;
let halt: (() => void) | null = null;
let asker: Root | null = null;
let counted: Outing[] = [];

/** Some browsers have a call that unlocks motion readings, and it only works straight from a tap. */
const canUnlock = () => typeof (window.DeviceMotionEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function';

/** Nothing arrived: is that because a tap is still needed (iOS), or because there is no sensor? */
async function lockedUp(): Promise<boolean> {
  if (!canUnlock()) return false;
  try {
    return (await navigator.permissions.query({ name: 'accelerometer' as PermissionName })).state !== 'granted';
  } catch {
    return true; // Safari does not know this name, and is the one that needs the tap
  }
}

function bank(o: Outing) {
  const before = useApp.getState().moves.length;
  useApp.getState().autoMove(o);
  if (useApp.getState().moves.length > before) counted.push(o);
}

/** One message for everything just banked. */
function tell() {
  if (!counted.length) return;
  toast(counted.length === 1 ? `${NAME[counted[0].kind]} counted, ${fmtTime(counted[0].activeSec)}` : `${counted.length} outings counted`);
  counted = [];
}

function show(fresh: number) {
  if (!outings) return;
  const recent = Date.now() - outings.newest < 20_000;
  if (recent) set({ live: outings.engine.live(), wave: outings.engine.wave(), waveAt: performance.now(), waveNew: fresh });
  else if (state.live) set({ live: null, wave: [], waveNew: 0 });
}

const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

function runNative(r: Recorder): () => void {
  let at: Cursor = { seq: 0, off: 0 }, busy = false, over = false;
  /** the newest reading seen in each stored file */
  let files: { seq: number; end: number }[] = [];
  const pump = async () => {
    if (busy || over || document.visibilityState !== 'visible') return;
    busy = true;
    try {
      let fresh = 0, since = performance.now();
      const began = since;
      for (;;) {
        const d = await r.drain(at);
        const motion = decodeMotion(d.data), air = decodePressure(d.data);
        // air pressure is given in step with the movement it belongs to
        let a = 0;
        const airUpTo = (t: number) => { for (; a < air.length && air[a].t <= t; a++) outings!.pressure(air[a].t, air[a].hPa); };
        for (const m of motion) {
          if (over) return;
          airUpTo(m.t);
          outings!.push(m);
          // a long backlog is worked through a little at a time, so the screen stays smooth
          if (performance.now() - since > 12) { await breathe(); since = performance.now(); }
        }
        if (over) return;
        airUpTo(Infinity);
        if (motion.length) {
          const end = motion[motion.length - 1].t, last = files[files.length - 1];
          if (last?.seq === d.file) last.end = end; else files.push({ seq: d.file, end });
        }
        at = { seq: d.seq, off: d.off };
        fresh += motion.length;
        if (!d.more) break;
        if (!state.catching && performance.now() - began > 600) set({ catching: true });
      }
      // everything stored has been read, so the wall clock may now end an outing
      outings!.tick(Date.now());
      show(Math.min(fresh, 100));
      tell();
      const safe = outings!.safeUntil();
      let gone = -1;
      while (files.length > 1 && files[0].end < safe) gone = files.shift()!.seq;
      if (gone >= 0) await r.ack({ seq: gone + 1 });
    } catch {
      /* the next round tries again */
    } finally {
      busy = false;
      if (state.catching) set({ catching: false });
    }
  };
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    void r.status().then((s) => {
      set({ notifications: s.notifications, barometer: s.barometer });
      // Android can kill the recorder while the app waits in the background
      if (!s.running && !over) void r.start().catch(() => {});
    }).catch(() => {});
    void pump();
  };
  r.start()
    .then((s) => { if (!over) set({ notifications: s.notifications, barometer: s.barometer, status: s.sensor ? 'on' : 'unavailable' }); })
    .catch(() => { if (!over) set({ status: 'blocked' }); })
    .finally(wake);
  const timer = setInterval(() => void pump(), 2000);
  document.addEventListener('visibilitychange', wake);
  return () => { over = true; clearInterval(timer); document.removeEventListener('visibilitychange', wake); };
}

function runWeb(): () => void {
  let fresh = 0, shown = 0, heard = false, over = false;
  const on = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;
    if (!heard) { heard = true; if (state.status !== 'on') set({ status: 'on' }); }
    const t = Date.now();
    outings!.push({ t, ax: a.x, ay: a.y, az: a.z });
    fresh++;
    if (t - shown >= 200) { shown = t; show(fresh); tell(); fresh = 0; }
  };
  const tick = () => { outings!.tick(Date.now()); show(0); tell(); };
  const leave = () => { outings!.close(); tell(); };
  addEventListener('devicemotion', on);
  addEventListener('pagehide', leave);
  const timer = setInterval(tick, 5000);
  // desktops have the event and never send a reading
  const silent = setTimeout(() => {
    if (heard || document.visibilityState !== 'visible') return;
    void lockedUp().then((locked) => { if (!heard && !over) set({ status: locked ? 'ask' : 'unavailable' }); });
  }, 2500);
  return () => { over = true; clearInterval(timer); clearTimeout(silent); removeEventListener('devicemotion', on); removeEventListener('pagehide', leave); };
}

function unask() {
  const root = asker;
  asker = null;
  // not while React is still handling the tap inside the sheet
  if (root) setTimeout(() => root.unmount(), 0);
}

function ask() {
  if (asker) return;
  const host = document.body.appendChild(document.createElement('div'));
  asker = createRoot(host);
  asker.render(createElement(AskSheet, { onAnswer: (yes: boolean) => void setAuto(yes) }));
}

const newOutings = () => new Outings(useApp.getState().profile?.heightCm ?? null, bank);

/** Puts the saved choice into effect. */
function apply() {
  halt?.();
  halt = null;
  unask();
  const pref = read(), r = recorder();
  if (pref === '0') { set({ status: 'off', live: null, wave: [] }); return; }
  if (r) {
    // on unless switched off, but the first time only after saying what it does
    if (pref === null) { set({ status: 'ask' }); ask(); return; }
    set({ status: 'on' });
    // the recorder is read again from its oldest file, so start counting afresh: old readings behind
    // newer ones would look like the clock being set back, and cut an outing short
    outings = newOutings();
    halt = runNative(r);
  } else if (!('DeviceMotionEvent' in window)) set({ status: 'unavailable' });
  else { set({ status: 'on' }); halt = runWeb(); }
}

/** The switch. Call it straight from a tap: that is when a phone may ask for permission. */
export async function setAuto(on: boolean): Promise<void> {
  write(on);
  const r = recorder();
  if (!on) {
    halt?.();
    halt = null;
    unask();
    outings?.close();
    tell();
    set({ status: 'off', live: null, wave: [], catching: false });
    // off means off: nothing more is recorded and what was stored is deleted
    await r?.stop({ wipe: true }).catch(() => {});
    return;
  }
  if (r) {
    unask();
    // a "no" is fine: it still counts, only the notification stays hidden
    const got = await r.requestNotifications().catch(() => ({ notifications: false }));
    set({ notifications: got.notifications });
  } else if ('DeviceMotionEvent' in window && canUnlock()) {
    const ev = window.DeviceMotionEvent as unknown as { requestPermission(): Promise<string> };
    const answer = await ev.requestPermission().catch(() => 'denied');
    if (answer !== 'granted') { halt?.(); halt = null; set({ status: 'blocked', live: null }); return; }
  }
  apply();
}

/** Starts watching; returns a stop function. Safe to call again. */
export function startAuto(): () => void {
  if (!outings) {
    outings = newOutings();
    apply();
  }
  return () => {
    halt?.();
    halt = null;
    unask();
    outings = null;
    set({ live: null, wave: [] });
    // the profile is gone (everything was reset): stop, delete the readings, and ask the next person afresh
    if (!useApp.getState().profile) {
      try { localStorage.removeItem(PREF); } catch { /* private mode */ }
      void recorder()?.stop({ wipe: true }).catch(() => {});
    }
  };
}
