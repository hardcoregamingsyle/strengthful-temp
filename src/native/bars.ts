import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { WORLDS } from '../ui/stage/worlds';
import type { Tier } from '../types';

/** Keeps the status and navigation icons readable on the current world. Returns a stop function. */
export function followBars(): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  const root = document.documentElement;
  const paint = () => {
    const ink = (WORLDS[root.dataset.tier as Tier] ?? WORLDS.white).ink;
    const n = parseInt(ink.slice(1), 16);
    const light = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 128;
    // Capacitor names the style after the background: Dark means light icons.
    void SystemBars.setStyle({ style: light ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  };
  const watch = new MutationObserver(paint);
  watch.observe(root, { attributes: true, attributeFilter: ['data-tier'] });
  paint();
  return () => watch.disconnect();
}
