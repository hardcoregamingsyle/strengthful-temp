import { Capacitor } from '@capacitor/core';

export type Buzz = 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'golden';
let on = true;
export const setHaptics = (v: boolean) => { on = v; };

const PATTERN: Record<Buzz, number | number[]> = { light: 8, medium: 18, heavy: 34, success: [18, 50, 30], error: [40, 60, 40], golden: [14, 40, 14, 40, 60] };

export function buzz(kind: Buzz) {
  if (!on) return;
  if (Capacitor.isNativePlatform()) {
    void import('@capacitor/haptics').then(({ Haptics, ImpactStyle, NotificationType }) => {
      if (kind === 'success' || kind === 'golden') return Haptics.notification({ type: NotificationType.Success });
      if (kind === 'error') return Haptics.notification({ type: NotificationType.Warning });
      return Haptics.impact({ style: kind === 'light' ? ImpactStyle.Light : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Heavy });
    }).catch(() => {});
    return;
  }
  // Browsers ignore vibrate until the first tap; that is fine.
  try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(PATTERN[kind]); } catch { /* unsupported */ }
}
