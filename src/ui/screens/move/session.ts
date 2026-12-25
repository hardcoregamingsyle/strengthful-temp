/** The outing lives outside React, so leaving the screen (Android back, say) never loses it. */
import { useSyncExternalStore } from 'react';
import type { LiveMotion, MotionLabel, MoveLog } from '../../../types';
import { MotionTracker, requestMotionPermission, simulate, replay, type GaitReport, type SimKind } from '../../../motion';
import { say } from '../../fx/voice';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';

export interface Outing {
  phase: 'idle' | 'starting' | 'live' | 'done' | 'denied' | 'nosensor';
  sample: SimKind | null;
  live: LiveMotion | null;
  wave: number[];
  /** when the wave last changed, and how many new samples arrived with it */
  waveAt: number;
  waveNew: number;
  paused: boolean;
  log: Omit<MoveLog, 'id' | 'xp'> | null;
  gait: GaitReport | null;
}

const IDLE: Outing = { phase: 'idle', sample: null, live: null, wave: [], waveAt: 0, waveNew: 0, paused: false, log: null, gait: null };
let state = IDLE;
const subs = new Set<() => void>();
const set = (p: Partial<Outing>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useOuting = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

let tracker: MotionTracker | null = null;
let sim: ReturnType<typeof replay> | null = null;
let probe: (() => void) | null = null;
let lastLabel: MotionLabel | null = null;

const SPEED = 4;
const SIM_SECONDS = 90;

function onLive(live: LiveMotion, wave: number[]) {
  const l = live.label;
  if (l !== lastLabel) {
    const bad = l === 'vehicle' || l === 'shake';
    const was = lastLabel === 'vehicle' || lastLabel === 'shake';
    if (bad && !was) { say(l === 'vehicle' ? 'Looks like a vehicle. Clock paused.' : 'Clock paused.', { force: true }); buzz('medium'); }
    else if (was && !bad && l !== 'still' && l !== 'unsure') { say('Back on the clock.', { force: true }); buzz('success'); }
    lastLabel = l;
  }
  set({ live, wave, waveAt: performance.now(), waveNew: state.sample ? 10 * SPEED : 10 });
}

export async function start(o: { heightCm: number | null; gps: boolean }) {
  if (state.phase === 'starting' || state.phase === 'live') return;
  set({ ...IDLE, phase: 'starting' });
  const perm = await requestMotionPermission();
  if (perm !== 'granted') { set({ phase: perm === 'denied' ? 'denied' : 'nosensor' }); return; }
  // Desktops say "granted" and then never send a reading, so wait for a real one before starting.
  const has = await new Promise<boolean>((done) => {
    const end = (v: boolean) => { clearTimeout(t); removeEventListener('devicemotion', on); probe = null; done(v); };
    const on = (e: DeviceMotionEvent) => { if (e.accelerationIncludingGravity?.x != null) end(true); };
    const t = setTimeout(() => end(false), 2000);
    probe = () => end(false);
    addEventListener('devicemotion', on);
  });
  if ((state as Outing).phase !== 'starting') return;
  if (!has) { set({ phase: 'nosensor' }); return; }
  lastLabel = null;
  tracker = new MotionTracker(o);
  set({ phase: 'live' });
  sfx('go'); buzz('heavy'); say('Tracking. Put the phone away and move.', { force: true });
  await tracker.start(onLive);
}

export function startSample(kind: SimKind, heightCm: number | null) {
  dispose();
  lastLabel = null;
  set({ ...IDLE, phase: 'live', sample: kind });
  sfx('go');
  let ticks = 0;
  const total = Math.ceil((SIM_SECONDS * 1000) / (200 * SPEED));
  sim = replay(simulate(kind, SIM_SECONDS, { seed: 3 }), (l, w) => {
    onLive(l, w);
    if (++ticks >= total) setTimeout(stop, 0);
  }, SPEED, { heightCm });
}

export function pause() { tracker?.pause(); set({ paused: true, waveNew: 0 }); say('Paused.', { force: true }); }
export function resume() { tracker?.resume(); set({ paused: false }); say('Go.', { force: true }); }

export async function stop() {
  if (state.phase !== 'live') return;
  await tracker?.flush();
  if (state.phase !== 'live') return;
  let log: Outing['log'] = null, gait: GaitReport | null = null;
  if (tracker) ({ log, gait } = tracker.stop());
  else if (sim) {
    sim.stop();
    log = sim.engine.finish(state.live ? Date.now() : 0);
    gait = sim.engine.gait();
  }
  tracker = null; sim = null;
  sfx('finish'); buzz('success');
  if (log && !state.sample) say('Done. Nice work.', { force: true });
  set({ phase: 'done', log, gait, paused: false });
}

function dispose() {
  probe?.();
  tracker?.stop(); sim?.stop();
  tracker = null; sim = null;
}
export function reset() { dispose(); set(IDLE); }
