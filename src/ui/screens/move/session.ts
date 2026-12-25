/** The "try to fool it" demo: made-up readings played through the same engine. Nothing is saved. */
import { useSyncExternalStore } from 'react';
import type { LiveMotion, MoveLog } from '../../../types';
import { simulate, replay, type SimKind } from '../../../motion';
import { sfx } from '../../fx/sound';

export interface Sample {
  kind: SimKind | null;
  live: LiveMotion | null;
  wave: number[];
  /** when the wave last changed, and how many new samples came with it */
  waveAt: number;
  waveNew: number;
  done: boolean;
  log: Omit<MoveLog, 'id' | 'xp'> | null;
}

const IDLE: Sample = { kind: null, live: null, wave: [], waveAt: 0, waveNew: 0, done: false, log: null };
const SPEED = 4;
const SIM_SECONDS = 90;

let state = IDLE;
const subs = new Set<() => void>();
const set = (p: Partial<Sample>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useSample = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

let run: ReturnType<typeof replay> | null = null;

export function startSample(kind: SimKind, heightCm: number | null) {
  run?.stop();
  set({ ...IDLE, kind });
  sfx('go');
  let ticks = 0;
  const total = Math.ceil((SIM_SECONDS * 1000) / (200 * SPEED));
  run = replay(simulate(kind, SIM_SECONDS, { seed: 3, gps: false }), (live, wave) => {
    set({ live, wave, waveAt: performance.now(), waveNew: 10 * SPEED });
    if (++ticks >= total) setTimeout(stopSample, 0);
  }, SPEED, { heightCm });
}

export function stopSample() {
  if (!run || state.done) return;
  run.stop();
  sfx('finish');
  set({ done: true, log: run.engine.finish() });
}

export function closeSample() {
  run?.stop();
  run = null;
  set(IDLE);
}
